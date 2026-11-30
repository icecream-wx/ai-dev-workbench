/**
 * 能力包（C3b）：注册表 API
 *
 * - `GET /api/bases`：基座列表（含 configSchema/secrets，供新建应用直接渲染）
 * - `GET /api/bases/:id`：基座 manifest + source
 * - `GET /api/capabilities`：能力列表 + 后端默认能力 `defaults`
 * - `GET /api/capabilities/:id`：能力 manifest + referencedApps
 * - `POST /api/capabilities/install`：从本机绝对目录安装（原子；不执行包内脚本）
 * - `DELETE /api/capabilities/:id`：删除本机能力（内置 403、被引用 409）
 *
 * 不返回包内绝对路径与堆栈。错误统一走 `CapabilityError.status`
 * （无效 id/不存在 → 404，冲突/被引用 → 409，内置只读 → 403，其它 400/500）。
 */
import path from 'node:path'
import { Router, type NextFunction, type Request, type Response } from 'express'
import {
  getBasePack,
  getCapabilityPack,
  listBaseDescriptors,
  listCapabilityPacks,
  referencedApps,
  type CapabilityPackInfo
} from './registry'
import { DEFAULT_CAPABILITY_IDS } from './selection'
import { installCapabilityFromDir, removeLocalCapability } from './local-packs'
import { CapabilityError, type CapabilityManifest } from './types'

export const capabilityRoutes = Router()

function arrayOf(value: unknown): unknown[] {
  return Array.isArray(value) ? value : []
}

function stringsOf(value: unknown): string[] {
  return arrayOf(value).filter((item): item is string => typeof item === 'string' && Boolean(item))
}

export interface ProvidesSummary {
  skills: number
  plugins: number
  pluginConfig: number
  scripts: number
  docs: number
  tests: number
  e2e: number
  capabilityDocs: number
  /** 只声明的检查 id（永不在此执行） */
  checks: string[]
}

/** `provides` 的计数摘要（UI 展示用；不展开文件清单） */
export function summarizeProvides(manifest: CapabilityManifest): ProvidesSummary {
  const provides = manifest.provides ?? {}
  return {
    skills: arrayOf(provides.skills).length,
    plugins: arrayOf(provides.plugins).length,
    pluginConfig: arrayOf(provides.pluginConfig).length,
    scripts: arrayOf(provides.scripts).length,
    docs: arrayOf(provides.docs).length,
    tests: arrayOf(provides.tests).length,
    e2e: arrayOf(provides.e2e).length,
    capabilityDocs: arrayOf(provides.capabilityDocs).length,
    checks: arrayOf(provides.checks)
      .map(item => (item && typeof item === 'object' ? String((item as { id?: unknown }).id ?? '').trim() : ''))
      .filter(Boolean)
  }
}

function requiresOf(manifest: CapabilityManifest): { base: string[]; runtime: string[] } {
  const requires = manifest.requires ?? {}
  return {
    base: stringsOf(requires.base),
    runtime: stringsOf(requires.runtime)
  }
}

/** 能力摘要（注册表/应用能力接口共用；不含包内目录） */
export function capabilitySummary(pack: CapabilityPackInfo): Record<string, unknown> {
  const manifest = pack.manifest
  return {
    id: manifest.id,
    name: manifest.name,
    version: manifest.version,
    summary: manifest.summary,
    kind: manifest.kind,
    source: pack.source,
    requires: requiresOf(manifest),
    providesSummary: summarizeProvides(manifest),
    referencedApps: referencedApps(manifest.id)
  }
}

// ---- 基座 ----

/** 列表只包含可实际用于创建应用的基座包（存在且 manifest 校验通过） */
capabilityRoutes.get('/bases', (_req: Request, res: Response) => {
  const bases = []
  for (const descriptor of listBaseDescriptors()) {
    const pack = getBasePack(descriptor.id)
    if (!pack) continue
    const provides = pack.manifest.provides ?? {}
    bases.push({
      id: pack.manifest.id,
      name: pack.manifest.name,
      version: pack.manifest.version,
      runtime: pack.manifest.runtime ?? descriptor.runtime,
      summary: pack.manifest.summary,
      source: pack.source,
      configSchema: arrayOf(provides.configSchema),
      secrets: stringsOf(provides.secrets)
    })
  }
  res.json({ bases })
})

capabilityRoutes.get('/bases/:id', (req: Request, res: Response) => {
  const pack = getBasePack(req.params.id)
  if (!pack) throw new CapabilityError(`基座不存在：${req.params.id}`, 404)
  res.json({ base: pack.manifest, source: pack.source })
})

// ---- 能力 ----

capabilityRoutes.get('/capabilities', (_req: Request, res: Response) => {
  const listed = listCapabilityPacks()
  res.json({
    capabilities: listed.packs.map(capabilitySummary),
    defaults: [...DEFAULT_CAPABILITY_IDS]
  })
})

capabilityRoutes.get('/capabilities/:id', (req: Request, res: Response) => {
  const pack = getCapabilityPack(req.params.id)
  if (!pack) throw new CapabilityError(`能力包不存在：${req.params.id}`, 404)
  res.json({
    capability: {
      ...pack.manifest,
      source: pack.source,
      providesSummary: summarizeProvides(pack.manifest),
      referencedApps: referencedApps(pack.manifest.id)
    }
  })
})

/**
 * C3b：从本机绝对目录安装能力包。
 * body `{ path }`；只做本机复制（不联网、不执行包内脚本），返回摘要（不含绝对路径）。
 */
capabilityRoutes.post('/capabilities/install', (req: Request, res: Response) => {
  const body = (req.body ?? {}) as Record<string, unknown>
  const raw = typeof body.path === 'string' ? body.path.trim() : ''
  if (!raw) throw new CapabilityError('path 需要为本机绝对目录')
  if (!path.isAbsolute(raw)) throw new CapabilityError(`path 需要为本机绝对目录：${raw}`)
  const pack = installCapabilityFromDir(raw)
  res.json({ ok: true, capability: capabilitySummary(pack) })
})

/** C3b：删除本机能力包（内置 403；被应用引用 409 + 应用列表） */
capabilityRoutes.delete('/capabilities/:id', (req: Request, res: Response) => {
  res.json(removeLocalCapability(req.params.id))
})

/** `/api/bases` 与 `/api/capabilities` 的统一错误出口（不返回堆栈；携带 409 附加字段） */
export function capabilitiesErrorHandler(
  error: unknown,
  _req: Request,
  res: Response,
  next: NextFunction
): void {
  if (res.headersSent) {
    next(error)
    return
  }
  const status = error instanceof CapabilityError && Number.isInteger(error.status) ? error.status : 500
  const message = error instanceof Error ? error.message : String(error)
  res.status(status).json({
    error: message,
    ...(error instanceof CapabilityError ? (error.extra ?? {}) : {})
  })
}
