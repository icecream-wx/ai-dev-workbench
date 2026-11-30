import Cookies from 'js-cookie'
import md5 from 'md5'
import { getToken, getUser, setToken } from '../auth'

const DEFAULT_TIMEOUT = 30000

let unauthorizedHandler = null

export function setUnauthorizedHandler(fn) {
  unauthorizedHandler = fn
}

function buildQuery(data) {
  if (!data) return ''
  return Object.keys(data)
    .filter(k => data[k] !== null && data[k] !== undefined && data[k] !== '')
    .map(k => `${k}=${encodeURIComponent(data[k])}`)
    .join('&')
}

function buildHeaders(url, method, data) {
  const headers = {
    'Content-Type': 'application/json',
    Channel: 'website',
    appName: '',
    Locale: Cookies.get('language') || 'zh_CN'
  }
  const user = getUser()
  let combined = ''
  if (user) {
    if (user.attributes && user.attributes.TENANT_ID) {
      headers.tenantId = user.attributes.TENANT_ID
    }
    combined = user.userName || user.code || ''
  }
  const qIndex = url.indexOf('?')
  if (qIndex > -1) {
    try {
      combined += decodeURIComponent(url.slice(qIndex + 1))
    } catch (e) {
      combined += url.slice(qIndex + 1)
    }
  }
  if (method !== 'get' && data) combined += JSON.stringify(data)
  if (combined) headers.vd = md5(md5(combined))
  const token = getToken()
  if (token) headers.Authorization = token
  return headers
}

export default async function request({ url, method = 'get', data, headers, timeout = DEFAULT_TIMEOUT }) {
  const m = String(method).toLowerCase()
  let finalUrl = url
  if (m === 'get' && data) {
    const qs = buildQuery(data)
    if (qs) finalUrl = url + (url.indexOf('?') > -1 ? '&' : '?') + qs
  }
  const body = m === 'get' ? undefined : JSON.stringify(data || {})

  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null
  let timer = null
  if (controller) {
    timer = setTimeout(() => controller.abort(), timeout)
  }

  try {
    const res = await fetch(finalUrl, {
      method: m.toUpperCase(),
      headers: { ...buildHeaders(finalUrl, m, data), ...(headers || {}) },
      body,
      credentials: 'include',
      signal: controller ? controller.signal : undefined
    })
    // 超时覆盖响应体读取，避免收到响应头后一直等待内容。
    const text = await res.text()
    let parsed = null
    try {
      parsed = text ? JSON.parse(text) : null
    } catch (e) {
      parsed = text
    }
    if (res.status === 401) {
      if (unauthorizedHandler) unauthorizedHandler(parsed)
      throw { status: 401, data: parsed }
    }
    if (!res.ok) throw { status: res.status, data: parsed }
    const authHeader = res.headers.get('Authorization')
    if (authHeader) setToken(authHeader)
    return parsed
  } catch (err) {
    if (controller && controller.signal.aborted) {
      throw { status: 0, data: { message: `请求超时（${timeout}ms）: ${finalUrl}` } }
    }
    if (err && typeof err.status === 'number') throw err
    throw { status: 0, data: { message: `网络异常: ${(err && err.message) || 'fetch failed'}` } }
  } finally {
    if (timer) clearTimeout(timer)
  }
}
