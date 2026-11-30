/**
 * 能力包（C1b）：受管资产安装 / 同步 / 清理
 *
 * 目标映射（显式路径/目录清单，不支持 glob）：
 *   skills       → `.opencode/skills/<basename>`
 *   plugins      → `.opencode/plugins/<basename>`
 *   pluginConfig → `.opencode/plugins/config/<basename>`
 *   scripts      → `.opencode/scripts/<basename>`
 *   docs         → `.opencode/docs/<basename>`
 *   tests        → `.opencode/tests/<basename>`
 *   e2e          → 显式 `{from,to}`（to 相对应用根）
 *   capabilityDocs → 显式 `{from,to}`
 *
 * 规则：
 * - 每个能力写 `docs/capabilities/<id>/_manifest.json`
 *   `{managed:true,kind:'capability',id,version,packHash,files:[{target,sha256}]}`（无时间戳）；
 * - 内容相同不重写；重复 sync 字节一致；
 * - 目标已存在且不属于本能力旧 manifest → error（不覆盖用户/其它能力文件）；
 * - 清理只删 manifest 白名单且 hash 一致的文件；被用户修改则 warning 并保留；
 * - 不碰用户业务代码、docs 正文、方法 skill、团队/设计模板 skill；
 * - `checks` 只写入清单/文档，**不执行任何命令**。
 */
import fs from 'node:fs'
import path from 'node:path'
import { createHash } from 'node:crypto'
import { CapabilityError, type CapabilitySelection } from './types'
import {
  defaultCapabilityRoots,
  normalizeRelativePath,
  resolveWithin,
  walkRelativeFiles,
  type CapabilityRoots
} from './paths'
import { getCapabilityPack, listBaseDescriptors, type CapabilityPackInfo } from './registry'

const SECTION_ROOTS: Array<{
  section: 'skills' | 'plugins' | 'pluginConfig' | 'scripts' | 'docs' | 'tests'
  root: string
  /** 包内 section 前缀；去掉前缀后的相对子路径原样保留到目标根下 */
  prefix: string
}> = [
  { section: 'skills', root: '.opencode/skills', prefix: 'skills' },
  { section: 'plugins', root: '.opencode/plugins', prefix: 'plugins' },
  { section: 'pluginConfig', root: '.opencode/plugins/config', prefix: 'plugins/config' },
  { section: 'scripts', root: '.opencode/scripts', prefix: 'scripts' },
  { section: 'docs', root: '.opencode/docs', prefix: 'docs' },
  { section: 'tests', root: '.opencode/tests', prefix: 'tests' }
]

export interface CapabilityManagedFile {
  target: string
  sha256: string
}

export interface CapabilityManagedManifest {
  managed: true
  kind: 'capability'
  id: string
  version: string
  packHash: string
  files: CapabilityManagedFile[]
}

export interface SyncCapabilitiesResult {
  installed: string[]
  warnings: string[]
  files: number
  changed: boolean
}

interface DesiredFile {
  source: string
  target: string
}

interface CapabilityPlan {
  info: CapabilityPackInfo
  desired: DesiredFile[]
  old: CapabilityManagedManifest | null
}

function appRelative(appDir: string, absolute: string): string {
  const relative = path.relative(path.resolve(appDir), path.resolve(absolute))
  return relative.split(path.sep).join('/')
}

function sha256File(file: string): string {
  return createHash('sha256').update(fs.readFileSync(file)).digest('hex')
}

function capabilityDocsDir(appDir: string, id: string): string {
  return path.join(appDir, 'docs', 'capabilities', id)
}

function manifestFile(appDir: string, id: string): string {
  return path.join(capabilityDocsDir(appDir, id), '_manifest.json')
}

function isManagedManifest(value: unknown): value is CapabilityManagedManifest {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false
  const raw = value as Record<string, unknown>
  return (
    raw.managed === true &&
    raw.kind === 'capability' &&
    typeof raw.id === 'string' &&
    typeof raw.version === 'string' &&
    typeof raw.packHash === 'string' &&
    Array.isArray(raw.files) &&
    raw.files.every(
      item =>
        Boolean(item) &&
        typeof item === 'object' &&
        typeof (item as { target?: unknown }).target === 'string' &&
        typeof (item as { sha256?: unknown }).sha256 === 'string'
    )
  )
}

function readManagedManifest(appDir: string, id: string): CapabilityManagedManifest | null {
  try {
    const parsed = JSON.parse(fs.readFileSync(manifestFile(appDir, id), 'utf8')) as unknown
    if (!isManagedManifest(parsed) || parsed.id !== id) return null
    return parsed
  } catch {
    return null
  }
}

function listManagedManifests(appDir: string): CapabilityManagedManifest[] {
  const root = path.join(appDir, 'docs', 'capabilities')
  if (!fs.existsSync(root) || !fs.statSync(root).isDirectory()) return []
  const out: CapabilityManagedManifest[] = []
  for (const entry of fs.readdirSync(root, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue
    const manifest = readManagedManifest(appDir, entry.name)
    if (manifest) out.push(manifest)
  }
  return out
}

function writeIfChanged(file: string, content: string | Buffer): boolean {
  fs.mkdirSync(path.dirname(file), { recursive: true })
  try {
    const current = fs.readFileSync(file)
    const next = typeof content === 'string' ? Buffer.from(content, 'utf8') : content
    if (current.equals(next)) return false
  } catch {
    // 读失败按需要重写
  }
  fs.writeFileSync(file, content)
  return true
}

function copyFileIfChanged(source: string, target: string): boolean {
  fs.mkdirSync(path.dirname(target), { recursive: true })
  try {
    if (fs.existsSync(target) && fs.readFileSync(target).equals(fs.readFileSync(source))) return false
  } catch {
    // 读失败按需要复制
  }
  fs.copyFileSync(source, target)
  return true
}

function removeEmptyParents(appDir: string, start: string): void {
  const root = path.resolve(appDir)
  let current = path.resolve(start)
  while (path.resolve(current) !== root) {
    const parent = path.dirname(current)
    if (path.resolve(parent) === root) break
    try {
      if (!fs.existsSync(current) || !fs.statSync(current).isDirectory()) break
      if (fs.readdirSync(current).length) break
      fs.rmdirSync(current)
    } catch {
      break
    }
    current = parent
  }
}

function addDesired(
  map: Map<string, string>,
  appDir: string,
  source: string,
  target: string
): void {
  const relative = appRelative(appDir, target)
  if (relative.startsWith('..') || path.isAbsolute(relative)) {
    throw new CapabilityError(`能力安装目标越出应用目录：${relative}`)
  }
  const existing = map.get(relative)
  if (existing && path.resolve(existing) !== path.resolve(source)) {
    throw new CapabilityError(`能力安装目标冲突：${relative}（来自多个来源）`)
  }
  map.set(relative, source)
}

/** 根据 manifest 计划目标文件（不写盘） */
function collectDesired(info: CapabilityPackInfo, appDir: string): DesiredFile[] {
  const map = new Map<string, string>()
  const provides = info.manifest.provides ?? {}

  for (const { section, root, prefix } of SECTION_ROOTS) {
    const entries = provides[section]
    if (!Array.isArray(entries)) continue
    for (const entry of entries) {
      if (typeof entry !== 'string') continue
      const relative = normalizeRelativePath(entry)
      const inPrefix = relative === prefix || relative.startsWith(`${prefix}/`)
      if (!inPrefix) {
        throw new CapabilityError(`provides.${section} 条目必须在 ${prefix}/ 下：${entry}`)
      }
      const source = resolveWithin(info.dir, relative, `provides.${section}`)
      const stat = fs.lstatSync(source)
      if (stat.isDirectory()) {
        // 目录条目：目标根 = section 目标根 + 去前缀后的目录；内部文件保留相对结构
        for (const file of walkRelativeFiles(info.dir, relative)) {
          const inner = file.slice(prefix.length + 1)
          addDesired(map, appDir, path.join(info.dir, file), path.join(appDir, root, inner))
        }
      } else if (stat.isFile()) {
        // 文件条目：目标 = section 目标根 + 去前缀后的相对路径（不压平）
        addDesired(map, appDir, source, path.join(appDir, root, relative.slice(prefix.length + 1)))
      }
    }
  }

  for (const section of ['e2e', 'capabilityDocs'] as const) {
    const entries = provides[section]
    if (!Array.isArray(entries)) continue
    for (const entry of entries) {
      if (!entry || typeof entry !== 'object') continue
      const from = normalizeRelativePath(String((entry as { from?: unknown }).from ?? ''))
      const to = normalizeRelativePath(String((entry as { to?: unknown }).to ?? ''))
      if (!from || !to) continue
      const source = resolveWithin(info.dir, from, `provides.${section}.from`)
      const target = resolveWithin(appDir, to, `provides.${section}.to`)
      const stat = fs.lstatSync(source)
      if (stat.isDirectory()) {
        for (const file of walkRelativeFiles(info.dir, from)) {
          const inner = file.slice(from.length).replace(/^\/+/, '')
          addDesired(map, appDir, path.join(info.dir, file), path.join(target, inner))
        }
      } else if (stat.isFile()) {
        addDesired(map, appDir, source, target)
      }
    }
  }

  return [...map.entries()]
    .map(([target, source]) => ({ source, target }))
    .sort((left, right) => left.target.localeCompare(right.target))
}

function validateRequires(info: CapabilityPackInfo, selection: CapabilitySelection, roots: CapabilityRoots): void {
  const baseId = selection.base.id
  const base = listBaseDescriptors(roots).find(item => item.id === baseId)
  if (!base) throw new CapabilityError(`基座不存在：${baseId}`)
  const requires = info.manifest.requires ?? {}
  const requiredBases = Array.isArray(requires.base) ? requires.base : []
  const requiredRuntimes = Array.isArray(requires.runtime) ? requires.runtime : []
  if (requiredBases.length && !requiredBases.includes(base.id)) {
    throw new CapabilityError(`能力包 ${info.manifest.id} 要求基座 ${requiredBases.join('、')}，与所选基座 ${base.id} 不兼容`)
  }
  if (requiredRuntimes.length && !requiredRuntimes.includes(base.runtime)) {
    throw new CapabilityError(
      `能力包 ${info.manifest.id} 要求 runtime ${requiredRuntimes.join('、')}，与基座 ${base.id}（${base.runtime}）不兼容`
    )
  }
}

function manifestText(manifest: CapabilityManagedManifest): string {
  const files = [...manifest.files].sort((left, right) => left.target.localeCompare(right.target))
  return `${JSON.stringify({ ...manifest, files }, null, 2)}\n`
}

type DeleteOutcome = 'deleted' | 'missing' | 'modified' | 'invalid'

function deleteManagedFile(appDir: string, file: CapabilityManagedFile): DeleteOutcome {
  let target: string
  try {
    target = resolveWithin(appDir, file.target, '能力受管文件')
  } catch {
    return 'invalid'
  }
  if (!fs.existsSync(target) || !fs.statSync(target).isFile()) return 'missing'
  if (sha256File(target) !== file.sha256) return 'modified'
  fs.rmSync(target, { force: true })
  removeEmptyParents(appDir, path.dirname(target))
  return 'deleted'
}

/**
 * 同步一个应用的能力受管副本（幂等）。
 * 非法选择/不兼容 → 抛 400；目标冲突 → 抛 409（不写任何文件）。
 */
export function syncAppCapabilities(
  appDir: string,
  selection: CapabilitySelection,
  roots: CapabilityRoots = defaultCapabilityRoots()
): SyncCapabilitiesResult {
  if (!fs.existsSync(appDir)) throw new CapabilityError(`应用目录不存在：${appDir}`, 404)
  const warnings: string[] = []
  const selectedIds: string[] = []
  const seen = new Set<string>()
  for (const ref of selection.capabilities) {
    const id = typeof ref.id === 'string' ? ref.id.trim() : ''
    if (id && !seen.has(id)) {
      seen.add(id)
      selectedIds.push(id)
    }
  }

  // 先完整规划再写盘：冲突/不兼容不会留下半成品
  const existingManifests = new Map(listManagedManifests(appDir).map(manifest => [manifest.id, manifest]))
  const plans: CapabilityPlan[] = []
  const plannedTargets = new Map<string, string>()
  for (const id of selectedIds) {
    const info = getCapabilityPack(id, roots)
    if (!info) {
      warnings.push(`能力包不存在，跳过：${id}`)
      continue
    }
    validateRequires(info, selection, roots)
    for (const warning of info.warnings) warnings.push(`${id}：${warning}`)
    const desired = collectDesired(info, appDir)
    const old = existingManifests.get(id) ?? null
    const oldTargets = new Set((old?.files ?? []).map(file => file.target))
    for (const file of desired) {
      const owner = plannedTargets.get(file.target)
      if (owner && owner !== id) {
        throw new CapabilityError(`能力安装目标冲突：${file.target}（${owner} 与 ${id}）`, 409)
      }
      plannedTargets.set(file.target, id)
      const target = path.join(appDir, file.target)
      if (fs.existsSync(target)) {
        if (!oldTargets.has(file.target)) {
          throw new CapabilityError(`能力 ${id} 无法安装：目标已存在且不属于本能力受管副本：${file.target}`, 409)
        }
        if (!fs.statSync(target).isFile()) {
          throw new CapabilityError(`能力 ${id} 无法安装：目标是目录：${file.target}`, 409)
        }
      }
    }
    plans.push({ info, desired, old })
  }

  let changed = false
  let fileCount = 0
  const installed: string[] = []
  const nextTargetsByCap = new Map<string, Set<string>>()

  for (const plan of plans) {
    const nextTargets = new Set<string>()
    const managedFiles: CapabilityManagedFile[] = []
    for (const file of plan.desired) {
      const target = path.join(appDir, file.target)
      if (copyFileIfChanged(file.source, target)) changed = true
      const sha256 = sha256File(target)
      managedFiles.push({ target: file.target, sha256 })
      nextTargets.add(file.target)
      fileCount += 1
    }
    nextTargetsByCap.set(plan.info.manifest.id, nextTargets)
    const manifest: CapabilityManagedManifest = {
      managed: true,
      kind: 'capability',
      id: plan.info.manifest.id,
      version: plan.info.manifest.version,
      packHash: plan.info.packHash,
      files: managedFiles
    }
    if (writeIfChanged(manifestFile(appDir, plan.info.manifest.id), manifestText(manifest))) changed = true
    installed.push(plan.info.manifest.id)
  }

  // 同一能力内被移除的旧受管文件
  for (const plan of plans) {
    const next = nextTargetsByCap.get(plan.info.manifest.id) ?? new Set<string>()
    for (const file of plan.old?.files ?? []) {
      if (next.has(file.target)) continue
      const outcome = deleteManagedFile(appDir, file)
      if (outcome === 'deleted') changed = true
      else if (outcome === 'modified') {
        warnings.push(`能力 ${plan.info.manifest.id} 的受管文件已被修改，保留：${file.target}`)
      } else if (outcome === 'invalid') {
        warnings.push(`能力 ${plan.info.manifest.id} 的旧清单路径非法，跳过：${file.target}`)
      }
    }
  }

  // 已取消选择的能力：只删受管副本（hash 一致才删），用户改过的保留
  for (const [id, manifest] of existingManifests) {
    if (seen.has(id)) continue
    let retained = false
    for (const file of manifest.files) {
      const outcome = deleteManagedFile(appDir, file)
      if (outcome === 'deleted') changed = true
      else if (outcome === 'modified') {
        retained = true
        warnings.push(`能力 ${id} 的受管文件已被修改，保留：${file.target}`)
      } else if (outcome === 'invalid') {
        retained = true
        warnings.push(`能力 ${id} 的旧清单路径非法，保留清单：${file.target}`)
      }
    }
    if (!retained) {
      try {
        fs.rmSync(manifestFile(appDir, id), { force: true })
        removeEmptyParents(appDir, capabilityDocsDir(appDir, id))
        changed = true
      } catch {
        // 清单清理失败不影响其它能力
      }
    }
    warnings.push(`已移除能力：${id}（代码中的能力引用需 agent 清理）`)
  }

  return { installed, warnings, files: fileCount, changed }
}
