---
name: eos-afcenter-integration
description: >-
  在 EOS 9.0 微应用中接入 AFCenter 平台能力和公开 PM 平台契约，包括用户/组织/岗位/字典/租户、权限、附件、日志、站内信、定时任务以及微应用菜单注册。
  不负责业务表 CRUD、手写 Vue 页面或测试验收。
---

# EOS AFCenter 平台集成

## 职责边界

本 Skill 负责平台能力的**接口归属、配置接入和调用方式**：

- 用户、组织、岗位、角色、字典、租户、权限、附件、操作日志、站内信、定时任务等 AFCenter 能力；
- 微应用身份、菜单/资源、功能码和公开代理配置；
- PM 平台组件所依赖的注册、请求和平台上下文契约。

不负责：业务表、Mapper、Service（`eos-data-access`）；Vue 页面结构和样式（`eos-pm-page-dev`）；测试用例、登录流程和验收证据（`eos-app-validation`）。

## 先做归属判断

| 需求 | 默认归属 | 不要做 |
| --- | --- | --- |
| 用户/组织/岗位/字典/租户 | AFCenter 公开 API/SDK 或 PM 组件 | 建影子表、直写平台表 |
| 业务单据和业务规则 | 当前应用数据层 | 用 AFC 数据层替代业务表 |
| 默认附件 | 当前公开附件协议、PM `PmUpload` | 因契约不清复制平台机制 |
| 业务自定义文件 | 仅需求/设计明确时的业务接口 | 仅为适配组件新增 Controller |
| 菜单、资源、功能码 | AFCenter 注册契约 | 把页面打不开归因于业务代码后盲改平台配置 |

## 集成顺序

```text
确认公开契约与接口归属
→ 对齐 appCode / microMark / microUrl / sys-key
→ 确认菜单、资源和功能码模型
→ 确认 Standalone 的公开配置、代理和请求上下文
→ 使用已确认的 SDK/API/PM 组件
→ 将平台错误与业务错误分开记录
```

关键不变量：

- 平台主数据只保存 ID/Code 引用，不复制平台表。
- 不直写 `AFC_*` 表，不引入 AFCenter 服务端运行时替代 SDK。
- 不手写平台 `dispatchProxy`、鉴权、action→URL 映射或 Controller 适配层。
- 附件上传、下载、详情查询按当前公开契约分别归属；未确认 URL 时报告契约缺口，不猜路径。
- 组件未解析或取数失败时，只检查当前项目公开配置、注册结果、请求路径和授权上下文；不访问平台内部源码、Jar 或未公开接口。

## 按需参考

- 平台设计和身份/菜单模型：`references/design.md`
- 后端 API/SDK：`references/backend-api.md`
- 前端 API/组件：`references/frontend-api.md`
- 最小接入示例：`references/recipes.md`
- 接口归属与禁止探测边界：`references/source-contracts.md`

## 完成检查

- 平台能力使用了已确认的公开契约，业务和平台职责没有混淆。
- 应用身份、菜单/资源、功能码和代理配置相互一致。
- 没有影子表、直写平台表、重复平台运行时或猜测接口。
- 受影响的页面或业务功能交由对应 Skill 检查，不在这里重复定义验收流程。
