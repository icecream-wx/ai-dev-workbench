import { reactive } from 'vue'
import { refreshUserObject } from './api/authApi'
import { getAppMenus, getFunctions, getAppFunctions } from './api/menuApi'
import { getUser, setUser as persistUser } from './auth'
import PlaceholderView from './views/PlaceholderView.vue'

const APP_KEY = (typeof __APP_ID__ !== 'undefined' && __APP_ID__) || __APP_NAME__

export const session = reactive({
  user: null,
  menus: [],
  functions: [],
  loaded: false
})

export function resetSession() {
  session.user = null
  session.menus = []
  session.functions = []
  session.loaded = false
}

const viewModules = require.context('@/views', true, /\.vue$/)

export function buildViewPathMap() {
  const map = {}
  viewModules.keys().forEach(key => {
    const matched = key.match(/^\.\/(.*)\.vue$/)
    if (!matched) return
    const p = '/' + matched[1]
    map[p] = viewModules(key).default
    if (p === '/index') {
      map['/'] = viewModules(key).default
    }
    if (p.endsWith('/index') && p !== '/index') {
      map[p.slice(0, -6)] = viewModules(key).default
    }
  })
  return map
}

function stripViewPath(raw) {
  let p = String(raw || '')
  p = p.split('#')[0].split('?')[0]
  const prefix = '/' + __APP_NAME__
  if (p.indexOf(prefix + '/') === 0) p = p.slice(prefix.length)
  if (!p.startsWith('/')) p = '/' + p
  return p
}

function resolveView(menu, pathMap) {
  const candidates = [menu.linkAction]
  if (menu.resource && menu.resource.content) {
    try {
      const content = JSON.parse(menu.resource.content)
      if (content && content.query) candidates.push(content.query)
      if (content && content.url) candidates.push(content.url)
      if (content && content.src) candidates.push(content.src)
    } catch (e) {
      candidates.push(menu.resource.content)
    }
  }
  candidates.push(menu.code)
  for (let i = 0; i < candidates.length; i++) {
    if (!candidates[i]) continue
    const viewPath = stripViewPath(candidates[i])
    if (pathMap[viewPath]) return { viewPath, component: pathMap[viewPath] }
  }
  return null
}

export function convertMenus(menus) {
  const list = (menus || [])
    .filter(m => m.menuType !== 'mobile')
    .map(m => {
      const n = Number(m.sortNo)
      return {
        id: m.id,
        parentId: m.parentId,
        code: m.code,
        name: m.name,
        icon: m.menuIcon || '',
        sortNo: Number.isFinite(n) ? n : 0,
        resource: m.resource || null,
        linkAction: m.linkAction || '',
        isNewWindowOpen: m.isNewWindowOpen === 'newOpenWindow' || m.isNewWindowOpen === '1'
      }
    })
    .sort((a, b) => a.sortNo - b.sortNo)
  const nodeMap = new Map(list.map(m => [m.id, Object.assign({}, m, { children: [] })]))
  const tree = []
  nodeMap.forEach(node => {
    const parent = nodeMap.get(node.parentId)
    if (parent) parent.children.push(node)
    else tree.push(node)
  })
  const prune = nodes => {
    nodes.forEach(n => {
      if (n.children && n.children.length) prune(n.children)
      else delete n.children
    })
  }
  prune(tree)
  return tree
}

function registerMenuRoutes(router, tree) {
  const pathMap = buildViewPathMap()
  const walk = nodes => {
    nodes.forEach(node => {
      if (node.children && node.children.length) {
        walk(node.children)
        return
      }
      const resolved = resolveView(node, pathMap)
      router.addRoute('layout', {
        path: node.code,
        name: 'menu-' + node.code + '-' + node.id,
        component: resolved ? resolved.component : PlaceholderView,
        meta: {
          title: node.name,
          menuCode: node.code,
          viewPath: resolved ? resolved.viewPath : ''
        }
      })
      node.routePath = '/' + node.code
    })
  }
  walk(tree)
}

export async function loadPermissions(router) {
  const userBody = await refreshUserObject({})
  session.user = userBody || getUser()
  persistUser(session.user)
  const results = await Promise.all([
    getAppMenus(APP_KEY),
    getAppFunctions(APP_KEY).catch(() => []),
    getFunctions().catch(() => [])
  ])
  const appMenus = results[0]
  if (!Array.isArray(appMenus)) {
    console.warn(`[standalone] 应用菜单获取失败（appKey=${APP_KEY}），请检查 setting.json 的 afcenter.appid 配置`)
  }
  const platformFunctions = Array.isArray(results[2]) ? results[2] : []
  const appFunctions = Array.isArray(results[1]) ? results[1] : []
  session.functions = Array.from(new Set([...platformFunctions, ...appFunctions]))
  const tree = convertMenus(Array.isArray(appMenus) ? appMenus : [])
  registerMenuRoutes(router, tree)
  session.menus = tree
  session.loaded = true
  return session
}
