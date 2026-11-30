/**
 * 设计一致性静态检查（应用级，D1 去模块；只读）
 *
 * 规则只有一份：`templates/agent/skills/adw-frontend-implementation/scripts/lib/fidelity-core.cjs`
 * （应用内 `.opencode/skills/.../scripts/lib/fidelity-core.cjs` 是同一份分发副本）。
 * 后端 API 与 CLI 输出字段一致：checks / summary / generatedAt / designSystem。
 *
 * - 应用不存在 → 404；应用目录缺失 → 409；
 * - 无设计 → 200 + `{ empty: true, reason }`（不 500）；
 * - 文件缺失/JSON 损坏由核心降级为 warn/fail。
 * - C4：**21 项**（14 项设计一致性 + 7 项能力/平台检查，后者只可能 pass/warn）；
 *   从注册表取当前选择基座目录传入核心做 `base-cleanliness`（旧应用无选择文件时不传 → warn）。
 */
import fs from 'node:fs'
import path from 'node:path'
import { db } from '../db'
import { appDirOf } from '../apps/scaffold'
import { readAppCapabilities } from '../capabilities/selection'
import { getBasePack } from '../capabilities/registry'

export type FidelityStatus = 'pass' | 'warn' | 'fail'

export interface FidelityCheck {
  id: string
  label: string
  status: FidelityStatus
  evidence: string
  hint?: string
}

export interface FidelitySummary {
  pass: number
  warn: number
  fail: number
  total: number
  status: FidelityStatus
}

export interface FidelityDesignSystem {
  exists: boolean
  valid?: boolean
  pack?: string
  applicationType?: string
  style?: string
  styleName?: string
  pageCount: number
  blueprintRoot?: string
}

export interface DesignFidelityReport {
  appId: string
  schemaVersion: number
  ok: boolean
  empty: boolean
  reason?: string
  generatedAt: string
  designSystem: FidelityDesignSystem
  checks: FidelityCheck[]
  summary: FidelitySummary
}

type CoreReport = Omit<DesignFidelityReport, 'appId'>

interface FidelityCore {
  runFidelityCheck: (input: { appDir: string; baseDir?: string }) => CoreReport
}

const REPO_CORE = path.resolve(
  __dirname,
  '../../../templates/agent/skills/adw-frontend-implementation/scripts/lib/fidelity-core.cjs'
)

function appCoreOf(appDir: string): string {
  return path.join(appDir, '.opencode', 'skills', 'adw-frontend-implementation', 'scripts', 'lib', 'fidelity-core.cjs')
}

function httpError(status: number, message: string): Error & { status: number } {
  const error = new Error(message) as Error & { status: number }
  error.status = status
  return error
}

let cachedCore: FidelityCore | null = null

/** 优先使用工作台内置规则，保证 API 与仓库脚本同版本；缺失时回退应用内分发副本 */
function loadCore(appDir: string): FidelityCore {
  if (cachedCore) return cachedCore
  const candidates = [REPO_CORE, appCoreOf(appDir)]
  for (const file of candidates) {
    if (!fs.existsSync(file)) continue
    try {
      cachedCore = require(file) as FidelityCore
      return cachedCore
    } catch (error) {
      throw httpError(
        500,
        `一致性检查脚本加载失败（${path.basename(file)}）：${error instanceof Error ? error.message : String(error)}`
      )
    }
  }
  throw httpError(500, '一致性检查脚本缺失：templates/agent/skills/adw-frontend-implementation/scripts/lib/fidelity-core.cjs')
}

export interface DesignFidelityOptions {
  /** 测试可注入应用目录；默认 projects/<appId> */
  appDir?: string
}

/**
 * 运行一致性检查（应用级）。只读，不写文件、不启动 opencode、不调用模型。
 */
export function runDesignFidelity(appId: string, options: DesignFidelityOptions = {}): DesignFidelityReport {
  const row = db.prepare('SELECT id FROM apps WHERE id = ?').get(appId) as { id: string } | undefined
  if (!row) throw httpError(404, `应用不存在：${appId}`)

  const appDir = options.appDir ?? appDirOf(appId)
  if (!fs.existsSync(appDir)) throw httpError(409, `应用目录不存在：${appDir}`)

  const core = loadCore(appDir)
  // 当前选择基座目录（旧应用无 docs/capabilities.json → 不传，核心只 warn）
  const selection = readAppCapabilities(appDir)
  const baseDir = selection ? getBasePack(selection.base.id)?.dir : undefined
  const report = core.runFidelityCheck({ appDir, ...(baseDir ? { baseDir } : {}) })
  return { appId, ...report }
}
