/**
 * 开发视图文件变化聚合（D2）：同路径累加 / 无 diff 写入 / 上限 / 摘要。
 */
import assert from 'node:assert/strict'
import test from 'node:test'
import {
  CHANGED_FILE_LIMIT,
  aggregateChangedFiles,
  changedFilesSummaryLabel,
  fileDeltaLabel,
  summarizeChangedFiles
} from './dev-files.js'

function item(options) {
  return {
    name: options.name ?? 'write',
    target: options.target ?? null,
    diff: options.diff ?? null
  }
}

function diff(path, mode, added, removed = 0) {
  return { path, mode, added, removed, text: '', truncated: false }
}

test('aggregateChangedFiles：diff 取路径/模式并累加同路径行数', () => {
  const entries = aggregateChangedFiles([
    { items: [item({ diff: diff('src/A.vue', 'create', 3, 0) })] },
    {
      items: [
        item({ diff: diff('src/A.vue', 'replace', 2, 1) }),
        item({ diff: diff('src/B.vue', 'create', 1, 0) })
      ]
    }
  ])
  assert.deepEqual(entries, [
    { path: 'src/A.vue', mode: '修改', added: 5, removed: 1 },
    { path: 'src/B.vue', mode: '新建', added: 1, removed: 0 }
  ])
})

test('aggregateChangedFiles：无 diff 的写入工具用 target，行数记 0 且不重复', () => {
  const entries = aggregateChangedFiles([
    {
      items: [
        item({ name: 'edit', target: 'src/C.ts' }),
        item({ name: 'apply_patch', target: 'src/C.ts' }),
        item({ name: 'read', target: 'src/not-written.ts' })
      ]
    }
  ])
  assert.deepEqual(entries, [{ path: 'src/C.ts', mode: '写入', added: 0, removed: 0 }])
})

test('aggregateChangedFiles：已有 diff 的路径再出现无 diff 写入不覆盖行数', () => {
  const entries = aggregateChangedFiles([
    { items: [item({ diff: diff('src/D.vue', 'create', 4, 2) })] },
    { items: [item({ name: 'write', target: 'src/D.vue' })] }
  ])
  assert.deepEqual(entries, [{ path: 'src/D.vue', mode: '新建', added: 4, removed: 2 }])
})

test('aggregateChangedFiles：空输入与非法行数安全', () => {
  assert.deepEqual(aggregateChangedFiles(undefined), [])
  const entries = aggregateChangedFiles([{ items: [item({ diff: diff('src/E.vue', 'replace', -1, NaN) })] }])
  assert.deepEqual(entries, [{ path: 'src/E.vue', mode: '修改', added: 0, removed: 0 }])
})

test('summarizeChangedFiles：总数 + 总增删 + 最近 200 条上限', () => {
  const entries = Array.from({ length: CHANGED_FILE_LIMIT + 5 }, (_, index) => ({
    path: `src/F${index}.vue`,
    mode: '新建',
    added: 1,
    removed: index === 0 ? 2 : 0
  }))
  const summary = summarizeChangedFiles(entries)
  assert.equal(summary.total, CHANGED_FILE_LIMIT + 5)
  assert.equal(summary.added, CHANGED_FILE_LIMIT + 5)
  assert.equal(summary.removed, 2)
  assert.equal(summary.truncated, true)
  assert.equal(summary.shown.length, CHANGED_FILE_LIMIT)
  assert.equal(summary.shown[0].path, 'src/F5.vue')
  assert.equal(summary.shown.at(-1).path, `src/F${CHANGED_FILE_LIMIT + 4}.vue`)

  const small = summarizeChangedFiles(entries.slice(0, 3), 200)
  assert.equal(small.truncated, false)
  assert.equal(small.shown.length, 3)
})

test('changedFilesSummaryLabel / fileDeltaLabel：无变化、+A -D 与省略 0', () => {
  assert.equal(changedFilesSummaryLabel(summarizeChangedFiles([])), '无变化')
  assert.equal(changedFilesSummaryLabel({ total: 8, added: 0, removed: 0 }), '8 个文件')
  assert.equal(changedFilesSummaryLabel({ total: 8, added: 12, removed: 3 }), '8 个文件 · +12 -3')
  assert.equal(changedFilesSummaryLabel({ total: 2, added: 4, removed: 0 }), '2 个文件 · +4')

  assert.equal(fileDeltaLabel({ added: 3, removed: 0 }), '+3')
  assert.equal(fileDeltaLabel({ added: 0, removed: 2 }), '-2')
  assert.equal(fileDeltaLabel({ added: 3, removed: 2 }), '+3 -2')
  assert.equal(fileDeltaLabel({ added: 0, removed: 0 }), '')
})
