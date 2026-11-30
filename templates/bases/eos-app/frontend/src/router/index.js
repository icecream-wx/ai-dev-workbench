import { createRouter, createWebHashHistory } from 'vue-router'
import LoginView from '@/standalone/views/LoginView.vue'
import LayoutView from '@/standalone/views/LayoutView.vue'

const routes = [
  {
    path: '/login',
    name: 'login',
    component: LoginView,
    meta: { title: '登录' }
  },
  {
    path: '/',
    name: 'layout',
    component: LayoutView,
    redirect: '/index',
    children: []
  }
]

const router = createRouter({
  history: createWebHashHistory(),
  routes,
})

export default router
