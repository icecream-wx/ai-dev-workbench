/**
 * 能力包（C1b）：prompt 能力目录
 *
 * 需求/设计/开发三视图共用；只给短摘要（能力入口 + 索引路径），
 * 不复述 skill 细则。无能力时返回空串，`buildViewPrompt` 输出与旧行为完全一致。
 *
 * C4：文本构造抽到 `catalog-text.ts`（纯函数，无 DB 依赖，供 token 实测复用）；
 * 本文件继续负责读应用选择 + 注册表。
 */
import path from 'node:path'
import { config } from '../config'
import { readAppCapabilities, readCapabilitiesMirror } from './selection'
import { getCapabilityPack } from './registry'
import {
  CAPABILITY_CATALOG_MAX_CHARS,
  capabilityCatalogText,
  truncateCapabilityCatalog,
  type CapabilityCatalogEntry
} from './catalog-text'

export { CAPABILITY_CATALOG_MAX_CHARS, capabilityCatalogText, truncateCapabilityCatalog }
export type { CapabilityCatalogEntry }

export function capabilityCatalogForApp(appId: string, options: { appDir?: string } = {}): string {
  const appDir = options.appDir ?? path.join(config.projectsDir, appId)
  const selection = readAppCapabilities(appDir) ?? readCapabilitiesMirror(appId)
  if (!selection || !selection.capabilities.length) return ''
  const entries: CapabilityCatalogEntry[] = []
  for (const ref of selection.capabilities) {
    const pack = getCapabilityPack(ref.id)
    entries.push(
      pack
        ? { id: ref.id, name: pack.manifest.name, version: pack.manifest.version }
        : { id: ref.id }
    )
  }
  return truncateCapabilityCatalog(capabilityCatalogText(entries, selection.base.id))
}
