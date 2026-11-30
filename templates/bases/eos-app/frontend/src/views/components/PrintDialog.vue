<template>
  <el-dialog v-model="dialogVisible" :title="title" width="900px" top="20px" @closed="onClosed">
    <div ref="printContentRef"><slot /></div>
    <template #footer>
      <el-button @click="dialogVisible = false">关闭</el-button>
      <el-button type="primary" @click="doPrint">打印</el-button>
    </template>
  </el-dialog>
</template>

<script setup>
import { computed, ref } from 'vue'

const props = defineProps({
  title: { type: String, default: '打印预览' },
  visible: { type: Boolean, default: false },
})
const emit = defineEmits(['update:visible', 'closed'])

const printContentRef = ref(null)

const dialogVisible = computed({
  get: () => props.visible,
  set: (v) => emit('update:visible', v),
})

function onClosed() {
  emit('closed')
}

function doPrint() {
  const el = printContentRef.value
  if (!el) return
  const cssText = Array.from(document.styleSheets)
    .map(s => {
      try {
        return Array.from(s.cssRules || s.rules).map(r => r.cssText).join('\n')
      } catch {
        return ''
      }
    })
    .filter(Boolean)
    .join('\n')
  const win = window.open('', '_blank')
  if (!win) return
  win.document.write(
    `<!DOCTYPE html><html><head><title>${props.title}</title><style>${cssText}</style></head><body>${el.innerHTML}</body></html>`
  )
  win.document.close()
  setTimeout(() => win.print(), 500)
}
</script>
