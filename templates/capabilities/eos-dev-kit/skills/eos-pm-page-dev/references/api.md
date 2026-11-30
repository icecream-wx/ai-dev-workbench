# 手写页面的 PM API（已固化契约）

以下是已固化的 PM 运行契约。执行任务时不得访问外部组件目录或通过源码重新确认 API；若契约不足，报告缺口。

## PmField：pm-field

已固化属性：`model`（对象）、`prop`（字段路径）、`component`（组件名）、`onlyNumber`、`bindFormat.get/set`、`defaultValue`、`removeHook`。内部 lodash get/set 访问 model。

```vue
<el-form-item label="名称" prop="name">
  <PmField :model="form" prop="name" component="PmInput" />
</el-form-item>
```

注意：模板只渲染动态 component，**不包 el-form-item**，不能因源码注释这样写就省掉校验壳。默认 component 是 el-input，应显式指定 PM。一般页面直接 `PmInput v-model` 更简单；不支持设计器 `:field` 对象。

## PmTable：pm-table

- `:table-data="rows"`，`:columns="columns"`，`:checked="true"` 显示勾选。
- columns 元素的 `prop` 是字段、`label` 是标题、`scope` 是自定义插槽名；不是默认以 prop 定插槽。
- 选择事件契约规定为 **`changrows`**，不是 changeRows/selection-change。
- columns 被用于初始化内部 tableColumns，避免依赖运行时替换 columns 自动同步。

```vue
<PmTable :table-data="rows" :columns="columns" :checked="true" @changrows="onSelection">
  <template #actions="{ row }"><PmToolbarItem @click="edit(row)">编辑</PmToolbarItem></template>
</PmTable>
```

columns 中需包含 `{ label: '操作', scope: 'actions' }`。

## PmPagination：pm-pagination

仅声明 `pageSizes`、`pageSize`、`layout`。其余 attrs / 监听器传给 el-pagination；没有 pageIndex prop 或统一 change 事件。

```vue
<PmPagination :total="total" :current-page="pageIndex + 1" :page-size="pageSize"
  @current-change="onPageChange" @size-change="onSizeChange" />
```

若应用 API 从 0 计数：`onPageChange(n)` 赋 `pageIndex=n-1`；改页大小时先设 pageIndex=0 再查询。不要 `v-model:page-index`。

## PmToolbar / PmToolbarItem：pm-toolbar

Toolbar 支持 `buttons`（`[{label, click, icon}]`）和默认插槽。ToolbarItem 支持 click，并把按钮属性传给内部控件。单独使用操作项也应保持 PM 风格。

## PmDialog / PmFormDialog

- `PmDialog`（pm-dialog）：`v-model`、title、showFooter、默认插槽、footer 插槽；可用 dirty / beforeClose 拦截关闭。关闭后重置由页面按业务决定。
- `PmFormDialog`（pm-form-dialog）：当前实现 innerVisible 读 dialogVisible，即使也声明 modelValue，仍应使用 `v-model:dialog-visible`；表单位于 `#form`，按真实 submit 事件处理。新页面示例优先用 PmDialog，避免把声明的 prop 当成已正确实现。

动态换列、排序、勾选和行内编辑详见 [advanced-components.md](advanced-components.md)。PmDialog.beforeClose 为无参数回调（支持 Promise，false 阻止关闭），不是 Element 的 done 参数签名；程序性关闭由页面自行守卫。
