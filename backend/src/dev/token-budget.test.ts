/**
 * C4：token/字符预算纯函数（估算口径：CJK≈1 token/字，ASCII≈1 token/4 字）
 */
import assert from 'node:assert/strict'
import test from 'node:test'
import {
  TOKEN_BUDGET,
  capabilityCatalogBudget,
  checkBudget,
  measureText,
  p0PerRequestBudget
} from './token-budget'

test('measureText：空串为 0', () => {
  assert.deepEqual(measureText(''), { chars: 0, bytes: 0, estimatedTokens: 0 })
})

test('measureText：CJK 1 token/字，ASCII 1 token/4 字（向上取整）', () => {
  assert.deepEqual(measureText('能力'), { chars: 2, bytes: 6, estimatedTokens: 2 })
  assert.deepEqual(measureText('abcd'), { chars: 4, bytes: 4, estimatedTokens: 1 })
  assert.deepEqual(measureText('abcdef'), { chars: 6, bytes: 6, estimatedTokens: 2 })
  const mixed = measureText('能力 abcd')
  // 2 CJK + 5 其它（空格 + abcd）→ 2 + ceil(5/4) = 4
  assert.equal(mixed.chars, 7)
  assert.equal(mixed.estimatedTokens, 4)
})

test('measureText：UTF-8 字节按真实编码', () => {
  assert.equal(measureText('能力').bytes, 6)
  assert.equal(measureText('é').bytes, 2)
})

test('预算：能力目录 2000 字符、P0 每请求 2000 字符', () => {
  assert.equal(TOKEN_BUDGET.capabilityCatalogChars, 2000)
  assert.equal(TOKEN_BUDGET.p0PerRequestChars, 2000)
  const ok = capabilityCatalogBudget('x'.repeat(2000))
  assert.equal(ok.withinBudget, true)
  assert.equal(ok.limit, 2000)
  const over = capabilityCatalogBudget('x'.repeat(2001))
  assert.equal(over.withinBudget, false)
})

test('checkBudget：按字符判定，不受 token 估算影响', () => {
  assert.equal(checkBudget('能力', 2).withinBudget, true)
  assert.equal(checkBudget('能力', 1).withinBudget, false)
  assert.equal(p0PerRequestBudget('规则').withinBudget, true)
})
