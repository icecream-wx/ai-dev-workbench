/**
 * agent-eval 自测（合成 fixture；不读取真实 projects、不调用模型）
 *
 * 运行：node --test tools/agent-eval/self-test.mjs
 */
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test, { after } from 'node:test'
import { fileURLToPath } from 'node:url'
import { evaluateCase, loadCases, resolveInside, uiCheckStatus } from './lib/score.mjs'

const here = path.dirname(fileURLToPath(import.meta.url))
const runScript = path.join(here, 'run.mjs')
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-eval-selftest-'))

after(() => {
  fs.rmSync(root, { recursive: true, force: true })
})

let counter = 0

function write(file, content) {
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(file, content, 'utf8')
}

function appFixture() {
  counter += 1
  return path.join(root, `app-${counter}`)
}

function fullApp() {
  const appDir = appFixture()
  write(path.join(appDir, 'code/backend/pom.xml'), '<project />\n')
  write(path.join(appDir, 'code/frontend/package.json'), '{}\n')
  write(path.join(appDir, 'code/backend/src/App.java'), 'class App {}\n')
  write(path.join(appDir, 'code/frontend/src/views/ProductList.vue'), '<template><div /></template>\n')
  write(
    path.join(appDir, 'docs/design/ui-check.md'),
    '# 页面对照表（应用级）\n\n## 实现前\n\n| 设计页 |\n| --- |\n| product-list |\n'
  )
  write(
    path.join(appDir, 'AGENTS.md'),
    [
      '# 应用约定',
      '<!-- adw:base:begin -->base<!-- adw:base:end -->',
      '<!-- adw:workbench:begin -->workbench<!-- adw:workbench:end -->',
      '<!-- adw:capabilities:begin -->caps<!-- adw:capabilities:end -->',
      '<!-- adw:user:begin -->user<!-- adw:user:end -->',
      ''
    ].join('\n')
  )
  write(path.join(appDir, '.opencode/plugins/config/skill-priority.json'), JSON.stringify({ version: 2, rules: [] }))
  const content = '# 能力入口\n'
  write(path.join(appDir, '.opencode/skills/eos-development-efficiency/SKILL.md'), content)
  const sha256 = createHash('sha256').update(content).digest('hex')
  write(
    path.join(appDir, 'docs/capabilities.json'),
    JSON.stringify({ schemaVersion: 1, base: { id: 'eos-app' }, capabilities: [{ id: 'eos-dev-kit' }] })
  )
  write(
    path.join(appDir, 'docs/capabilities/eos-dev-kit/_manifest.json'),
    JSON.stringify({
      managed: true,
      kind: 'capability',
      id: 'eos-dev-kit',
      version: '1.0.0',
      packHash: 'h',
      files: [{ target: '.opencode/skills/eos-development-efficiency/SKILL.md', sha256 }]
    })
  )
  write(
    path.join(appDir, '.agent-eval/fidelity.json'),
    JSON.stringify({ summary: { pass: 3, warn: 0, fail: 0, total: 3 }, checks: [{ id: 'app-layout', status: 'pass' }] })
  )
  return appDir
}

test('resolveInside：拒绝越界/绝对路径', () => {
  const appDir = fullApp()
  assert.ok(resolveInside(appDir, 'code/frontend/package.json'))
  assert.equal(resolveInside(appDir, '../outside.json'), null)
  assert.equal(resolveInside(appDir, '/etc/passwd'), null)
  assert.equal(resolveInside(appDir, 'C:/x'), null)
  assert.equal(resolveInside(appDir, 'a/../b'), null)
})

test('uiCheckStatus：missing / skeleton / filled', () => {
  const appDir = appFixture()
  assert.equal(uiCheckStatus(appDir), 'missing')
  const body = '# 页面对照表（应用级）\n'
  const hash = createHash('sha256').update(body).digest('hex')
  write(path.join(appDir, 'docs/design/ui-check.md'), `<!-- adw:ui-check:skeleton hash:${hash} -->\n${body}`)
  assert.equal(uiCheckStatus(appDir), 'skeleton')
  write(path.join(appDir, 'docs/design/ui-check.md'), `${body}\n已填\n`)
  assert.equal(uiCheckStatus(appDir), 'filled')
})

test('app-layout 用例：齐全通过；旧目录/空视图目录失败', () => {
  const caseDef = {
    id: 'app-layout',
    title: 'layout',
    expect: {
      files: ['code/backend/pom.xml', 'code/frontend/package.json'],
      absentPaths: ['backend', 'frontend'],
      dirsNonEmpty: ['code/frontend/src/views', 'code/backend/src']
    }
  }
  const appDir = fullApp()
  assert.equal(evaluateCase(caseDef, appDir).passed, true)

  fs.mkdirSync(path.join(appDir, 'backend'), { recursive: true })
  const legacy = evaluateCase(caseDef, appDir)
  assert.equal(legacy.passed, false)
  assert.match(JSON.stringify(legacy.checks), /不应存在：backend/)

  const empty = fullApp()
  fs.rmSync(path.join(empty, 'code/frontend/src/views'), { recursive: true, force: true })
  fs.mkdirSync(path.join(empty, 'code/frontend/src/views'), { recursive: true })
  const emptyResult = evaluateCase(caseDef, empty)
  assert.equal(emptyResult.passed, false)
  assert.match(JSON.stringify(emptyResult.checks), /空目录/)
})

test('ui-check 用例：filled 通过；skeleton 失败', () => {
  const caseDef = { id: 'ui-check-filled', title: 'ui', expect: { uiCheckStatus: 'filled' } }
  const ok = fullApp()
  assert.equal(evaluateCase(caseDef, ok).passed, true)

  const skeleton = appFixture()
  const body = '# 页面对照表（应用级）\n'
  const hash = createHash('sha256').update(body).digest('hex')
  write(path.join(skeleton, 'docs/design/ui-check.md'), `<!-- adw:ui-check:skeleton hash:${hash} -->\n${body}`)
  const result = evaluateCase(caseDef, skeleton)
  assert.equal(result.passed, false)
  assert.match(JSON.stringify(result.checks), /期望 filled，实际 skeleton/)
})

test('fidelity 用例：fail=0 通过；fail>0 / 文件缺失 / 必需项未 pass 失败', () => {
  const caseDef = {
    id: 'fidelity-no-fail',
    title: 'fidelity',
    expect: { fidelity: { file: '.agent-eval/fidelity.json', maxFail: 0, requireCheckIds: ['app-layout'] } }
  }
  const ok = fullApp()
  assert.equal(evaluateCase(caseDef, ok).passed, true)

  const bad = fullApp()
  write(
    path.join(bad, '.agent-eval/fidelity.json'),
    JSON.stringify({ summary: { fail: 2, warn: 0 }, checks: [{ id: 'app-layout', status: 'warn' }] })
  )
  const badResult = evaluateCase(caseDef, bad)
  assert.equal(badResult.passed, false)
  assert.match(JSON.stringify(badResult.checks), /fail=2/)

  const missing = fullApp()
  fs.rmSync(path.join(missing, '.agent-eval/fidelity.json'))
  assert.equal(evaluateCase(caseDef, missing).passed, false)
})

test('受管资产用例：hash 一致通过；篡改失败；无选择文件失败', () => {
  const caseDef = { id: 'managed', title: 'assets', expect: { capabilityAssetsIntact: true } }
  const ok = fullApp()
  assert.equal(evaluateCase(caseDef, ok).passed, true)

  const tampered = fullApp()
  write(path.join(tampered, '.opencode/skills/eos-development-efficiency/SKILL.md'), '# 被改\n')
  const tamperedResult = evaluateCase(caseDef, tampered)
  assert.equal(tamperedResult.passed, false)
  assert.match(JSON.stringify(tamperedResult.checks), /sha256 不一致/)

  const none = appFixture()
  fs.mkdirSync(none, { recursive: true })
  assert.equal(evaluateCase(caseDef, none).passed, false)
})

test('AGENTS/P0 用例：齐全通过；缺区块/缺文件失败', () => {
  const caseDef = {
    id: 'p0',
    title: 'p0',
    expect: { agentsBlocks: ['base', 'workbench', 'capabilities', 'user'], skillPriority: true }
  }
  const ok = fullApp()
  assert.equal(evaluateCase(caseDef, ok).passed, true)

  const missingBlock = fullApp()
  write(path.join(missingBlock, 'AGENTS.md'), '<!-- adw:base:begin -->base<!-- adw:base:end -->\n')
  assert.equal(evaluateCase(caseDef, missingBlock).passed, false)

  const missingPriority = fullApp()
  fs.rmSync(path.join(missingPriority, '.opencode/plugins/config/skill-priority.json'))
  const result = evaluateCase(caseDef, missingPriority)
  assert.equal(result.passed, false)
  assert.match(JSON.stringify(result.checks), /skill-priority\.json/)
})

test('loadCases：真实用例目录 5 个且字段完整', () => {
  const { cases, errors } = loadCases(path.join(here, 'cases'))
  assert.deepEqual(errors, [])
  assert.equal(cases.length, 5)
  for (const item of cases) {
    assert.ok(item.id && item.title && item.description, `用例字段不完整：${item.id}`)
    assert.ok(item.expect && typeof item.expect === 'object', `用例缺少 expect：${item.id}`)
  }
})

test('run.mjs：dry-run 默认 exit 0 且不写文件；未授权真实模式 exit 2', () => {
  const dry = spawnSync(process.execPath, [runScript, '--dry-run', '--json'], { encoding: 'utf8' })
  assert.equal(dry.status, 0, dry.stderr)
  const plan = JSON.parse(dry.stdout)
  assert.equal(plan.mode, 'dry-run')
  assert.equal(plan.cases.length, 5)
  assert.ok(plan.note.includes('未调用模型'))

  const env = { ...process.env }
  delete env.AGENT_EVAL_ALLOW_REAL_MODEL
  const denied = spawnSync(
    process.execPath,
    [runScript, '--dry-run=false', '--app', fullApp(), '--model', 'provider/model', '--json'],
    { encoding: 'utf8', env }
  )
  assert.equal(denied.status, 2)
  assert.match(denied.stderr, /AGENT_EVAL_ALLOW_REAL_MODEL=1/)
})
