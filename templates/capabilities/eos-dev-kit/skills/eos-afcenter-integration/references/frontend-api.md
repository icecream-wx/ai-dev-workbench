# 开发时：前端接口卡

> 以下为已固化的前端运行契约；执行任务只使用本 Skill，不访问外部源码或介质。

## 1. 前端包与兼容边界

| 包 | Vue | MF name | 角色 | 业务应用是否直接用 |
| --- | --- | --- | --- | --- |
| `base` | Vue 3 | `base` | 宿主/基座，提供公共运行时 | 通过公共入口及正确 Vue 应用上下文提供 |
| `components` | Vue 3 | PM 组件库 | 通过 `installPcComponents(app)` 注册 |
| `afcenter-widget-ui` | 2.6 | `widget` | Vue 2 小组件 | 否（Vue 3 运行时不一致） |

## 2. `base` 暴露的 8 个入口

```js
// webpack ModuleFederation exposes
'./controller': './src/actions/controller',   // 平台全部接口定义（161 个 action 文件）
'./lib':        './src/lib/index.js',         // BaseVue/Form/List/useList/Dict/AjaxUtil/Validator
'./utils':      './src/utils/index.js',       // getToken/localStore/VuexUtil/$openDialog/toQueryObject
'./api':        './src/api/expose.js',        // user/menu 等 api
'./components': './src/components/index.js',  // Icon/Pagination/RemoteComponent/PmSearch/Echarts/CodeEditor
'./permission': './src/permission/index.js',  // 只有平台内置 FuncCode 常量
'./loadRemote': './src/utils/loadRemote.js',  // 远程加载
'./entry':      './src/views/app/entry.js',   // 微应用页面入口
```

### 2.1 `base/lib` 导出

```js
VueUtil, FormUtil, BaseVue, Dict, RequestPool, TimeUtil, AjaxUtil,
Form, List, useList, _, Validator, OtherUtil, HtmlUtil, vuexDecorator
```

- `BaseVue`：`allow(funcCode)`、`goto()`、`$store.getters.permissions.functions`。
- `Dict`：只是静态枚举（status/sex/CertificateType…），**不是**平台字典数据源。
- `AjaxUtil.myRequest(action, payload, apiPrefixStrategy)`：平台统一请求封装。

### 2.2 `base/utils` 导出

```js
getToken, setToken, removeToken
localStore                      // sessionStorage 封装（store 库）
VuexUtil                        // registerModule / registerController
$openDialog, wrapperDownloadUrl
toQueryObject, replaceValueByApp, getQueryVariable ...
```

`VuexUtil.registerController(Controllers)` 把业务 Controller 模块注册到 **`window.baseVueStore`**（宿主的 store）：

```js
// src/store/index.js
import * as Controllers from '../actions/index.js'
import { VuexUtil } from 'base/utils'
VuexUtil.registerController(Controllers)
export default {}
```

> 当前项目默认以 Standalone 模式启动，独立提供登录、菜单、布局、Token 和请求适配。`createApp`、项目内 store 与公开的 Standalone 运行时是当前项目能力；AFC 宿主页面不是开发前置条件。只有当前项目公开契约明确缺失时，才报告具体缺口。

## 3. `v-permission` 的真实状态

```js
// 已固化契约：平台权限指令
Vue.directive('permission', {
  bind(el, binding, vnode) { ... },     // Vue 2 钩子
  update(el, binding, vnode) { ... },   // Vue 2 钩子
})
```

- 宿主是 Vue 3，`bind/update` **不会执行**。
- 结果：`v-permission` 在 Vue 3 下等于没写（元素始终显示）。
- `FuncCode` 只有平台内置功能码，业务应用的功能码不在这里。

**可用的替代**：

```js
// utils/permission.js
export function hasFunc(code) {
  const fns = window.baseVueStore?.getters?.permissions?.functions || []
  const need = Array.isArray(code) ? code : [code]
  return need.some(c => fns.includes(typeof c === 'string' ? c : c?.key))
}

export function hasAnyFunc(codes) {
  return codes.some(hasFunc)
}
```

```vue
<el-button v-if="hasFunc('leave-f-apply-add')">提交</el-button>
```

功能码数据来源（宿主登录时已合并）：

```text
GET /api/afc/resources/current/function
GET /api/afc/resources/current/app-functions/{appId}
```

## 4. Pm 组件速查（`components/registerPc`）

```js
import { installPcComponents } from 'components/registerPc'
installPcComponents(app)   // 注册为全局组件，异步加载
```

### 4.1 表单/输入

`PmInput` `PmTextarea` `PmNumber` `PmNumberRange` `PmCheckboxGroup` `PmRadioGroup` `PmSwitch` `PmSelect` `PmSelectDict` `PmSelectEntity` `PmSelectOrg` `PmSelectUser` `PmSelectPosition` `PmSelectExt` `PmSelectTree` `PmCascader` `PmDatePicker` `PmDatePickerRange` `PmTimeSelect` `PmAutoNumber` `PmLookup` `PmField` `PmBind`

### 4.2 容器/布局

`PmCard` `PmExpandCard` `PmDialog` `PmFormDialog` `PmDivider` `PmSplit` `PmFold` `PmFoldGroup` `PmFloatingPane` `PmAffix` `PmOutline` `PmSteps` `PmSheet`

### 4.3 数据展示

`PmTable` `PmList` `PmTree` `PmPagination` `PmSort` `PmFilter` `PmSearch` `PmToolbar` `PmToolbarItem` `PmToolbarGroup` `PmEmpty` `PmImage` `PmHtml` `PmEcharts` `PmSkeleton` `PmSkeletonItem` `PmChange` `PmOption`

### 4.4 操作/其他

`PmClipButton` `PmDownload` `PmDropMenu` `PmDropMenuItem` `PmContextMenu` `PmContextMenuGroup` `PmContextMenuItem` `PmContextMenuSubmenu` `PmUpload` `PmRichtext` `PmMarkdown` `PmCalendar` `PmOCR` `PmSlideVerify` `PmSelectedTypes` `PmSelectedleft`

> 此处注册清单是已固化快照，不指示执行时访问源码；具体用法只按已沉淀 API，缺项报告契约缺口。已废弃：`PmFlip`、`PmMultiUrl`、`PmSelectRich`、`PmMain`、`PmHamburger`、`PmDragBox`、`PmTreeSelect`。

## 5. 选择器组件

### 5.1 `PmSelectDict`

```vue
<PmSelectDict v-model="form.gender" dict-type-code="gender" clearable />
<PmSelectDict v-model="form.tags" dict-type-code="tag" multiple filterable />
<PmSelectDict v-model="form.gender" dict-type-code="gender" mode="view" :selected="sel" />
```

| Prop | 类型 | 说明 |
| --- | --- | --- |
| `dictTypeCode` | String（必填） | 字典类型 code（不是字典项 code） |
| `modelValue` | String/Array | 单选字符串，多选数组 |
| `parentCode` | String | 父子字典联动 |
| `multiple` | Boolean | 多选 |
| `clearable` / `filterable` / `disabled` / `readonly` | Boolean | 常规 |
| `mode` | `edit`/`view` | 查看模式显示纯文本 |
| `selected`（`v-model:selected`） | Object/Array | 回显完整选项对象 |
| `nullLabel` | String | 空值占位，默认 `--` |
| `disableWhenParentEmpty` | Boolean | 父级为空时禁用 |

数据映射：`label ← DictEntry.name`，`value ← DictEntry.code`，`color ← DictEntry.extend`。

### 5.2 `PmSelectOrg` / `PmSelectUser` / `PmSelectPosition`

共同 props：`modelValue`、`multiple`、`clearable`、`disabled`、`readonly`、`mode`、`placeholder`、`showCode`、`showMode`、`tenantId`、`dimension`、`title`、`buttonText`、`selectTypes`、`separator`。

差异：

- `PmSelectOrg`：`isOnlyLeafCanSelected`、`navigationTree`、`queryDisableOrg`、`isBindCode`、`isAllMode`
- `PmSelectUser`：`queryDisableUser`、`queryDisableOrg`、`isInChildren`、`chooseMode`（默认 `selectAndDialog`）
- `PmSelectPosition`：`entityModel`、`showMode`（默认 `input`）、`size`

### 5.3 关键依赖：`dispatchProxy`

这些组件内部通过 `useDispatchProxy()` 取数：

```js
// 已固化契约：PM 请求运行时
const proxy = 组件实例.dispatchProxy
  || 向上找 $parent.dispatchProxy
  || window.globalConfig.dispatchProxy(instance)
  || { error: true }   // 静默失败
```

- **宿主内**：宿主 `mixins.js` 给每个组件挂了 `dispatchProxy: this.dispatch`，沿 `$parent` 链能找到 → 正常。
- **当前项目**：Standalone 启动并使用项目内请求运行时。附件上传/下载走应用接口，详情查询走 AFC。`dispatchProxy` / `Controllers` 若由当前项目入口提供，属于项目运行适配，不应误判为必须由 AFC 宿主注入；业务应用仍不得复制平台内部实现或猜测 action URL。
- 无数据时先按 `SKILL.md` §0.1 排查运行时、接口归属、开发代理与认证；不要为了绕过运行时缺失另写平台接口。

### 5.4 `PmUpload` 的注意点

- `v-model` 的值是逗号分隔的 fileId 字符串（不是数组）；完整对象用 `v-model:entity-model`。
- 默认上传、删除、查询由组件与宿主框架的附件契约提供；不要把默认内部路径写进业务页。
- 默认使用平台提供的附件上传 Controller 和既定协议；只有需求/设计明确要求业务专用上传时，才接入业务 `FileController`。已有业务 Controller 不等于有设计依据，不因适配组件而新增或默认保留。
- 默认不覆盖附件 URL。自定义时 action/removeAction/fileUrl 只覆盖上传/删除/下载，不能覆盖初始化查询、预览和批量下载；必须先确认完整公共适配契约，不把三个 URL 当成完整 AFCenter 适配。详见[附件契约](../../eos-pm-page-dev/references/attachments.md)。
- 额外上传参数没有通用 `data` prop，通过 `beforeUpload` 事件参数中的 callback 同步传对象（不是处理器 return 对象）。
- 不能据此推断所有附件组件请求都路由 AFCenter。

## 6. 请求封装

业务应用模板的 `src/utils/request.js` 是最小实现，接平台能力时补两个头：

```js
import { getToken } from 'base/utils'   // 仅在 AFC 宿主上下文使用

export async function request(url, options = {}) {
  const res = await fetch(url, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...(getToken() ? { Authorization: getToken() } : {}),
      ...(options.headers || {}),
    },
  })
  const body = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(body.errorMessage || body.message || `请求失败(${res.status})`)
  return body
}
```

约定：

- 鉴权由当前项目的 Standalone 登录与 Token 适配负责；业务代码复用现有请求封装，不复制平台内部鉴权实现、不搜索凭据或猜测 Token。
- 平台接口必须带 `Authorization`；**GET 也必须带 `Content-Type`**（见 `backend-api.md`）。
- 平台返回体不统一（裸对象 / `PageResultList` / `{total,data}`），在 request 层做适配。
- 业务后端返回 `{data}` 或 `{errorMessage}`，两套风格不要混用。

### 6.1 开发代理顺序

```js
devServer: {
  proxy: {
    '/api/afc':     { target: 'http://127.0.0.1', changeOrigin: true },  // 必须在前面
    '/components':  { target: 'http://127.0.0.1', changeOrigin: true },
    '/api':         { target: 'http://127.0.0.1:8081', changeOrigin: true },
  },
}
```

顺序反了，`/api/afc/**` 会被业务后端接走，表现为 404 或返回业务错误结构。

## 7. 微前端契约（业务侧必须满足）

```js
// build/mfp.config.js
module.exports = {
  name: '<microMark>',
  library: { type: 'global', name: '<microMark>' },
  remoteType: 'script',
  filename: 'remoteEntry.js',
  shared: {
    vue: { singleton: true, requiredVersion: '^3.4.0' },
    'vue-router': { singleton: true, requiredVersion: '^4.3.0' },
    'element-plus': { singleton: true, requiredVersion: false },
  },
  exposes: {
    './store': './src/store/index.js',
    './<menuLeafCode>': './src/views/xxx.vue',
    // 或统一动态页：
    // [`./${appName}DynamicView`]: './src/components/DynamicView.vue',
  },
  remotes: {
    base: devMode ? 'base@http://<host>:80/remoteEntry.js' : 'base@../remoteEntry.js',
    components: 'components@/components/remoteEntry.js',
  },
}
```

宿主行为：

1. 加载 `{microUrl}{microMark}/remoteEntry.js`
2. scope = `microMark`
3. 先 `./store`，再 `./{menuLeafCode}`
4. 路由 `/app/{appCode}/module/{microMark}/page/{mark}`

常见失败：

| 现象 | 修法 |
| --- | --- |
| `Container missing` | `name`/`library.name` 与 `microMark` 不一致；`remoteType` 没设 `script` |
| 白屏但无报错 | 没暴露 `./store` |
| 404 | `microUrl` 没以 `/` 结尾，或菜单 code 与 expose 名不一致 |
| `shared` 重复运行时 | vue/element-plus 没设 `singleton: true` |

## 8. 动态页面与微前端

需要多个菜单复用同一 Vue 页面时，使用业务应用自己的动态组件映射和 Module Federation expose；菜单叶子 code 必须与 expose 名一致。生产加载由微前端宿主负责，本 Skill 不新增页面渲染运行时。

## 9. 前端自检

- [ ] 宿主加载时已通过公共入口注册 `installPcComponents(app)`
- [ ] 用 `PmSelectDict/PmSelectOrg/PmSelectUser` 时 `dispatchProxy` 可用
- [ ] 没有依赖 `v-permission`（改用 `hasFunc`）
- [ ] 平台请求带 `Authorization` + `Content-Type`
- [ ] dev proxy `/api/afc` 在 `/api` 之前
- [ ] `name`/`library.name` = `microMark`，`remoteType: 'script'`
- [ ] 暴露 `./store`，菜单 code 与 expose 名一致
- [ ] 共享 vue / element-plus 单例

附件默认路径、multipart 字段、回显类型及删除/批量下载风险统一见[完整附件契约](../../eos-pm-page-dev/references/attachments.md)。
