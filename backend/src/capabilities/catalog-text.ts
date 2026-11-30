/**
 * 能力包（C4）：prompt 能力目录文本构造（纯函数，无 IO/DB 依赖）
 *
 * 需求/设计/开发三视图共用；只给短摘要（能力入口 + 索引路径），
 * 不复述 skill 细则。抽成纯函数便于 token 实测与单测（`capabilityCatalogForApp` 调它）。
 */

/** 约 500 token 的安全上限（按字符保守截断；C4 实测口径见 token-budget） */
export const CAPABILITY_CATALOG_MAX_CHARS = 2000

export interface CapabilityCatalogEntry {
  id: string
  name?: string
  version?: string
}

/** 能力目录文本（未截断）；能力包缺失时只写 id */
export function capabilityCatalogText(entries: CapabilityCatalogEntry[], baseId: string): string {
  const labels = entries.map(entry =>
    entry.name && entry.version ? `${entry.id}（${entry.name} v${entry.version}）` : entry.id
  )
  return `已启用能力：${labels.join('、')}（基座 ${baseId}）。入口与路由见 docs/capabilities/index.md；开发前先按能力入口判断范围，再按需加载对应 skill。`
}

/** 按安全上限截断（保持与旧 `capabilityCatalogForApp` 逐字一致） */
export function truncateCapabilityCatalog(text: string): string {
  return text.length > CAPABILITY_CATALOG_MAX_CHARS ? text.slice(0, CAPABILITY_CATALOG_MAX_CHARS) : text
}
