/**
 * 能力包（C1b）：注册表路径与安全约束
 *
 * 内置根：`<repo>/templates/capabilities`、`<repo>/templates/bases`（可不存在 = 空）
 * 本机根：`<dataDir>/capabilities`、`<dataDir>/bases`
 *
 * 约束：
 * - id 只允许 `^[a-z0-9][a-z0-9._-]{0,63}$`；
 * - 包内路径必须相对，禁止绝对路径/盘符/`..`/空段；
 * - 禁止符号链接、`node_modules`/`target`/`dist`/`.git`/`.env*`/`.auth*`；
 * - 扩展名 allowlist；单包大小上限。
 *
 * 所有函数都接受可注入 roots，测试不读写真实 `data/` / `templates/`。
 */
import fs from 'node:fs'
import path from 'node:path'
import { config } from '../config'
import { CapabilityError } from './types'

export const CAPABILITY_ID_PATTERN = /^[a-z0-9][a-z0-9._-]{0,63}$/

/** 单包大小上限（30MB） */
export const MAX_PACK_BYTES = 30 * 1024 * 1024

export const ALLOWED_EXTENSIONS = [
  '.md',
  '.json',
  '.js',
  '.cjs',
  '.mjs',
  '.vue',
  '.ts',
  '.css',
  '.scss',
  '.svg',
  '.png',
  '.jpg',
  '.jpeg',
  '.properties',
  '.xml',
  '.tpl',
  '.yaml',
  '.yml',
  '.html',
  '.sql',
  '.java',
  '.mf',
  '.prefs'
] as const

/** 无扩展名/点文件白名单（Eclipse 工程元数据与常见仓库配置） */
export const ALLOWED_BASENAMES = [
  '.gitignore',
  '.editorconfig',
  '.npmrc',
  '.classpath',
  '.project',
  '.library',
  '.eos'
] as const

const FORBIDDEN_SEGMENTS = ['node_modules', 'target', 'dist', '.git', '.env', '.auth'] as const
const GLOB_CHARS = ['*', '?', '[', ']', '{', '}']

export interface CapabilityRoots {
  builtinCapabilities: string
  builtinBases: string
  localCapabilities: string
  localBases: string
}

/** 默认 roots：内置位于仓库 `templates/`，本机位于工作台 dataDir 下 */
export function defaultCapabilityRoots(): CapabilityRoots {
  // __dirname = <repo>/backend/src/capabilities
  const repoRoot = path.resolve(__dirname, '../../..')
  return {
    builtinCapabilities: path.join(repoRoot, 'templates', 'capabilities'),
    builtinBases: path.join(repoRoot, 'templates', 'bases'),
    localCapabilities: path.join(config.dataDir, 'capabilities'),
    localBases: path.join(config.dataDir, 'bases')
  }
}

export function assertCapabilityId(value: unknown, label = '能力包 id'): string {
  const id = typeof value === 'string' ? value.trim() : ''
  if (!id || !CAPABILITY_ID_PATTERN.test(id)) {
    throw new CapabilityError(`${label} 不合法（^[a-z0-9][a-z0-9._-]{0,63}$）：${String(value)}`)
  }
  return id
}

/** 统一正斜杠、去掉末尾 `/`（仅路径分隔标准化，不做其它清洗） */
export function normalizeRelativePath(value: string): string {
  return String(value ?? '')
    .trim()
    .replace(/\\/g, '/')
    .replace(/\/+$/, '')
}

export function hasGlob(value: string): boolean {
  return GLOB_CHARS.some(char => value.includes(char))
}

/** 是否包内安全相对路径（不做存在性检查） */
export function isSafeRelativePath(value: string): boolean {
  const normalized = normalizeRelativePath(value)
  if (!normalized) return false
  if (normalized.startsWith('/') || /^[a-zA-Z]:/.test(normalized)) return false
  if (normalized.includes('\0')) return false
  return normalized.split('/').every(segment => segment !== '' && segment !== '.' && segment !== '..')
}

export function assertSafeRelativePath(value: unknown, label = '路径'): string {
  const normalized = normalizeRelativePath(typeof value === 'string' ? value : '')
  if (!normalized || !isSafeRelativePath(normalized)) {
    throw new CapabilityError(`${label} 必须是包内相对路径（禁止绝对路径/盘符/..）：${String(value)}`)
  }
  return normalized
}

/** 返回命中的禁止段（含 `.env*` / `.auth*` 前缀），没有则 null */
export function forbiddenSegment(value: string): string | null {
  for (const segment of normalizeRelativePath(value).split('/')) {
    const lower = segment.toLowerCase()
    if ((FORBIDDEN_SEGMENTS as readonly string[]).includes(lower)) return segment
    if (lower.startsWith('.env') || lower.startsWith('.auth')) return segment
  }
  return null
}

export function isAllowedExtension(file: string): boolean {
  const normalized = String(file ?? '').replace(/\\/g, '/').toLowerCase()
  const basename = normalized.slice(normalized.lastIndexOf('/') + 1)
  if ((ALLOWED_BASENAMES as readonly string[]).includes(basename)) return true
  const extension = path.posix.extname(normalized)
  return (ALLOWED_EXTENSIONS as readonly string[]).includes(extension)
}

/**
 * 把安全相对路径解析到 root 内；越界/非法直接抛 400。
 * 只校验路径本身，不要求存在。
 */
export function resolveWithin(root: string, relative: unknown, label = '路径'): string {
  const normalized = assertSafeRelativePath(relative, label)
  const base = path.resolve(root)
  const full = path.resolve(base, normalized)
  const inside = path.relative(base, full)
  if (!inside || inside.startsWith('..') || path.isAbsolute(inside)) {
    throw new CapabilityError(`${label} 越出根目录：${normalized}`)
  }
  return full
}

/** 递归检查目录下是否有符号链接（含目录链接；junction 也算） */
export function assertNoSymlinks(root: string): void {
  const base = path.resolve(root)
  if (!fs.existsSync(base)) return
  const stack = [base]
  while (stack.length) {
    const dir = stack.pop() as string
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name)
      const stat = fs.lstatSync(full)
      if (stat.isSymbolicLink()) {
        throw new CapabilityError(`能力包不允许符号链接：${path.relative(base, full).replace(/\\/g, '/')}`)
      }
      if (stat.isDirectory()) stack.push(full)
    }
  }
}

/**
 * 列出 `root/relative` 下所有文件的相对路径（正斜杠，含 relative 前缀，已排序）。
 * `relative` 为空表示 root 自身。遇到符号链接直接抛错。
 */
export function walkRelativeFiles(root: string, relative = ''): string[] {
  const base = path.resolve(root)
  const start = relative ? resolveWithin(base, relative) : base
  if (!fs.existsSync(start)) return []
  if (!fs.statSync(start).isDirectory()) return [normalizeRelativePath(relative)]
  const out: string[] = []
  const prefix = normalizeRelativePath(relative)
  const visit = (absDir: string, relDir: string): void => {
    for (const entry of fs.readdirSync(absDir, { withFileTypes: true })) {
      const abs = path.join(absDir, entry.name)
      const rel = relDir ? `${relDir}/${entry.name}` : entry.name
      const stat = fs.lstatSync(abs)
      if (stat.isSymbolicLink()) throw new CapabilityError(`能力包不允许符号链接：${rel}`)
      if (stat.isDirectory()) visit(abs, rel)
      else if (stat.isFile()) out.push(rel)
    }
  }
  visit(start, prefix)
  return out.sort()
}

/** 包目录总大小（字节）；走 walkRelativeFiles 以拒绝符号链接 */
export function packDirectorySize(root: string): number {
  const base = path.resolve(root)
  let total = 0
  for (const rel of walkRelativeFiles(base)) {
    total += fs.statSync(path.join(base, rel)).size
  }
  return total
}

export function pathExists(file: string): boolean {
  return fs.existsSync(file)
}

export function isDirectory(dir: string): boolean {
  return fs.existsSync(dir) && fs.statSync(dir).isDirectory()
}

export function isFile(file: string): boolean {
  return fs.existsSync(file) && fs.statSync(file).isFile()
}
