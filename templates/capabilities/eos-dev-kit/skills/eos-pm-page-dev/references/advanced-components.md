# 业务扩展组件：可直接使用与需要前置能力的区别

只记载已核对的公共契约；未列出的 API 不猜、不访问外部源码。

## PmTable：排序、选择、行内编辑

- 列属性透传给 el-table-column；服务端排序可在列声明 `sortable: 'custom'`，表格监听 `@sort-change`，由页面映射后端允许的排序字段，切勿把任意列名直传 SQL。
- `row-key` 透传到内部表格。勾选事件是 `changrows(rows)`；`row.disabled === true` 的行不可勾选；`auto-select-row` 默认 true，点击行会切换勾选。含行内编辑时设为 false，避免输入操作意外选择。
- ref 提供 `getSelectRows()`、`toggleSelection(rows)`、`changeColumns(columns)`；toggleSelection 对数组是切换而非幂等选中，不传数组时清空。跨页选择不是组件保证，需要业务明确是否保留及 ID 集合策略。
- columns 初始被保存为内部 tableColumns；动态换列调用 `changeColumns`，不要仅替换 columns 后假设已生效。
- 单元格 slot 名取 columns.scope，参数 `{row, $index}`；行内使用 PmInput/PmNumber 等。PmTable 本身不负责编辑校验或持久化。

## PmSearch：查询条件

使用 `v-model:query`，不是默认 v-model；`default-prop` 默认 name；`search` 无参数，从 query 读取快照。

```vue
<PmSearch v-model:query="query" default-prop="name" @search="searchFromFirstPage" />
```

查询由页面调用业务 API，组件不自动发起分页请求。高级条件放 `#body`，但自动收集字段涉及内部 form/字段上下文；普通手写页优先显式 PmInput/PmSelectDict 组成查询区，不为高级搜索引入模型字段、脚本或设计器运行时。

## PmTree：本地业务树

```vue
<PmTree v-model="selectedNode" :data="nodes"
  :props="{id:'id', label:'name', children:'children', isLeaf:'isLeaf'}"
  :editable="false" :removable="false" @node-click="onNode" />
```

- modelValue 是节点对象，不是 ID；node-click 参数 `(data, node)`。
- `#row` 参数 `{data, node}`；edit/remove 返回节点数据。编辑与删除按钮默认开启，只读树须显式关闭。
- `multiple` 只控制内部 checkbox；未实现勾选结果自动同步 modelValue 的契约，不把它当作多选 ID 选择器。
- 声明了 lazy/load，但模板实际绑定 `loadFn`，已核对快照中未实现；该快照的 `refreshNode()` 是空方法。懒加载、刷新不能列为已支持能力，需求依赖时报告组件缺口。
- `disabledKeys` 只用于置灰样式，不代表禁止 node-click。业务选择限制须显式设计。

## PmCascader：值不是默认的数组协议

本地选项通过 `settings: {type:'custom', options:[{label,value,children:[]}]} `，不是直接 options prop。默认 `settings.bindType='value'`；共享数据源 setter 把数组用 separator（默认逗号）拼接后发 update:modelValue，所以不能照搬 Element 的“v-model 始终为路径数组”。接口要数组时在 DTO 边界转换，并验收 ID 含分隔符、清空和编辑回显；只要叶子 ID 还是完整路径由设计明确。

只读可用 `mode='view'` 并提供明确 label/selected；不要从 demo 的初始数组推断保存时仍返回数组。

## PmSelectExt：自定义下拉内容

声明 modelValue、valueField（默认 value）、labelField（默认 label）、mode、disabled、selected；事件 update:modelValue、update:selected、change(value)。它的 options 是内部状态，**不是已声明的远程 options prop，也不负责远程分页**。普通静态选项用 PmSelect，远程业务选择用 PmDialog + PmSearch + PmTable + PmPagination 组合已有业务 API，ID 和展示记录分开绑定。

## 不要为“使用 PM”引入低开依赖

`PmLookup` 的打开动作依赖公共 Api.openDialog、view/entity 等配置，并非普通弹窗按钮；`PmSelectTree`、实体数据源同样可能需要模型/MDM通道。注册成功不代表可直接接任意业务 CRUD API。手写业务页缺少这些前置能力时，组合 PM 基础组件即可，不补设计器运行时或模型 Controller。

## 日期区间

```vue
<PmDatePickerRange v-model="form.startDate" v-model:value2="form.endDate"
  type="date" value-format="YYYY-MM-DD" />
```

它绑定开始、结束两个值，不是一个数组。type 使用 date/datetime/month，内部映射成区间类型；清空时两个值都发 null。显式指定 value-format；时区、日期闭区间和结束日转换由业务接口契约决定，不擅自做 UTC 转换。
