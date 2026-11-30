export function isEmbedded() {
  return !!(
    window.__POWERED_BY_WUJIE__ ||
    window.__MICRO_APP_ENVIRONMENT__ ||
    window.__POWERED_BY_QIANKUN__
  )
}
