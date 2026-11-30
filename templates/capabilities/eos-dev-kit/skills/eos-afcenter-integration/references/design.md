# 设计时：平台能力边界与落地决策

> 适用：开始写业务代码**之前**。这里回答“这个能力该不该自己实现、数据怎么建模、权限怎么分、上线前要注册什么”。
> 开发时的具体接口见 `backend-api.md` / `frontend-api.md`。

## 1. 平台能力矩阵

| 能力域 | afcenter 模块 | 对外接口（开发时用） | 业务应用该存什么 |
| --- | --- | --- | --- |
| 机构 | `org` | `IOrgAPI` | `orgId` / `orgCode` |
| 员工 | `org`/`user` | `IEmployeeAPI` | `empId` / `employeeCode` |
| 用户 | `user` | `IUserAPI` | `userId` / `userCode` |
| 岗位 | `org` | `IPositionAPI` | `positionId` / `positionCode` |
| 工作组 | `org` | `IWorkGroupAPI` | `workGroupId` |
| 角色 | `auth` | `IRoleApI` / `IAuthAPI` / `IPartyRoleAPI` | `roleId` / `roleCode` |
| 字典 | `dict` | `IDictTypeAPI` / `IDictEntryAPI` | `dictTypeCode` + `entryCode` |
| 租户 | `tenant` | `ITenantAPI` + `TenantManager` | `tenantId` |
| 应用/菜单/资源 | `resource` | `IApplicationAPI` / `IResourceAPI` / `IResGroupAPI` | 只在平台侧 |
| 附件 | `common` | REST `/api/afc/attachments/**` | `fileId` + 业务三段式 |
| 操作日志 | `operationlog` | `IOperationLogService`（需模块，无 SDK proxy） | 平台存；微应用常用自建审计表 |
| 消息 | `notification` / `station` | `INotificationAPI` / `IStationMessageAPI` / `IThirdMessageAPI` | 无 |
| 定时任务 | `job` | `IJobApi` / REST `/api/afc/app-jobs` | 任务业务参数 |
| 日历 | `calendar` | `ICalendarAPI` | `calendarId` |
| 系统变量 | `resource` | `ISystemVariableAPI` | 只存 code |
| 连接器/AI/流程 | `connector` / `ai` / `bps.om` | `IConnectorApi` 等 | 按需 |

**判断顺序**：是不是平台主数据或横切服务 → 是就调平台；否则用 MyBatis 自建（`eos-data-access`）。

## 2. 运行架构（谁调谁）

```
浏览器（宿主 base）
  ├─ 加载 {microUrl}{microMark}/remoteEntry.js
  ├─ 先取 ./store，再取 ./{menuCode}
  └─ 调业务后端 /{appCode}/api/**        ← 带 Authorization
        └─ 业务后端（只引 afcenter.sdk）
             └─ SDK 远程调用 POST /api/afc/afc-proxy/**
                  └─ AFCenter（真实数据 + 权限 + 租户）
```

关键点：

- **浏览器 → AFCenter 直调**：可以，但需要 `Authorization` + `Content-Type`，且要处理跨域/代理。
- **业务后端 → AFCenter**：SDK 原样透传当前请求的 `Authorization`（只有调用 `AFCTokenContext.setToken()` 时才转成 `afc-token:<token>`）。
- **业务后端本地**：没有 AFCenter 服务端，也没有登录过滤器，`UserManager` 默认匿名（见 §5）。

## 3. 应用身份与微前端契约

### 3.1 四件套

| 项 | 约束 | 生效位置 |
| --- | --- | --- |
| `appCode` | 应用编码，唯一；建议与 `eos.application.sys-code` 一致 | 应用、菜单、路由 `/app/{appCode}/...` |
| `microMark` | **必须等于 MF `name`**（`window[microMark]` 取容器） | `Application.microUrl`、资源 content |
| `microUrl` | 静态资源根，**必须以 `/` 结尾**；支持绝对地址、相对地址、`${系统变量}` | 宿主拼 `remoteEntry.js` |
| `sys-key` | EOS 应用密钥 | `eos.application.sys-key` |

> 实测：应用的 `microUrl` 形如
> `[{"id":1794290653343,"microMark":"test-eos-app","microUrl":"http://127.0.0.1:3023/"}]`
> 宿主取不到绝对地址时会用“当前协议+host+microUrl”补全。

### 3.2 加载契约（宿主源码行为）

1. 地址：`{remotePath}{module}/remoteEntry.js`，`module` 就是 `microMark`。
2. scope：`microMark`。
3. 先加载 `./store`，再加载 `./{page}`。
4. `page` 来自菜单叶子 `code`（也来自资源 content 的 `mark`）。
5. 路由：`/app/{appCode}/module/{microMark}/page/{mark}`。

因此前端必须：

```js
// webpack ModuleFederation
name: '<microMark>',
library: { type: 'global', name: '<microMark>' },
remoteType: 'script',
filename: 'remoteEntry.js',
exposes: {
  './store': './src/store/index.js',
  './<menuCode>': './src/views/xxx.vue',
}
```

### 3.3 一页多路由的写法

菜单很多但页面结构类似时，可只暴露一个动态组件（模板里的 `DynamicView`）：

- `exposes`: `./{appName}DynamicView`
- 菜单叶子 `code` 统一为 `{appName}DynamicView`
- 每个叶子资源的 content 追加 `router`，把页面参数放进 URL query：

```json
{
  "openType": "microApp",
  "mark": "leaveDynamicView",
  "microMark": "leave",
  "appCode": "leave",
  "isLowOrHigh": "high",
  "router": "/app/leave/module/leave/page/leaveDynamicView?pagePath=/supplier"
}
```

宿主解析规则（`views/app/highcodeEntry.vue`）：

1. 路由优先用 `content.router`，没有才回退到 `/app/{appCode}/module/{microMark}/page/{mark}`；
2. `page/xxx?a=b&c=d` 里的 query 会被解析成 `attrs`，作为 props 传给远程组件。

注意：

- `register-mfp-app` **不会**写 `router`，注册后要再调 `PUT /api/afc/resources`（body `{"resource": {...}}`）补上。
- `content.query` 只对 `openType=lowCodex` 生效，**不要**用它在 `microApp` 下传参。
- `views` 目录与参数值必须一一对应，否则动态组件渲染“组件未找到”。

## 4. 权限模型

### 4.1 三层

| 层 | 手段 | 校验位置 |
| --- | --- | --- |
| 菜单/页面 | 资源 + 角色授权 | 宿主路由（`permissions.menus`） |
| 按钮/接口 | 功能码 + `@BoundFunction` | 后端切面 + 前端 `permissions.functions` |
| 数据行 | `@DataPrivilege` / 业务对象授权 | 后端（较重，慎用） |

### 4.2 功能码落地流程

1. 代码里标注：`@BoundFunction(code="leave-f-apply-add", name="提交申请")`。
2. 首次权限校验时，`BoundeFunctionScanner` 按应用基础包懒加载扫描 `@RestController`（结果缓存在内存，**不写库**）。
3. 调 `POST /api/afc/function-code-tools/{appId}/parse-function-codes-by-file?resSubType=highcode` 解析（也可上传文件）。
4. `POST /api/afc/function-code-tools/{appId}/import-function-codes?resGroupId=...` 导入到应用的资源组。
5. 平台里给角色授权这些功能码。

### 4.3 校验细节

- 切面读取 `UserObject` 的 `CURR_USER_FUNCTION_CODES`。
- 方法没标注解 → 不校验。
- 标注了但用户集合为空 → `100010`，并打印 `an authorization function code 'xxx' may be required`。
- `@VerticalPermission` 会走精细化校验并跳过普通功能码分支。
- 全局关闭：`eos.function.permission.check.enable=false`（不建议生产用）。

## 5. 用户与租户上下文

| 场景 | 能拿到用户吗 | 推荐做法 |
| --- | --- | --- |
| AFCenter 本体 | 能 | `UserManager` |
| 引 `afcenter.starter` 的应用 | 能 | `UserManager` |
| **只引 `afcenter.sdk` 的微应用** | **默认不能（anonymous）** | 见下 |

原因：AFCenter 的 `UserLoginInterceptor` 由 `afcenter.oauth` 的启动贡献注册（`afc.user.login.filter.enable=true` 时）。微应用没有 oauth 模块，所以本地没有登录过滤器。

微应用要用户身份的两种做法：

**做法 A：后端解析 token（推荐）**

```java
// 从当前请求头取 Authorization，调 AFCenter 解析，带缓存
POST {afcBase}/api/afc/login/user-object
Header: Authorization: <token>
```

返回完整 `UserObject`（含 `empId`、`tenantId`、功能码、数据权限）。

**做法 B：不落地用户上下文**

只把 token 透传给 SDK；业务接口不做功能码校验，权限只放在菜单/资源层。

租户：本地 `TenantManager` 同样依赖登录上下文，微应用建议从 `UserObject` 的 `tenantId` 或请求头 `tenantId` 获取，并统一封装。

## 6. 附件设计

### 6.1 三段式

| 字段 | 说明 |
| --- | --- |
| `appName` | 应用名，建议 = `appCode` |
| `targetType` | 业务类型，如 `ORDER`、`CONTRACT` |
| `targetId` | 业务主键 |
| `attachmentGroup` | 分组（可选），如同一单据的“合同/发票/验收单” |

### 6.2 存储模式

`afc.attachments.persistence-mode`：

- `local`：本地磁盘（`afc.attachments.local.dir`）
- `db`：数据库（实测默认走 db，`AFC_FILE_STORE_CONTENT`）
- `nexus`：Nexus 仓库
- `aliyun-oss`：对象存储

**设计时就要定**，换模式会影响历史数据可读性。

> 本节描述 AFCenter 平台附件服务。普通附件默认使用平台附件 Controller 和既定协议；只有需求/设计明确要求业务专用上传时才实现业务 `FileController`。不能因本节内容推断所有附件请求都应发往 AFCenter，也不能因组件适配困难复制平台附件机制。

### 6.3 生命周期

- 上传返回 `fileId`（就是附件 ID），业务表存它。
- 删除是**逻辑删**（`DEL_FLAG`），平台保留记录。
- 下载/预览走 `/api/afc/attachments/{id}/actions/download|preview`。
- **附件接口都有功能码**：上传 `afc-f-attachment-upload`、查询 `afc-f-attachment-query`、下载 `afc-f-attachment-download`、删除 `afc-f-attachment-remove`、预览 `afc-f-attachment-preview`。角色没授权就会 100010，表现为“上传 500/403”。
- 下载/预览/删除还会做 `checkAttachmentDataPrivileges`（数据权限），跨租户/跨人访问被拒是预期行为。
- 不要直写 `AFC_FILE_STORE` / `AFC_FILE_STORE_CONTENT`：会绕过存储策略、权限和日志。

## 7. 操作日志设计

先确认一件事实：**平台操作日志没有远程写入口**。

- 写入接口：`IOperationLogService.logOperation(...)`，实现和 Bean 都在 `afcenter.operationlog` 模块。
- SDK 不提供操作日志 API，`restproxy` 也没有对应 proxy。
- REST 只有查询/导出：`GET /api/afc/operation-logs/tenant|sys`、`POST /api/afc/operation-logs/export-logs/*`。

因此：

| 需求 | 方案 |
| --- | --- |
| 业务审计（推荐） | MyBatis 自建审计表，记录业务语义 |
| 必须进平台日志 | 额外依赖 `com.primeton.gocom.afcenter.operationlog`，注入 `IOperationLogService`（带来 DAS 依赖，慎用） |
| 只看接口访问 | 网关/nginx access log，或自己加 `@Aspect` 记录 controller 调用 |

设计时定：

- `targetType` 常量（与 `targetId` 组成定位）
- 动作枚举（新增/修改/删除/导出/登录…）
- 记录粒度（只记变更字段还是整对象）
- 留存与归档（平台：`afc.schedule.logs-to-history.keep-month-number`）

## 8. 消息与任务

### 8.1 站内信/邮件/短信

| API | 用途 |
| --- | --- |
| `IStationMessageAPI.sendMessage(StationMessage)` | 站内信 |
| `INotificationAPI.sendMail(...)` | 普通邮件 |
| `INotificationAPI.sendCommonMail(implementCode, ...)` | 走平台配置的邮件实现 |
| `INotificationAPI.sendSms(...)` / `IThirdMessageAPI` | 短信/第三方 |

设计时确认：收件人用 `userId` 还是手机号/邮箱；模板是否需要平台配置。

### 8.2 定时任务

```java
JobInfo createJob(JobInfo info, String businessType, String appName, String jobType, boolean start)
JobInfo start(int jobId)
JobInfo cancel(int jobId, boolean delete)
```

- 任务实现放在业务应用，调度交给平台。
- 设计时定：任务分组、`appName`、失败重试策略、是否允许手工触发。

## 9. 应用注册与上线清单

```
1) 确定 appCode / microMark / microUrl / sys-key
2) 设计菜单树（目录 + 叶子），叶子 code 与 exposes 对齐
3) 前端构建出 remoteEntry.js 并可访问
4) POST /api/afc/menus/register-mfp-app
5) （可选）parse/import 功能码
6) 平台给角色授权资源 + 功能码
7) 用普通用户登录验证：菜单可见、页面可开、按钮受控
```

`register-mfp-app` 是幂等的：

- 应用存在 → 复用。
- 平台主菜单 `platform_app_parent_{appCode}` 不存在 → 创建。
- 目录按 `code + parentId` 幂等。
- 叶子资源按 `code + tenantId` 幂等。
- 会自动绑定**租户管理员角色**（`AFC_ROLE_TENANT_MANAGER`）。

## 10. 设计评审问题清单

- [ ] 这些数据里，哪些是平台主数据？有没有被复制成业务表？
- [ ] 业务表是否只存 ID/Code？跨租户是否带 `tenant_id`？
- [ ] 菜单叶子 `code` 是否等于 `exposes` 键？是否暴露了 `./store`？
- [ ] `microMark` 是否等于 MF `name`？`microUrl` 是否以 `/` 结尾？
- [ ] 功能码命名是否统一？谁负责导入和授权？
- [ ] 微应用拿不到用户上下文时，权限降级策略是什么？
- [ ] 附件 `targetType`/`targetId` 规范定了吗？存储模式定了吗？
- [ ] 操作日志记什么、留多久？
- [ ] 平台接口 401/500 的前端兜底是什么？
