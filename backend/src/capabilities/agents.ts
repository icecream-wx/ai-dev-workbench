/**
 * 能力包：AGENTS.md 受管区块组合
 *
 * 新应用结构：
 *   `# 应用约定` + `<!-- adw:base:begin/end -->`（有基座片段时）
 *   + `<!-- adw:workbench:begin/end -->`
 *   + `<!-- adw:capabilities:begin/end -->`
 *   + `<!-- adw:user:begin/end -->`
 *
 * 规则：
 * - `updateCapabilitiesBlock` 只替换 capabilities 区块；
 * - 旧应用无标记 → 原内容原样返回（不迁移）；
 * - user 区块永不覆盖；
 * - 重复执行幂等（区块内容相同则不写文件）。
 */
import fs from 'node:fs'
import path from 'node:path'
import type { CapabilitySelection } from './types'

export const BASE_BEGIN = '<!-- adw:base:begin -->'
export const BASE_END = '<!-- adw:base:end -->'
export const WORKBENCH_BEGIN = '<!-- adw:workbench:begin -->'
export const WORKBENCH_END = '<!-- adw:workbench:end -->'
export const CAPABILITIES_BEGIN = '<!-- adw:capabilities:begin -->'
export const CAPABILITIES_END = '<!-- adw:capabilities:end -->'
export const USER_BEGIN = '<!-- adw:user:begin -->'
export const USER_END = '<!-- adw:user:end -->'

export const DEFAULT_USER_BLOCK = '（用户可编辑；工作台同步时保留本区块内容。）'

function blockText(inner: string): string {
  const trimmed = inner.trim()
  return trimmed ? `\n${trimmed}\n` : '\n'
}

export interface ComposeAgentsParts {
  /** 基座片段（`AGENTS.base.md` 内容）；空/未传时不输出 base 区块（兼容旧应用/测试） */
  base?: string
  workbench: string
  capabilities: string
  user?: string
}

/** 组合完整 AGENTS.md：base → workbench → capabilities → user */
export function composeAgentsDocument(parts: ComposeAgentsParts): string {
  const base = blockText(parts.base ?? '')
  const workbench = blockText(parts.workbench)
  const capabilities = blockText(parts.capabilities)
  const user = blockText(parts.user ?? DEFAULT_USER_BLOCK)
  const baseBlock = parts.base && parts.base.trim() ? `${BASE_BEGIN}${base}${BASE_END}\n\n` : ''
  return `# 应用约定\n${baseBlock}${WORKBENCH_BEGIN}${workbench}${WORKBENCH_END}\n\n${CAPABILITIES_BEGIN}${capabilities}${CAPABILITIES_END}\n\n${USER_BEGIN}${user}${USER_END}\n`
}

/** capabilities 区块内容：无能力 / 有能力的短摘要 */
export function capabilitiesBlockText(selection: Pick<CapabilitySelection, 'capabilities'>): string {
  const ids = selection.capabilities.map(item => item.id).filter(Boolean)
  if (!ids.length) return '未启用额外能力（工作台原生）。'
  return `已启用能力：${ids.join('、')}；开发期先加载能力入口 skill（见 docs/capabilities/index.md）；与团队 skill 冲突时以能力 skill 为准。`
}

/** 只替换 capabilities 区块；无标记/标记不完整 → 原内容不变 */
export function updateCapabilitiesBlock(content: string, block: string): string {
  const begin = content.indexOf(CAPABILITIES_BEGIN)
  if (begin < 0) return content
  const end = content.indexOf(CAPABILITIES_END, begin + CAPABILITIES_BEGIN.length)
  if (end < 0) return content
  const before = content.slice(0, begin + CAPABILITIES_BEGIN.length)
  const after = content.slice(end)
  return `${before}${blockText(block)}${after}`
}

/** AGENTS.md 是否含 capabilities 受管区块（旧应用无标记 → 不迁移、不报错） */
export function hasCapabilitiesBlock(appDir: string): boolean {
  try {
    return fs.readFileSync(path.join(appDir, 'AGENTS.md'), 'utf8').includes(CAPABILITIES_BEGIN)
  } catch {
    return false
  }
}

/** 更新应用 AGENTS.md 的 capabilities 区块（无标记返回 false，不迁移旧应用） */
export function updateCapabilitiesFile(appDir: string, block: string): boolean {
  const file = path.join(appDir, 'AGENTS.md')
  let content: string
  try {
    content = fs.readFileSync(file, 'utf8')
  } catch {
    return false
  }
  const next = updateCapabilitiesBlock(content, block)
  if (next === content) return false
  fs.writeFileSync(file, next, 'utf8')
  return true
}
