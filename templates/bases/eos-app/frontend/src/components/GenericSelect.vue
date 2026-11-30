<template>
  <el-select
    v-model="selected"
    :placeholder="placeholder"
    :disabled="disabled"
    :clearable="clearable"
    :loading="loading"
    filterable
    @change="onChange"
  >
    <el-option
      v-for="item in list"
      :key="item[valueKey]"
      :label="item[label]"
      :value="item[valueKey]"
    >
      <template #default>
        <slot :item="item" :label="item[label]" :value="item[valueKey]">
          <span>{{ item[label] }}</span>
        </slot>
      </template>
    </el-option>
  </el-select>
</template>

<script setup>
import { ref, computed, watch, onMounted, getCurrentInstance } from 'vue'

const { proxy } = getCurrentInstance()

const props = defineProps({
  modelValue: {},
  method: { type: Object, required: true },
  params: { type: Object, default: () => ({}) },
  label: { type: String, default: 'name' },
  valueKey: { type: String, default: 'id' },
  placeholder: { type: String, default: '请选择' },
  disabled: { type: Boolean, default: false },
  clearable: { type: Boolean, default: true },
  when: { type: Boolean, default: true },
})
const emit = defineEmits(['update:modelValue', 'change'])

const list = ref([])
const loading = ref(false)

const queryParams = computed(() => ({
  pageSize: 999,
  pageIndex: 0,
  ...props.params,
}))

const selected = computed({
  get: () => props.modelValue,
  set: (val) => emit('update:modelValue', val),
})

watch(
  () => props.params,
  () => {
    emit('update:modelValue', '')
    if (props.when) load()
  },
  { deep: true }
)

onMounted(() => {
  if (props.when) load()
})

async function load() {
  loading.value = true
  const dispatchFn = proxy?.dispatch || window.__afcenter_dispatch
  if (typeof dispatchFn !== 'function') {
    console.error('[GenericSelect] 未找到 dispatch 实现（独立运行需 bootstrap 注入，宿主模式由 base 提供）')
    loading.value = false
    return
  }
  try {
    const resp = await dispatchFn(props.method, queryParams.value)
    list.value = resp?.data?.data || []
  } catch (e) {
    console.error('[GenericSelect] 数据加载失败:', e && (e.data && e.data.message || e.message || e))
    list.value = []
  } finally {
    loading.value = false
  }
}

function onChange(val) {
  const item = list.value.find(m => m[props.valueKey] === val)
  emit('change', val, item)
}
</script>
