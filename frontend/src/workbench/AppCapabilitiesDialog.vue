<template>
  <Teleport to="body">
    <div v-if="modelValue" class="ac-mask" @click.self="close">
      <div class="ac-dialog" role="dialog" aria-modal="true" aria-label="应用能力" data-testid="app-capabilities-dialog">
        <header class="ac-head">
          <div>
            <h2>应用能力</h2>
            <p>
              「{{ appName || appId }}」的能力选择以 <code>docs/capabilities.json</code> 为权威；基座固定，不在此修改。
            </p>
          </div>
          <button type="button" class="icon-btn" aria-label="关闭" title="关闭" data-testid="app-capabilities-close" @click="close">
            ×
          </button>
        </header>

        <div class="ac-body">
          <div v-if="loading" class="ac-state" data-testid="app-capabilities-loading">正在加载应用能力…</div>
          <div v-else-if="error" class="ac-state error" data-testid="app-capabilities-error">
            <p>{{ error }}</p>
            <button type="button" class="btn small" @click="load">重试</button>
          </div>

          <div v-else-if="!data || !data.selection" class="ac-state legacy" data-testid="app-capabilities-legacy">
            <strong>旧应用未登记能力选择</strong>
            <p>该应用没有 <code>docs/capabilities.json</code>；工作台不自动迁移能力选择，请新建应用。</p>
          </div>

          <template v-else>
            <div class="base-row" data-testid="app-capabilities-base">
              <span class="row-label">基座</span>
              <span v-if="data.base" class="row-value">
                <strong>{{ data.base.id }}</strong>
                <span>{{ data.base.name }} · v{{ data.base.version }} · runtime {{ data.base.runtime }}</span>
              </span>
              <span v-else class="row-value warn">基座未安装：{{ data?.selection?.base?.id }}</span>
            </div>

            <p v-if="baseMissing" class="warn-line">
              所选基座不可用，无法判断能力兼容性；请先安装基座或新建应用。
            </p>

            <div class="cap-list" data-testid="app-capabilities-list">
              <label v-for="pack in packs" :key="pack.id" :class="['cap-row', { disabled: disabledFor(pack) }]">
                <input
                  v-model="selected"
                  type="checkbox"
                  :value="pack.id"
                  :disabled="disabledFor(pack)"
                  :data-testid="`app-capability-${pack.id}`"
                />
                <span class="cap-body">
                  <span class="cap-title">
                    {{ pack.name }} <em>v{{ pack.version }}</em>
                    <span class="badge">{{ pack.source === 'builtin' ? '内置' : '本机' }}</span>
                  </span>
                  <span class="cap-desc">{{ pack.summary }}</span>
                  <span class="cap-meta">
                    {{ capabilityRequirementLabel(pack) }} · {{ capabilityProvidesLabel(pack.providesSummary) }}
                  </span>
                  <span v-if="pack.referencedApps?.length" class="cap-meta">被 {{ pack.referencedApps.length }} 个应用引用</span>
                  <span v-if="disabledFor(pack)" class="cap-warn">{{ capabilityIncompatibilityReason(pack, data.base) }}</span>
                </span>
              </label>
              <p v-if="!packs.length" class="list-empty">没有可用的能力包</p>
            </div>

            <div v-if="unavailableIds.length" class="missing" data-testid="app-capabilities-missing">
              <strong>已选择但未安装：</strong>
              <span v-for="id in unavailableIds" :key="id"><code>{{ id }}</code></span>
              <p>保存将移除这些未安装的能力。</p>
            </div>

            <p v-if="diffWarnings.length" class="diff" data-testid="app-capabilities-diff">
              <span v-for="warning in diffWarnings" :key="warning">{{ warning }}</span>
            </p>
            <p v-if="savedWarnings !== null" class="saved" data-testid="app-capabilities-warnings">
              <strong>已更新（新会话生效）：</strong>
              <span v-for="warning in savedWarnings" :key="warning">{{ warning }}</span>
              <span v-if="!savedWarnings.length">能力选择已保存。</span>
            </p>
          </template>
        </div>

        <footer class="ac-foot">
          <span class="foot-hint">
            新会话生效；移除能力只清受管副本，<b>代码中的引用需 agent 清理</b>（工作台不改业务代码）。
          </span>
          <div class="foot-actions">
            <button type="button" class="btn" :disabled="saving" @click="close">
              {{ data && data.selection === null ? '关闭' : '取消' }}
            </button>
            <button
              v-if="data && data.selection !== null"
              type="button"
              class="btn primary"
              :disabled="!canSave"
              data-testid="app-capabilities-save"
              @click="save"
            >
              {{ saving ? '保存中…' : '保存能力' }}
            </button>
          </div>
        </footer>
      </div>
    </div>
  </Teleport>
</template>

<script setup lang="ts">
/**
 * 应用能力（C3b）
 *
 * - 打开时 `GET /api/apps/:id/capabilities`；基座只读；能力多选（当前选择，不兼容禁用）；
 * - 保存 `PATCH /api/apps/:id/capabilities`，成功 emit `updated` 让父层刷新 app；
 * - 旧应用 `selection:null` → 只读提示，不自动迁移；
 * - 移除能力提示「代码引用需 agent 清理」。
 */
import { computed, ref, watch } from 'vue'
import { ElMessage } from 'element-plus'
import {
  getAppCapabilities,
  updateAppCapabilities,
  type AppCapabilitiesResponse,
  type CapabilityInfo
} from './api'
import {
  capabilityChangeWarnings,
  capabilityCompatibleWithBase,
  capabilityDiff,
  capabilityIncompatibilityReason,
  capabilityProvidesLabel,
  capabilityRequirementLabel
} from './capability-helpers.js'

const props = withDefaults(
  defineProps<{
    modelValue: boolean
    appId: string
    appName?: string
  }>(),
  { appName: '' }
)

const emit = defineEmits<{
  'update:modelValue': [open: boolean]
  updated: []
}>()

const loading = ref(false)
const error = ref('')
const data = ref<AppCapabilitiesResponse | null>(null)
const selected = ref<string[]>([])
const saving = ref(false)
const savedWarnings = ref<string[] | null>(null)
let loadToken = 0

const packs = computed<CapabilityInfo[]>(() => data.value?.packs ?? [])
const originalIds = computed<string[]>(() =>
  (data.value?.selection?.capabilities ?? []).map(item => item.id)
)
const diff = computed(() => capabilityDiff(originalIds.value, selected.value))
const diffWarnings = computed(() => capabilityChangeWarnings(diff.value))
const unavailableIds = computed(() => selected.value.filter(id => !packs.value.some(pack => pack.id === id)))
const baseMissing = computed(() => Boolean(data.value?.selection && !data.value?.base))
const canSave = computed(
  () =>
    !saving.value &&
    !loading.value &&
    Boolean(data.value?.selection) &&
    (diff.value.added.length > 0 || diff.value.removed.length > 0)
)

function disabledFor(pack: CapabilityInfo): boolean {
  if (!data.value?.base) return false
  if (selected.value.includes(pack.id)) return false
  return !capabilityCompatibleWithBase(pack, data.value.base)
}

async function load(): Promise<void> {
  const token = (loadToken += 1)
  loading.value = true
  error.value = ''
  try {
    const result = await getAppCapabilities(props.appId)
    if (token !== loadToken) return
    data.value = result
    selected.value = (result.selection?.capabilities ?? []).map(item => item.id)
  } catch (err) {
    if (token !== loadToken) return
    error.value = err instanceof Error ? err.message : String(err)
    data.value = null
  } finally {
    if (token === loadToken) loading.value = false
  }
}

async function save(): Promise<void> {
  if (!canSave.value) return
  saving.value = true
  error.value = ''
  savedWarnings.value = null
  try {
    const result = await updateAppCapabilities(props.appId, [...selected.value])
    savedWarnings.value = Array.isArray(result.warnings) ? result.warnings : []
    ElMessage.success('应用能力已更新（新会话生效）')
    emit('updated')
    await load()
  } catch (err) {
    error.value = err instanceof Error ? err.message : String(err)
  } finally {
    saving.value = false
  }
}

function close(): void {
  loadToken += 1
  emit('update:modelValue', false)
}

watch(
  () => props.modelValue,
  open => {
    if (!open) return
    data.value = null
    selected.value = []
    savedWarnings.value = null
    error.value = ''
    void load()
  }
)
</script>

<style scoped>
.ac-mask {
  position: fixed;
  inset: 0;
  z-index: 3100;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 24px;
  background: var(--rg-overlay);
  font-family: 'Inter', 'Segoe UI', 'PingFang SC', 'Microsoft YaHei', sans-serif;
  color: var(--rg-text);
}
.ac-dialog {
  display: flex;
  flex-direction: column;
  width: min(760px, calc(100vw - 32px));
  max-height: min(760px, calc(100vh - 40px));
  overflow: hidden;
  background: var(--rg-surface);
  border: 1px solid var(--rg-border);
  border-radius: var(--rg-radius-lg);
  box-shadow: 0 28px 70px rgba(10, 14, 20, 0.34);
}
.ac-head {
  flex-shrink: 0;
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 14px;
  padding: 18px 20px 13px;
  border-bottom: 1px solid var(--rg-border);
}
.ac-head h2 {
  margin: 0 0 5px;
  font-size: 16px;
  font-weight: 650;
}
.ac-head p {
  margin: 0;
  font-size: 11.5px;
  line-height: 1.6;
  color: var(--rg-text-2);
}
.icon-btn {
  width: 28px;
  height: 28px;
  flex-shrink: 0;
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
.ac-body {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding: 14px 20px 18px;
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.ac-state {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  padding: 24px 10px;
  font-size: 12.5px;
  color: var(--rg-text-2);
  text-align: center;
}
.ac-state.error {
  color: var(--rg-danger);
}
.ac-state.legacy {
  align-items: flex-start;
  text-align: left;
  border: 1px solid var(--rg-border);
  border-radius: 10px;
  background: var(--rg-surface-2);
  color: var(--rg-text);
  padding: 14px 16px;
}
.ac-state.legacy p {
  margin: 4px 0 0;
  font-size: 11.5px;
  line-height: 1.6;
  color: var(--rg-text-2);
}
.base-row {
  display: flex;
  align-items: baseline;
  gap: 10px;
  padding: 9px 11px;
  border: 1px solid var(--rg-border);
  border-radius: 9px;
  background: var(--rg-surface-2);
  font-size: 12px;
}
.row-label {
  flex-shrink: 0;
  font-size: 10.5px;
  color: var(--rg-text-3);
}
.row-value {
  display: flex;
  align-items: baseline;
  gap: 8px;
  flex-wrap: wrap;
  min-width: 0;
  color: var(--rg-text-2);
}
.row-value strong {
  color: var(--rg-text);
}
.row-value.warn,
.warn-line {
  color: var(--rg-warn);
}
.warn-line {
  margin: 0;
  font-size: 11.5px;
  line-height: 1.6;
}
.cap-list {
  display: flex;
  flex-direction: column;
  gap: 7px;
}
.cap-row {
  display: flex;
  align-items: flex-start;
  gap: 9px;
  border: 1px solid var(--rg-border);
  border-radius: 9px;
  background: var(--rg-surface);
  padding: 9px 11px;
  cursor: pointer;
}
.cap-row:hover {
  border-color: var(--rg-border-strong);
}
.cap-row.disabled {
  cursor: not-allowed;
  opacity: 0.7;
  background: var(--rg-surface-2);
}
.cap-row input {
  margin-top: 2px;
  flex-shrink: 0;
}
.cap-body {
  display: flex;
  flex-direction: column;
  gap: 3px;
  min-width: 0;
}
.cap-title {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
  font-size: 12.5px;
  font-weight: 600;
}
.cap-title em {
  font-style: normal;
  font-size: 10.5px;
  font-weight: 400;
  color: var(--rg-text-3);
}
.badge {
  font-size: 9.5px;
  font-weight: 400;
  color: var(--rg-text-2);
  background: var(--rg-fill-2);
  border-radius: 999px;
  padding: 1px 6px;
}
.cap-desc {
  font-size: 11.5px;
  line-height: 1.55;
  color: var(--rg-text-2);
}
.cap-meta {
  font-size: 10.5px;
  line-height: 1.5;
  color: var(--rg-text-3);
}
.cap-warn {
  font-size: 10.5px;
  line-height: 1.5;
  color: var(--rg-warn);
}
.list-empty {
  margin: 4px 0;
  font-size: 11.5px;
  color: var(--rg-text-3);
}
.missing,
.diff,
.saved {
  border: 1px solid var(--rg-border);
  border-radius: 9px;
  background: var(--rg-surface-2);
  padding: 9px 11px;
  font-size: 11.5px;
  line-height: 1.65;
  color: var(--rg-text-2);
  display: flex;
  flex-wrap: wrap;
  gap: 4px 10px;
}
.missing {
  border-color: var(--rg-warn-soft);
  background: var(--rg-warn-soft);
}
.missing p {
  margin: 2px 0 0;
  flex-basis: 100%;
}
.diff {
  border-color: var(--rg-warn-soft);
  background: var(--rg-warn-soft);
  color: var(--rg-warn);
}
.diff span,
.saved span {
  display: block;
  flex-basis: 100%;
}
.saved {
  border-color: var(--rg-ok-soft);
  background: var(--rg-ok-soft);
}
.saved strong {
  flex-basis: 100%;
  color: var(--rg-ok);
}
.ac-foot {
  flex-shrink: 0;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 11px 20px;
  border-top: 1px solid var(--rg-border);
  background: var(--rg-surface);
}
.foot-hint {
  font-size: 11px;
  line-height: 1.55;
  color: var(--rg-text-3);
}
.foot-actions {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-shrink: 0;
}
.btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-height: 30px;
  border: 1px solid var(--rg-border-strong);
  background: var(--rg-surface);
  color: var(--rg-text-2);
  border-radius: 8px;
  padding: 5px 12px;
  font-size: 12px;
  font-family: inherit;
  cursor: pointer;
  white-space: nowrap;
}
.btn:hover:not(:disabled) {
  border-color: var(--rg-text-3);
  background: var(--rg-hover);
  color: var(--rg-text);
}
.btn.small {
  min-height: 24px;
  padding: 3px 9px;
  font-size: 11px;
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
code {
  font-family: 'JetBrains Mono', 'Cascadia Code', Consolas, monospace;
  font-size: 10.5px;
  background: var(--rg-fill-2);
  border-radius: 4px;
  padding: 1px 5px;
}
@media (max-width: 640px) {
  .ac-mask {
    padding: 0;
  }
  .ac-dialog {
    width: 100%;
    max-height: 100vh;
    height: 100%;
    border-radius: 0;
  }
  .ac-foot {
    flex-wrap: wrap;
  }
}
</style>
