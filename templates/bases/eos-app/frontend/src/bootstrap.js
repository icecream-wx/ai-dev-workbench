import { createApp } from 'vue'
import ElementPlus from 'element-plus'
import 'element-plus/dist/index.css'
import App from './App.vue'
import router from './router/index'
import { isEmbedded } from './standalone/env'
import { installStandalone } from './standalone/index'

const app = createApp(App)

app.config.errorHandler = (err, instance, info) => {
  console.error('[app] 渲染错误:', err, '\n信息:', info)
}

async function start() {
  app.use(ElementPlus, { size: 'small' })
  if (!isEmbedded()) await installStandalone(app, router)
  app.use(router)
  app.mount('#app')
}
start().catch(error => {
  console.error('[app] 启动失败', error)
  const root = document.getElementById('app')
  if (root) root.textContent = '组件注册失败，请检查公开配置与 remote 服务。'
})
