import request from './request'

export function getMenus() {
  return request({ url: '/api/afc/menus/current/menus', method: 'get', data: {} })
}

export function getAppMenus(appKey) {
  return request({ url: `/api/afc/menus/current/app-menus/${appKey}`, method: 'get', data: {} })
}

export function getFunctions() {
  return request({ url: '/api/afc/resources/current/function', method: 'get', data: {} })
}

export function getAppFunctions(appKey) {
  return request({ url: `/api/afc/resources/current/app-functions/${appKey}`, method: 'get', data: {} })
}
