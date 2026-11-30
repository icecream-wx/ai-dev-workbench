<template>
  <component v-if="comp" :is="comp" v-bind="$attrs" />
  <div v-else :style="{ color: 'red', padding: '10px' }">组件未找到: {{ path }}</div>
</template>

<script setup>
import { computed } from 'vue'

const viewModules = require.context('@/views/', true, /\.vue$/)
const pathMap = {}
viewModules.keys().forEach(key => {
  const matched = key.match(/^\.\/(.*)\.vue$/)
  if (matched) {
    let p = '/' + matched[1]
    if (p === '/index') p = '/'
    pathMap[p] = viewModules(key).default
    if (p.endsWith('/index') && p !== '/index') {
      pathMap[p.slice(0, -6)] = viewModules(key).default
    }
  }
})

const props = defineProps({
  path: { type: String, required: true }
})

const comp = computed(() => pathMap[props.path] || null)
</script>
