/**
 * 能力包（C1b）：共享类型
 *
 * 包分 `base`（技术基座，应用单选）与 `capability`（能力包，应用多选）。
 * 选择权威是应用工作区文件 `docs/capabilities.json`；`app_settings` 只是镜像。
 * 本文件只放类型与领域错误，不做 I/O。
 */

export type CapabilityPackKind = 'base' | 'capability'

export type CapabilityPackSource = 'builtin' | 'local'

/** `provides.checks` 的检查声明（只记录，永不自动执行） */
export interface CapabilityCheck {
  id: string
  kind?: string
  command?: string
  paths?: string[]
  [key: string]: unknown
}

/** 显式来源/目标映射（`e2e` / `capabilityDocs`） */
export interface CapabilityExplicitTarget {
  from: string
  to: string
}

export interface CapabilityProvides {
  /** 目录或文件清单（显式路径，不支持 glob） */
  skills?: string[]
  plugins?: string[]
  pluginConfig?: string[]
  scripts?: string[]
  docs?: string[]
  tests?: string[]
  /** 显式 `{from,to}`：from 在包内，to 相对应用根 */
  e2e?: CapabilityExplicitTarget[]
  capabilityDocs?: CapabilityExplicitTarget[]
  /** 检查声明：只写入清单/文档，不执行命令 */
  checks?: CapabilityCheck[]
  /** 未知 section 允许存在（只 warning）；base 的扩展字段也说说明于此 */
  [section: string]: unknown
}

export interface CapabilityRequires {
  base?: string[]
  runtime?: string[]
}

export interface CapabilityManifest {
  schemaVersion: number
  kind: CapabilityPackKind
  id: string
  name: string
  version: string
  summary: string
  /** base 必填（如 `eos-9`）；capability 可省略 */
  runtime?: string
  requires?: CapabilityRequires
  provides: CapabilityProvides
  /** base 的扩展字段（backend/frontend/configSchema/...）保留原文 */
  [key: string]: unknown
}

export interface CapabilityRef {
  id: string
  version?: string
}

/** 应用能力选择（`docs/capabilities.json`） */
export interface CapabilitySelection {
  schemaVersion: number
  base: CapabilityRef
  capabilities: CapabilityRef[]
}

/** 基座描述（内置 `eos-app` 静态描述 + 未来 `templates/bases` 包） */
export interface BaseDescriptor {
  kind: 'base'
  id: string
  name: string
  version: string
  runtime: string
  summary: string
  source: CapabilityPackSource
  /** 包目录；静态内置描述符为 null */
  dir: string | null
}

/** 能力域错误：路由/CLI 统一映射 4xx（默认 400）；`extra` 作为响应附加字段返回 */
export class CapabilityError extends Error {
  readonly status: number
  readonly extra: Record<string, unknown> | null

  constructor(message: string, status = 400, extra?: Record<string, unknown>) {
    super(message)
    this.name = 'CapabilityError'
    this.status = status
    this.extra = extra ?? null
  }
}
