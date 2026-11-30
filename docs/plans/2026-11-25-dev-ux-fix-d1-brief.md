# D1 · 开发/修复体验修复（2026-11-25，待评审）

> 范围：① 接口「让 AI 修」提前显示「修复完成」且间隙无运行状态；② 开发视图思考原文全英文；③ 开发右侧四张卡片不可独立折叠 + 文件变化只留 30 条且无限拉长。
> 约束：只用 stub/临时端口验证；不启停真实 3300/4771、不调真实模型、不改 DB/API 表/模板/能力包、无新增依赖、无 git 操作。

## 1. 问题 1：修复状态提前完成

### 根因

- `AgentChatPanel.send()` 在 HTTP prompt **ack 后立即清 `actionBusy`**，而 `state.status` 要等下一次刷新/SSE 才变 `running`。
- `DesignView` 用 `watch(chatBusy)` + 400ms 延时猜测“修完”，在 ack→running 的间隙 `chatBusy` 短暂为 false → 误调用 `finalizeApiFix()`，提前显示「修复完成 / 仍有 N 警告」。
- 聊天区在这段间隙也没有“已发送/等待”提示。

### 改法

**`frontend/src/workbench/AgentChatPanel.vue`**

- 新增 `awaitingAgent` 与 `agentActive = running || awaitingAgent`。
- `send()` / `sendCommand()`：在 `ensureSession()` 成功后、`prompt` 前 `beginAwaiting()`；ack 后**不清**。
- 结束等待的时机：
  - `state.status` 变 `running` → 由 `running` 接管；变终态 `succeeded/failed/interrupted/idle` → 清；
  - 首个 assistant 消息到达（快命令可能在 ack 前就跑完）→ 清；
  - 发送失败/停止/新建或切换会话/切换应用或视图/卸载 → 清；
  - 安全兜底：60s 未进入 `running` → 清并提示「Agent 未在 60 秒内开始运行」。
- 忙碌态统一看 `agentActive`：`statusLabel`（间隙「已发送 · 等待 Agent…」）、`statusTone`、working 行（`chat-agent-active`）、`commandDisabled`、Composer `:busy`、`send/sendCommand/sendComposer` guard、`busy-changed` emit。
- 新增并 `defineExpose` `waitForTerminal(timeoutMs = 30min)`：`agentActive` true→false 时 resolve `succeeded|failed|interrupted|idle`；超时 `timeout`；已不活跃时立即返回当前终态；卸载时清理 waiter/timer。

**`frontend/src/workbench/DesignView.vue`**

- `fixApiWithAi`：`sendComposer` 成功后 `await chatRef.waitForTerminal(30min)`；期间保持 `apiFixState='running'`、`apiFixSummary='AI 正在修复接口设计…'`。
- 删除 400ms `watch(chatBusy)` 猜测与 `apiFixTimer`；用 `apiFixSeq` 让切换 Tab/卸载后的在途结果失效。
- 终态：`succeeded/idle` → `loadAll(true)` + 实际校验摘要；`failed/interrupted/timeout` → done + 「修复失败/已中止/超时，请刷新查看最新校验结果」（不冒充完成）。

### 测试

- `backend/scripts/p2-e2e-harness.ts`：新增 `P2_RUNNING_DELAY_MS`（prompt ack 后延迟进入 running）与「多文件」场景（8 个 write 工具）。
- `backend/scripts/api-design-e2e.ts`：stub `P2_RUNNING_DELAY_MS=1800`；在延迟窗口内每 100ms 采样，断言「正在修复」持续可见、`chat-status` 为「运行中」或「已发送 · 等待 Agent…」、**不出现**「修复完成/仍有 N 警告」；之后才进入 running 并显示修复完成。
- `e2e:api-design` **28 → 30** 条断言；`e2e:p2` 仍 **105**。

## 2. 问题 2：思考过程英文

### 根因

- `CHINESE_INSTRUCTION` 只约束“面向用户的文字”，未明确内部 reasoning；
- 开发视图 reasoning `<details open>` 默认展开，模型原文直接以英文出现。

### 改法

- `backend/src/chat/prompts.ts#CHINESE_INSTRUCTION` 追加：**内部推理（reasoning/thinking）也必须直接使用简体中文，不要先用英文推理再翻译**（仍保留“面向用户文字中文”）。
- `DevView`：新增 header「显示思考」开关（`dev-reasoning-toggle`，`aria-pressed`，**默认关闭、不持久化**）；关闭时完全不渲染 reasoning；打开时渲染 `<details class="rg-reasoning">`（**默认折叠**，summary「思考（模型原文）」，附「模型原文可能为英文，最终输出以中文为准」）。
- `AgentChatPanel` 的聊天 reasoning 保持既有折叠策略（不改三视图）。
- **best-effort 说明**：提示词只能“要求”模型内部推理语言，无法从协议层保证；产品策略是**默认不展示英文原文**，因此不依赖翻译也不做二次模型调用。

### 测试

- 后端 `chat/service.test.ts` 增补“内部推理直接中文”断言（现有 `CHINESE_INSTRUCTION` 前缀断言保持成立）。
- `e2e:p4` 3c 改为：默认不渲染 `dev-reasoning` → 打开开关出现折叠块 → 展开可见原文与语言提示 → 再关闭不渲染。

## 3. 问题 3：右侧卡片与文件变化

### 改法（`frontend/src/dev/DevView.vue`）

- 四张卡片（设计参考/会话/文件变化/工作区）改为独立折叠：
  - 默认全展开、不持久化；
  - 头部标题 + 计数/状态 + 折叠按钮（`aria-expanded`）；
  - 收起只保留胶囊行（标题/计数/箭头），正文 `v-if` 隐藏；
  - testid：`dev-section-design-ref|sessions|files|workspace`、`dev-section-toggle-*`；内容 testid（`dev-design-ref`/`dev-file-changes` 等）保留在正文。
- 文件变化：
  - 去掉 `.slice(-30)`，全量去重保留（最多 200，超出头部显示「仅显示最近 200」）；
  - 头部显示「N 个文件」；
  - 列表 `max-height:118px` + `overflow-y:auto` + `scrollbar-gutter:stable`（约 5 行，不随文件数拉长）。
- 窄屏（≤1024）aside 抽屉与 `dev-aside-toggle` 整体收起行为不变。

### 测试

- `e2e:p4`：四卡默认展开、折叠设计参考后正文隐藏且胶囊含标题/计数、再展开恢复；「多文件」场景（8 文件）断言列表 `scrollHeight > clientHeight` 且高度受控。

## 4. 实跑结果

| 命令 | 结果 |
| --- | --- |
| `npm test --prefix frontend` | **239/239 pass** |
| `npm run typecheck --prefix frontend` | 通过（vue-tsc） |
| `npm run check:vue --prefix frontend` | 通过（SFC 导入完整） |
| `npm run build --prefix frontend` | 成功（vite，exit 0） |
| `npm test --prefix backend`（临时 `RG_DATA_DIR`/`RG_PROJECTS_DIR`、`OPENCODE_AUTO_START=false`） | **298/298 pass** |
| `npm run build --prefix backend` | 成功（tsc） |
| `npm run e2e:api-design --prefix backend` | **30 条断言**（+2：延迟进入 running 不提前完成/运行状态可见） |
| `npm run e2e:p4 --prefix backend` | **159 条断言**（原 135；+13 四卡折叠、+7 思考开关、+4 文件滚动） |
| `npm run e2e:p2 --prefix backend` | **105**（回归） |
| `npm run e2e:p3 --prefix backend` | **177**（回归） |
| `npm run e2e:p7-3b --prefix backend` | **87**（回归） |

端口：e2e 仅用临时端口 3422/3423/3425/3449 与对应 44xx harness，结束后 3400—3599 / 4400—4999 无监听（排除 WPS）。**真实 3300/4771 只读核对（2026-11-25 结束检查）为在运行**：3300 PID **29188** `node`、4771 PID **27448** `opencode`，启动 **09:44:29**，`GET /api/health` **200**；**非本轮启停**，本轮未对真实实例做任何写操作。

## 5. 偏差与未验证

- **偏差**：实现中额外发现“快命令在 HTTP ack 前已完成”会导致 `awaitingAgent` 永不结束（p2 命令按钮第二次点击被禁用）；已用“首个 assistant 消息到达即结束等待”修复，未改变普通发送的非阻塞语义。
- **未验证**：真实模型 / 真实 3300 人工验收；真实模型内部 reasoning 语言（提示词 best-effort，无法保证）；200 文件上限的真实大数据量表现（只用 stub 8 文件验证滚动与计数）。
- 未改 DB/API 表/模板/能力包/`docs/report/**`；未做 git；未新增依赖。
