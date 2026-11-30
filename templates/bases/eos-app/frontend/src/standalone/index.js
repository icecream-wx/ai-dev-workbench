import { registerPmComponents } from './pm'
import { installDispatchShim } from './dispatch'
import { registerViewRoutes, setupRouterGuard } from './guard'
import { clearSession } from './auth'
import { resetSession } from './menu'
import { setUnauthorizedHandler } from './api/request'

export async function installStandalone(app, router) {
  installDispatchShim(app)
  registerViewRoutes(router)
  setUnauthorizedHandler(() => {
    resetSession()
    clearSession()
    router.replace('/login')
  })
  await registerPmComponents(app)
  setupRouterGuard(router)
}
