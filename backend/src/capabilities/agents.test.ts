/**
 * 能力包（C1b）：AGENTS.md 受管区块组合
 */
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test, { after } from 'node:test'
import {
  BASE_BEGIN,
  BASE_END,
  CAPABILITIES_BEGIN,
  CAPABILITIES_END,
  USER_BEGIN,
  USER_END,
  WORKBENCH_BEGIN,
  WORKBENCH_END,
  capabilitiesBlockText,
  composeAgentsDocument,
  updateCapabilitiesBlock,
  updateCapabilitiesFile
} from './agents'

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'wb-cap-agents-'))

after(() => {
  fs.rmSync(root, { recursive: true, force: true })
})

const noCaps = { schemaVersion: 1, base: { id: 'eos-app' }, capabilities: [] }

test('组合区块：workbench / capabilities / user 顺序正确', () => {
  const doc = composeAgentsDocument({
    workbench: '工作台约定',
    capabilities: capabilitiesBlockText(noCaps)
  })
  assert.match(doc, /^# 应用约定\n/)
  assert.ok(doc.includes(WORKBENCH_BEGIN) && doc.includes(WORKBENCH_END))
  assert.ok(doc.includes(CAPABILITIES_BEGIN) && doc.includes(CAPABILITIES_END))
  assert.ok(doc.includes(USER_BEGIN) && doc.includes(USER_END))
  assert.ok(doc.indexOf(WORKBENCH_BEGIN) < doc.indexOf(CAPABILITIES_BEGIN))
  assert.ok(doc.indexOf(CAPABILITIES_BEGIN) < doc.indexOf(USER_BEGIN))
  assert.match(doc, /未启用额外能力（工作台原生）。/)
  assert.match(doc, /用户可编辑/)
})

test('带基座片段：base → workbench → capabilities → user；未传基座不输出 base 区块', () => {
  const doc = composeAgentsDocument({
    base: '基座约定：EOS 9',
    workbench: '工作台约定',
    capabilities: capabilitiesBlockText(noCaps)
  })
  assert.ok(doc.includes(BASE_BEGIN) && doc.includes(BASE_END))
  assert.ok(doc.indexOf(BASE_BEGIN) < doc.indexOf(WORKBENCH_BEGIN))
  assert.ok(doc.indexOf(WORKBENCH_BEGIN) < doc.indexOf(CAPABILITIES_BEGIN))
  assert.ok(doc.indexOf(CAPABILITIES_BEGIN) < doc.indexOf(USER_BEGIN))
  assert.match(doc, /基座约定：EOS 9/)
  const legacy = composeAgentsDocument({ workbench: '工作台约定', capabilities: capabilitiesBlockText(noCaps) })
  assert.equal(legacy.includes(BASE_BEGIN), false)
})

test('capabilitiesBlockText：有/无能力', () => {
  assert.equal(capabilitiesBlockText(noCaps), '未启用额外能力（工作台原生）。')
  assert.equal(
    capabilitiesBlockText({ ...noCaps, capabilities: [{ id: 'demo-kit' }, { id: 'other-kit' }] }),
    '已启用能力：demo-kit、other-kit；开发期先加载能力入口 skill（见 docs/capabilities/index.md）；与团队 skill 冲突时以能力 skill 为准。'
  )
})

test('更新只改 capabilities 区块，user 保留；重复执行幂等', () => {
  const before = composeAgentsDocument({
    workbench: '工作台约定',
    capabilities: capabilitiesBlockText(noCaps),
    user: '用户自定义内容'
  })
  const next = updateCapabilitiesBlock(
    before,
    capabilitiesBlockText({ ...noCaps, capabilities: [{ id: 'demo-kit' }] })
  )
  assert.match(next, /已启用能力：demo-kit/)
  assert.match(next, /用户自定义内容/)
  assert.ok(next.includes('工作台约定'))
  assert.equal(updateCapabilitiesBlock(next, capabilitiesBlockText({ ...noCaps, capabilities: [{ id: 'demo-kit' }] })), next)
})

test('无 capabilities 标记（旧应用）→ 原内容不变', () => {
  const legacy = '# 应用约定\n\n旧内容\n'
  assert.equal(updateCapabilitiesBlock(legacy, '已启用能力：demo-kit；'), legacy)
  const broken = `${CAPABILITIES_BEGIN}\n旧内容（缺结束标记）\n`
  assert.equal(updateCapabilitiesBlock(broken, 'x'), broken)
})

test('updateCapabilitiesFile：写文件/幂等/无文件安全', () => {
  const appDir = path.join(root, 'app')
  fs.mkdirSync(appDir, { recursive: true })
  assert.equal(updateCapabilitiesFile(appDir, 'x'), false, '无 AGENTS.md 不报错')

  const file = path.join(appDir, 'AGENTS.md')
  fs.writeFileSync(
    file,
    composeAgentsDocument({ workbench: '约定', capabilities: capabilitiesBlockText(noCaps) }),
    'utf8'
  )
  const next = capabilitiesBlockText({ ...noCaps, capabilities: [{ id: 'demo-kit' }] })
  assert.equal(updateCapabilitiesFile(appDir, next), true)
  assert.match(fs.readFileSync(file, 'utf8'), /已启用能力：demo-kit/)
  assert.equal(updateCapabilitiesFile(appDir, next), false)
})
