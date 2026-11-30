import { isLoggedIn, clearSession } from './auth'
import { session, loadPermissions, resetSession, buildViewPathMap } from './menu'
import PlaceholderView from './views/PlaceholderView.vue'

const WHITE_LIST = ['/login']

export function registerViewRoutes(router) {
  const pathMap = buildViewPathMap()
  Object.keys(pathMap).forEach(viewPath => {
    if (viewPath === '/') return
    router.addRoute('layout', {
      path: viewPath.slice(1),
      name: 'view-' + viewPath.replace(/\W+/g, '-'),
      component: pathMap[viewPath],
      meta: { title: viewPath }
    })
  })
  router.addRoute('layout', {
    path: ':pathMatch(.*)*',
    name: 'layout-not-found',
    component: PlaceholderView,
    meta: { title: '页面不存在' }
  })
}

export function setupRouterGuard(router) {
  router.beforeEach(async to => {
    if (to.meta && typeof to.meta.title === 'string' && to.meta.title !== '/') {
      document.title = `${to.meta.title}`
    }
    if (WHITE_LIST.indexOf(to.path) > -1) {
      return isLoggedIn() ? { path: '/' } : true
    }
    if (!isLoggedIn()) {
      return {
        path: '/login',
        query: to.fullPath && to.fullPath !== '/' ? { redirect: to.fullPath } : {}
      }
    }
    if (!session.loaded) {
      try {
        await loadPermissions(router)
        return { path: to.path, query: to.query, hash: to.hash, replace: true }
      } catch (e) {
        console.error('[standalone] 加载权限失败:', (e && e.message) || e)
        resetSession()
        clearSession()
        return { path: '/login' }
      }
    }
    return true
  })
}
