<template>
  <Teleport to="body">
    <div v-if="modelValue" class="mask" @click.self="close">
      <form class="dialog" role="dialog" aria-modal="true" aria-label="新建应用" @submit.prevent="submit">
        <header class="head">
          <div>
            <h2>新建应用</h2>
          </div>
          <button type="button" class="icon-btn" aria-label="关闭" title="关闭" @click="close">×</button>
        </header>

        <div class="body">
          <section class="group" aria-labelledby="new-app-basic-heading">
            <div class="group-head">
              <h3 id="new-app-basic-heading">基本信息</h3>
            </div>
            <div class="row two">
              <label class="field">
                <span>应用 ID <b>*</b></span>
                <input
                  v-model.trim="form.id"
                  placeholder="小写字母、数字、短横线，如 leave-demo"
                  autocomplete="off"
                />
              </label>
              <label class="field">
                <span>名称 <b>*</b></span>
                <input v-model.trim="form.name" placeholder="请假管理" autocomplete="off" />
              </label>
            </div>
            <label class="field">
              <span>描述 <em class="optional">可选</em></span>
              <textarea
                v-model.trim="form.description"
                rows="2"
                placeholder="一句话说明这个应用做什么，例如：员工提交请假、主管审批、HR 统计"
              />
            </label>
          </section>

          <section class="group" aria-labelledby="new-app-template-heading">
            <div class="group-head">
              <h3 id="new-app-template-heading">模板</h3>
            </div>
            <div class="row two">
              <label class="field">
                <span>需求模板</span>
                <select v-model="form.requirementTemplateId" :disabled="templatesLoading">
                  <option value="">默认（工作台标准 PRD）</option>
                  <option v-for="template in requirementTemplates" :key="template.id" :value="template.id">
                    {{ template.name }} · {{ template.category }}
                  </option>
                </select>
              </label>
              <div class="field">
                <span>设计模板</span>
                <div class="design-picker">
                  <div class="design-current" data-testid="new-app-design-summary">
                    <strong>{{ designSummaryLabel }}</strong>
                    <span v-if="designPack?.origin?.kind === 'custom'" class="custom-template-tag">自定义模板</span>
                  </div>
                  <button
                    type="button"
                    class="btn quiet"
                    :disabled="designLoading"
                    data-testid="new-app-design-picker"
                    @click="designPickerOpen = true"
                  >
                    {{ designLoading ? '加载中…' : '选择设计模板' }}
                  </button>
                </div>
                <small v-if="designNotice" class="design-notice">{{ designNotice }}</small>
              </div>
            </div>
            <p v-if="templatesNotice" class="templates-notice">{{ templatesNotice }}</p>
          </section>

          <section class="group advanced" :class="{ open: advancedOpen }">
            <button
              type="button"
              class="advanced-head"
              data-testid="new-app-advanced-toggle"
              :aria-expanded="advancedOpen"
              aria-controls="new-app-advanced-body"
              @click="advancedOpen = !advancedOpen"
            >
              <span class="chevron" aria-hidden="true" />
              <span class="advanced-title">高级设置</span>
              <span class="advanced-tag">可选</span>
              <span class="advanced-summary" :title="advancedSummary">{{ advancedSummary }}</span>
              <span v-if="stackNotice" class="advanced-warn">需检查</span>
            </button>
            <div v-show="advancedOpen" id="new-app-advanced-body" class="advanced-body">
              <label class="field">
                <span>技术基座</span>
                <select
                  v-model="form.base"
                  data-testid="new-app-base-select"
                  :disabled="stackLoading || !bases.length"
                  @change="onBaseChange"
                >
                  <option v-if="!bases.length" value="eos-app">eos-app · 默认基座</option>
                  <option v-for="base in bases" :key="base.id" :value="base.id">
                    {{ base.name }} · v{{ base.version }} · {{ base.runtime }}
                  </option>
                </select>
                <small v-if="stackNotice" class="design-notice" data-testid="new-app-stack-notice">{{ stackNotice }}</small>
              </label>

              <div class="field">
                <span>能力</span>
                <div class="capability-list" data-testid="new-app-capabilities">
                  <p v-if="stackLoading" class="stack-loading">能力列表加载中…</p>
                  <p v-else-if="!capabilityItems.length" class="stack-loading">没有可用的能力包</p>
                  <label
                    v-for="capability in capabilityItems"
                    :key="capability.id"
                    class="capability-item"
                    :class="{ disabled: !capability.compatible }"
                  >
                    <input
                      v-model="form.capabilities"
                      type="checkbox"
                      :value="capability.id"
                      :disabled="!capability.compatible"
                      :data-testid="`new-app-capability-${capability.id}`"
                    />
                    <span class="capability-body">
                      <span class="capability-title">
                        {{ capability.name }} <em>v{{ capability.version }}</em>
                      </span>
                      <span class="capability-desc">{{ capability.summary }}</span>
                      <span class="capability-meta">{{ capability.requirement }}</span>
                      <span v-if="!capability.compatible" class="capability-warn">{{ capability.reason }}</span>
                    </span>
                  </label>
                </div>
                <small data-testid="new-app-capability-summary">{{ capabilitySummary }}</small>
              </div>

              <label class="field port-field">
                <span>后端端口</span>
                <input
                  v-model.number="form.backendPort"
                  type="number"
                  min="1024"
                  max="65535"
                  placeholder="1024—65535，默认 8081"
                />
              </label>

              <div class="config-section">
                <div class="section-head">
                  <h4>基座配置</h4>
                </div>
                <p v-if="stackLoading" class="stack-loading">基座配置加载中…</p>
                <p v-else-if="!configGroups.length" class="stack-loading">该基座没有声明配置项</p>
                <div
                  v-for="group in configGroups"
                  :key="group.group"
                  class="config-group"
                  :data-testid="`new-app-config-group-${group.group}`"
                >
                  <h4>{{ group.label }}</h4>
                  <div class="row three">
                    <label v-for="item in group.items" :key="item.key" class="field">
                      <span>{{ item.label || item.key }}</span>
                      <input
                        v-if="item.type === 'secret'"
                        v-model="form.config[item.key]"
                        type="password"
                        autocomplete="new-password"
                        placeholder="留空写入 CHANGE_ME"
                        :data-testid="`new-app-config-${item.key}`"
                      />
                      <input
                        v-else-if="item.type === 'number'"
                        v-model="form.config[item.key]"
                        type="number"
                        min="1"
                        max="65535"
                        :data-testid="`new-app-config-${item.key}`"
                      />
                      <input
                        v-else
                        v-model.trim="form.config[item.key]"
                        autocomplete="off"
                        :data-testid="`new-app-config-${item.key}`"
                      />
                    </label>
                  </div>
                </div>
              </div>
            </div>
          </section>

          <p v-if="error" class="error">{{ error }}</p>
        </div>

        <footer class="actions">
          <div class="foot-buttons">
            <button type="button" class="btn" :disabled="busy" @click="close">取消</button>
            <button type="submit" class="btn primary" :disabled="busy">{{ busy ? '创建中…' : '创建应用' }}</button>
          </div>
        </footer>
      </form>
    </div>
    <DesignTemplateCenter
      v-model="designPickerOpen"
      mode="picker"
      :selection="currentDesignSelection"
      @select="applyDesignSelection"
    />
  </Teleport>
</template>

<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue'
import {
  ApiError,
  createApp,
  listBases,
  listCapabilities,
  type AppInfo,
  type BaseConfigSchemaItem,
  type BaseDescriptorInfo,
  type CapabilityInfo
} from './api'
import DesignTemplateCenter from './DesignTemplateCenter.vue'
import {
  listRequirementTemplates,
  type RequirementTemplate
} from '../shared/template-api'
import {
  getDesignPack,
  listDesignPacks,
  type AppDesignSystemSelection,
  type DesignPack
} from '../shared/design-system-api'
import { describeNewAppDesignSelection, resolveDesignSelection } from './design-template-helpers.js'
import {
  capabilityCompatibleWithBase,
  capabilityIncompatibilityReason,
  capabilityRequirementLabel,
  configPayloadForCreate,
  createCapabilitySummary,
  defaultSelectedCapabilities,
  groupConfigSchema
} from './capability-helpers.js'

const props = defineProps<{ modelValue: boolean }>()
const emit = defineEmits<{
  'update:modelValue': [open: boolean]
  created: [app: AppInfo]
}>()

const DEFAULT_REQUIREMENT_TEMPLATE_ID = 'builtin-prd'
const DEFAULT_BASE_ID = 'eos-app'

const busy = ref(false)
const error = ref('')
const templatesLoading = ref(false)
const templatesNotice = ref('')
const requirementTemplates = ref<RequirementTemplate[]>([])
const designPickerOpen = ref(false)
/** 高级设置（技术基座 / 能力 / 端口 / 基座配置）默认收起，主流程只保留基本信息与模板 */
const advancedOpen = ref(false)
const designLoading = ref(false)
const designNotice = ref('')
const designPack = ref<DesignPack | null>(null)
const bases = ref<BaseDescriptorInfo[]>([])
const capabilityPackages = ref<CapabilityInfo[]>([])
const defaultCapabilityIds = ref<string[]>([])
/** 能力列表是否成功加载；加载失败时提交省略 capabilities，保留后端默认能力（不静默关闭 kit） */
const capabilitiesLoaded = ref(false)
const stackLoading = ref(false)
const stackNotice = ref('')
let templateLoadToken = 0
let designLoadToken = 0
let stackLoadToken = 0

const form = reactive({
  id: '',
  name: '',
  description: '',
  requirementTemplateId: '',
  designPack: '',
  designApplicationType: '',
  designStyle: '',
  backendPort: 8081,
  base: DEFAULT_BASE_ID,
  capabilities: [] as string[],
  config: {} as Record<string, string>
})

const designSummary = computed(() =>
  describeNewAppDesignSelection({
    packId: form.designPack,
    designPack: designPack.value,
    selection: {
      applicationType: form.designApplicationType,
      style: form.designStyle
    },
    loading: designLoading.value,
    notice: designNotice.value
  })
)
const designSummaryLabel = computed(() => designSummary.value.label)
const currentDesignSelection = computed<AppDesignSystemSelection>(() => ({
  pack: form.designPack || undefined,
  applicationType: form.designApplicationType || undefined,
  style: form.designStyle || undefined
}))

const selectedBase = computed(() => bases.value.find(base => base.id === form.base) ?? null)
const baseConfigSchema = computed<BaseConfigSchemaItem[]>(() => selectedBase.value?.configSchema ?? [])
const configGroups = computed(() => groupConfigSchema(baseConfigSchema.value))
const capabilityItems = computed(() =>
  capabilityPackages.value.map(capability => ({
    ...capability,
    compatible: capabilityCompatibleWithBase(capability, selectedBase.value),
    reason: capabilityIncompatibilityReason(capability, selectedBase.value),
    requirement: capabilityRequirementLabel(capability)
  }))
)
const selectedCapabilities = computed(() =>
  capabilityPackages.value.filter(capability => form.capabilities.includes(capability.id))
)
const capabilitySummary = computed(() =>
  createCapabilitySummary({ base: selectedBase.value, capabilities: selectedCapabilities.value })
)
/** 高级设置收起时的单行摘要：基座 + 能力 + 端口，避免收起后信息不可见 */
const advancedSummary = computed(() => {
  if (stackLoading.value) return '正在读取基座与能力…'
  const baseLabel = selectedBase.value
    ? `${selectedBase.value.name} v${selectedBase.value.version}`
    : '默认基座'
  const capabilityLabel = form.capabilities.length
    ? selectedCapabilities.value.map(capability => capability.name).join('、')
    : '不启用能力'
  const port = Number(form.backendPort) || 8081
  return `${baseLabel} · ${capabilityLabel} · 端口 ${port}`
})

function configDefaults(schema: BaseConfigSchemaItem[]): Record<string, string> {
  const values: Record<string, string> = {}
  for (const item of schema) {
    values[item.key] = item.default === undefined || item.default === null ? '' : String(item.default)
  }
  return values
}

function applyBase(baseId: string): void {
  form.base = baseId
  // 切换基座：重置配置默认值与能力默认选择（不兼容的能力不默认勾选）
  form.config = configDefaults(baseConfigSchema.value)
  form.capabilities = defaultSelectedCapabilities(capabilityPackages.value, defaultCapabilityIds.value).filter(id => {
    const capability = capabilityPackages.value.find(item => item.id === id)
    return capability ? capabilityCompatibleWithBase(capability, selectedBase.value) : false
  })
}

function onBaseChange(): void {
  applyBase(form.base)
}

async function applyDesignSelection(selection: AppDesignSystemSelection): Promise<void> {
  const packId = selection.pack ?? ''
  form.designPack = packId
  form.designApplicationType = selection.applicationType ?? ''
  form.designStyle = selection.style ?? ''
  designNotice.value = ''
  if (!packId) {
    designLoadToken += 1
    designPack.value = null
    return
  }
  // 同一 pack（内置快速路径）：详情已加载，行为不变
  if (packId === designPack.value?.id) return

  // 切换到另一个 pack：先清空旧详情并进入加载态，避免摘要用旧（内置）pack 回退
  const token = (designLoadToken += 1)
  designPack.value = null
  designLoading.value = true
  try {
    const detail = await getDesignPack(packId)
    if (token !== designLoadToken) return
    designPack.value = detail
  } catch (err) {
    if (token !== designLoadToken) return
    designNotice.value = `设计模板详情加载失败（${err instanceof Error ? err.message : String(err)}），创建时由后端校验`
  } finally {
    if (token === designLoadToken) designLoading.value = false
  }
}

function resetForm(): void {
  Object.assign(form, {
    id: '',
    name: '',
    description: '',
    requirementTemplateId: '',
    designPack: '',
    designApplicationType: '',
    designStyle: '',
    backendPort: 8081,
    base: DEFAULT_BASE_ID,
    capabilities: [] as string[],
    config: {} as Record<string, string>
  })
  bases.value = []
  capabilityPackages.value = []
  defaultCapabilityIds.value = []
  capabilitiesLoaded.value = false
  designPack.value = null
  designPickerOpen.value = false
  designNotice.value = ''
  advancedOpen.value = false
}

/** 默认选中内置模板；不存在时回退列表第一项（列表为空则不传，后端用默认） */
function pickDefaultTemplate<T extends { id: string }>(list: T[], preferredId: string): string {
  if (!list.length) return ''
  return list.some(item => item.id === preferredId) ? preferredId : list[0].id
}

async function loadTemplates(): Promise<void> {
  const token = ++templateLoadToken
  templatesLoading.value = true
  designLoading.value = true
  templatesNotice.value = ''
  designNotice.value = ''
  const [requirementResult, designResult] = await Promise.allSettled([
    listRequirementTemplates(),
    listDesignPacks()
  ])
  if (token !== templateLoadToken) return
  let failed = false
  if (requirementResult.status === 'fulfilled') {
    requirementTemplates.value = requirementResult.value.filter(template => template.stage === 'requirements')
  } else {
    requirementTemplates.value = []
    failed = true
  }
  templatesLoading.value = false
  if (failed) templatesNotice.value = '模板列表加载失败，将使用默认模板'
  form.requirementTemplateId = pickDefaultTemplate(requirementTemplates.value, DEFAULT_REQUIREMENT_TEMPLATE_ID)

  const designSummaries = designResult.status === 'fulfilled' ? designResult.value : []
  if (!designSummaries.length) {
    designPack.value = null
    designNotice.value = designResult.status === 'rejected' ? '设计模板加载失败，创建时将由后端使用默认设计模板' : '没有可用的设计模板包，创建时将由后端使用默认设计模板'
    designLoading.value = false
    return
  }
  try {
    const detail = await getDesignPack(designSummaries[0].id)
    if (token !== templateLoadToken) return
    designPack.value = detail
    const resolved = resolveDesignSelection(detail, {})
    form.designPack = resolved.pack
    form.designApplicationType = resolved.applicationType
    form.designStyle = resolved.style
  } catch (err) {
    if (token !== templateLoadToken) return
    designPack.value = null
    designNotice.value = `设计模板加载失败（${err instanceof Error ? err.message : String(err)}），创建时将由后端使用默认设计模板`
  } finally {
    if (token === templateLoadToken) designLoading.value = false
  }
}

/** 技术基座 + 能力：失败不阻塞取消，保留默认基座/能力交给后端校验 */
async function loadCapabilityStacks(): Promise<void> {
  const token = ++stackLoadToken
  stackLoading.value = true
  stackNotice.value = ''
  const [baseResult, capabilityResult] = await Promise.allSettled([listBases(), listCapabilities()])
  if (token !== stackLoadToken) return
  const notices: string[] = []
  if (baseResult.status === 'fulfilled') {
    bases.value = baseResult.value
  } else {
    bases.value = []
    notices.push(`技术基座加载失败（${baseResult.reason instanceof Error ? baseResult.reason.message : String(baseResult.reason)}）`)
  }
  if (capabilityResult.status === 'fulfilled') {
    capabilityPackages.value = capabilityResult.value.capabilities
    defaultCapabilityIds.value = capabilityResult.value.defaults
    capabilitiesLoaded.value = true
  } else {
    capabilityPackages.value = []
    defaultCapabilityIds.value = []
    capabilitiesLoaded.value = false
    notices.push(`能力列表加载失败（${capabilityResult.reason instanceof Error ? capabilityResult.reason.message : String(capabilityResult.reason)}）`)
  }
  stackLoading.value = false
  if (notices.length) stackNotice.value = `${notices.join('；')}；仍可直接创建，由后端使用默认值/严格校验`
  const preferred = bases.value.some(base => base.id === DEFAULT_BASE_ID) ? DEFAULT_BASE_ID : bases.value[0]?.id ?? DEFAULT_BASE_ID
  applyBase(preferred)
}

watch(
  () => props.modelValue,
  open => {
    if (!open) {
      // 关闭后丢弃未完成的请求，避免下一次打开被旧结果覆盖
      templateLoadToken += 1
      designLoadToken += 1
      stackLoadToken += 1
      templatesLoading.value = false
      designLoading.value = false
      stackLoading.value = false
      return
    }
    resetForm()
    error.value = ''
    stackNotice.value = ''
    requirementTemplates.value = []
    templatesNotice.value = ''
    void loadTemplates()
    void loadCapabilityStacks()
  }
)

function close(): void {
  if (busy.value) return
  emit('update:modelValue', false)
}

/** 返回错误信息；`advanced` 表示失败字段位于「高级设置」内（提交时会自动展开） */
function validate(): { message: string; advanced?: boolean } {
  if (!/^[a-z0-9][a-z0-9-]{0,63}$/.test(form.id)) {
    return { message: '应用 ID 只能包含小写字母、数字、短横线，且以字母或数字开头' }
  }
  if (!form.name.trim()) return { message: '请填写应用名称' }
  const port = Number(form.backendPort)
  if (!Number.isInteger(port) || port < 1024 || port > 65535) {
    return { message: '后端端口需为 1024—65535 的整数', advanced: true }
  }
  for (const item of baseConfigSchema.value) {
    const value = String(form.config[item.key] ?? '').trim()
    if (!value) continue
    const label = item.label || item.key
    if (item.type === 'number' && !/^\d{1,5}$/.test(value)) {
      return { message: `${label} 需为 1—5 位数字`, advanced: true }
    }
    if (item.key === 'DB_PORT' && (!/^\d+$/.test(value) || Number(value) < 1 || Number(value) > 65535)) {
      return { message: 'DB Port 只填 1—65535 的整数，通常为 3306', advanced: true }
    }
    if (item.key === 'DB_HOST' && /^\s*jdbc:|:\/\//i.test(value)) {
      return { message: 'DB Host 只填主机名或 IP（如 10.15.15.160），不要带 jdbc:mysql:// 前缀', advanced: true }
    }
    if (item.key === 'MAIL_HOST' && /:\/\//.test(value)) {
      return { message: 'Mail Host 只填 SMTP 主机名（如 smtp.example.com），不要带 smtp:// 前缀', advanced: true }
    }
  }
  return { message: '' }
}

async function submit(): Promise<void> {
  if (busy.value) return
  const validation = validate()
  error.value = validation.message
  if (validation.message) {
    if (validation.advanced) advancedOpen.value = true
    return
  }
  busy.value = true
  try {
    const config = configPayloadForCreate(baseConfigSchema.value, form.config)
    const app = await createApp({
      id: form.id,
      name: form.name,
      description: form.description,
      backendPort: Number(form.backendPort),
      ...(form.requirementTemplateId ? { requirementTemplateId: form.requirementTemplateId } : {}),
      ...(form.designPack ? { designPack: form.designPack } : {}),
      ...(form.designApplicationType ? { designApplicationType: form.designApplicationType } : {}),
      ...(form.designStyle ? { designStyle: form.designStyle } : {}),
      // C3a：基座/能力/config 显式提交；能力列表正常时永远提交数组（全取消 = []）；
      // 能力列表加载失败时省略 capabilities，由后端保留默认能力（不静默关闭 kit）。
      base: form.base || DEFAULT_BASE_ID,
      ...(capabilitiesLoaded.value ? { capabilities: [...form.capabilities] } : {}),
      config
    })
    emit('update:modelValue', false)
    emit('created', app)
  } catch (err) {
    error.value = err instanceof ApiError ? err.message : err instanceof Error ? err.message : String(err)
  } finally {
    busy.value = false
  }
}
</script>

<style scoped>
.mask {
  position: fixed;
  inset: 0;
  z-index: 2000;
  background: var(--rg-overlay);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 24px;
}
.dialog {
  display: flex;
  flex-direction: column;
  width: min(760px, calc(100vw - 32px));
  max-height: calc(100vh - 48px);
  background: var(--rg-surface);
  border: 1px solid var(--rg-border);
  border-radius: var(--rg-radius-lg);
  box-shadow: 0 24px 60px rgba(10, 14, 20, 0.28);
  font-family: 'Inter', 'Segoe UI', 'PingFang SC', 'Microsoft YaHei', sans-serif;
  color: var(--rg-text);
  overflow: hidden;
}
.head {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 16px;
  padding: 18px 20px 14px;
  border-bottom: 1px solid var(--rg-border);
  flex-shrink: 0;
}
.head h2 {
  margin: 0;
  font-size: 17px;
  font-weight: 650;
}
.icon-btn {
  flex-shrink: 0;
  width: 28px;
  height: 28px;
  display: grid;
  place-items: center;
  border: none;
  border-radius: 6px;
  background: transparent;
  color: var(--rg-text-3);
  font-size: 20px;
  line-height: 1;
  cursor: pointer;
}
.icon-btn:hover {
  background: var(--rg-fill-2);
  color: var(--rg-text);
}
.icon-btn:focus-visible {
  outline: 2px solid var(--rg-focus-ring);
  outline-offset: 2px;
}
.body {
  padding: 16px 20px 18px;
  display: flex;
  flex-direction: column;
  gap: 18px;
  overflow-y: auto;
  min-height: 0;
  flex: 1;
}
/* 滚动容器内的分组不得被 flex 压缩，否则展开高级设置时会被裁切/重叠 */
.body > * {
  flex-shrink: 0;
}
.group {
  display: flex;
  flex-direction: column;
  gap: 12px;
  min-width: 0;
}
.group + .group {
  padding-top: 18px;
  border-top: 1px solid var(--rg-border);
}
.group-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 10px;
}
.group-head h3 {
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 0;
  font-size: 13px;
  font-weight: 650;
}
.group-head h3::before {
  content: '';
  width: 3px;
  height: 12px;
  border-radius: 2px;
  background: var(--rg-ai);
}
.optional {
  margin-left: 4px;
  padding: 0 6px;
  border-radius: 999px;
  background: var(--rg-fill);
  font-size: 10px;
  font-style: normal;
  font-weight: 500;
  color: var(--rg-text-3);
}
.group.advanced {
  gap: 0;
  padding: 0;
  border: 1px solid var(--rg-border);
  border-radius: var(--rg-radius);
  background: var(--rg-surface-2);
  overflow: hidden;
}
.advanced-head {
  display: flex;
  align-items: center;
  gap: 8px;
  width: 100%;
  padding: 11px 14px;
  border: 0;
  background: transparent;
  font-family: inherit;
  color: var(--rg-text);
  text-align: left;
  cursor: pointer;
}
.advanced-head:hover {
  background: var(--rg-hover);
}
.advanced-head:focus-visible {
  outline: 2px solid var(--rg-focus-ring);
  outline-offset: -2px;
}
.chevron {
  flex-shrink: 0;
  width: 6px;
  height: 6px;
  border-right: 1.5px solid var(--rg-text-3);
  border-bottom: 1.5px solid var(--rg-text-3);
  transform: rotate(-45deg);
  transition: transform 0.15s ease;
}
.advanced.open .chevron {
  transform: rotate(45deg);
}
.advanced-title {
  flex-shrink: 0;
  font-size: 12.5px;
  font-weight: 600;
  white-space: nowrap;
}
.advanced-tag {
  flex-shrink: 0;
  padding: 0 6px;
  border-radius: 999px;
  background: var(--rg-fill);
  font-size: 10px;
  color: var(--rg-text-3);
}
.advanced-summary {
  margin-left: auto;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 11px;
  color: var(--rg-text-3);
}
.advanced-warn {
  flex-shrink: 0;
  font-size: 10.5px;
  color: var(--rg-warn);
}
.advanced-body {
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 12px 14px 14px;
  border-top: 1px solid var(--rg-border);
  background: var(--rg-surface);
}
.port-field {
  max-width: 220px;
}
.row {
  display: grid;
  gap: 12px;
}
.row.two {
  grid-template-columns: 1fr 1fr;
}
.row.three {
  grid-template-columns: repeat(3, 1fr);
}
@media (max-width: 900px) {
  .row.three {
    grid-template-columns: 1fr 1fr;
  }
}
@media (max-width: 768px) {
  .mask {
    padding: 12px;
  }
  .dialog {
    width: calc(100vw - 24px);
    max-height: calc(100vh - 24px);
  }
  .head {
    padding: 16px 16px 12px;
  }
  .body {
    padding: 14px 16px 16px;
    gap: 16px;
  }
  .row.two,
  .row.three {
    grid-template-columns: 1fr;
  }
}
@media (max-width: 640px) {
  .actions {
    justify-content: flex-end;
  }
  .advanced-tag {
    display: none;
  }
}
.field {
  display: flex;
  flex-direction: column;
  gap: 6px;
  min-width: 0;
}
.field > span {
  font-size: 12px;
  color: var(--rg-text-2);
  font-weight: 500;
}
.field b {
  color: var(--rg-danger);
  font-weight: 600;
}
.field input,
.field textarea,
.field select {
  border: 1px solid var(--rg-border-strong);
  border-radius: 8px;
  padding: 8px 10px;
  font-size: 13px;
  font-family: inherit;
  color: var(--rg-text);
  background: var(--rg-surface);
  outline: none;
}
.field input::placeholder,
.field textarea::placeholder {
  color: var(--rg-text-3);
}
.field input:focus,
.field textarea:focus,
.field select:focus {
  border-color: var(--rg-ai);
  box-shadow: 0 0 0 3px var(--rg-ai-soft);
}
.field small {
  font-size: 11px;
  color: var(--rg-text-3);
  line-height: 1.5;
}
.field small.design-notice {
  color: var(--rg-warn);
}
.config-section {
  border: 1px solid var(--rg-border);
  border-radius: 9px;
  padding: 12px;
  display: flex;
  flex-direction: column;
  gap: 12px;
  background: var(--rg-surface-2);
}
.section-head h4 {
  margin: 0;
  font-size: 12.5px;
  font-weight: 650;
}
.stack-loading {
  margin: 0;
  font-size: 12px;
  color: var(--rg-text-3);
}
.capability-list {
  display: flex;
  flex-direction: column;
  gap: 7px;
}
.capability-item {
  display: flex;
  align-items: flex-start;
  gap: 9px;
  min-width: 0;
  border: 1px solid var(--rg-border);
  border-radius: 8px;
  padding: 8px 10px;
  background: var(--rg-surface);
  cursor: pointer;
}
.capability-item:hover {
  border-color: var(--rg-border-strong);
}
.capability-item.disabled {
  opacity: 0.6;
  cursor: not-allowed;
}
.capability-item input {
  margin: 2px 0 0;
  flex-shrink: 0;
  accent-color: var(--rg-ai);
}
.capability-body {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}
.capability-title {
  font-size: 12.5px;
  font-weight: 600;
  color: var(--rg-text);
}
.capability-title em {
  font-style: normal;
  font-size: 10.5px;
  font-weight: 500;
  color: var(--rg-text-3);
}
.capability-desc {
  font-size: 11.5px;
  line-height: 1.5;
  color: var(--rg-text-2);
}
.capability-meta {
  font-size: 10.5px;
  color: var(--rg-text-3);
}
.capability-warn {
  font-size: 10.5px;
  color: var(--rg-warn);
}
.config-group {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.config-group h4 {
  margin: 0;
  font-size: 12px;
  font-weight: 600;
  color: var(--rg-text-2);
}
.design-picker {
  display: flex;
  align-items: stretch;
  gap: 8px;
  min-width: 0;
}
.design-current {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 3px;
  justify-content: center;
  border: 1px solid var(--rg-border-strong);
  border-radius: 8px;
  padding: 7px 10px;
  background: var(--rg-surface-2);
}
.design-current strong {
  font-size: 12.5px;
  font-weight: 600;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.custom-template-tag {
  align-self: flex-start;
  font-size: 9.5px;
  line-height: 1.5;
  color: #8a5a00;
  background: #fff9ed;
  border: 1px solid #f0d9a8;
  border-radius: 999px;
  padding: 0 6px;
}
.btn.quiet {
  flex-shrink: 0;
  min-height: auto;
  padding: 7px 11px;
}
.templates-notice {
  margin: 0;
  font-size: 11px;
  line-height: 1.6;
  color: var(--rg-warn);
}
code {
  font-family: 'JetBrains Mono', Consolas, monospace;
  font-size: 11px;
  background: var(--rg-fill-2);
  color: var(--rg-text-2);
  border-radius: 4px;
  padding: 1px 5px;
}
.error {
  margin: 0;
  font-size: 12px;
  line-height: 1.6;
  color: var(--rg-danger);
  background: var(--rg-danger-soft);
  border: 1px solid var(--rg-danger-border);
  border-radius: 8px;
  padding: 8px 10px;
  white-space: pre-wrap;
}
.actions {
  flex-shrink: 0;
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 12px;
  padding: 12px 20px;
  border-top: 1px solid var(--rg-border);
  background: var(--rg-surface);
}
.foot-buttons {
  display: flex;
  gap: 8px;
  flex-shrink: 0;
}
.btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-height: 34px;
  border: 1px solid var(--rg-border-strong);
  background: var(--rg-surface);
  color: var(--rg-text-2);
  border-radius: 8px;
  padding: 8px 14px;
  font-size: 13px;
  cursor: pointer;
}
.btn:hover:not(:disabled) {
  border-color: var(--rg-text-3);
  background: var(--rg-hover);
  color: var(--rg-text);
}
.btn.primary {
  background: var(--rg-ink);
  border-color: var(--rg-ink);
  color: var(--rg-ink-contrast);
}
.btn.primary:hover:not(:disabled) {
  background: var(--rg-ink-hover);
  border-color: var(--rg-ink-hover);
  color: var(--rg-ink-contrast);
}
.btn:disabled {
  opacity: 0.55;
  cursor: not-allowed;
}
</style>
