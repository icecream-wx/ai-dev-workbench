/**
 * agent-eval 评分核心（纯函数式静态检查；仅 Node 内置）
 *
 * 输入：用例定义（cases/*.json）+ 应用目录；输出：确定性结果。
 * 不读取真实 data/projects，不调用模型，不执行应用代码。
 */
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'

const UI_CHECK_FILE = 'docs/design/ui-check.md'
const SKELETON_MARKER = /^<!-- adw:ui-check:skeleton hash:([a-f0-9]{64}) -->\n/m
const AGENTS_MARKERS = {
  base: '<!-- adw:base:begin -->',
  workbench: '<!-- adw:workbench:begin -->',
  capabilities: '<!-- adw:capabilities:begin -->',
  user: '<!-- adw:user:begin -->'
}

function isRecord(value) {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value)
}

function text(value) {
  return typeof value === 'string' ? value.trim() : ''
}

function asArray(value) {
  return Array.isArray(value) ? value : []
}

/** 应用内安全相对路径；越界返回 null（评分直接判失败，不读外部路径） */
export function resolveInside(appDir, relative) {
  const normalized = String(relative ?? '').replace(/\\/g, '/').trim()
  if (!normalized || normalized.startsWith('/') || /^[a-zA-Z]:/.test(normalized)) return null
  if (normalized.split('/').some(segment => segment === '' || segment === '.' || segment === '..')) return null
  const base = path.resolve(appDir)
  const full = path.resolve(base, normalized)
  const inside = path.relative(base, full)
  if (!inside || inside.startsWith('..') || path.isAbsolute(inside)) return null
  return full
}

function readText(file) {
  try {
    return fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, '')
  } catch {
    return ''
  }
}

function readJson(file) {
  try {
    return JSON.parse(readText(file))
  } catch {
    return null
  }
}

function exists(target) {
  try {
    return fs.existsSync(target)
  } catch {
    return false
  }
}

function isDirectory(target) {
  try {
    return fs.statSync(target).isDirectory()
  } catch {
    return false
  }
}

function sha256File(file) {
  try {
    return createHash('sha256').update(fs.readFileSync(file)).digest('hex')
  } catch {
    return ''
  }
}

/** ui-check 状态：missing / skeleton / filled（与 fidelity/ui-check 同口径） */
export function uiCheckStatus(appDir) {
  const file = resolveInside(appDir, UI_CHECK_FILE)
  if (!file || !exists(file)) return 'missing'
  const content = readText(file)
  const marker = SKELETON_MARKER.exec(content)
  if (!marker) return 'filled'
  const expected = marker[1]
  const actual = createHash('sha256').update(content.replace(SKELETON_MARKER, '')).digest('hex')
  return actual === expected ? 'skeleton' : 'filled'
}

function checkFiles(appDir, files) {
  const missing = asArray(files).filter(relative => {
    const full = resolveInside(appDir, relative)
    return !full || !exists(full)
  })
  return { ok: missing.length === 0, detail: missing.length ? `缺少：${missing.join('、')}` : `文件齐全：${asArray(files).length} 个` }
}

function checkAbsent(appDir, paths) {
  const present = asArray(paths).filter(relative => {
    const full = resolveInside(appDir, relative)
    return full && exists(full)
  })
  return {
    ok: present.length === 0,
    detail: present.length ? `不应存在：${present.join('、')}` : `无禁止路径（${asArray(paths).length} 项）`
  }
}

function checkDirsNonEmpty(appDir, dirs) {
  const empty = []
  for (const relative of asArray(dirs)) {
    const full = resolveInside(appDir, relative)
    if (!full || !isDirectory(full)) {
      empty.push(`${relative}（不存在）`)
      continue
    }
    let count = 0
    try {
      const stack = [full]
      while (stack.length) {
        const current = stack.pop()
        for (const entry of fs.readdirSync(current, { withFileTypes: true })) {
          if (entry.isDirectory()) stack.push(path.join(current, entry.name))
          else if (entry.isFile()) count += 1
        }
      }
    } catch {
      count = 0
    }
    if (!count) empty.push(`${relative}（空目录）`)
  }
  return {
    ok: empty.length === 0,
    detail: empty.length ? `目录不满足：${empty.join('、')}` : `目录非空：${asArray(dirs).join('、')}`
  }
}

function checkFidelity(appDir, expect) {
  const file = resolveInside(appDir, text(expect.file))
  if (!file || !exists(file)) {
    return { ok: false, detail: `fidelity 文件不存在：${text(expect.file) || '(未指定)'}` }
  }
  const report = readJson(file)
  if (!isRecord(report) || !isRecord(report.summary)) {
    return { ok: false, detail: 'fidelity JSON 无法解析或缺少 summary' }
  }
  const fail = Number(report.summary.fail ?? 0)
  const warn = Number(report.summary.warn ?? 0)
  const maxFail = Number(expect.maxFail ?? 0)
  const maxWarn = expect.maxWarn === undefined ? null : Number(expect.maxWarn)
  const problems = []
  if (!Number.isFinite(fail) || fail > maxFail) problems.push(`fail=${fail} > ${maxFail}`)
  if (maxWarn !== null && (!Number.isFinite(warn) || warn > maxWarn)) problems.push(`warn=${warn} > ${maxWarn}`)
  const requireIds = asArray(expect.requireCheckIds).map(item => String(item))
  if (requireIds.length) {
    const statuses = new Map(
      asArray(report.checks)
        .filter(isRecord)
        .map(check => [String(check.id ?? ''), String(check.status ?? '')])
    )
    for (const id of requireIds) {
      if (statuses.get(id) !== 'pass') problems.push(`${id} 未 pass（${statuses.get(id) ?? '缺失'}）`)
    }
  }
  return {
    ok: problems.length === 0,
    detail: problems.length ? `fidelity：${problems.join('；')}` : `fidelity：fail=${fail} warn=${warn}`
  }
}

function checkCapabilityAssets(appDir) {
  const selectionFile = resolveInside(appDir, 'docs/capabilities.json')
  const selection = selectionFile ? readJson(selectionFile) : null
  if (!isRecord(selection)) return { ok: false, detail: '缺少 docs/capabilities.json' }
  const ids = asArray(selection.capabilities)
    .filter(isRecord)
    .map(item => text(item.id))
    .filter(Boolean)
  if (!ids.length) return { ok: false, detail: '未启用能力（无法校验受管资产）' }
  const problems = []
  for (const id of ids) {
    const manifestFile = resolveInside(appDir, `docs/capabilities/${id}/_manifest.json`)
    const manifest = manifestFile ? readJson(manifestFile) : null
    if (!isRecord(manifest) || !Array.isArray(manifest.files)) {
      problems.push(`${id}（清单缺失/损坏）`)
      continue
    }
    for (const raw of manifest.files) {
      if (!isRecord(raw)) {
        problems.push(`${id}（清单条目非法）`)
        continue
      }
      const target = text(raw.target)
      const full = target ? resolveInside(appDir, target) : null
      if (!full || !exists(full)) {
        problems.push(`${target || '(空路径)'}（文件缺失）`)
      } else if (sha256File(full) !== text(raw.sha256)) {
        problems.push(`${target}（sha256 不一致）`)
      }
    }
  }
  return {
    ok: problems.length === 0,
    detail: problems.length ? `受管资产：${problems.slice(0, 5).join('、')}` : `受管资产完整（${ids.join('、')}）`
  }
}

function checkAgentsBlocks(appDir, blocks) {
  const file = resolveInside(appDir, 'AGENTS.md')
  const content = file ? readText(file) : ''
  const missing = asArray(blocks)
    .map(String)
    .filter(block => !content.includes(AGENTS_MARKERS[block] ?? `<!-- adw:${block}:begin -->`))
  return {
    ok: missing.length === 0,
    detail: missing.length ? `AGENTS 缺少区块：${missing.join('、')}` : `AGENTS 区块齐全：${asArray(blocks).join('、')}`
  }
}

function checkSkillPriority(appDir) {
  const file = resolveInside(appDir, '.opencode/plugins/config/skill-priority.json')
  if (!file || !exists(file)) return { ok: false, detail: '缺少 skill-priority.json（P0 权威）' }
  const parsed = readJson(file)
  return {
    ok: isRecord(parsed) && Array.isArray(parsed.rules),
    detail: isRecord(parsed) && Array.isArray(parsed.rules) ? `P0 权威存在（${parsed.rules.length} 条规则）` : 'skill-priority.json 结构不合法'
  }
}

/** 评估单个用例（确定性；永远不抛错，异常记为失败项） */
export function evaluateCase(caseDef, appDir) {
  const id = text(caseDef?.id) || 'case'
  const title = text(caseDef?.title) || id
  const expect = isRecord(caseDef?.expect) ? caseDef.expect : {}
  const checks = []
  try {
    if (!appDir || !isDirectory(appDir)) {
      return { id, title, passed: false, checks: [{ label: '应用目录', ok: false, detail: `目录不存在：${appDir || '(未提供)'}` }] }
    }
    if (expect.files !== undefined) checks.push({ label: '必需文件', ...checkFiles(appDir, expect.files) })
    if (expect.absentPaths !== undefined) checks.push({ label: '禁止路径', ...checkAbsent(appDir, expect.absentPaths) })
    if (expect.dirsNonEmpty !== undefined) checks.push({ label: '非空目录', ...checkDirsNonEmpty(appDir, expect.dirsNonEmpty) })
    if (expect.uiCheckStatus !== undefined) {
      const actual = uiCheckStatus(appDir)
      checks.push({
        label: 'ui-check 状态',
        ok: actual === text(expect.uiCheckStatus),
        detail: `期望 ${text(expect.uiCheckStatus)}，实际 ${actual}`
      })
    }
    if (isRecord(expect.fidelity)) checks.push({ label: 'fidelity', ...checkFidelity(appDir, expect.fidelity) })
    if (expect.capabilityAssetsIntact === true) checks.push({ label: '能力受管资产', ...checkCapabilityAssets(appDir) })
    if (expect.agentsBlocks !== undefined) checks.push({ label: 'AGENTS 区块', ...checkAgentsBlocks(appDir, expect.agentsBlocks) })
    if (expect.skillPriority === true) checks.push({ label: 'P0 权威', ...checkSkillPriority(appDir) })
  } catch (error) {
    checks.push({ label: '评分异常', ok: false, detail: error instanceof Error ? error.message : String(error) })
  }
  if (!checks.length) checks.push({ label: '用例', ok: false, detail: 'expect 未包含可判定项' })
  return { id, title, passed: checks.every(check => check.ok), checks }
}

/** 读取用例目录（*.json，按文件名排序；损坏文件记为 error） */
export function loadCases(casesDir) {
  const cases = []
  const errors = []
  if (!isDirectory(casesDir)) return { cases, errors: [`用例目录不存在：${casesDir}`] }
  const files = fs
    .readdirSync(casesDir)
    .filter(name => name.toLowerCase().endsWith('.json'))
    .sort()
  for (const file of files) {
    const full = path.join(casesDir, file)
    const parsed = readJson(full)
    if (!isRecord(parsed) || !text(parsed.id)) {
      errors.push(`用例无法解析或缺少 id：${file}`)
      continue
    }
    cases.push(parsed)
  }
  return { cases, errors }
}
