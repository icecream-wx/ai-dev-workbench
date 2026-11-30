<template>
  <el-sub-menu v-if="node.children && node.children.length" :index="node.id || node.code">
    <template #title>
      <span>{{ node.name }}</span>
    </template>
    <MenuNode v-for="child in node.children" :key="child.id" :node="child" />
  </el-sub-menu>
  <el-menu-item v-else :index="node.routePath || node.code" :disabled="!node.routePath">
    <span>{{ node.name }}</span>
  </el-menu-item>
</template>

<script setup>
defineOptions({ name: 'MenuNode' })
defineProps({ node: { type: Object, required: true } })
</script>
