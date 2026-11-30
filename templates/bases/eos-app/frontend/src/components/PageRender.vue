<template>
  <div v-if="loading" class="page-loading">
    <el-skeleton :rows="6" animated />
  </div>
  <PageViewer v-else-if="pageData" :pageModel="pageData" viewType="list" mode="runtime" :getFileContent="getFileContent" />
  <el-result v-else status="error" :title="errorMsg || '加载失败'" />
</template>

<script setup>
import { ref, watch, onMounted, getCurrentInstance } from 'vue'
import PageViewer from 'ide/pageViewer'

const { proxy } = getCurrentInstance()
const baseUrl = proxy.$route?.query?.url || proxy.$router?.currentRoute?.value?.query?.url || ''
console.log('[PageRender] baseUrl =', baseUrl)
console.log('[PageRender] $route =', proxy.$route)

const props = defineProps({
  formKey: { type: String, default: '' },
  formPath: { type: String, default: '' },
  model: { type: Object, default: null },
})
console.log('[PageRender] props =', props)

const pageData = ref(null)
const loading = ref(false)
const errorMsg = ref('')

const getFileContent = (path) => {
  const url = baseUrl ? `${baseUrl}/${path}` : path
  console.log('[PageRender] getFileContent path =', path)
  console.log('[PageRender] getFileContent url =', url)
  return fetch(url).then((r) => r.text())
}

async function load() {
  if (props.model) {
    pageData.value = props.model
    return
  }
  const path = props.formPath || props.formKey
  if (!path) {
    errorMsg.value = '请指定 formKey、formPath 或 model'
    return
  }

  loading.value = true
  errorMsg.value = ''
  pageData.value = null

  try {
    const resp = await fetch(path)
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`)
    const json = await resp.json()
    if (json.$schema !== 'page-designer-v1') throw new Error('非 page-designer-v1 格式')
    pageData.value = json
  } catch (e) {
    errorMsg.value = `加载失败: ${e.message}`
  } finally {
    loading.value = false
  }
}

watch(() => props.formKey, load)
watch(() => props.formPath, load)
watch(() => props.model, load)
onMounted(load)
</script>

<style scoped lang="scss">
.page-loading { padding: 24px; }
</style>
