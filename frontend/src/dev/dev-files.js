/**
 * 开发视图「文件变化」聚合（D2 纯函数）
 *
 * - 以 `item.diff.path` 为主：同路径多次出现累加 `added/removed`，模式取最后一次 diff；
 * - 无 diff 的写入类工具（write/edit/patch/multiedit/apply_patch）用 `item.target` 作为路径，
 *   行数记 0（不猜测内容），同路径保留首次出现的模式；
 * - 顺序按首次出现（Map 插入顺序），结果确定。
 */

export const CHANGED_FILE_LIMIT = 200

const WRITE_TOOLS = new Set(['write', 'edit', 'patch', 'multiedit', 'apply_patch'])

function finite(value) {
  const numeric = Number(value)
  return Number.isFinite(numeric) && numeric > 0 ? Math.floor(numeric) : 0
}

function modeLabel(mode) {
  return mode === 'create' ? '新建' : '修改'
}

/**
 * 从开发会话 steps 聚合文件变化。
 * @param {Array<{ items?: Array<Record<string, any>> }>} steps
 * @returns {Array<{ path: string, mode: string, added: number, removed: number }>}
 */
export function aggregateChangedFiles(steps) {
  const files = new Map()
  for (const step of Array.isArray(steps) ? steps : []) {
    for (const item of Array.isArray(step?.items) ? step.items : []) {
      const diff = item?.diff
      if (diff?.path) {
        const path = String(diff.path)
        const entry = files.get(path) ?? { path, mode: '', added: 0, removed: 0 }
        entry.mode = modeLabel(diff.mode)
        entry.added += finite(diff.added)
        entry.removed += finite(diff.removed)
        files.set(path, entry)
      } else if (WRITE_TOOLS.has(item?.name) && item?.target) {
        const path = String(item.target)
        if (!files.has(path)) files.set(path, { path, mode: '写入', added: 0, removed: 0 })
      }
    }
  }
  return [...files.values()]
}

function deltaLabel(added, removed) {
  const parts = []
  if (added > 0) parts.push(`+${added}`)
  if (removed > 0) parts.push(`-${removed}`)
  return parts.join(' ')
}

/** 单文件行摘要：`+A -D`（为 0 的部分省略；都为 0 返回空串） */
export function fileDeltaLabel(entry) {
  return deltaLabel(finite(entry?.added), finite(entry?.removed))
}

/**
 * 汇总：文件总数 + 总增删；列表最多展示最近 limit 条。
 * @param {Array<{ path: string, mode: string, added: number, removed: number }>} entries
 * @param {number} limit
 */
export function summarizeChangedFiles(entries, limit = CHANGED_FILE_LIMIT) {
  const list = Array.isArray(entries) ? entries : []
  const total = list.length
  const added = list.reduce((sum, entry) => sum + finite(entry?.added), 0)
  const removed = list.reduce((sum, entry) => sum + finite(entry?.removed), 0)
  const truncated = total > limit
  return {
    total,
    added,
    removed,
    truncated,
    shown: truncated ? list.slice(-limit) : list
  }
}

/** 主卡/详情头部摘要：`无变化` / `N 个文件 · +A -D` */
export function changedFilesSummaryLabel(summary) {
  if (!summary || !summary.total) return '无变化'
  const delta = deltaLabel(finite(summary.added), finite(summary.removed))
  return delta ? `${summary.total} 个文件 · ${delta}` : `${summary.total} 个文件`
}
