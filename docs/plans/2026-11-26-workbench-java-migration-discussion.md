# 工作台框架转 Java：讨论记录（2026-11-26）

> 状态：**讨论记录（讨论中，未定稿）**。本文记录 2026-11-26 的讨论结论、已核实事实、代码盘点与待定问题；**不是设计稿，也不是实施单**。
> 本轮未改代码/DB/模板，未启停真实 3300/4771，未调真实模型，未做 git。

## 0. 一页摘要

- **方向**：工作台后端由 Node/Express 改为 **Java EOS 9 应用**（依赖 AFCenter SDK 接统一用户/权限）；前端页面与交互保持不变，只加认证薄层。
- **opencode**：独立部署，不随工作台进程；工作台只做 HTTP/SSE 客户端。每用户按需一个 pod（自带 opencode），退出/空闲回收。
- **会话**：工作台 DB 记录消息 + 思考；**每轮终态实时更新摘要**；重开先探测 opencode 会话，在则 resume，不在则新建会话 + 摘要。
- **CJS 工具**：fidelity / api-design / 设计模板 spec·css·generator 保留 Node 实现，**Java 调 `node` CLI**，不重写。
- **持久化**：应用目录按 Git 仓库持久化、应用外数据进工作台 DB；**具体 Git 形态、文件下发/回传通道仍待定**。
- **当前阻塞点**：工作台与 pod 之间的“平台文件下发 + agent 文件回传”通道尚未定稿（问题清单 §6）。
- **已核实**：`afcenter-base` 实际为 **9.0.0**（其 `AGENTS.md` 中 8.5.0 为过期文档）；本地 m2 有 9.0.0 的 AFCenter SDK/Starter；opencode 会话在 `~/.local/share/opencode/opencode.db`。

---

## 1. 背景与目标

- 工作台面向**企业级用户**，真实部署为多用户、多并发。
- 工作台需接入 AFCenter 的**统一用户、组织、租户、权限、审计**体系。
- 用户环境按“**一用户一容器 pod**”提供，pod 内自带某一版本的 opencode server，pod 用完回收。
- 因此：**运行时状态不能依赖单机内存/本地目录**；应用产物与会话必须可持久化、可恢复。

---

## 2. 已确认决策

| # | 决策 | 说明 |
| --- | --- | --- |
| 1 | 工作台后端改为 **Java EOS 9 应用** | 复用 `eos-pom 9.0.0` + `com.primeton.gocom.afcenter.sdk`，不 fork `afcenter-base` |
| 2 | 前端**页面/交互不变** | 只加认证薄层（token/401/用户信息）；门户微应用模式下几乎为零改动 |
| 3 | **opencode 独立部署** | 工作台不做进程拉起/健康守护，只做客户端；版本一一对应 |
| 4 | **每用户一个 pod**，按需拉起、用完回收 | pod 不常驻，避免数百上千用户常驻资源 |
| 5 | 应用产物**按 Git 仓库持久化** | 每应用一仓（粒度待定，见问题 14）；应用外数据进工作台 DB |
| 6 | 会话存**工作台 DB** | 消息 + 思考 + 工具名/状态；**每轮终态实时更新摘要** |
| 7 | 重开逻辑 | 先探测 opencode 会话：在 → resume；不在 → 新建会话 + 摘要上下文 |
| 8 | CJS 工具**保留 Node 实现** | Java 调 `node` CLI；不把 5 个 CJS 重写为 Java |
| 9 | 密钥**随代码进企业 Git** | 作为已接受风险；不再单独设计密钥管理 |
| 10 | MCP | 方向认可，工具清单/部署位置后置（问题 38—40） |

---

## 3. 已核实事实（带证据）

### 3.1 平台版本

- `E:\work_space_primeton\afcenter-base\pom.xml`：parent `com.primeton.eos:eos-pom:9.0.0`，`<eos.version>9.0.0</eos.version>`，`<revision>9.0.0</revision>`。
- `com.primeton.gocom.afcenter.sdk/pom.xml`：parent `afcenter:9.0.0`。
- 本地 m2 已有：`com.primeton.gocom.afcenter.{sdk,starter,api,common}:9.0.0`、`com.primeton.eos:eos-server-starter:9.0.0`。
- **注意**：`afcenter-base/AGENTS.md` 写的是 8.5.0，已过期；不要以此为准。

### 3.2 工作台基座与 AFC 集成方式

- `templates/bases/eos-app/backend/pom.xml`：parent `eos-pom:9.0.0`，依赖 `com.primeton.gocom.afcenter.sdk:${eos.version}`、`eos-server-starter`、`eos-dap-sdk-starter`、MySQL、MyBatis-Plus。
- `application-afc.properties`：`afc.application.name=AFCENTER`、`afc.client.base-url={{AFCENTER_GATEWAY}}`、`afc.user.login.filter.enable=true`。
- 认证机制（`afcenter.common.intercepter.UserLoginInterceptor`、`sdk.SDKLoginInterceptor`）：
  - token 来源：`afc-token` header、`Authorization`、query、cookie `Admin-Token-coframe`；
  - 未登录返回 401 JSON（`ResponseErrorModel`）；
  - 当前用户 `IUserObject`（userId/userName/tenant/roles/attributes），通过 `OnlineUserManager`/`DataContextManager` 获取；
  - 会话缓存走 Redis（`eos.cache.mode=redis`）；
  - 微应用模式可用“前端透传 token → `/api/afc/login/user-object` 换用户”（基座 `CurrentUserService` 即此模式）。

### 3.3 opencode 存储与接口

- 本机数据目录：`~/.local/share/opencode/`：`opencode.db`（SQLite）、`storage/`、`snapshot/`、`auth.json`。
- `opencode.db` 表包含：`session`、`message`、`part`、`project`、`session_v2`、`blob`、`permission`、`todo` 等；本机样本 19 会话 / 135 消息 / 471 parts。
- 公开 API 为**会话制**：`session.create` / `session.prompt` / `session.context` / `session.wait`；**没有“批量导入历史消息”的接口**。
- 插件运行在 opencode 进程内，可用：`ctx.event.subscribe`、`ctx.session.context`、`ctx.session.hook("prompt"|"context"|"compaction")`、`ctx.tool.transform`、`ctx.storage`、`ctx.vcs` 等。

### 3.4 工作台现状量级（改造评估依据）

- 后端 `backend/src` 约 **15,629 行 TS**（不含测试），**103 个路由**（含 **5 个 SSE**：应用事件/对话/开发/工作室/opencode 事件）。
- 当前**无鉴权**；数据为 **SQLite 4 表**（`apps`/`app_settings`/`app_sessions`/`requirement_templates`），无 tenant/owner。
- 应用工作区为本地目录 `projects/<app>`；有文件监听（`docs/**`）与进程内运行态。
- 测试基线：后端 315、前端 245；e2e 脚本 15 个（全部临时目录 + 独立端口 + stub）。

---

## 4. 目标架构（方向，未定稿）

```text
浏览器（现有 Vue SPA，页面/交互不变）
   │  cookie / Authorization / afc-token
   ▼
工作台 Java EOS 9 应用（多副本，AFC SDK）
   ├─ 认证/用户/组织/租户/功能码/数据权限/审计
   ├─ 业务 API（保持现有 /api/** 契约）+ SSE
   ├─ 静态托管 frontend/dist（含 preview/design-preview/template-preview）
   ├─ MySQL（应用/会话/元数据）+ Redis（会话/锁/事件/配额）
   ├─ 用户 pod 路由（userId → Service DNS / 注册表）
   └─ 按需调用 node CLI（fidelity / api-design / 模板生成）
          │
          ▼
   用户 pod（一用户一个，按需拉起）
   ├─ opencode server（独立版本，pod 内）
   ├─ 应用工作区（Git 仓库 / 共享存储，待定）
   └─ 可选的 pod 内同步/看护组件（待定，问题 23）
```

**尚未定稿的部分**：工作台与 pod 之间的文件通道、Git 形态、缓存内容与一致性协议（§6 问题 13—28）。

---

## 5. 关键技术论证（讨论结论）

### 5.1 opencode 独立部署后，Java 的边界

- 工作台**不需要**管理 opencode 进程：不做 spawn/健康守护/自动拉起（现有 Node 的 auto-start 在部署中关闭）。
- Java 侧只做：HTTP 调用、SSE 消费、会话/权限/表单/中断映射。
- 版本策略不变：一个工作台版本 ↔ 一个 opencode 版本。

### 5.2 5 个 CJS 的真实职责（3,317 行）

| 文件 | 行数 | 作用 | 写文件 | 被谁用 |
| --- | ---: | --- | --- | --- |
| `fidelity-core.cjs` | 1,462 | 只读一致性检查器（21 项） | 否 | 后端 API + 应用内 CLI |
| `api-design-core.cjs` | 578 | 接口文档解析/校验/覆盖矩阵 | 否 | 后端 API + 应用内 CLI + fidelity |
| `spec.cjs` | 692 | 设计模板 spec 解析/规范化/校验 | 否 | 工作室 API + 工作室 CLI |
| `css.cjs` | 194 | structure.css 解析/去重/合并 | 否 | 生成器 |
| `generator.cjs` | 391 | spec → 设计模板 pack（暂存目录） | 是 | 工作室 API + 工作室 CLI |

讨论结论：
- 往应用 `.opencode/skills/**` 写资产的是 `templates/distribution.ts` 的**文件复制/渲染**，与这 5 个 CJS 无关；这部分 Java 可直接实现。
- 这 5 个 CJS 中 3 个是只读校验器、1 个纯文本处理、1 个模板包生成器；**Java 能重写**，但同一份规则还会分发到应用由 agent 执行，重写会造成两套实现。
- 最终选择：**保留 JS/CJS，Java 调 `node` CLI**；前提是工作台容器需要 Node（问题 34）。
- 备选方案（记录，未采用）：Java 单实现 + 库/CLI 双入口（需 agent 环境有 JRE）；JS 打包成自包含二进制（Bun/Node SEA）。

### 5.3 会话方案（已定）

- 记录：`app_sessions`（索引 + 摘要）+ `session_messages`（role/text/reasoning/tool/部分 id）。
- 写入：用户消息转发前落库；模型输出按 `(message_id, part_id)` 幂等去重；终态对账。
- 摘要：**每轮终态异步更新**；输入 = 上一版摘要 + 本轮消息；带版本、失败保留旧版、不阻塞聊天。
- 重开：
  1. `session.get(opencodeSessionId)` 存在 → 直接 resume（并 `session.context` 对账）；
  2. 不存在（pod 回收）→ 新建会话 + 结构化摘要上下文（目标/决策/已完成/未完成/关键文件/最近 N 轮）；
  3. DB 记 `parent_session_id`，UI 显示“由历史会话继续”。
- 不做：会话快照/PVC（后续如需精确恢复再议）。
- 注意：opencode 不支持批量导入历史消息，恢复只能是“新会话 + 一条上下文消息”。

### 5.4 工作台需要读取的文件（应用工作区）

| 文件 | 用途 |
| --- | --- |
| `docs/requirements/requirements.md` | 需求视图、摘要、开发 digest |
| `docs/design/entities.json` | ER、页面引用、校验、digest |
| `docs/design/pages.json` | 页面集/契约、预览、digest |
| `docs/design/api-design.md` | 接口 Tab、校验、digest |
| `docs/design/design-system.json` | 徽标、预览类型/风格、页面库 |
| `docs/design/ui-check.md` | 开发状态（未生成/未填/已填） |
| `docs/design/design-brief.md` | 仅判断存在 |
| `docs/design/tokens.json` | 仅判断存在 + styleId |
| `docs/design/prototypes/_manifest.json` | PNG 是否过期 |
| `docs/capabilities.json` + `index.md` + `capabilities/<id>/_manifest.json` | 能力 chip/对话框/一致性 |
| `docs/design/template/**`（structure/styles/contracts/pages/assets） | 预览 iframe、资产接口、开发参考 |

仅一致性检查需要：`code/frontend/src/**`、`code/backend/pom.xml`、`code/frontend/package.json`、`code/frontend/e2e/**`、`AGENTS.md`、`opencode.json`、`.opencode/plugins/config/skill-priority.json`、基座包。

不建议缓存：`code/**`、`node_modules`、`dist`、`target`、PNG 字节（UI 只读 manifest；PNG 只存不读）。

### 5.5 工作台 / agent 的写入分工

| 类别 | 写入方 | 例子 |
| --- | --- | --- |
| 平台托管文件（确定性） | **工作台** | scaffold、AGENTS/README/opencode.json、design-system + 蓝图/契约/结构/风格、capabilities + 受管资产、模板 skill、PNG/manifest/tokens（前端触发）、ui-check 骨架、需求文档骨架 |
| 业务产物（创造性） | **agent** | requirements 正文、entities.json、pages.json、api-design.md、design-brief.md、ui-check 填写、code/** |
| 混合文件 | 双方（有保护规则） | requirements.md（只在不存在时写骨架）、ui-check.md（同上）、AGENTS.md（区块合并、user 永不覆盖） |
| 只写 DB/全局 | 工作台 | 应用状态、会话、设置、需求模板、设计模板 pack、能力本机包 |

结论：**平台文件由工作台唯一写；业务产物由 agent 唯一写；混合文件不整文件覆盖。**

### 5.6 同步缓存与一致性（方向，搁置）

- 方向：工作台保存一份“读模型”缓存（docs 产物 + 能力/模板资产 + 报告），供 UI/接口读取；代码不缓存。
- 待定：缓存存储（MySQL/对象存储）、平台文件下发通道、agent 文件回传通道、冲突/陈旧规则。
- 已明确的硬规则（建议）：单写者、sha256 校验、原子写、冲突不静默覆盖、UI 显示同步时间/待同步、删除 tombstone。
- 当前未定：是否用 Git 作为同步总线（每轮 commit）、pod 内插件同步、共享 RWX 卷、还是 MCP 驱动。

---

## 6. 待定问题清单（按优先级）

> P0 = 设计冻结前必须定；P1 = 实施前必须定；P2 = 可后置。

### 6.1 平台与部署（P0）

1. 部署形态：独立 EOS 应用 vs AFCenter 门户微应用？（决定前端登录）
2. 是否注册 AFC 菜单/资源（`IResAPI`/`IApplicationAPI`）？
3. 工作台接哪些 AFC 能力：登录/会话、用户/组织、租户、功能码、数据权限、操作日志？
4. 工作台自身是否多副本？Nacos/Redis/MySQL 是否平台统一提供？
5. 工作台 sys-key/license/端口/配置由谁下发？

### 6.2 用户容器与 opencode（P0）

6. pod 由谁创建/销毁：工作台调 K8s API vs 平台 provisioner？
7. 工作台如何找到用户 pod：每用户 Service DNS / 注册表 / 其他？
8. pod 启动是否由 entrypoint 拉起 opencode，工作台只等 Ready？
9. 回收触发：退出登录 / 空闲超时 / 两者？在跑任务如何 drain？
10. 一个用户是否需要多个 pod（多端/多应用）？
11. 每用户/租户的 CPU/内存/模型 token 配额？
12. pod 网络边界：模型 API、内部 Maven/NPM、opencode 端口鉴权？

### 6.3 应用产物持久化（P0）

13. Git 服务形态：集中 GitLab/Gitea vs 共享存储裸仓？
14. 仓库粒度：每应用一仓 vs 每用户一仓（应用为子目录）？
15. 提交策略：每轮终态 / 阶段切换 / 手动？提交信息规范？
16. 登录恢复：每次 clone vs 每用户 PVC？
17. pod 异常死亡时，未提交工作区以哪边为准？
18. PNG/截图：Git / Git LFS / 对象存储？
19. 应用删除：仓库归档 N 天 vs 立即清？
20. Git 推送凭证谁持有（agent 环境 vs 平台侧）？

### 6.4 缓存与同步（P0，当前搁置）

21. 缓存范围是否按“docs 产物 + 能力/模板资产，不含代码，PNG 只存不读”？
22. 缓存存哪：MySQL（小文本）+ 对象存储（大文件）？
23. 平台写如何到 pod：共享 RWX 卷 / pod 内 supervisor / MCP + agent / Git 作为写通道？
24. agent 写如何回传：Git fetch / pod 内插件 push / 共享卷扫描？
25. 一致性协议（单写者 + sha256 + 原子写 + 冲突不覆盖 + 陈旧提示）是否作为硬规则？
26. 混合文件（requirements.md、ui-check.md、AGENTS.md）合并规则？
27. fidelity/接口检查在哪跑：pod 内回传报告 vs 工作台对缓存/Git 跑？
28. 变更检测：继续全量 hash docs/** vs pod 推事件 / git diff？

### 6.5 会话（P1）

29. 摘要模型（同模型 vs 便宜模型）与每轮成本上限？
30. reasoning 截断阈值/总量上限？
31. 子会话/子 agent 是否纳入摘要？
32. 会话/思考的加密、访问控制、审计？
33. 会话与视图（需求/设计/开发/工作室）的恢复语义是否统一？

### 6.6 CJS 工具（P1）

34. 工作台容器是否内置 Node 20？
35. CLI 参数/输出/退出码是否作为内部契约冻结？版本如何绑定？
36. 执行位置：工作台侧 vs pod 内？（模板工作室是全局数据）
37. 并发/超时/缓存策略（检查可缓存，生成器不缓存）？

### 6.7 MCP（P2）

38. 暴露哪些工具给 agent（建应用/装能力/发模板/保存版本/跑检查）？
39. MCP 服务位置：pod 内 vs 工作台侧？
40. 哪些动作需用户确认？审计记什么？

### 6.8 安全与合规（P1）

41. Agent 沙箱边界：可写路径、网络出口、禁止访问目录/凭据？
42. 平台写与 agent 写的审计范围？
43. 密钥进 Git 的风险是否正式记录为“已接受”？是否加 `.gitignore`/扫描兜底？

### 6.9 迁移与验收（P1）

44. 现有 SQLite 4 表是否迁 MySQL？旧应用是否明确不迁移？
45. 前端认证薄层范围（登录跳转/401/用户租户展示）？
46. 验收方式：多用户并发、pod 崩溃、同步冲突、Git 失败如何测？
47. 是否保留当前单机 Node 后端作为回退？

### 6.10 非功能指标（P1）

48. 规模目标：并发用户、人均应用数、单仓大小、消息量、摘要调用量？
49. 时延目标：pod 冷启动、首 token、产物同步延迟、设计预览？
50. 可用性与成本：副本数、DB/Redis HA、空闲 pod 成本？

---

## 7. 需要组内核实的部署事实（不是决策）

- K8s 能否提供**每用户 Service/DNS**、RWX/PVC 存储类？
- 是否有**集中 Git 服务**（GitLab/Gitea）及 API 权限？
- 工作台容器镜像能否**内置 Node 20**（或接受在 pod 内执行 CJS）？
- AFCenter 9.0.0 在“应用接入”场景下的标准用法（SDK 示例、租户/功能码/数据权限）？
- 模型 token 配额与成本口径由谁出？

---

## 8. 建议讨论顺序

1. **平台与部署**（1—5）：工作台怎么活。
2. **pod 与 opencode**（6—12）：运行时形态。
3. **Git 持久化**（13—20）：数据底座。
4. **缓存与同步**（21—28）：最依赖前三步，单独开会。
5. MCP、安全、迁移、指标可并行后置。

---

## 9. 下一步

- 组内先定 **1—5 + 13—16**，可先出“部署与持久化”设计稿。
- **21—28** 等文件通道结论出来后再写。
- 本文只记录讨论，不代表已开始改造；改造前需要单独的设计稿与分批实施单。
