/**
 * C4：token/字符预算（纯函数；估算口径明确为“估算”，不是 tokenizer 实测）
 *
 * 估算规则：
 * - CJK 字符（汉字/全角标点，含扩展区）按 **1 token/字**；
 * - 其它字符（ASCII/拉丁/空白/半角标点）按 **1 token/4 字**（向上取整）；
 * - `estimatedTokens` 只用于回归对比与预算判断，**不是**真实 tokenizer 结果。
 */

export interface TextMeasure {
  /** 字符数（String.length，UTF-16 code unit） */
  chars: number
  /** UTF-8 字节数 */
  bytes: number
  /** 估算 token（CJK 1/字 + 其它 1/4 字） */
  estimatedTokens: number
}

export interface TokenBudget {
  /** 能力目录上限（字符） */
  capabilityCatalogChars: number
  /** P0 每请求注入上限（字符） */
  p0PerRequestChars: number
}

/** 默认预算（C4）：能力目录 ≤2000 字符；P0 每请求注入 ≤2000 字符 */
export const TOKEN_BUDGET: TokenBudget = {
  capabilityCatalogChars: 2000,
  p0PerRequestChars: 2000
}

const CJK_PATTERN = /[\u2e80-\u2eff\u3000-\u303f\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff\uff00-\uffef]/u

/** 测量文本（字符/字节/估算 token） */
export function measureText(value: string): TextMeasure {
  const text = typeof value === 'string' ? value : ''
  let cjk = 0
  let other = 0
  for (const char of text) {
    if (CJK_PATTERN.test(char)) cjk += 1
    else other += 1
  }
  return {
    chars: text.length,
    bytes: Buffer.byteLength(text, 'utf8'),
    estimatedTokens: cjk + Math.ceil(other / 4)
  }
}

export interface BudgetCheck extends TextMeasure {
  limit: number
  withinBudget: boolean
}

/** 判断一次测量是否在给定字符预算内 */
export function checkBudget(value: string, limit: number): BudgetCheck {
  const measure = measureText(value)
  return { ...measure, limit, withinBudget: measure.chars <= limit }
}

/** 能力目录预算 */
export function capabilityCatalogBudget(value: string): BudgetCheck {
  return checkBudget(value, TOKEN_BUDGET.capabilityCatalogChars)
}

/** P0 每请求注入预算 */
export function p0PerRequestBudget(value: string): BudgetCheck {
  return checkBudget(value, TOKEN_BUDGET.p0PerRequestChars)
}
