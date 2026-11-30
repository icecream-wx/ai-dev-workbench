/**
 * 应用/产物 API 客户端
 *
 * DB 只存应用与模板默认值；产物（单需求文档 / entities.json / pages.json）以文件为准，
 * 通过 `/api/apps/:id/artifacts` 读取、`/api/apps/:id/events` 监听变化。
 */
import { appRoute, isAppView, viewFromStatus, viewLabel } from './view-helpers.js'
import type { DesignStyle } from '../shared/design-system-api'

export { appRoute, isAppView, viewFromStatus, viewLabel }

export type AppView = 'requirements' | 'design' | 'development'
export type AppStatus = AppView | 'completed'

/** 应用 payload 中的设计系统摘要（P7-1 后端 `designSystem` 字段） */
export interface AppDesignSystemSummary {
  pack: { id: string; name: string; version: string; source: 'builtin' | 'custom' } | null
  /** P7-7c：自定义模板来源（内置为 null/缺省） */
  origin?: { kind: 'custom'; draftId: string; baseApplicationType: string } | null
  applicationType: {
    id: string
    name: string
    category: string
    description: string
    structure: string
    defaultStyle: string
    pageCount: number
  } | null
  style: DesignStyle | null
  pageCount: number
  source: string
}

export interface AppInfo {
  id: string
  name: string
  description: string | null
  dir: string
  backendPort: number
  status: AppStatus
  requirementTemplateId: string
  requirementTemplateName: string
  /** 应用设计系统摘要（pack × 应用类型 × 风格），始终解析 */
  designSystem?: AppDesignSystemSummary | null
  /** 技术基座（C3a；旧应用可为 null） */
  base?: string | null
  /** 已启用能力包 id（C3a；旧应用为 []） */
  capabilities?: string[]
  createdAt: string
  updatedAt: string
}

/** 基座 configSchema 项（后端 `pack.json` 原样返回；group/type 供 UI 渲染） */
export interface BaseConfigSchemaItem {
  key: string
  label?: string
  /** string | secret | number（历史值也可能缺省） */
  type?: string
  /** platform | dev | backend | mail（可缺省） */
  group?: string
  default?: string | number | boolean
  [field: string]: unknown
}

export interface BaseDescriptorInfo {
  id: string
  name: string
  version: string
  runtime: string
  summary: string
  source: 'builtin' | 'local'
  configSchema: BaseConfigSchemaItem[]
  secrets: string[]
}

export interface CapabilityRequires {
  base: string[]
  runtime: string[]
}

export interface CapabilityProvidesSummary {
  skills: number
  plugins: number
  pluginConfig: number
  scripts: number
  docs: number
  tests: number
  e2e: number
  capabilityDocs: number
  checks: string[]
}

export interface CapabilityInfo {
  id: string
  name: string
  version: string
  summary: string
  kind: 'capability'
  source: 'builtin' | 'local'
  requires: CapabilityRequires
  providesSummary: CapabilityProvidesSummary
  referencedApps: string[]
}

/** 应用能力选择（`docs/capabilities.json` 原文） */
export interface AppCapabilitySelection {
  schemaVersion: number
  base: { id: string; version?: string }
  capabilities: Array<{ id: string; version?: string }>
}

/** 应用能力选择里未安装的能力（后端只给 id + missing） */
export interface AppCapabilityMissing {
  id: string
  missing: true
}

export interface AppCapabilityBaseInfo {
  id: string
  name: string
  version: string
  runtime: string
  source: 'builtin' | 'local'
  summary: string
}

/** GET /apps/:id/capabilities（旧应用 selection:null） */
export interface AppCapabilitiesResponse {
  appId: string
  selection: AppCapabilitySelection | null
  base: AppCapabilityBaseInfo | null
  capabilities: Array<CapabilityInfo | AppCapabilityMissing>
  /** 可用能力包（内置 + 本机） */
  packs: CapabilityInfo[]
  defaults: string[]
  warnings: string[]
}

export interface UpdateAppCapabilitiesResult {
  selection: AppCapabilitySelection
  warnings: string[]
  installed: string[]
}

export interface ArtifactError {
  file: string
  path: string
  message: string
  expected?: string
}

export interface RequirementEpicStory {
  id: string
  title: string
}

export interface RequirementEpic extends RequirementEpicStory {
  stories: RequirementEpicStory[]
}

export interface RequirementArtifact {
  exists: boolean
  file: string
  title: string
  template: string
  sections: Array<{ key: string; title: string; level: number; markdown: string }>
  epics: RequirementEpic[]
  errors: ArtifactError[]
  warnings: string[]
}

export interface DesignPrototypePageArtifact {
  id: string
  file: string
  hash: string
  pageSet?: string
}

export interface DesignPrototypeArtifact {
  designHash: string
  styleId: string
  exportedAt: string
  stale: boolean
  pages: DesignPrototypePageArtifact[]
}

export interface EntitiesArtifact {
  exists: boolean
  file: string
  schemaVersion?: number
  entities: unknown[]
  relations: unknown[]
  errors: ArtifactError[]
  warnings: string[]
  hash: string
}

export interface PagesArtifact {
  exists: boolean
  file: string
  schemaVersion?: number
  pageSets: unknown[]
  pages: unknown[]
  pageCount: number
  errors: ArtifactError[]
  warnings: string[]
  hash: string
}

export interface ApiDesignInterface {
  id: string
  method: string
  path: string
  name?: string
  operation?: string
  epic?: string
  page?: string
  entity?: string
  permission?: string
}

export interface ApiDesignPageActionCoverage {
  pageSet: string
  epic?: string
  page: string
  action: string
  interface: string
  covered: boolean
}

export interface ApiDesignEntityCoverage {
  entity: string
  list: string
  detail: string
  create: string
  update: string
  delete: string
  missing: string[]
}

export interface ApiDesignArtifact {
  exists: boolean
  file: string
  schemaVersion?: number
  /** 原始 Markdown（设计视图渲染用） */
  markdown: string
  interfaces: ApiDesignInterface[]
  byEpic: Array<{ epic: string; count: number }>
  errors: ArtifactError[]
  warnings: string[]
  coverage: {
    pageActions: ApiDesignPageActionCoverage[]
    entities: ApiDesignEntityCoverage[]
  }
}

export interface ArtifactsResponse {
  appId: string
  requirement: RequirementArtifact
  entities: EntitiesArtifact
  pages: PagesArtifact
  /** P6-3：设计参考包（只读；无 manifest 时省略） */
  prototypes?: DesignPrototypeArtifact
  brief: { exists: boolean; file: string }
  tokens: { exists: boolean; styleId?: string }
  /** 开发对照表状态（只读；应用级） */
  uiCheck: { exists: boolean; file: string; status: 'missing' | 'skeleton' | 'filled' }
  /** D2：接口设计文档（无文件时 exists:false） */
  apiDesign: ApiDesignArtifact
  errors: ArtifactError[]
  hashes: Record<string, string>
  /** sha256(entities.json + pages.json + design-system.json) */
  designHash: string
}

/** GET /apps/:id/templates：应用默认需求模板解析（只读，模板删除时后端回退默认） */
export interface AppTemplatesResponse {
  requirement: { id: string; name: string }
}

export interface CreateAppInput {
  id: string
  name: string
  description?: string
  backendPort?: number
  requirementTemplateId?: string
  designPack?: string
  designApplicationType?: string
  designStyle?: string
  /** 技术基座（默认 eos-app；C3a） */
  base?: string
  /** 能力包（永远显式数组；C3a；[] = 不启用能力） */
  capabilities?: string[]
  /** 基座配置（configSchema 同名 key；字符串值；C3a） */
  config?: Record<string, string>
  /** 旧字段：仍兼容，后端优先级低于 config */
  eosSysKey?: string
  dbHost?: string
  dbPort?: string
  dbName?: string
  dbUser?: string
  dbPassword?: string
  mailHost?: string
  mailUsername?: string
  mailPassword?: string
}

export class ApiError extends Error {
  readonly status: number
  /** 4xx/5xx 响应体（错误透传：如 409 capability-referenced 的 apps） */
  readonly payload: Record<string, unknown> | null

  constructor(status: number, message: string, payload?: Record<string, unknown> | null) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.payload = payload ?? null
  }
}

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  const res = await fetch(`/api${path}`, {
    method,
    headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body)
  })
  const text = await res.text()
  let data: unknown = null
  try {
    data = text ? JSON.parse(text) : null
  } catch {
    data = null
  }
  if (!res.ok) {
    const payload = (data ?? {}) as { error?: unknown }
    throw new ApiError(
      res.status,
      typeof payload.error === 'string' ? payload.error : `请求失败（HTTP ${res.status}）`,
      data && typeof data === 'object' && !Array.isArray(data) ? (data as Record<string, unknown>) : null
    )
  }
  return data as T
}

export async function listApps(): Promise<AppInfo[]> {
  const data = await request<{ apps?: AppInfo[] }>('GET', '/apps')
  return Array.isArray(data.apps) ? data.apps : []
}

export async function getApp(id: string): Promise<AppInfo> {
  const data = await request<{ app: AppInfo }>('GET', `/apps/${encodeURIComponent(id)}`)
  return data.app
}

export async function createApp(input: CreateAppInput): Promise<AppInfo> {
  const data = await request<{ app: AppInfo }>('POST', '/apps', input)
  return data.app
}

/** C3a：技术基座列表（只读；含 configSchema 供新建应用直接渲染） */
export async function listBases(): Promise<BaseDescriptorInfo[]> {
  const data = await request<{ bases?: BaseDescriptorInfo[] }>('GET', '/bases')
  return Array.isArray(data.bases) ? data.bases : []
}

/** C3a：能力包列表 + 后端默认能力（新建应用默认勾选） */
export async function listCapabilities(): Promise<{ capabilities: CapabilityInfo[]; defaults: string[] }> {
  const data = await request<{ capabilities?: CapabilityInfo[]; defaults?: string[] }>('GET', '/capabilities')
  return {
    capabilities: Array.isArray(data.capabilities) ? data.capabilities : [],
    defaults: Array.isArray(data.defaults) ? data.defaults.filter((id): id is string => typeof id === 'string') : []
  }
}

/** C3b：从本机绝对目录安装能力包（不联网、不执行包内脚本） */
export async function installCapability(path: string): Promise<{ ok: true; capability: CapabilityInfo }> {
  return request<{ ok: true; capability: CapabilityInfo }>('POST', '/capabilities/install', { path })
}

/** C3b：删除本机能力包（内置 403；被引用 409，payload.apps 为引用应用） */
export async function deleteCapability(id: string): Promise<{ ok: true }> {
  return request<{ ok: true }>('DELETE', `/capabilities/${encodeURIComponent(id)}`)
}

/** C3b：应用能力（选择文件权威；旧应用 selection:null） */
export async function getAppCapabilities(appId: string): Promise<AppCapabilitiesResponse> {
  return request<AppCapabilitiesResponse>('GET', `/apps/${encodeURIComponent(appId)}/capabilities`)
}

/** C3b：更新应用能力（基座固定；未知/不兼容 400） */
export async function updateAppCapabilities(
  appId: string,
  capabilities: string[]
): Promise<UpdateAppCapabilitiesResult> {
  return request<UpdateAppCapabilitiesResult>('PATCH', `/apps/${encodeURIComponent(appId)}/capabilities`, {
    capabilities
  })
}

/** 删除应用：只删本地目录/登记/会话，不处理远端资源 */
export async function deleteApp(id: string): Promise<void> {
  await request<{ ok: true }>('DELETE', `/apps/${encodeURIComponent(id)}?confirm=true`)
}

/** 视图标签（无门禁语义） */
export async function setAppView(id: string, view: AppView): Promise<void> {
  await request('PATCH', `/apps/${encodeURIComponent(id)}/status`, { status: view })
}

// ---- 产物 ----

export async function getArtifacts(appId: string): Promise<ArtifactsResponse> {
  return request<ArtifactsResponse>('GET', `/apps/${encodeURIComponent(appId)}/artifacts`)
}

export interface PrototypePackagePayload {
  designHash: string
  styleId: string
  pages: Array<{ id: string; pageSet?: string; dataUrl: string }>
}

export interface PrototypePackageManifest {
  designHash: string
  styleId: string
  exportedAt: string
  pages: Record<string, { file: string; hash: string; exportedAt: string }>
}

/** P6-3 / D1：上传原型 PNG（应用级；工作台写 manifest/tokens；designHash 不匹配返回 409） */
export async function savePrototypePackage(
  appId: string,
  payload: PrototypePackagePayload
): Promise<{ ok: true; manifest: PrototypePackageManifest }> {
  return request<{ ok: true; manifest: PrototypePackageManifest }>(
    'POST',
    `/apps/${encodeURIComponent(appId)}/design/prototypes`,
    payload
  )
}

/** 应用默认模板（需求/原型），只读解析 */
export async function getAppTemplates(appId: string): Promise<AppTemplatesResponse> {
  return request<AppTemplatesResponse>('GET', `/apps/${encodeURIComponent(appId)}/templates`)
}

/** 单需求文档：文件缺失时生成骨架（已存在不覆盖） */
export interface RequirementDocResult {
  created: boolean
  skipped: boolean
  file: string
  reason?: string
  warnings: string[]
  requirement: RequirementArtifact
}

export async function ensureRequirementDocument(appId: string): Promise<RequirementDocResult> {
  return request<RequirementDocResult>('POST', `/apps/${encodeURIComponent(appId)}/requirements-document`)
}

export interface ArtifactEventConnection {
  close: () => void
}

/** docs/ 变化 SSE；后端推送 `artifacts-changed {paths, hashes}` */
export function connectArtifactEvents(
  appId: string,
  onEvent: (event: Record<string, unknown>) => void,
  onConnection?: (state: 'connecting' | 'open' | 'error' | 'closed') => void
): ArtifactEventConnection {
  const source = new EventSource(`/api/apps/${encodeURIComponent(appId)}/events`)
  source.onopen = () => onConnection?.('open')
  source.onmessage = message => {
    try {
      onEvent(JSON.parse(message.data) as Record<string, unknown>)
    } catch {
      // 忽略心跳/非 JSON
    }
  }
  source.onerror = () => onConnection?.('error')
  return {
    close: () => {
      source.close()
      onConnection?.('closed')
    }
  }
}
