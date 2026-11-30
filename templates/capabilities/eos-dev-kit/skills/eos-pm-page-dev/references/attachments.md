# PmUpload：默认附件契约与限制

以下是业务开发可直接使用的接入边界，不是平台源码或内部实现说明。默认复用平台框架提供的 Controller；应用侧不重写平台能力。

## 当前项目接入约定

当前应用默认以 Standalone 模式启动；附件组件依赖项目已初始化的 Standalone 请求运行时和公开 AFC 接口，不依赖 AFC 宿主页面。**上传、下载走应用接口；查询附件详情走 AFC**。详情查询不得被页面 fallback 到应用接口；上传/下载也不得被页面统一改到 AFC。应用侧默认复用平台提供的附件 Controller，不重新实现。不能把初始化详情查询改为应用接口，也不能把全部附件请求转到 AFC。删除、预览、批量下载的服务归属按已明确的契约处理，不由上传/下载或查询归属推断。

## 1. 接入边界（业务开发只使用本节）

- 不在业务代码中写附件默认 URL、Controller 名称、平台内部 action 映射或 fallback。
- 上传、下载走应用接口；附件详情查询走 AFC；不能把三类请求统一到一个服务，也不能把详情查询 fallback 到应用。
- 默认复用平台提供的附件 Controller。业务侧只有在需求/设计明确要求自定义文件上传时，才实现自己的 `FileController`，并先确认业务职责、协议、存储、安全边界和调用方。
- 删除、预览、批量下载的归属未明确时，标记契约缺口并停止该部分；不能由上传或详情查询的归属推断。
- 项目 Standalone 运行时或公开 AFC 接口缺失时，报告具体配置、注册、授权或响应证据；不读取平台源码、不反编译、不扫描端口、不试探 URL、不新增替代接口。

本文件不提供平台源码快照、内部路径或 fallback 清单，避免业务 AI 将历史实现误当成当前部署契约。

## 2. 值、回显和上传结果

- `v-model`：逗号分隔的 fileId 字符串，单文件也是字符串。
- `v-model:entity-model`：记录对象或数组。初始化单文件取查询结果首项，多文件取数组；上传成功时恰好一条也可能发对象，消费端应归一化，不能只按 multiple 推断类型。
- 已有完整 entityModel 时使用它回显；只有 ID 时才走公共查询。切换单据时同时清理旧 ID 和旧 entityModel，避免串单。
- 普通上传代码读取 Axios `resp.data`，要求它是文件记录数组，记录至少含 `fileId`、`fileName`，可含 `fileSize`、`createTime`。不能把业务 `{data:{fileId,...}}` 当成可直接兼容的响应。
- `uploadSuccess` 参数是 `{response, file, fileList}`；`uploadError` 是 `{err, file, fileList}`。
- 上传是即时请求，不是业务单据保存时才上传；取消表单是否回收附件、何时绑定业务主键，由业务设计决定。

## 3. 最小用法

前提是公共附件后端、认证和组件上下文已就绪，不设置 action，不实现替代接口。

```vue
<PmUpload v-model="form.attachmentIds" v-model:entity-model="attachmentRecords"
  multiple list-type="text" accept=".pdf,.png,.jpg"
  :file-size="10" size-unit="MB" />
```

10MB 和类型仅为示例，按业务设计决定；服务端仍须校验。`fileSize` 校验使用严格小于限制，不能描述为包含边界。

上传前事件：`@before-upload="beforeUpload"`。处理器接收 `{file, ext, callback}`，同步调用 `callback(false)` 拒绝；同步调用 `callback({业务参数})` 才会把对象字段追加到 multipart。异步 callback 不会被组件自动等待；没有通用 `data` 或 `beforeUploadParams` prop。

```js
function beforeUpload({ callback }) {
  callback({ uploadBizType: '已确认的业务类型' }) // 仅传接口契约明确支持的字段
}
```

## 4. 已知风险：不能把 UI 成功等同服务端成功

- 删除流程先修改本地列表，再调用服务，未等待服务端完成就可能提示成功。删除失败回滚需要公共组件修复，不在业务页重写删除运行时。
- 认证由公共请求环境负责；业务代码不要通过自定义 headers、URL 或请求封装复制平台附件运行时。
- 下载认证由公共运行时负责；业务不得自行拼接认证参数或生成临时凭证。
- 批量下载、预览等未明确能力不纳入默认实现；需求涉及时先补充准确契约。

## 5. 自定义附件是例外

只有需求/设计明确要求时才实现业务 FileController；先确认职责、协议、存储、安全边界、调用方和回收机制。

`action` 只覆盖上传、`removeAction(id)` 只覆盖删除、`fileUrl(id)` 只覆盖下载。**它们不覆盖初始化查询、临时预览和批量下载**。因此把 action 换成 AFCenter 地址不是通用接入方案；完整服务适配应在公共框架层实现并验收，不复制到页面。
