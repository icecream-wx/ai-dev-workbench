<template>
  <el-container class="app-layout">
    <el-aside :width="collapsed ? '64px' : '220px'" class="app-aside">
      <div class="app-logo">
        <span v-if="!collapsed">{{ appName }}</span>
        <span v-else>{{ appName.slice(0, 1).toUpperCase() }}</span>
      </div>
      <el-menu
        class="app-menu"
        :default-active="route.fullPath"
        :collapse="collapsed"
        :collapse-transition="false"
        router
      >
        <MenuNode v-for="node in session.menus" :key="node.id" :node="node" />
        <div v-if="!session.menus.length" class="app-menu-empty">暂无可用菜单</div>
      </el-menu>
    </el-aside>
    <el-container class="app-body">
      <el-header class="app-header" height="48px">
        <el-button link @click="collapsed = !collapsed">
          <el-icon :size="18">
            <component :is="collapsed ? Expand : Fold" />
          </el-icon>
        </el-button>
        <div class="app-header-title">{{ route.meta.title || appName }}</div>
        <div class="app-header-spacer" />
        <el-dropdown trigger="click" @command="onCommand">
          <span class="app-user">
            <el-icon><UserFilled /></el-icon>
            {{ displayName }}
          </span>
          <template #dropdown>
            <el-dropdown-menu>
              <el-dropdown-item command="logout">退出登录</el-dropdown-item>
            </el-dropdown-menu>
          </template>
        </el-dropdown>
      </el-header>
      <el-main class="app-main">
        <router-view />
      </el-main>
    </el-container>
  </el-container>
</template>

<script setup>
import { computed, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ElMessage } from 'element-plus'
import { Expand, Fold, UserFilled } from '@element-plus/icons-vue'
import MenuNode from './components/MenuNode.vue'
import { session, resetSession } from '../menu'
import { clearSession, getToken } from '../auth'
import { logout } from '../api/authApi'

const appName = __APP_NAME__
const route = useRoute()
const router = useRouter()
const collapsed = ref(false)

const displayName = computed(
  () => (session.user && (session.user.userName || session.user.code)) || '用户'
)

async function onCommand(command) {
  if (command !== 'logout') return
  try {
    await logout(getToken())
  } catch (e) {
    console.warn('[standalone] 登出接口异常，继续清理本地凭证:', (e && e.message) || e)
  }
  clearSession()
  resetSession()
  ElMessage.success('已退出登录')
  router.replace('/login')
}
</script>

<style lang="scss" scoped>
.app-layout {
  height: 100vh;
  overflow: hidden;
}

.app-aside {
  display: flex;
  flex-direction: column;
  background: #1f2d3d;
  transition: width 0.2s;
  overflow: hidden;
}

.app-logo {
  flex-shrink: 0;
  height: 48px;
  padding: 0 16px;
  display: flex;
  align-items: center;
  color: #fff;
  font-size: 16px;
  font-weight: 600;
  background: rgba(255, 255, 255, 0.06);
  white-space: nowrap;
}

.app-menu {
  flex: 1;
  border-right: none;
  overflow-y: auto;
  overflow-x: hidden;

  &:not(.el-menu--collapse) {
    width: 220px;
  }
}

.app-menu-empty {
  padding: 20px 16px;
  font-size: 12px;
  color: #7f96ad;
  text-align: center;
}

.app-body {
  min-width: 0;
}

.app-header {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 0 16px;
  border-bottom: 1px solid #e4e7ed;
  background: #fff;
}

.app-header-title {
  font-size: 14px;
  color: #303133;
}

.app-header-spacer {
  flex: 1;
}

.app-user {
  display: flex;
  align-items: center;
  gap: 4px;
  font-size: 13px;
  color: #303133;
  cursor: pointer;
}

.app-main {
  padding: 16px;
  background: #f0f2f5;
  overflow-y: auto;
}
</style>
