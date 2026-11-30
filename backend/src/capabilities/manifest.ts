/**
 * 能力包（C1b）：`pack.json` 读取与校验
 *
 * 规则（C0 §5 / §6.2）：
 * - 必填/类型/枚举/id 规则/version/requires/provides；
 * - 文件存在性、扩展名 allowlist、单包大小上限；
 * - 禁止 `node_modules|target|dist|.git|.env*|.auth*` 与符号链接；
 * - `provides` 未知 section 只 warning、不阻断；
 * - 显式路径清单，不支持 glob（`*` 等直接 error）。
 *
 * 本模块只读、不执行包内任何脚本（`checks` 只做声明校验）。
 */
import fs from 'node:fs'
import path from 'node:path'
import { createHash } from 'node:crypto'
import {
  assertCapabilityId,
  assertNoSymlinks,
  assertSafeRelativePath,
  forbiddenSegment,
  hasGlob,
  isAllowedExtension,
  isDirectory,
  isFile,
  MAX_PACK_BYTES,
  normalizeRelativePath,
  packDirectorySize,
  walkRelativeFiles
} from './paths'
import {
  type CapabilityCheck,
  type CapabilityManifest,
  type CapabilityPackKind,
  type CapabilityProvides
} from './types'

export interface ManifestReadOptions {
  /** 单包大小上限（字节）；默认 30MB */
  maxBytes?: number
  /** 期望的包类型（registry 读取能力/基座时使用） */
  requireKind?: CapabilityPackKind
  /** 是否校验 provides 文件存在性（默认 true） */
  validateFiles?: boolean
}

export interface ManifestReadResult {
  ok: boolean
  errors: string[]
  warnings: string[]
  manifest?: CapabilityManifest
  packHash?: string
}

const STRING_SECTIONS = ['skills', 'plugins', 'pluginConfig', 'scripts', 'docs', 'tests'] as const
/** 字符串 section 的包内前缀；条目必须在 `<prefix>/` 下，且去前缀后的子路径原样保留 */
const SECTION_PREFIX: Record<string, string> = {
  skills: 'skills',
  plugins: 'plugins',
  pluginConfig: 'plugins/config',
  scripts: 'scripts',
  docs: 'docs',
  tests: 'tests'
}
const EXPLICIT_SECTIONS = ['e2e', 'capabilityDocs'] as const
/** base 的扩展 section：C1b 不深校验，只保留来源；不视为未知 section */
const BASE_SECTIONS = ['backend', 'frontend', 'configSchema', 'secrets', 'agentsFragment'] as const
const KNOWN_SECTIONS = new Set<string>([...STRING_SECTIONS, ...EXPLICIT_SECTIONS, 'checks', ...BASE_SECTIONS])

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value)
}

function stripBom(text: string): string {
  return text.charCodeAt(0) === 0xfeff ? text.slice(1) : text
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

/** 包内容 hash：目录内所有文件按相对路径排序后串联（含 pack.json） */
export function hashPackDirectory(packDir: string): string {
  const root = path.resolve(packDir)
  const hash = createHash('sha256')
  for (const rel of walkRelativeFiles(root)) {
    hash.update(rel.replace(/\\/g, '/'))
    hash.update('\0')
    hash.update(fs.readFileSync(path.join(root, rel)))
    hash.update('\0')
  }
  return hash.digest('hex')
}

interface ValidationContext {
  root: string
  errors: string[]
  warnings: string[]
  validateFiles: boolean
}

function fail(context: ValidationContext, message: string): void {
  context.errors.push(message)
}

function warn(context: ValidationContext, message: string): void {
  context.warnings.push(message)
}

/** 校验单个包内文件：扩展名、禁止段 */
function validatePackFile(context: ValidationContext, label: string, relative: string): void {
  const forbidden = forbiddenSegment(relative)
  if (forbidden) {
    fail(context, `${label} 出现禁止路径段：${forbidden}（${relative}）`)
    return
  }
  if (!isAllowedExtension(relative)) {
    fail(context, `${label} 文件扩展名不允许：${relative}`)
  }
}

/** 校验包内条目（文件或目录）；返回规范化路径；requiredPrefix 用于 section 前缀约束 */
function validatePackEntry(
  context: ValidationContext,
  label: string,
  raw: string,
  requiredPrefix?: string
): string | null {
  const relative = normalizeRelativePath(raw)
  if (!relative) {
    fail(context, `${label} 不能为空`)
    return null
  }
  if (hasGlob(relative)) {
    fail(context, `${label} 不支持通配符（请使用显式路径清单）：${raw}`)
    return null
  }
  if (!assertSafeRelativePathSafe(relative)) {
    fail(context, `${label} 必须是包内相对路径（禁止绝对路径/盘符/..）：${raw}`)
    return null
  }
  if (forbiddenSegment(relative)) {
    fail(context, `${label} 出现禁止路径段：${forbiddenSegment(relative)}（${raw}）`)
    return null
  }
  if (requiredPrefix && relative !== requiredPrefix && !relative.startsWith(`${requiredPrefix}/`)) {
    fail(context, `${label} 条目必须在 ${requiredPrefix}/ 下：${raw}`)
    return null
  }
  if (!context.validateFiles) return relative
  const full = path.join(context.root, relative)
  if (!fs.existsSync(full)) {
    fail(context, `${label} 路径不存在：${relative}`)
    return null
  }
  const stat = fs.lstatSync(full)
  if (stat.isSymbolicLink()) {
    fail(context, `${label} 不允许符号链接：${relative}`)
    return null
  }
  if (stat.isDirectory()) {
    let files: string[]
    try {
      files = walkRelativeFiles(context.root, relative)
    } catch (error) {
      fail(context, `${label} 扫描失败：${errorMessage(error)}`)
      return null
    }
    if (!files.length) warn(context, `${label} 目录为空：${relative}`)
    for (const file of files) validatePackFile(context, label, file)
  } else if (stat.isFile()) {
    validatePackFile(context, label, relative)
  } else {
    fail(context, `${label} 既不是文件也不是目录：${relative}`)
    return null
  }
  return relative
}

/** 不抛错的相对路径判断（避免把安全校验错误当成“通过”） */
function assertSafeRelativePathSafe(value: string): boolean {
  try {
    assertSafeRelativePath(value)
    return true
  } catch {
    return false
  }
}

function readStringSection(context: ValidationContext, section: string, value: unknown): string[] | undefined {
  if (!Array.isArray(value)) {
    fail(context, `provides.${section} 必须是字符串数组`)
    return undefined
  }
  const out: string[] = []
  for (const item of value) {
    if (typeof item !== 'string') {
      fail(context, `provides.${section} 只能包含字符串`)
      continue
    }
    const relative = validatePackEntry(context, `provides.${section}`, item, SECTION_PREFIX[section])
    if (relative) out.push(relative)
  }
  return out
}

function readExplicitSection(
  context: ValidationContext,
  section: string,
  value: unknown
): Array<{ from: string; to: string }> | undefined {
  if (!Array.isArray(value)) {
    fail(context, `provides.${section} 必须是 {from,to} 数组`)
    return undefined
  }
  const out: Array<{ from: string; to: string }> = []
  for (const item of value) {
    if (!isPlainObject(item)) {
      fail(context, `provides.${section} 每项必须是 {from,to} 对象`)
      continue
    }
    if (typeof item.from !== 'string' || typeof item.to !== 'string') {
      fail(context, `provides.${section} 的 from/to 必须是字符串`)
      continue
    }
    const from = validatePackEntry(context, `provides.${section}.from`, item.from)
    const to = normalizeRelativePath(item.to)
    if (!to || hasGlob(to) || !assertSafeRelativePathSafe(to) || forbiddenSegment(to)) {
      fail(context, `provides.${section}.to 必须是应用内安全相对路径：${item.to}`)
      continue
    }
    if (from) out.push({ from, to })
  }
  return out
}

function readChecks(context: ValidationContext, value: unknown): CapabilityCheck[] | undefined {
  if (!Array.isArray(value)) {
    fail(context, 'provides.checks 必须是数组')
    return undefined
  }
  const out: CapabilityCheck[] = []
  const seen = new Set<string>()
  for (const item of value) {
    if (!isPlainObject(item)) {
      fail(context, 'provides.checks 每项必须是对象')
      continue
    }
    const id = typeof item.id === 'string' ? item.id.trim() : ''
    if (!id) {
      fail(context, 'provides.checks 每项必须包含非空 id')
      continue
    }
    if (seen.has(id)) warn(context, `provides.checks id 重复：${id}`)
    seen.add(id)
    if (item.command !== undefined && typeof item.command !== 'string') {
      fail(context, `provides.checks[${id}].command 必须是字符串`)
    }
    if (item.paths !== undefined) {
      if (!Array.isArray(item.paths) || item.paths.some(entry => typeof entry !== 'string')) {
        fail(context, `provides.checks[${id}].paths 必须是字符串数组`)
      }
    }
    out.push({ ...item, id })
  }
  return out
}

function readRequires(context: ValidationContext, value: unknown): { base: string[]; runtime: string[] } | undefined {
  if (value === undefined) return undefined
  if (!isPlainObject(value)) {
    fail(context, 'requires 必须是对象')
    return undefined
  }
  const result: { base: string[]; runtime: string[] } = { base: [], runtime: [] }
  for (const key of ['base', 'runtime'] as const) {
    const raw = value[key]
    if (raw === undefined) continue
    if (!Array.isArray(raw) || raw.some(item => typeof item !== 'string' || !item.trim())) {
      fail(context, `requires.${key} 必须是非空字符串数组`)
      continue
    }
    result[key] = raw.map(item => item.trim())
  }
  return result
}

function readProvides(context: ValidationContext, value: unknown): CapabilityProvides | undefined {
  if (!isPlainObject(value)) {
    fail(context, 'provides 必须是对象')
    return undefined
  }
  const normalized: CapabilityProvides = {}
  for (const [section, raw] of Object.entries(value)) {
    if ((STRING_SECTIONS as readonly string[]).includes(section)) {
      const list = readStringSection(context, section, raw)
      if (list) normalized[section] = list
      continue
    }
    if ((EXPLICIT_SECTIONS as readonly string[]).includes(section)) {
      const list = readExplicitSection(context, section, raw)
      if (list) normalized[section] = list
      continue
    }
    if (section === 'checks') {
      const list = readChecks(context, raw)
      if (list) normalized.checks = list
      continue
    }
    if (!KNOWN_SECTIONS.has(section)) {
      warn(context, `provides 未知 section：${section}（忽略）`)
    }
    // 未知/基座扩展 section 原样保留，供后续批次消费；C1b 不解释
    normalized[section] = raw
  }
  return normalized
}

const PLACEHOLDER_KEY_PATTERN = /^[A-Z][A-Z0-9_]{0,63}$/

/** base：占位符/密钥名清单（去重；非法 key 报错） */
function readKeyList(context: ValidationContext, label: string, value: unknown): string[] | undefined {
  if (value === undefined) return undefined
  if (!Array.isArray(value)) {
    fail(context, `${label} 必须是字符串数组`)
    return undefined
  }
  const out: string[] = []
  const seen = new Set<string>()
  for (const item of value) {
    if (typeof item !== 'string' || !item.trim()) {
      fail(context, `${label} 只能包含非空字符串`)
      continue
    }
    const key = item.trim()
    if (!PLACEHOLDER_KEY_PATTERN.test(key)) {
      fail(context, `${label} 的 key 不合法（^[A-Z][A-Z0-9_]*$）：${key}`)
      continue
    }
    if (seen.has(key)) {
      warn(context, `${label} 重复 key：${key}`)
      continue
    }
    seen.add(key)
    out.push(key)
  }
  return out
}

/** base：`{from,to}` 代码目录 section */
function readBaseCodeSection(context: ValidationContext, section: string, value: unknown): Record<string, unknown> | undefined {
  if (!isPlainObject(value)) {
    fail(context, `provides.${section} 必须是对象（{from,to,...}）`)
    return undefined
  }
  if (typeof value.from !== 'string' || typeof value.to !== 'string') {
    fail(context, `provides.${section} 必须包含字符串 from/to`)
    return undefined
  }
  const from = validatePackEntry(context, `provides.${section}.from`, value.from)
  const to = normalizeRelativePath(value.to)
  if (!to || hasGlob(to) || !assertSafeRelativePathSafe(to) || forbiddenSegment(to)) {
    fail(context, `provides.${section}.to 必须是应用内安全相对路径：${value.to}`)
    return undefined
  }
  const placeholders = readKeyList(context, `provides.${section}.placeholders`, value.placeholders)
  const modes = value.modes === undefined ? undefined : readKeyModes(context, `provides.${section}.modes`, value.modes)
  const normalized: Record<string, unknown> = { ...value, to, ...(placeholders ? { placeholders } : {}), ...(modes ? { modes } : {}) }
  if (from) normalized.from = from
  return normalized
}

function readKeyModes(context: ValidationContext, label: string, value: unknown): string[] | undefined {
  if (!Array.isArray(value) || value.some(item => typeof item !== 'string' || !item.trim())) {
    fail(context, `${label} 必须是字符串数组`)
    return undefined
  }
  return value.map(item => item.trim())
}

/** base：configSchema（只声明，不执行） */
function readConfigSchema(context: ValidationContext, value: unknown): Array<Record<string, unknown>> | undefined {
  if (!Array.isArray(value)) {
    fail(context, 'provides.configSchema 必须是数组')
    return undefined
  }
  const out: Array<Record<string, unknown>> = []
  const seen = new Set<string>()
  for (const item of value) {
    if (!isPlainObject(item)) {
      fail(context, 'provides.configSchema 每项必须是对象')
      continue
    }
    const key = typeof item.key === 'string' ? item.key.trim() : ''
    if (!PLACEHOLDER_KEY_PATTERN.test(key)) {
      fail(context, `provides.configSchema.key 不合法（^[A-Z][A-Z0-9_]*$）：${String(item.key)}`)
      continue
    }
    if (seen.has(key)) {
      warn(context, `provides.configSchema key 重复：${key}`)
      continue
    }
    seen.add(key)
    if (item.label !== undefined && typeof item.label !== 'string') {
      fail(context, `provides.configSchema[${key}].label 必须是字符串`)
    }
    if (item.type !== undefined && typeof item.type !== 'string') {
      fail(context, `provides.configSchema[${key}].type 必须是字符串`)
    }
    if (item.default !== undefined && !['string', 'number', 'boolean'].includes(typeof item.default)) {
      fail(context, `provides.configSchema[${key}].default 只能是字符串/数字/布尔`)
    }
    out.push({ ...item, key })
  }
  return out
}

/** base 的扩展 section：代码目录、AGENTS 片段、配置 schema、密钥名 */
function validateBaseProvides(context: ValidationContext, provides: CapabilityProvides): void {
  for (const section of ['backend', 'frontend'] as const) {
    if (provides[section] === undefined) continue
    const normalized = readBaseCodeSection(context, section, provides[section])
    if (normalized) provides[section] = normalized
  }
  if (provides.agentsFragment !== undefined) {
    if (typeof provides.agentsFragment !== 'string') {
      fail(context, 'provides.agentsFragment 必须是包内相对路径')
    } else {
      const relative = validatePackEntry(context, 'provides.agentsFragment', provides.agentsFragment)
      if (relative) provides.agentsFragment = relative
    }
  }
  if (provides.configSchema !== undefined) {
    const schema = readConfigSchema(context, provides.configSchema)
    if (schema) provides.configSchema = schema
  }
  if (provides.secrets !== undefined) {
    const secrets = readKeyList(context, 'provides.secrets', provides.secrets)
    if (secrets) provides.secrets = secrets
  }
}

/**
 * 读取并校验单个包目录。
 * 返回 `manifest` 仅在 `ok === true` 时存在；`packHash` 为目录内容 sha256。
 */
export function readCapabilityManifest(packDir: string, options: ManifestReadOptions = {}): ManifestReadResult {
  const root = path.resolve(packDir)
  const errors: string[] = []
  const warnings: string[] = []
  const context: ValidationContext = {
    root,
    errors,
    warnings,
    validateFiles: options.validateFiles ?? true
  }

  const packJson = path.join(root, 'pack.json')
  if (!isFile(packJson)) {
    return { ok: false, errors: [`缺少 pack.json：${root}`], warnings }
  }

  let raw: unknown
  try {
    raw = JSON.parse(stripBom(fs.readFileSync(packJson, 'utf8')))
  } catch (error) {
    return { ok: false, errors: [`pack.json 不是合法 JSON：${errorMessage(error)}`], warnings }
  }
  if (!isPlainObject(raw)) {
    return { ok: false, errors: ['pack.json 顶层必须是对象'], warnings }
  }

  if (raw.schemaVersion !== 1) fail(context, 'schemaVersion 必须为 1')

  const kind = raw.kind
  if (kind !== 'base' && kind !== 'capability') {
    fail(context, 'kind 必须是 base 或 capability')
  } else if (options.requireKind && kind !== options.requireKind) {
    fail(context, `包类型应为 ${options.requireKind}，实际 ${kind}`)
  }

  let id = ''
  try {
    id = assertCapabilityId(raw.id)
  } catch (error) {
    fail(context, errorMessage(error))
  }

  const name = typeof raw.name === 'string' ? raw.name.trim() : ''
  if (!name) fail(context, 'name 必须是非空字符串')
  const version = typeof raw.version === 'string' ? raw.version.trim() : ''
  if (!version) fail(context, 'version 必须是非空字符串')
  const summary = typeof raw.summary === 'string' ? raw.summary.trim() : ''
  if (!summary) fail(context, 'summary 必须是非空字符串')

  if (raw.runtime !== undefined && typeof raw.runtime !== 'string') fail(context, 'runtime 必须是字符串')
  const runtime = typeof raw.runtime === 'string' ? raw.runtime.trim() : ''
  if (kind === 'base' && !runtime) fail(context, 'base 必须声明 runtime')

  const requires = readRequires(context, raw.requires)
  const provides = readProvides(context, raw.provides)
  if (raw.kind === 'base' && provides) validateBaseProvides(context, provides)

  try {
    assertNoSymlinks(root)
  } catch (error) {
    fail(context, errorMessage(error))
  }

  try {
    const size = packDirectorySize(root)
    const maxBytes = options.maxBytes ?? MAX_PACK_BYTES
    if (size > maxBytes) fail(context, `包大小超限：${size} 字节（上限 ${maxBytes}）`)
  } catch (error) {
    fail(context, `扫描包大小失败：${errorMessage(error)}`)
  }

  if (errors.length) return { ok: false, errors, warnings }
  if (kind !== 'base' && kind !== 'capability') return { ok: false, errors, warnings }

  let packHash = ''
  try {
    packHash = hashPackDirectory(root)
  } catch (error) {
    return { ok: false, errors: [`计算包 hash 失败：${errorMessage(error)}`], warnings }
  }

  const manifest: CapabilityManifest = {
    ...raw,
    schemaVersion: 1,
    kind,
    id,
    name,
    version,
    summary,
    ...(runtime ? { runtime } : {}),
    ...(requires ? { requires } : {}),
    provides: provides ?? {}
  }
  return { ok: true, errors, warnings, manifest, packHash }
}

/** 扫描一个根目录下的所有包（只读；根不存在返回空） */
export function listPackDirs(root: string): string[] {
  if (!isDirectory(root)) return []
  return fs
    .readdirSync(root, { withFileTypes: true })
    .filter(entry => entry.isDirectory() && !entry.name.startsWith('.'))
    .map(entry => path.join(root, entry.name))
    .sort()
}

