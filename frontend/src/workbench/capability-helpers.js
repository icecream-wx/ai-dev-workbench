/**
 * 技术基座 / 能力包纯函数（C3a）
 *
 * 只处理 `GET /api/bases`、`GET /api/capabilities` 返回的数据与新建应用表单，
 * 不依赖 Vue / DOM，便于 node --test。
 */

/** 配置分组顺序与中文标题（与 base `pack.json` 的 configSchema.group 对应） */
export const CONFIG_GROUP_ORDER = ['platform', 'dev', 'backend', 'mail']

export const CONFIG_GROUP_LABELS = {
  platform: '平台接入',
  dev: '开发服务',
  backend: '后端与数据库',
  mail: '邮件'
}

const CONFIG_GROUP_FALLBACK = 'other'

export function configGroupLabel(group) {
  return CONFIG_GROUP_LABELS[group] || '其他配置'
}

/**
 * 默认选中的能力：只保留 API 声明的默认能力中实际存在的包（保持 defaults 顺序）。
 * 兼容性由 `capabilityCompatibleWithBase` 另行过滤（切换基座时使用）。
 *
 * @param {Array<{id: string}>} capabilities
 * @param {string[]} defaults
 * @returns {string[]}
 */
export function defaultSelectedCapabilities(capabilities = [], defaults = []) {
  const available = new Set(
    (Array.isArray(capabilities) ? capabilities : [])
      .map((capability) => String(capability?.id ?? '').trim())
      .filter(Boolean)
  )
  const seen = new Set()
  const out = []
  for (const raw of Array.isArray(defaults) ? defaults : []) {
    const id = String(raw ?? '').trim()
    if (!id || !available.has(id) || seen.has(id)) continue
    seen.add(id)
    out.push(id)
  }
  return out
}

function requiresOf(capability) {
  const requires = capability?.requires && typeof capability.requires === 'object' ? capability.requires : {}
  return {
    base: Array.isArray(requires.base) ? requires.base.filter(Boolean) : [],
    runtime: Array.isArray(requires.runtime) ? requires.runtime.filter(Boolean) : []
  }
}

/**
 * 能力与所选基座是否兼容。
 *
 * base 未知（加载失败/未选择）时返回 true：UI 无法证明不兼容，交给后端严格校验，
 * 避免基础列表请求失败时把默认能力静默关掉。
 */
export function capabilityCompatibleWithBase(capability, base) {
  if (!capability) return false
  const { base: requiredBases, runtime: requiredRuntimes } = requiresOf(capability)
  if (!requiredBases.length && !requiredRuntimes.length) return true
  if (!base || !base.id) return true
  if (requiredBases.length && !requiredBases.includes(base.id)) return false
  if (requiredRuntimes.length && !requiredRuntimes.includes(base.runtime)) return false
  return true
}

/** 不兼容原因（兼容时返回空串；UI 提示用） */
export function capabilityIncompatibilityReason(capability, base) {
  if (!capability) return '能力包不存在'
  const { base: requiredBases, runtime: requiredRuntimes } = requiresOf(capability)
  if (!base || !base.id) return ''
  if (requiredBases.length && !requiredBases.includes(base.id)) {
    return `要求基座 ${requiredBases.join('、')}，与所选基座 ${base.id} 不兼容`
  }
  if (requiredRuntimes.length && !requiredRuntimes.includes(base.runtime)) {
    return `要求 runtime ${requiredRuntimes.join('、')}，与基座 ${base.id}（${base.runtime || '未知'}）不兼容`
  }
  return ''
}

/** requires 展示文案（无要求时返回「无额外要求」） */
export function capabilityRequirementLabel(capability) {
  const { base, runtime } = requiresOf(capability)
  const parts = []
  if (base.length) parts.push(`基座 ${base.join('/')}`)
  if (runtime.length) parts.push(`runtime ${runtime.join('/')}`)
  return parts.length ? parts.join(' · ') : '无额外要求'
}

function schemaItems(schema) {
  return (Array.isArray(schema) ? schema : [])
    .filter((item) => item && typeof item === 'object')
    .filter((item) => typeof item.key === 'string' && item.key.trim())
    .map((item) => ({ ...item, key: item.key.trim() }))
}

/**
 * configSchema 按 group 分组（固定顺序：平台接入 → 开发服务 → 后端与数据库 → 邮件；
 * 未知分组追加在末尾）。空 schema 返回空数组。
 *
 * @param {Array<object>} schema
 * @returns {Array<{group: string, label: string, items: Array<object>}>}
 */
export function groupConfigSchema(schema = []) {
  const groups = []
  const index = new Map()
  for (const item of schemaItems(schema)) {
    const group = typeof item.group === 'string' && item.group.trim() ? item.group.trim() : CONFIG_GROUP_FALLBACK
    let entry = index.get(group)
    if (!entry) {
      entry = { group, label: configGroupLabel(group), items: [] }
      index.set(group, entry)
      groups.push(entry)
    }
    entry.items.push(item)
  }
  const order = (group) => {
    const position = CONFIG_GROUP_ORDER.indexOf(group)
    return position >= 0 ? position : CONFIG_GROUP_ORDER.length
  }
  return groups.sort((left, right) => order(left.group) - order(right.group))
}

/**
 * 构造创建应用的 `config`：只保留 configSchema 中「有值」的字段，值统一为字符串。
 * - secret 字段照常写入（后端只落应用目录，不写 DB）；
 * - `type=number` 的数字值转字符串；
 * - 未提供的字段不出现（后端按默认值 / `CHANGE_ME` 补）。
 *
 * @param {Array<object>} schema
 * @param {Record<string, unknown>} values
 * @returns {Record<string, string>}
 */
export function configPayloadForCreate(schema = [], values = {}) {
  const source = values && typeof values === 'object' ? values : {}
  const payload = {}
  for (const item of schemaItems(schema)) {
    const raw = source[item.key]
    if (raw === undefined || raw === null) continue
    const text = typeof raw === 'number' ? String(raw) : String(raw).trim()
    if (!text) continue
    payload[item.key] = text
  }
  return payload
}

/** 基座 + 能力 + 代码目录摘要（新建应用 UI） */
export function createCapabilitySummary({ base = null, capabilities = [], codeRoot = 'code/' } = {}) {
  const baseLabel = base ? `${base.name || base.id || '基座'} v${base.version || '?'}` : '默认基座'
  const names = (Array.isArray(capabilities) ? capabilities : [])
    .map((capability) => {
      if (typeof capability === 'string') return capability
      const name = capability?.name || capability?.id
      return name ? String(name) : ''
    })
    .filter(Boolean)
  const capabilityLabel = names.length ? names.join('、') : '工作台原生（未启用能力）'
  return `${baseLabel} · 能力：${capabilityLabel} · 代码 ${codeRoot}`
}

/** 能力引用列表（字符串或 `{id}`）→ 去重 id 数组 */
function capabilityIdList(capabilities) {
  const seen = new Set()
  const out = []
  for (const item of Array.isArray(capabilities) ? capabilities : []) {
    const id = typeof item === 'string' ? item.trim() : String(item?.id ?? '').trim()
    if (!id || seen.has(id)) continue
    seen.add(id)
    out.push(id)
  }
  return out
}

/**
 * 应用外壳能力 chip 文案：单能力显示 id，多个显示「能力 N」，无能力「工作台原生」。
 *
 * @param {Array<string|{id: string}>} capabilities
 * @returns {string}
 */
export function appCapabilityChipLabel(capabilities = []) {
  const ids = capabilityIdList(capabilities)
  if (!ids.length) return '工作台原生'
  if (ids.length === 1) return ids[0]
  return `能力 ${ids.length}`
}

/** 应用外壳能力 chip tooltip：列全已启用能力 id */
export function appCapabilityTitle(capabilities = []) {
  const ids = capabilityIdList(capabilities)
  return ids.length ? `已启用能力：${ids.join('、')}` : '未启用额外能力（工作台原生）'
}

/**
 * 应用能力变化（按 id 比较，保序）。
 *
 * @param {Array<string|{id: string}>} current
 * @param {Array<string|{id: string}>} next
 * @returns {{added: string[], removed: string[]}}
 */
export function capabilityDiff(current = [], next = []) {
  const before = capabilityIdList(current)
  const after = capabilityIdList(next)
  const beforeSet = new Set(before)
  const afterSet = new Set(after)
  return {
    added: after.filter((id) => !beforeSet.has(id)),
    removed: before.filter((id) => !afterSet.has(id))
  }
}

/**
 * 能力变化提示（保存前/保存后展示）：只有移除需要提示 agent 清理代码引用。
 *
 * @param {{added?: string[], removed?: string[]}} diff
 * @returns {string[]}
 */
export function capabilityChangeWarnings(diff = {}) {
  const warnings = []
  const added = capabilityIdList(diff?.added)
  const removed = capabilityIdList(diff?.removed)
  if (added.length) warnings.push(`新增能力：${added.join('、')}（新会话生效）`)
  if (removed.length) {
    warnings.push(`移除能力：${removed.join('、')}；代码中的能力引用需 agent 清理（工作台不改业务代码）`)
  }
  return warnings
}

/**
 * 能力受管资产摘要文案（详情展示）：`6 skills · 插件 2 · 检查 3`。
 *
 * @param {object} providesSummary 后端 `providesSummary`
 * @returns {string}
 */
export function capabilityProvidesLabel(providesSummary) {
  const summary = providesSummary && typeof providesSummary === 'object' ? providesSummary : {}
  const count = (key) => {
    const value = Number(summary[key])
    return Number.isFinite(value) && value > 0 ? value : 0
  }
  const parts = []
  const skills = count('skills')
  if (skills) parts.push(`${skills} skills`)
  const plugins = count('plugins')
  if (plugins) parts.push(`插件 ${plugins}`)
  const pluginConfig = count('pluginConfig')
  if (pluginConfig) parts.push(`插件配置 ${pluginConfig}`)
  const scripts = count('scripts')
  if (scripts) parts.push(`脚本 ${scripts}`)
  const docs = count('docs')
  if (docs) parts.push(`文档 ${docs}`)
  const tests = count('tests')
  if (tests) parts.push(`测试 ${tests}`)
  const e2e = count('e2e')
  if (e2e) parts.push(`e2e ${e2e}`)
  const capabilityDocs = count('capabilityDocs')
  if (capabilityDocs) parts.push(`能力文档 ${capabilityDocs}`)
  const checks = Array.isArray(summary.checks) ? summary.checks.length : 0
  if (checks) parts.push(`检查 ${checks}`)
  return parts.length ? parts.join(' · ') : '无受管资产'
}
