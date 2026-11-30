/**
 * 能力包（C1b）：应用能力选择
 *
 * - 权威文件：`<app>/docs/capabilities.json`
 *   `{schemaVersion:1, base:{id:'eos-app'}, capabilities:[{id}]}`
 * - 镜像：`app_settings` 的 `app.<id>.capabilities`（值 JSON 字符串），
 *   仅用于列表/跨应用引用查询；写失败不影响文件权威。
 * - 索引：`<app>/docs/capabilities/index.md`（无时间戳，幂等）。
 *
 * 读取容忍缺失/失效；写入/解析（`resolveAppCapabilitySelection`）严格 400。
 */
import fs from 'node:fs'
import path from 'node:path'
import { readSetting, writeSetting } from '../db'
import { CapabilityError, type BaseDescriptor, type CapabilitySelection } from './types'
import { defaultCapabilityRoots, type CapabilityRoots } from './paths'
import { getCapabilityPack, listBaseDescriptors } from './registry'

export const DEFAULT_BASE_ID = 'eos-app'

/**
 * 新建应用默认启用的能力（2026-11-24 决策：eos-dev-kit 作为默认能力包）。
 *
 * 只有包实际存在且与所选基座/runtime 兼容时才启用；缺失/不兼容静默跳过，
 * 不阻断创建（为未来 Spring Boot 基座留出空间）。显式传入的未知能力仍 400。
 */
export const DEFAULT_CAPABILITY_IDS = ['eos-dev-kit'] as const

export function capabilitiesFile(appDir: string): string {
  return path.join(appDir, 'docs', 'capabilities.json')
}

export function capabilitiesIndexFile(appDir: string): string {
  return path.join(appDir, 'docs', 'capabilities', 'index.md')
}

export function capabilitiesSettingKey(appId: string): string {
  return `app.${appId}.capabilities`
}

export function defaultCapabilitySelection(): CapabilitySelection {
  return { schemaVersion: 1, base: { id: DEFAULT_BASE_ID }, capabilities: [] }
}

function trimmed(value: unknown): string {
  return typeof value === 'string' ? value.trim() : ''
}

function normalizeRef(value: unknown): { id: string; version?: string } | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  const raw = value as Record<string, unknown>
  const id = trimmed(raw.id)
  if (!id) return null
  const version = trimmed(raw.version)
  return version ? { id, version } : { id }
}

/** 宽松读取：任何结构不对的内容都视为 null（旧应用/损坏文件不阻断） */
export function normalizeCapabilitySelection(value: unknown): CapabilitySelection | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  const raw = value as Record<string, unknown>
  const base = normalizeRef(raw.base) ?? { id: DEFAULT_BASE_ID }
  if (raw.capabilities !== undefined && !Array.isArray(raw.capabilities)) return null
  const capabilities: CapabilitySelection['capabilities'] = []
  const seen = new Set<string>()
  for (const item of (raw.capabilities as unknown[] | undefined) ?? []) {
    const ref = normalizeRef(item)
    if (!ref) return null
    if (seen.has(ref.id)) continue
    seen.add(ref.id)
    capabilities.push(ref)
  }
  return {
    schemaVersion: typeof raw.schemaVersion === 'number' ? raw.schemaVersion : 1,
    base,
    capabilities
  }
}

/** 读取应用选择文件；旧应用无文件/损坏返回 null */
export function readAppCapabilities(appDir: string): CapabilitySelection | null {
  const file = capabilitiesFile(appDir)
  try {
    return normalizeCapabilitySelection(JSON.parse(fs.readFileSync(file, 'utf8')))
  } catch {
    return null
  }
}

function writeIfChanged(file: string, content: string): boolean {
  fs.mkdirSync(path.dirname(file), { recursive: true })
  try {
    if (fs.readFileSync(file, 'utf8') === content) return false
  } catch {
    // 读失败按需要写入
  }
  fs.writeFileSync(file, content, 'utf8')
  return true
}

/** 写选择文件（幂等；内容相同不重写） */
export function writeAppCapabilities(appDir: string, selection: CapabilitySelection): boolean {
  return writeIfChanged(capabilitiesFile(appDir), `${JSON.stringify(selection, null, 2)}\n`)
}

/** 读 `app_settings` 镜像（容忍 JSON 字符串/对象两种历史形态） */
export function readCapabilitiesMirror(appId: string): CapabilitySelection | null {
  let value = readSetting<unknown>(capabilitiesSettingKey(appId))
  if (typeof value === 'string') {
    try {
      value = JSON.parse(value)
    } catch {
      return null
    }
  }
  return normalizeCapabilitySelection(value)
}

/** 写镜像（幂等；内容相同不写库） */
export function writeCapabilitiesMirror(appId: string, selection: CapabilitySelection): boolean {
  const key = capabilitiesSettingKey(appId)
  const current = readSetting<unknown>(key)
  if (JSON.stringify(current) === JSON.stringify(selection)) return false
  writeSetting(key, selection)
  return true
}

function descriptorFor(id: string, bases: BaseDescriptor[]): BaseDescriptor | null {
  return bases.find(base => base.id === id) ?? null
}

/** 生成 `docs/capabilities/index.md`（无时间戳，保证重复 sync 字节一致） */
export function writeCapabilitiesIndex(
  appDir: string,
  selection: CapabilitySelection,
  roots: CapabilityRoots = defaultCapabilityRoots()
): boolean {
  const bases = listBaseDescriptors(roots)
  const base = descriptorFor(selection.base.id, bases)
  const lines: string[] = ['# 应用能力', '']
  if (base) {
    lines.push(`- 基座：\`${base.id}\`（${base.name} v${base.version}）· runtime \`${base.runtime}\``)
  } else {
    lines.push(`- 基座：\`${selection.base.id}\`（未安装）`)
  }
  lines.push('- 能力：')
  if (!selection.capabilities.length) {
    lines.push('  - 未启用额外能力（工作台原生）')
  } else {
    for (const ref of selection.capabilities) {
      const pack = getCapabilityPack(ref.id, roots)
      if (pack) {
        const manifest = pack.manifest
        lines.push(`  - \`${manifest.id}\`（${manifest.name} v${manifest.version}）：${manifest.summary}`)
        const skills = Array.isArray(manifest.provides.skills) ? manifest.provides.skills : []
        if (skills.length) {
          lines.push(`    - skills：${skills.map(item => `\`${item}\``).join('、')}`)
        }
        const checks = Array.isArray(manifest.provides.checks) ? manifest.provides.checks : []
        if (checks.length) {
          lines.push(
            `    - checks（只声明，不自动执行）：${checks
              .map(item => (item && typeof item === 'object' ? String((item as { id?: unknown }).id ?? '') : ''))
              .filter(Boolean)
              .join('、')}`
          )
        }
      } else {
        lines.push(`  - \`${ref.id}\`（未安装）`)
      }
    }
  }
  lines.push('', '> 本文件由工作台生成；选择权威为 `docs/capabilities.json`。', '')
  return writeIfChanged(capabilitiesIndexFile(appDir), `${lines.join('\n')}\n`)
}

export interface CapabilitySelectionInput {
  base?: unknown
  capabilities?: unknown
}

/** 能力包 requires 与所选基座不兼容时的错误信息；兼容返回 null */
function compatibilityError(
  id: string,
  manifest: { requires?: { base?: string[]; runtime?: string[] } },
  base: BaseDescriptor
): string | null {
  const requires = manifest.requires ?? {}
  const requiredBases = Array.isArray(requires.base) ? requires.base : []
  if (requiredBases.length && !requiredBases.includes(base.id)) {
    return `能力包 ${id} 要求基座 ${requiredBases.join('、')}，与所选基座 ${base.id} 不兼容`
  }
  const requiredRuntimes = Array.isArray(requires.runtime) ? requires.runtime : []
  if (requiredRuntimes.length && !requiredRuntimes.includes(base.runtime)) {
    return `能力包 ${id} 要求 runtime ${requiredRuntimes.join('、')}，与基座 ${base.id}（${base.runtime}）不兼容`
  }
  return null
}

/** 默认启用：只保留存在且与基座/runtime 兼容的包，缺失静默跳过 */
function defaultCapabilityIds(base: BaseDescriptor, roots: CapabilityRoots): string[] {
  const ids: string[] = []
  for (const id of DEFAULT_CAPABILITY_IDS) {
    const pack = getCapabilityPack(id, roots)
    if (!pack) continue
    if (compatibilityError(id, pack.manifest, base)) continue
    ids.push(id)
  }
  return ids
}

/**
 * 严格解析创建/更新入参：
 * - base 必须存在；
 * - `capabilities` 未传 → 默认启用存在的 `DEFAULT_CAPABILITY_IDS`；显式 `[]` → 不启用；
 * - 显式 capability 必须存在、kind=capability，且 `requires.base/runtime` 与 base 匹配；
 * - capabilities 去重（保留顺序）；非法抛 400。
 */
export function resolveAppCapabilitySelection(
  input: CapabilitySelectionInput = {},
  roots: CapabilityRoots = defaultCapabilityRoots()
): CapabilitySelection {
  if (input.base !== undefined && input.base !== null && typeof input.base !== 'string') {
    throw new CapabilityError('base 需要为字符串')
  }
  const baseId = trimmed(input.base) || DEFAULT_BASE_ID
  const base = descriptorFor(baseId, listBaseDescriptors(roots))
  if (!base) throw new CapabilityError(`基座不存在：${baseId}`)

  if (input.capabilities !== undefined && input.capabilities !== null && !Array.isArray(input.capabilities)) {
    throw new CapabilityError('capabilities 需要为字符串数组')
  }
  const requested: string[] =
    input.capabilities === undefined || input.capabilities === null
      ? defaultCapabilityIds(base, roots)
      : []
  for (const item of (input.capabilities as unknown[] | undefined) ?? []) {
    const id = trimmed(item)
    if (!id) throw new CapabilityError('capabilities 只能包含非空字符串')
    requested.push(id)
  }

  const capabilities: CapabilitySelection['capabilities'] = []
  const seen = new Set<string>()
  for (const id of requested) {
    if (seen.has(id)) continue
    seen.add(id)
    capabilities.push({ id })
  }

  for (const ref of capabilities) {
    const pack = getCapabilityPack(ref.id, roots)
    if (!pack) throw new CapabilityError(`能力包不存在：${ref.id}`)
    const error = compatibilityError(ref.id, pack.manifest, base)
    if (error) throw new CapabilityError(error)
  }

  return { schemaVersion: 1, base: { id: base.id }, capabilities }
}
