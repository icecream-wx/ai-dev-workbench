import request from './api/request'
import { dispatchAction, Controllers as BuiltinControllers } from './controllers'
import * as Actions from '../actions/index.js'

function lookup(actionPath) {
  const parts = String(actionPath).split('/')
  if (parts.length < 2) return null
  const ctrlName = parts[0]
  const fnName = parts[1]
  const modules = Object.keys(Actions)
    .map(k => Actions[k])
    .filter(m => m && typeof m === 'object')
  for (let i = 0; i < modules.length; i++) {
    const ctrl = modules[i][ctrlName]
    if (ctrl && typeof ctrl[fnName] === 'function') return ctrl[fnName]
  }
  return null
}

export function installDispatchShim(app) {
  const dispatch = async (action, payload) => {
    if (action && typeof action === 'object' && action.url) {
      return dispatchAction(action, payload)
    }
    const handler = typeof action === 'string' ? lookup(action) : null
    if (handler) return handler(payload)
    throw new Error(
      '[standalone] dispatch 未找到 action: ' +
        (typeof action === 'string' ? action : JSON.stringify(action))
    )
  }
  window.__afcenter_dispatch = dispatch
  app.config.globalProperties.dispatch = dispatch
  app.config.globalProperties.dispatchProxy = dispatchAction
  app.config.globalProperties.Controllers = BuiltinControllers
  window.globalConfig = Object.assign({}, window.globalConfig, {
    Controllers: BuiltinControllers,
    dispatchProxy: () => dispatchAction
  })
}
