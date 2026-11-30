/**
 * 能力包（C3b）：本机目录安装 / 删除
 *
 * - 安装只支持**本机绝对目录**（不做 zip/网络市场）；包内脚本永不执行、不联网；
 * - 先完整校验（manifest + 整树路径/扩展名/符号链接/大小），再复制到
 *   `<dataDir>/capabilities/<id>`（临时目录 + rename；失败清理临时目录）；
 * - id 不得与内置能力冲突；本机同名已存在 → 409；
 * - 删除只处理本机目录；内置 403、不存在 404、被应用引用 409（附应用列表）。
 *
 * 目录安全/大小校验复用 `manifest.ts`（与 `validate:capabilities` 同源），
 * 额外对整树文件做禁止段/扩展名检查（设计 §6.2：安装不得携带凭据/构建产物）。
 */
import fs from 'node:fs'
import path from 'node:path'
import { randomBytes } from 'node:crypto'
import {
  defaultCapabilityRoots,
  forbiddenSegment,
  isAllowedExtension,
  isDirectory,
  walkRelativeFiles,
  type CapabilityRoots
} from './paths'
import { readCapabilityManifest } from './manifest'
import { getCapabilityPack, referencedAppDetails, type CapabilityPackInfo } from './registry'
import { CapabilityError, type CapabilityManifest } from './types'

export interface ValidateCapabilityDirResult {
  ok: boolean
  errors: string[]
  warnings: string[]
  manifest?: CapabilityManifest
  packHash?: string
}

/** 整树检查：禁止路径段/扩展名（帮助安装时不把凭据/构建产物带进 dataDir） */
function validateTree(root: string): string[] {
  const errors: string[] = []
  let files: string[]
  try {
    files = walkRelativeFiles(root)
  } catch (error) {
    return [error instanceof Error ? error.message : String(error)]
  }
  for (const relative of files) {
    const forbidden = forbiddenSegment(relative)
    if (forbidden) {
      errors.push(`能力包出现禁止路径段：${forbidden}（${relative}）`)
      continue
    }
    if (!isAllowedExtension(relative)) {
      errors.push(`能力包文件扩展名不允许：${relative}`)
    }
  }
  return errors
}

/** 校验一个「能力包目录」：manifest 0 error + 整树安全；不写盘、不执行包内脚本 */
export function validateCapabilityDir(dir: string): ValidateCapabilityDirResult {
  if (typeof dir !== 'string' || !dir.trim()) {
    return { ok: false, errors: ['能力包目录不能为空'], warnings: [] }
  }
  const root = path.resolve(dir)
  if (!isDirectory(root)) {
    return { ok: false, errors: [`能力包目录不存在：${root}`], warnings: [] }
  }
  const result = readCapabilityManifest(root, { requireKind: 'capability' })
  const errors = [...result.errors, ...validateTree(root)]
  if (!result.ok || !result.manifest || errors.length) {
    return { ok: false, errors, warnings: result.warnings }
  }
  return {
    ok: true,
    errors: [],
    warnings: result.warnings,
    manifest: result.manifest,
    packHash: result.packHash
  }
}

function tempDirName(id: string): string {
  return `.install-${id}-${process.pid}-${randomBytes(4).toString('hex')}`
}

/**
 * 从本机目录安装能力包（原子）。
 * 返回安装后的注册表信息（本机来源）；失败抛 CapabilityError（id 冲突/已存在 409）。
 */
export function installCapabilityFromDir(
  sourceDir: string,
  roots: CapabilityRoots = defaultCapabilityRoots()
): CapabilityPackInfo {
  const validation = validateCapabilityDir(sourceDir)
  if (!validation.ok || !validation.manifest) {
    throw new CapabilityError(`能力包校验失败：${validation.errors.join('；')}`)
  }
  const id = validation.manifest.id
  const existing = getCapabilityPack(id, roots)
  if (existing) {
    const message =
      existing.source === 'builtin' ? `能力包 id 与内置能力冲突：${id}` : `本机能力包已存在：${id}`
    throw new CapabilityError(message, 409)
  }

  const source = path.resolve(sourceDir)
  const target = path.join(roots.localCapabilities, id)
  if (fs.existsSync(target)) {
    throw new CapabilityError(`本机能力包已存在：${id}`, 409)
  }
  const temp = path.join(roots.localCapabilities, tempDirName(id))
  try {
    fs.mkdirSync(roots.localCapabilities, { recursive: true })
    fs.mkdirSync(temp, { recursive: true })
    // walkRelativeFiles 已拒绝符号链接；逐文件复制（不复制链接/目录元数据）
    for (const relative of walkRelativeFiles(source)) {
      const from = path.join(source, relative)
      const to = path.join(temp, relative)
      fs.mkdirSync(path.dirname(to), { recursive: true })
      fs.copyFileSync(from, to)
    }
    fs.renameSync(temp, target)
  } catch (error) {
    fs.rmSync(temp, { recursive: true, force: true })
    throw error
  }

  let installed: CapabilityPackInfo | null = null
  try {
    installed = getCapabilityPack(id, roots)
  } catch {
    installed = null
  }
  if (!installed || installed.source !== 'local') {
    fs.rmSync(target, { recursive: true, force: true })
    throw new CapabilityError(`能力包安装后校验失败：${id}`, 500)
  }
  return installed
}

export interface RemoveLocalCapabilityResult {
  ok: true
}

/** 删除本机能力包：内置 403、不存在 404、被应用引用 409（附应用列表） */
export function removeLocalCapability(
  idInput: string,
  roots: CapabilityRoots = defaultCapabilityRoots()
): RemoveLocalCapabilityResult {
  const id = typeof idInput === 'string' ? idInput.trim() : ''
  if (!id) throw new CapabilityError('能力包不存在：', 404)
  const pack = getCapabilityPack(id, roots)
  if (!pack) throw new CapabilityError(`能力包不存在：${id}`, 404)
  if (pack.source === 'builtin') throw new CapabilityError(`内置能力不可删除：${id}`, 403)

  const apps = referencedAppDetails(id)
  if (apps.length) {
    throw new CapabilityError(`能力包仍被 ${apps.length} 个应用引用：${id}`, 409, {
      code: 'capability-referenced',
      apps
    })
  }

  fs.rmSync(path.join(roots.localCapabilities, pack.manifest.id), { recursive: true, force: true })
  return { ok: true }
}
