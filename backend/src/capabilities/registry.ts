/**
 * 能力包（C1b）：注册表
 *
 * - 内置：`templates/capabilities`、`templates/bases`
 * - 本机：`<dataDir>/capabilities`、`<dataDir>/bases`
 * - 同名时本机优先，并在 warnings 中提示；
 * - `listBaseDescriptors()` 始终包含内置 `eos-app`（runtime `eos-9`）；若
 *   `templates/bases/eos-app/pack.json` 存在，则用 manifest 覆盖描述；
 * - `referencedApps(id)` 读 `app_settings` 的 `app.<id>.capabilities` 镜像
 *   （解析失败忽略），不改表。
 */
import fs from 'node:fs'
import path from 'node:path'
import { defaultCapabilityRoots, isDirectory, type CapabilityRoots } from './paths'
import { listPackDirs, readCapabilityManifest } from './manifest'
import type { BaseDescriptor, CapabilityManifest, CapabilityPackSource } from './types'

export interface CapabilityPackInfo {
  manifest: CapabilityManifest
  source: CapabilityPackSource
  dir: string
  packHash: string
  warnings: string[]
}

export interface ListCapabilityPacksResult {
  packs: CapabilityPackInfo[]
  warnings: string[]
}

function scanCapabilityRoot(root: string, source: CapabilityPackSource, warnings: string[]): CapabilityPackInfo[] {
  if (!isDirectory(root)) return []
  const packs: CapabilityPackInfo[] = []
  for (const dir of listPackDirs(root)) {
    if (!fs.existsSync(path.join(dir, 'pack.json'))) continue
    const result = readCapabilityManifest(dir)
    if (!result.ok || !result.manifest) {
      warnings.push(`${source === 'local' ? '本机' : '内置'}能力包校验失败（${path.basename(dir)}）：${result.errors.join('；')}`)
      continue
    }
    if (result.manifest.kind !== 'capability') continue
    packs.push({
      manifest: result.manifest,
      source,
      dir,
      packHash: result.packHash ?? '',
      warnings: result.warnings
    })
  }
  return packs
}

/** 列出所有可用能力包（本机覆盖内置；按 id 排序） */
export function listCapabilityPacks(roots: CapabilityRoots = defaultCapabilityRoots()): ListCapabilityPacksResult {
  const warnings: string[] = []
  const merged = new Map<string, CapabilityPackInfo>()
  for (const pack of scanCapabilityRoot(roots.builtinCapabilities, 'builtin', warnings)) {
    merged.set(pack.manifest.id, pack)
  }
  for (const pack of scanCapabilityRoot(roots.localCapabilities, 'local', warnings)) {
    if (merged.has(pack.manifest.id)) {
      warnings.push(`本机能力包覆盖内置同名包：${pack.manifest.id}`)
    }
    merged.set(pack.manifest.id, pack)
  }
  return {
    packs: [...merged.values()].sort((left, right) => left.manifest.id.localeCompare(right.manifest.id)),
    warnings
  }
}

/** 取单个能力包；本机优先，不存在/非法返回 null */
export function getCapabilityPack(id: string, roots: CapabilityRoots = defaultCapabilityRoots()): CapabilityPackInfo | null {
  const normalized = typeof id === 'string' ? id.trim() : ''
  if (!normalized || !/^[a-z0-9][a-z0-9._-]{0,63}$/.test(normalized)) return null
  for (const [root, source] of [
    [roots.localCapabilities, 'local'],
    [roots.builtinCapabilities, 'builtin']
  ] as const) {
    const dir = path.join(root, normalized)
    if (!fs.existsSync(path.join(dir, 'pack.json'))) continue
    const result = readCapabilityManifest(dir, { requireKind: 'capability' })
    if (!result.ok || !result.manifest) return null
    return {
      manifest: result.manifest,
      source,
      dir,
      packHash: result.packHash ?? '',
      warnings: result.warnings
    }
  }
  return null
}

const BUILTIN_EOS_BASE: Omit<BaseDescriptor, 'source' | 'dir'> = {
  kind: 'base',
  id: 'eos-app',
  name: 'EOS 9 应用基座',
  version: '1.0.0',
  runtime: 'eos-9',
  summary: 'EOS 9.0 + Spring Boot 后端骨架；AFCenter MF remote + standalone 前端'
}

export interface BasePackInfo {
  id: string
  dir: string
  manifest: CapabilityManifest
  source: CapabilityPackSource
  packHash: string
  warnings: string[]
}

function basePackFromDir(dir: string, source: CapabilityPackSource): BasePackInfo | null {
  if (!fs.existsSync(path.join(dir, 'pack.json'))) return null
  const result = readCapabilityManifest(dir, { requireKind: 'base' })
  if (!result.ok || !result.manifest) return null
  return {
    id: result.manifest.id,
    dir,
    manifest: result.manifest,
    source,
    packHash: result.packHash ?? '',
    warnings: result.warnings
  }
}

/** 取单个基座包（本机优先）；不存在/非法返回 null */
export function getBasePack(id: string, roots: CapabilityRoots = defaultCapabilityRoots()): BasePackInfo | null {
  const normalized = typeof id === 'string' ? id.trim() : ''
  if (!normalized || !/^[a-z0-9][a-z0-9._-]{0,63}$/.test(normalized)) return null
  for (const [root, source] of [
    [roots.localBases, 'local'],
    [roots.builtinBases, 'builtin']
  ] as const) {
    const pack = basePackFromDir(path.join(root, normalized), source)
    if (pack) return pack
  }
  return null
}

/** 列出所有可用基座包（本机覆盖内置；按 id 排序） */
export function listBasePacks(roots: CapabilityRoots = defaultCapabilityRoots()): BasePackInfo[] {
  const merged = new Map<string, BasePackInfo>()
  for (const [root, source] of [
    [roots.builtinBases, 'builtin'],
    [roots.localBases, 'local']
  ] as const) {
    if (!isDirectory(root)) continue
    for (const dir of listPackDirs(root)) {
      const pack = basePackFromDir(dir, source)
      if (pack) merged.set(pack.id, pack)
    }
  }
  return [...merged.values()].sort((left, right) => left.id.localeCompare(right.id))
}

function scanBaseRoot(root: string, source: CapabilityPackSource): { descriptors: BaseDescriptor[]; warnings: string[] } {
  const descriptors: BaseDescriptor[] = []
  const warnings: string[] = []
  if (!isDirectory(root)) return { descriptors, warnings }
  for (const dir of listPackDirs(root)) {
    if (!fs.existsSync(path.join(dir, 'pack.json'))) continue
    const result = readCapabilityManifest(dir, { requireKind: 'base' })
    if (!result.ok || !result.manifest) {
      warnings.push(`${source === 'local' ? '本机' : '内置'}基座校验失败（${path.basename(dir)}）：${result.errors.join('；')}`)
      continue
    }
    descriptors.push({
      kind: 'base',
      id: result.manifest.id,
      name: result.manifest.name,
      version: result.manifest.version,
      runtime: result.manifest.runtime ?? '',
      summary: result.manifest.summary,
      source,
      dir
    })
  }
  return { descriptors, warnings }
}

/**
 * 基座描述：内置 `eos-app`（runtime `eos-9`）始终存在；
 * `templates/bases` / `<dataDir>/bases` 中的包按 id 覆盖。
 */
export function listBaseDescriptors(roots: CapabilityRoots = defaultCapabilityRoots()): BaseDescriptor[] {
  const merged = new Map<string, BaseDescriptor>()
  merged.set(BUILTIN_EOS_BASE.id, { ...BUILTIN_EOS_BASE, source: 'builtin', dir: null })
  for (const [root, source] of [
    [roots.builtinBases, 'builtin'],
    [roots.localBases, 'local']
  ] as const) {
    for (const descriptor of scanBaseRoot(root, source).descriptors) {
      merged.set(descriptor.id, descriptor)
    }
  }
  return [...merged.values()].sort((left, right) => left.id.localeCompare(right.id))
}

function parseCapabilitiesSetting(value: string): string[] {
  let parsed: unknown
  try {
    parsed = JSON.parse(value)
  } catch {
    return []
  }
  if (typeof parsed === 'string') {
    try {
      parsed = JSON.parse(parsed)
    } catch {
      return []
    }
  }
  if (!parsed || typeof parsed !== 'object') return []
  const capabilities = (parsed as { capabilities?: unknown }).capabilities
  if (!Array.isArray(capabilities)) return []
  return capabilities
    .map(item => (item && typeof item === 'object' ? (item as { id?: unknown }).id : undefined))
    .filter((id): id is string => typeof id === 'string' && Boolean(id))
}

/** 被哪些应用引用（读 `app_settings` 镜像；解析失败忽略） */
export function referencedApps(id: string): string[] {
  return referencedAppDetails(id).map(app => app.id)
}

export interface ReferencedAppDetail {
  id: string
  name: string
}

/** 被哪些应用引用（附应用名称；DB 缺行时回退 id） */
export function referencedAppDetails(id: string): ReferencedAppDetail[] {
  // 延迟 require：让 manifest/install/registry 的纯文件能力不依赖 DB 初始化
  const { db } = require('../db') as typeof import('../db')
  const rows = db
    .prepare("SELECT key, value FROM app_settings WHERE key LIKE 'app.%.capabilities'")
    .all() as Array<{ key: string; value: string }>
  const ids = new Set<string>()
  for (const row of rows) {
    const match = /^app\.(.+)\.capabilities$/.exec(row.key)
    if (!match) continue
    if (parseCapabilitiesSetting(row.value).includes(id)) ids.add(match[1])
  }
  const sorted = [...ids].sort()
  if (!sorted.length) return []
  let names = new Map<string, string>()
  try {
    const placeholders = sorted.map(() => '?').join(',')
    const appRows = db.prepare(`SELECT id, name FROM apps WHERE id IN (${placeholders})`).all(...sorted) as Array<{
      id: string
      name: string
    }>
    names = new Map(appRows.map(row => [row.id, row.name]))
  } catch {
    // 表缺失/查询失败时回退 id，不阻断引用查询
  }
  return sorted.map(appId => ({ id: appId, name: names.get(appId) ?? appId }))
}
