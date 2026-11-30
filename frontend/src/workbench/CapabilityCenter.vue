<template>
  <Teleport to="body">
    <div v-if="modelValue" class="cc-mask" data-testid="capability-center">
      <section class="cc" role="dialog" aria-modal="true" aria-label="能力中心">
        <header class="cc-head">
          <div class="head-title">
            <h2>能力中心</h2>
            <p>
              能力包提供开发期 skills / 插件 / 工具文档；内置只读，本机目录可安装/删除。不做版本升级或回滚。
            </p>
          </div>
          <div class="head-actions">
            <button
              type="button"
              class="btn primary small"
              data-testid="capability-install-open"
              @click="toggleInstall"
            >
              安装能力
            </button>
            <button type="button" class="icon-btn" aria-label="关闭" title="关闭" data-testid="capability-center-close" @click="close">
              ×
            </button>
          </div>
        </header>

        <div v-if="installOpen" class="install-panel" data-testid="capability-install-panel">
          <label class="install-field">
            <span>本机目录（绝对路径）</span>
            <input
              v-model.trim="installPath"
              type="text"
              autocomplete="off"
              placeholder="例如 D:\\packs\\my-kit（必须含合法 pack.json）"
              data-testid="capability-install-path"
              :disabled="installing"
              @keydown.enter.prevent="submitInstall"
            />
          </label>
          <div class="install-actions">
            <span class="hint">只支持本机绝对目录；不联网、不执行包内脚本；同名/内置 id 会被拒绝。</span>
            <button type="button" class="btn primary small" :disabled="installing" data-testid="capability-install-submit" @click="submitInstall">
              {{ installing ? '安装中…' : '安装' }}
            </button>
          </div>
          <p v-if="installError" class="cc-error" data-testid="capability-install-error">{{ installError }}</p>
        </div>

        <div v-if="loading" class="cc-state" data-testid="capability-center-loading">正在加载能力包…</div>
        <div v-else-if="error" class="cc-state error" data-testid="capability-center-error">
          <p>{{ error }}</p>
          <button type="button" class="btn small" @click="load">重试</button>
        </div>

        <div v-else class="cc-body">
          <aside class="cc-list">
            <div class="group-title">内置（{{ builtinItems.length }}）</div>
            <button
              v-for="item in builtinItems"
              :key="item.id"
              type="button"
              :class="['cap-item', { on: selectedId === item.id }]"
              :data-testid="`capability-item-${item.id}`"
              @click="selectItem(item.id)"
            >
              <span class="cap-item-head">
                <strong>{{ item.name }}</strong>
                <span class="badge">{{ item.version }}</span>
              </span>
              <span class="cap-item-summary">{{ item.summary }}</span>
              <span class="cap-item-meta">
                内置 · {{ referencedLabelOf(item) }}
              </span>
            </button>

            <div class="group-title">本机（{{ localItems.length }}）</div>
            <p v-if="!localItems.length" class="list-empty">还没有本机能力包；可从右上「安装能力」添加。</p>
            <button
              v-for="item in localItems"
              :key="item.id"
              type="button"
              :class="['cap-item', { on: selectedId === item.id }]"
              :data-testid="`capability-item-${item.id}`"
              @click="selectItem(item.id)"
            >
              <span class="cap-item-head">
                <strong>{{ item.name }}</strong>
                <span class="badge">{{ item.version }}</span>
              </span>
              <span class="cap-item-summary">{{ item.summary }}</span>
              <span class="cap-item-meta">
                本机 · {{ referencedLabelOf(item) }}
              </span>
            </button>
          </aside>

          <div v-if="selected" class="cc-detail" data-testid="capability-detail">
            <div class="detail-head">
              <h3>{{ selected.name }}</h3>
              <span class="badge">{{ selected.version }}</span>
              <span :class="['badge', selected.source === 'local' ? 'local' : 'builtin']">{{ sourceLabelOf(selected) }}</span>
            </div>
            <p class="detail-summary">{{ selected.summary }}</p>
            <p class="detail-id"><code>{{ selected.id }}</code></p>

            <dl class="facts">
              <div>
                <dt>要求</dt>
                <dd>{{ capabilityRequirementLabel(selected) }}</dd>
              </div>
              <div>
                <dt>受管资产</dt>
                <dd>{{ capabilityProvidesLabel(selected.providesSummary) }}</dd>
              </div>
              <div>
                <dt>检查声明</dt>
                <dd>{{ checksLabelOf(selected) }}</dd>
              </div>
              <div>
                <dt>被引用应用</dt>
                <dd>{{ referencedLabelOf(selected) }}</dd>
              </div>
              <div>
                <dt>来源</dt>
                <dd>{{ sourceLabelOf(selected) }}</dd>
              </div>
            </dl>

            <div class="detail-actions">
              <template v-if="selected.source === 'local'">
                <button
                  type="button"
                  class="btn small danger"
                  :disabled="deleting"
                  :data-testid="`capability-delete-${selected.id}`"
                  @click="askRemove(selected)"
                >
                  删除本机能力
                </button>
                <span class="hint">只删除工作台数据目录下的本机副本；不改项目模板。</span>
              </template>
              <span v-else class="hint">内置能力只读，不提供删除（API 返回 403）。</span>
            </div>

            <div v-if="confirmTarget && confirmTarget.id === selected.id" class="confirm" data-testid="capability-delete-confirm">
              <strong>删除本机能力「{{ selected.name }}」？</strong>
              <p>只删除本机副本；仍被应用引用时会被拒绝（请先在应用的「更多 → 应用能力」移除）。</p>
              <div class="confirm-actions">
                <button type="button" class="btn small" :disabled="deleting" @click="confirmTarget = null">取消</button>
                <button
                  type="button"
                  class="btn small danger"
                  :disabled="deleting"
                  data-testid="capability-delete-confirm-ok"
                  @click="confirmRemove"
                >
                  {{ deleting ? '删除中…' : '删除' }}
                </button>
              </div>
            </div>

            <div v-if="deleteConflict" class="conflict" data-testid="capability-delete-conflict">
              <strong>仍被 {{ deleteConflict.apps.length }} 个应用引用：{{ deleteConflict.name }}</strong>
              <ul>
                <li v-for="app in deleteConflict.apps" :key="app.id">
                  <code>{{ app.id }}</code><span>{{ app.name }}</span>
                </li>
              </ul>
              <p>请先在应用「更多 → 应用能力」中移除该能力，再回来删除。</p>
              <button type="button" class="btn small" @click="deleteConflict = null">知道了</button>
            </div>
          </div>

          <div v-else class="cc-detail empty">选择左侧能力查看详情</div>
        </div>

        <footer class="cc-foot">
          <span class="foot-hint">版本只作来源标识；不做升级/回滚。安装/删除只处理本机数据目录，不联网。</span>
          <button type="button" class="btn" @click="close">关闭</button>
        </footer>
      </section>
    </div>
  </Teleport>
</template>

<script setup lang="ts">
/**
 * 能力中心（C3b）
 *
 * - 列表：内置 / 本机；详情显示 requires、受管资产计数、检查声明、被引用应用；
 * - 安装：本机绝对目录 → `POST /api/capabilities/install`；
 * - 删除：仅本机；二次确认；被引用 409 展示应用列表；内置不提供删除入口。
 * - 不做版本升级/回滚。
 */
import { computed, ref, watch } from 'vue'
import { ElMessage } from 'element-plus'
import {
  ApiError,
  deleteCapability,
  installCapability,
  listCapabilities,
  type CapabilityInfo
} from './api'
import {
  capabilityProvidesLabel,
  capabilityRequirementLabel
} from './capability-helpers.js'

const props = defineProps<{ modelValue: boolean }>()
const emit = defineEmits<{ 'update:modelValue': [open: boolean] }>()

const loading = ref(false)
const error = ref('')
const items = ref<CapabilityInfo[]>([])
const selectedId = ref('')
const installOpen = ref(false)
const installPath = ref('')
const installError = ref('')
const installing = ref(false)
const deleting = ref(false)
const confirmTarget = ref<CapabilityInfo | null>(null)
const deleteConflict = ref<{ id: string; name: string; apps: Array<{ id: string; name: string }> } | null>(null)
let loadToken = 0

const builtinItems = computed(() => items.value.filter(item => item.source === 'builtin'))
const localItems = computed(() => items.value.filter(item => item.source === 'local'))
const selected = computed(() => items.value.find(item => item.id === selectedId.value) ?? null)

function sourceLabelOf(item: CapabilityInfo): string {
  return item.source === 'builtin' ? '内置（只读）' : '本机（可删除）'
}

function referencedLabelOf(item: CapabilityInfo): string {
  const apps = Array.isArray(item.referencedApps) ? item.referencedApps : []
  return apps.length ? `${apps.length} 个应用：${apps.join('、')}` : '未被应用引用'
}

function checksLabelOf(item: CapabilityInfo): string {
  const checks = Array.isArray(item.providesSummary?.checks) ? item.providesSummary.checks : []
  return checks.length ? checks.join('、') : '无（只声明，不自动执行）'
}

function selectItem(id: string): void {
  selectedId.value = id
  confirmTarget.value = null
  deleteConflict.value = null
}

function toggleInstall(): void {
  installOpen.value = !installOpen.value
  installError.value = ''
}

async function load(): Promise<void> {
  const token = (loadToken += 1)
  loading.value = true
  error.value = ''
  try {
    const { capabilities } = await listCapabilities()
    if (token !== loadToken) return
    items.value = capabilities
    if (!capabilities.some(item => item.id === selectedId.value)) {
      selectedId.value = capabilities[0]?.id ?? ''
    }
  } catch (err) {
    if (token !== loadToken) return
    error.value = err instanceof Error ? err.message : String(err)
    items.value = []
  } finally {
    if (token === loadToken) loading.value = false
  }
}

async function submitInstall(): Promise<void> {
  if (installing.value) return
  installError.value = ''
  const path = installPath.value.trim()
  if (!path) {
    installError.value = '请输入本机绝对目录（含合法 pack.json）'
    return
  }
  installing.value = true
  try {
    const result = await installCapability(path)
    ElMessage.success(`能力「${result.capability.name}」已安装`)
    installOpen.value = false
    installPath.value = ''
    selectedId.value = result.capability.id
    await load()
  } catch (err) {
    installError.value = err instanceof Error ? err.message : String(err)
  } finally {
    installing.value = false
  }
}

function askRemove(item: CapabilityInfo): void {
  deleteConflict.value = null
  confirmTarget.value = item
}

async function confirmRemove(): Promise<void> {
  const target = confirmTarget.value
  if (!target || deleting.value) return
  deleting.value = true
  deleteConflict.value = null
  try {
    await deleteCapability(target.id)
    ElMessage.success(`能力「${target.name}」已删除`)
    confirmTarget.value = null
    if (selectedId.value === target.id) selectedId.value = ''
    await load()
  } catch (err) {
    if (err instanceof ApiError && err.status === 409 && err.payload?.code === 'capability-referenced') {
      deleteConflict.value = {
        id: target.id,
        name: target.name,
        apps: Array.isArray(err.payload.apps) ? (err.payload.apps as Array<{ id: string; name: string }>) : []
      }
    } else {
      ElMessage.error(err instanceof Error ? err.message : String(err))
    }
  } finally {
    deleting.value = false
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
    installOpen.value = false
    installPath.value = ''
    installError.value = ''
    confirmTarget.value = null
    deleteConflict.value = null
    selectedId.value = ''
    void load()
  }
)
</script>

<style scoped>
.cc-mask {
  position: fixed;
  inset: 0;
  z-index: 3000;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 24px;
  background: var(--rg-overlay);
  font-family: 'Inter', 'Segoe UI', 'PingFang SC', 'Microsoft YaHei', sans-serif;
  color: var(--rg-text);
}
.cc {
  display: flex;
  flex-direction: column;
  width: min(1060px, calc(100vw - 32px));
  height: min(760px, calc(100vh - 40px));
  overflow: hidden;
  background: var(--rg-surface);
  border: 1px solid var(--rg-border);
  border-radius: var(--rg-radius-lg);
  box-shadow: 0 28px 70px rgba(10, 14, 20, 0.34);
}
.cc-head {
  flex-shrink: 0;
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
  padding: 18px 22px 14px;
  border-bottom: 1px solid var(--rg-border);
}
.cc-head h2 {
  margin: 0 0 5px;
  font-size: 17px;
  font-weight: 650;
}
.cc-head p {
  margin: 0;
  max-width: 720px;
  font-size: 12px;
  line-height: 1.6;
  color: var(--rg-text-2);
}
.head-actions {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-shrink: 0;
}
.icon-btn {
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
.install-panel {
  flex-shrink: 0;
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 12px 22px;
  border-bottom: 1px solid var(--rg-border);
  background: var(--rg-surface-2);
}
.install-field {
  display: flex;
  flex-direction: column;
  gap: 5px;
  font-size: 11.5px;
  color: var(--rg-text-2);
}
.install-field input {
  width: 100%;
  border: 1px solid var(--rg-border-strong);
  border-radius: 8px;
  padding: 7px 10px;
  font-size: 12.5px;
  font-family: inherit;
  color: var(--rg-text);
  background: var(--rg-surface);
  outline: none;
}
.install-field input:focus {
  border-color: var(--rg-ai);
  box-shadow: 0 0 0 3px var(--rg-ai-soft);
}
.install-actions {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
}
.hint {
  font-size: 11px;
  line-height: 1.55;
  color: var(--rg-text-3);
}
.cc-error {
  margin: 0;
  font-size: 12px;
  line-height: 1.6;
  color: var(--rg-danger);
  background: var(--rg-danger-soft);
  border: 1px solid var(--rg-danger-border);
  border-radius: 8px;
  padding: 8px 10px;
}
.cc-state {
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 10px;
  padding: 30px;
  font-size: 12.5px;
  color: var(--rg-text-2);
}
.cc-state.error {
  color: var(--rg-danger);
}
.cc-body {
  flex: 1;
  min-height: 0;
  display: grid;
  grid-template-columns: minmax(260px, 320px) minmax(0, 1fr);
}
.cc-list {
  min-height: 0;
  overflow-y: auto;
  padding: 12px;
  border-right: 1px solid var(--rg-border);
  background: var(--rg-surface-2);
}
.group-title {
  margin: 6px 4px;
  font-size: 10.5px;
  font-weight: 600;
  color: var(--rg-text-3);
}
.list-empty {
  margin: 4px 4px 10px;
  font-size: 11.5px;
  line-height: 1.6;
  color: var(--rg-text-3);
}
.cap-item {
  display: flex;
  flex-direction: column;
  gap: 4px;
  width: 100%;
  margin-bottom: 6px;
  padding: 9px 10px;
  border: 1px solid var(--rg-border);
  border-radius: 9px;
  background: var(--rg-surface);
  color: var(--rg-text);
  text-align: left;
  font-family: inherit;
  cursor: pointer;
}
.cap-item:hover {
  border-color: var(--rg-border-strong);
}
.cap-item.on {
  border-color: var(--rg-ink);
  box-shadow: 0 0 0 2px var(--rg-ai-soft);
}
.cap-item-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  min-width: 0;
}
.cap-item-head strong {
  min-width: 0;
  font-size: 12.5px;
  font-weight: 600;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.cap-item-summary {
  font-size: 11px;
  line-height: 1.5;
  color: var(--rg-text-2);
}
.cap-item-meta {
  font-size: 10.5px;
  color: var(--rg-text-3);
  overflow-wrap: anywhere;
}
.badge {
  flex-shrink: 0;
  font-size: 10px;
  color: var(--rg-text-2);
  background: var(--rg-fill-2);
  border-radius: 999px;
  padding: 1px 7px;
}
.badge.local {
  color: var(--rg-ok);
  background: var(--rg-ok-soft);
}
.badge.builtin {
  color: var(--rg-text-2);
  background: var(--rg-fill-2);
}
.cc-detail {
  min-height: 0;
  overflow-y: auto;
  padding: 18px 22px 24px;
}
.cc-detail.empty {
  display: flex;
  align-items: center;
  justify-content: center;
  color: var(--rg-text-3);
  font-size: 12px;
}
.detail-head {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}
.detail-head h3 {
  margin: 0;
  font-size: 15px;
  font-weight: 650;
}
.detail-summary {
  margin: 8px 0 6px;
  font-size: 12px;
  line-height: 1.65;
  color: var(--rg-text-2);
}
.detail-id {
  margin: 0 0 14px;
}
.facts {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 220px), 1fr));
  gap: 10px;
  margin: 0 0 16px;
}
.facts > div {
  border: 1px solid var(--rg-border);
  border-radius: 9px;
  background: var(--rg-surface-2);
  padding: 9px 11px;
  min-width: 0;
}
.facts dt {
  font-size: 10px;
  color: var(--rg-text-3);
}
.facts dd {
  margin: 3px 0 0;
  font-size: 12px;
  line-height: 1.6;
  color: var(--rg-text);
  overflow-wrap: anywhere;
}
.detail-actions {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
}
.confirm,
.conflict {
  margin-top: 14px;
  border: 1px solid var(--rg-border);
  border-radius: 10px;
  background: var(--rg-surface-2);
  padding: 12px 14px;
  font-size: 12px;
  line-height: 1.65;
  color: var(--rg-text-2);
}
.confirm {
  border-color: var(--rg-danger-border);
  background: var(--rg-danger-soft);
  color: var(--rg-text);
}
.confirm p,
.conflict p {
  margin: 6px 0 0;
  font-size: 11.5px;
  color: var(--rg-text-2);
}
.confirm-actions {
  display: flex;
  gap: 8px;
  margin-top: 10px;
}
.conflict {
  border-color: var(--rg-warn-soft);
  background: var(--rg-warn-soft);
  color: var(--rg-warn);
}
.conflict ul {
  list-style: none;
  margin: 8px 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.conflict li {
  display: flex;
  align-items: center;
  gap: 8px;
  color: var(--rg-text);
  font-size: 11.5px;
}
.cc-foot {
  flex-shrink: 0;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 11px 22px;
  border-top: 1px solid var(--rg-border);
  background: var(--rg-surface);
}
.foot-hint {
  font-size: 11px;
  line-height: 1.55;
  color: var(--rg-text-3);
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
.btn.small.danger {
  color: var(--rg-danger);
  border-color: var(--rg-danger-border);
}
.btn.small.danger:hover:not(:disabled) {
  background: var(--rg-danger-soft);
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
@media (max-width: 860px) {
  .cc-mask {
    padding: 0;
  }
  .cc {
    width: 100%;
    height: 100%;
    border-radius: 0;
  }
  .cc-body {
    grid-template-columns: minmax(0, 1fr);
  }
  .cc-list {
    max-height: 40vh;
    border-right: none;
    border-bottom: 1px solid var(--rg-border);
  }
}
</style>
