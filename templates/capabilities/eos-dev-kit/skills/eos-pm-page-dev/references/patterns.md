# PM 页面示例

前提：启动入口已注册 PM；saveRecord / loadRecords 是页面调用方传入的业务 API，不是新增平台请求层。

## 表单：校验与保存

```vue
<template>
  <PmCard>
    <el-form ref="formRef" :model="form" :rules="rules" label-width="100px">
      <el-form-item label="名称" prop="name"><PmInput v-model="form.name" /></el-form-item>
      <el-form-item label="状态" prop="status">
        <PmSelectDict v-model="form.status" dict-type-code="leave_status" />
      </el-form-item>
    </el-form>
    <PmToolbar>
      <PmToolbarItem type="primary" :loading="saving" @click="submit">保存</PmToolbarItem>
    </PmToolbar>
    <p v-if="error" role="alert">{{ error }}</p>
  </PmCard>
</template>
<script setup>
import { reactive, ref } from 'vue'
const props = defineProps({ saveRecord: { type: Function, required: true } })
const emit = defineEmits(['saved'])
const formRef = ref()
const form = reactive({ name: '', status: '' })
const rules = { name: [{ required: true, message: '请输入名称', trigger: 'blur' }] }
const saving = ref(false)
const error = ref('')
async function submit() {
  if (saving.value) return
  const valid = await formRef.value?.validate().catch(() => false)
  if (!valid) return
  saving.value = true
  error.value = ''
  try { emit('saved', await props.saveRecord({ name: form.name, status: form.status })) }
  catch (e) { error.value = e?.message || '保存失败' }
  finally { saving.value = false }
}
</script>
```

编辑前用 createEmpty() 完整重置，再按字段白名单复制接口值；数组/明细创建独立副本，不直接合并 record 或引用列表行。保留独立原始快照用于取消/脏检查，旧请求不得覆盖新记录。完整约定见 [business-patterns.md](business-patterns.md)，不创建模型 CRUD 运行时。

## 列表：服务端分页

以下 API 约定返回 `{ rows, total }`，后端 pageIndex 从 0 起；真实项目按已有接口集中适配，不假设平台统一返回结构。

```vue
<template>
  <PmToolbar><PmToolbarItem @click="reload">刷新</PmToolbarItem></PmToolbar>
  <PmTable :table-data="rows" :columns="columns">
    <template #actions="{ row }"><PmToolbarItem @click="emit('edit', row)">编辑</PmToolbarItem></template>
  </PmTable>
  <PmPagination :total="total" :current-page="pageIndex + 1" :page-size="pageSize"
    @current-change="onPageChange" @size-change="onSizeChange" />
  <p v-if="error" role="alert">{{ error }}</p>
</template>
<script setup>
import { onMounted, ref } from 'vue'
const props = defineProps({ loadRecords: { type: Function, required: true } })
const emit = defineEmits(['edit'])
const columns = [{ prop: 'name', label: '名称' }, { label: '操作', scope: 'actions' }]
const rows = ref([]), total = ref(0), pageIndex = ref(0), pageSize = ref(10), error = ref('')
let sequence = 0
async function reload() {
  const current = ++sequence
  error.value = ''
  try {
    const result = await props.loadRecords({ pageIndex: pageIndex.value, pageSize: pageSize.value })
    if (current !== sequence) return
    rows.value = result.rows
    total.value = result.total
  } catch (e) { if (current === sequence) error.value = e?.message || '查询失败' }
}
function onPageChange(n) { pageIndex.value = n - 1; reload() }
function onSizeChange(n) { pageSize.value = n; pageIndex.value = 0; reload() }
onMounted(reload)
</script>
```
