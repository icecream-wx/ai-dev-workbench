<template>
  <div class="placeholder-page">
    <el-empty :description="description" />
  </div>
</template>

<script setup>
import { computed } from 'vue'
import { useRoute } from 'vue-router'

const route = useRoute()
const description = computed(() => {
  if (route.meta && route.meta.viewPath) {
    return `页面 ${route.meta.viewPath} 尚未在本地实现`
  }
  return (route.meta && route.meta.title) || '页面不存在'
})
</script>

<style lang="scss" scoped>
.placeholder-page {
  padding-top: 80px;
}
</style>
