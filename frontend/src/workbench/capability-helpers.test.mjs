import test from 'node:test'
import assert from 'node:assert/strict'
import {
  CONFIG_GROUP_LABELS,
  appCapabilityChipLabel,
  appCapabilityTitle,
  capabilityChangeWarnings,
  capabilityCompatibleWithBase,
  capabilityDiff,
  capabilityIncompatibilityReason,
  capabilityProvidesLabel,
  capabilityRequirementLabel,
  configPayloadForCreate,
  configGroupLabel,
  createCapabilitySummary,
  defaultSelectedCapabilities,
  groupConfigSchema
} from './capability-helpers.js'

const EOS_BASE = { id: 'eos-app', name: 'EOS 9 应用基座', version: '2.0.0', runtime: 'eos-9' }
const SPRING_BASE = { id: 'spring-boot-app', name: 'Spring Boot 基座', version: '1.0.0', runtime: 'spring-boot-3' }

const KIT = {
  id: 'eos-dev-kit',
  name: 'EOS 开发能力套件',
  version: '1.0.0',
  requires: { base: ['eos-app'], runtime: ['eos-9'] }
}

test('defaultSelectedCapabilities：只保留实际存在的能力，保持 defaults 顺序并去重', () => {
  const capabilities = [{ id: 'a' }, { id: 'b' }, { id: 'c' }]
  assert.deepEqual(defaultSelectedCapabilities(capabilities, ['c', 'a']), ['c', 'a'])
  assert.deepEqual(defaultSelectedCapabilities(capabilities, ['missing', 'b', 'b']), ['b'])
  assert.deepEqual(defaultSelectedCapabilities(capabilities, []), [])
  assert.deepEqual(defaultSelectedCapabilities([], ['a']), [])
  assert.deepEqual(defaultSelectedCapabilities(undefined, undefined), [])
})

test('capabilityCompatibleWithBase：requires.base/runtime 匹配；未知基座不误伤', () => {
  assert.equal(capabilityCompatibleWithBase(KIT, EOS_BASE), true)
  assert.equal(capabilityCompatibleWithBase(KIT, SPRING_BASE), false)
  assert.equal(capabilityCompatibleWithBase(KIT, { id: 'eos-app', runtime: 'spring-boot-3' }), false)
  assert.equal(capabilityCompatibleWithBase({ id: 'plain' }, SPRING_BASE), true, '无 requires 的能力永远兼容')
  assert.equal(capabilityCompatibleWithBase(KIT, null), true, '基座未知时交给后端校验，不静默关闭默认能力')
  assert.equal(capabilityCompatibleWithBase(null, EOS_BASE), false)
})

test('capabilityIncompatibilityReason / capabilityRequirementLabel：可读提示', () => {
  assert.match(capabilityIncompatibilityReason(KIT, SPRING_BASE), /要求基座 eos-app/)
  assert.equal(capabilityIncompatibilityReason(KIT, EOS_BASE), '')
  assert.equal(capabilityIncompatibilityReason(KIT, null), '')
  assert.match(capabilityIncompatibilityReason({ requires: { runtime: ['eos-9'] } }, SPRING_BASE), /要求 runtime eos-9/)
  assert.equal(capabilityRequirementLabel(KIT), '基座 eos-app · runtime eos-9')
  assert.equal(capabilityRequirementLabel({ id: 'plain' }), '无额外要求')
})

test('groupConfigSchema：按固定顺序分组（平台/开发/后端/邮件），未知分组追加', () => {
  const groups = groupConfigSchema([
    { key: 'MAIL_PASSWORD', type: 'secret', group: 'mail' },
    { key: 'DB_PORT', type: 'string', group: 'backend' },
    { key: 'AFCENTER_GATEWAY', group: 'platform' },
    { key: 'X_CUSTOM', group: 'extra' },
    { key: 'WEBPACK_DEV_PORT', type: 'number', group: 'dev' },
    { key: 'NO_GROUP' },
    { key: '', group: 'mail' }
  ])
  assert.deepEqual(
    groups.map(group => group.group),
    ['platform', 'dev', 'backend', 'mail', 'extra', 'other']
  )
  assert.equal(groups[0].label, CONFIG_GROUP_LABELS.platform)
  assert.deepEqual(
    groups[0].items.map(item => item.key),
    ['AFCENTER_GATEWAY']
  )
  assert.equal(configGroupLabel('backend'), '后端与数据库')
  assert.equal(configGroupLabel('unknown'), '其他配置')
  assert.deepEqual(groupConfigSchema([]), [])
  assert.deepEqual(groupConfigSchema(undefined), [])
})

test('configPayloadForCreate：去空、数字转字符串、secret 保留、只取 schema 声明 key', () => {
  const schema = [
    { key: 'AFCENTER_GATEWAY', type: 'string' },
    { key: 'AFCENTER_CLIENT_PORT', type: 'number' },
    { key: 'DB_PASSWORD', type: 'secret' },
    { key: 'MAIL_HOST', type: 'string' }
  ]
  const payload = configPayloadForCreate(schema, {
    AFCENTER_GATEWAY: '  http://gw.test:28077  ',
    AFCENTER_CLIENT_PORT: 9000,
    DB_PASSWORD: 'S3CRET',
    MAIL_HOST: '   ',
    UNKNOWN_KEY: 'ignored'
  })
  assert.deepEqual(payload, {
    AFCENTER_GATEWAY: 'http://gw.test:28077',
    AFCENTER_CLIENT_PORT: '9000',
    DB_PASSWORD: 'S3CRET'
  })
  assert.deepEqual(configPayloadForCreate(schema, {}), {})
  assert.deepEqual(configPayloadForCreate([], { DB_PASSWORD: 'x' }), {})
  assert.deepEqual(configPayloadForCreate(schema, { AFCENTER_CLIENT_PORT: '' }), {})
})

test('createCapabilitySummary：基座 + 能力 + 代码目录摘要', () => {
  const summary = createCapabilitySummary({ base: EOS_BASE, capabilities: [KIT] })
  assert.match(summary, /EOS 9 应用基座 v2\.0\.0/)
  assert.match(summary, /能力：EOS 开发能力套件/)
  assert.match(summary, /代码 code\//)

  const none = createCapabilitySummary({ base: EOS_BASE, capabilities: [] })
  assert.match(none, /工作台原生（未启用能力）/)

  const fallback = createCapabilitySummary({ capabilities: ['eos-dev-kit'] })
  assert.match(fallback, /默认基座/)
  assert.match(fallback, /eos-dev-kit/)
})

test('appCapabilityChipLabel / appCapabilityTitle：单能力显示 id、多个「能力 N」、空为工作台原生', () => {
  assert.equal(appCapabilityChipLabel(['eos-dev-kit']), 'eos-dev-kit')
  assert.equal(appCapabilityChipLabel([{ id: 'eos-dev-kit' }]), 'eos-dev-kit')
  assert.equal(appCapabilityChipLabel(['a', 'b']), '能力 2')
  assert.equal(appCapabilityChipLabel(['a', 'a']), 'a', '重复 id 去重')
  assert.equal(appCapabilityChipLabel([]), '工作台原生')
  assert.equal(appCapabilityChipLabel(undefined), '工作台原生')
  assert.equal(appCapabilityTitle([{ id: 'a' }, 'b']), '已启用能力：a、b')
  assert.equal(appCapabilityTitle([]), '未启用额外能力（工作台原生）')
})

test('capabilityDiff / capabilityChangeWarnings：保序 diff + 移除提示 agent 清理', () => {
  assert.deepEqual(capabilityDiff(['a', 'b'], ['b', 'c']), { added: ['c'], removed: ['a'] })
  assert.deepEqual(capabilityDiff([{ id: 'kit' }], []), { added: [], removed: ['kit'] })
  assert.deepEqual(capabilityDiff([], ['kit']), { added: ['kit'], removed: [] })
  assert.deepEqual(capabilityDiff(undefined, undefined), { added: [], removed: [] })

  assert.deepEqual(capabilityChangeWarnings({ added: [], removed: [] }), [])
  const added = capabilityChangeWarnings({ added: ['kit'], removed: [] })
  assert.equal(added.length, 1)
  assert.match(added[0], /新增能力：kit/)
  const removed = capabilityChangeWarnings({ added: [], removed: ['kit'] })
  assert.equal(removed.length, 1)
  assert.match(removed[0], /移除能力：kit/)
  assert.match(removed[0], /agent 清理/)
  assert.match(removed[0], /不改业务代码/)
})

test('capabilityProvidesLabel：受管资产计数摘要；空摘要回退', () => {
  assert.equal(
    capabilityProvidesLabel({
      skills: 6,
      plugins: 2,
      pluginConfig: 1,
      scripts: 2,
      docs: 2,
      tests: 1,
      e2e: 0,
      capabilityDocs: 1,
      checks: ['a', 'b', 'c']
    }),
    '6 skills · 插件 2 · 插件配置 1 · 脚本 2 · 文档 2 · 测试 1 · 能力文档 1 · 检查 3'
  )
  assert.equal(capabilityProvidesLabel({ skills: 1 }), '1 skills')
  assert.equal(capabilityProvidesLabel({}), '无受管资产')
  assert.equal(capabilityProvidesLabel(undefined), '无受管资产')
  assert.equal(capabilityProvidesLabel({ skills: -1, checks: 'nope' }), '无受管资产')
})
