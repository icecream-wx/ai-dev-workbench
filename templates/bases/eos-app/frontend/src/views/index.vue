<template>
  <div class="dev-navigator">
    <div class="nav-sidebar" :style="{ width: sidebarWidth + 'px' }">
      <div class="nav-header">
        <h3>📁 导航</h3>
      </div>
      <div class="nav-search">
        <el-input v-model="searchText" placeholder="搜索文件" size="small" clearable>
          <template #append>
            <el-button :icon="Search" size="small" />
          </template>
        </el-input>
      </div>
      <el-tree
        ref="treeRef"
        :data="filteredItems"
        :props="treeProps"
        :highlight-current="true"
        :expand-on-click-node="false"
        node-key="path"
        :default-expanded-keys="expandedKeys"
        @node-click="handleNodeClick"
        class="dev-tree"
      >
        <template #default="{ node, data }">
          <span v-if="data.children">📁 {{ node.label }}</span>
          <span v-else>📄 {{ node.label }}</span>
        </template>
      </el-tree>
    </div>
    <div class="resize-handle" @mousedown="startResize" />
    <div class="nav-content">
      <div class="nav-header">
        <h3 @click="navigateToParent" style="cursor: pointer">
          {{ currentTitle }}
        </h3>
      </div>
      <div class="component-wrapper">
        <div v-if="currentComponent">
          <component :is="currentComponent" />
        </div>
        <div v-else class="empty-placeholder">
          <div class="empty-icon">📂</div>
          <div class="empty-text">请点击左侧文件进行查看</div>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup>
import { ref, computed } from 'vue'
import { ElMessage } from 'element-plus'
import { Search } from '@element-plus/icons-vue'

const treeRef = ref(null)

const viewModules = require.context('@/views', true, /\.vue$/)

function getDisplayName(filePath) {
  const key = filePath.replace(/^\.\//, '')
  const parts = key.split('/')
  return parts[parts.length - 1]
}

function buildTree() {
  const files = viewModules.keys()
  const root = []
  const map = {}

  files.forEach(file => {
    if (file === './index.vue') return
    const key = file.replace(/^\.\//, '')
    const component = viewModules(file).default
    const parts = key.split('/')
    let currentPath = ''
    let parent = root
    const lastIndex = parts.length - 1

    if (parts.length === 1 && key.endsWith('.vue')) {
      const name = getDisplayName(file)
      const p = key.replace(/\.vue$/, '')
      map[p] = component
      root.push({ path: p, name, label: name, component })
      return
    }

    for (let i = 0; i < parts.length; i++) {
      const part = parts[i]
      const isLast = i === lastIndex

      if (isLast && part.endsWith('.vue')) {
        const name = getDisplayName(file)
        const componentPath = currentPath
          ? `${currentPath}/${part.replace(/\.vue$/, '')}`
          : part.replace(/\.vue$/, '')
        map[componentPath] = component
        parent.push({
          path: componentPath,
          name,
          label: name,
          component,
        })
      } else if (!isLast) {
        currentPath = currentPath ? `${currentPath}/${part}` : part
        let folder = parent.find(item => item.path === currentPath)
        if (!folder) {
          folder = { path: currentPath, name: part, label: part, children: [] }
          parent.push(folder)
        }
        parent = folder.children
      }
    }
  })

  return { root, map }
}

function collectAllPaths(items) {
  const paths = []
  items.forEach(item => {
    paths.push(item.path)
    if (item.children) paths.push(...collectAllPaths(item.children))
  })
  return paths
}

function filterTree(items, search) {
  if (!search) return items
  const searchLower = search.toLowerCase()
  const result = []
  items.forEach(item => {
    if (item.children) {
      const filteredChildren = filterTree(item.children, search)
      if (filteredChildren.length > 0 || item.name.toLowerCase().includes(searchLower)) {
        result.push({
          ...item,
          children: filteredChildren.length > 0 ? filteredChildren : item.children,
        })
      }
    } else {
      if (item.name.toLowerCase().includes(searchLower)) result.push(item)
    }
  })
  return result
}

const { root: menuItems, map: compMap } = buildTree()

const activeMenu = ref('')
const searchText = ref('')
const sidebarWidth = ref(170)

const treeProps = { children: 'children', label: 'label' }

const currentComponent = computed(() => compMap[activeMenu.value] || null)

const currentTitle = computed(() =>
  activeMenu.value ? `📍 ${activeMenu.value}` : '📍 请选择文件'
)

const filteredItems = computed(() => filterTree(menuItems, searchText.value))

const expandedKeys = computed(() =>
  collectAllPaths(menuItems).filter(p => !compMap[p])
)

function handleNodeClick(data) {
  if (data.component) {
    activeMenu.value = data.path
  }
}

function navigateToParent() {
  if (!activeMenu.value) return
  const message = {
    type: 'FILE_CLICKED',
    filePath: activeMenu.value,
    timestamp: Date.now(),
  }
  let messageSent = false

  if (window.opener && !window.opener.closed) {
    window.opener.postMessage(message, '*')
    try {
      window.opener.focus()
    } catch (e) {
      console.warn('无法自动聚焦 opener:', e)
    }
    messageSent = true
  }

  if (window.parent && window.parent !== window) {
    window.parent.postMessage(message, '*')
    messageSent = true
  }

  if (window.top && window.top !== window) {
    window.top.postMessage(message, '*')
    messageSent = true
  }

  if (messageSent) {
    ElMessage.success('已发送消息: ' + activeMenu.value)
  } else {
    ElMessage.info('当前没有父窗口或iframe容器')
  }
}

let isResizing = false
let startX = 0
let startWidth = 0

function startResize(e) {
  isResizing = true
  startX = e.clientX
  startWidth = sidebarWidth.value
  document.addEventListener('mousemove', onResize)
  document.addEventListener('mouseup', stopResize)
  document.body.style.userSelect = 'none'
  document.body.style.cursor = 'col-resize'
}

function onResize(e) {
  if (!isResizing) return
  const newWidth = Math.max(150, Math.min(400, startWidth + (e.clientX - startX)))
  sidebarWidth.value = newWidth
}

function stopResize() {
  isResizing = false
  document.removeEventListener('mousemove', onResize)
  document.removeEventListener('mouseup', stopResize)
  document.body.style.userSelect = ''
  document.body.style.cursor = ''
}
</script>

<style lang="scss" scoped>
.dev-navigator {
  display: flex;
  height: 100vh;
  overflow: hidden;
}

.nav-sidebar {
  flex-shrink: 0;
  background: #f5f7fa;
  border-right: 1px solid #e4e7ed;
  display: flex;
  flex-direction: column;
  overflow: hidden;
}

.nav-header {
  padding: 14px 16px;
  border-bottom: 1px solid #e4e7ed;
  flex-shrink: 0;
}
.nav-header h3 {
  margin: 0;
  font-size: 14px;
  color: #303133;
}

.nav-search {
  padding: 8px 12px;
  flex-shrink: 0;
}

.dev-tree {
  flex: 1;
  overflow-y: auto;
  padding: 4px 0;
}

.custom-tree-node {
  font-size: 13px;
}

.resize-handle {
  width: 4px;
  cursor: col-resize;
  background: transparent;
  flex-shrink: 0;
  transition: background 0.2s;
}
.resize-handle:hover {
  background: #409eff;
}

.nav-content {
  flex: 1;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  background: #fff;
}

.component-wrapper {
  flex: 1;
  padding: 20px;
  overflow-y: auto;
}

.empty-placeholder {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  height: 100%;
  color: #c0c4cc;
}
.empty-icon {
  font-size: 64px;
  margin-bottom: 16px;
}
.empty-text {
  font-size: 14px;
}
</style>
