# C4（你称 D4）交接单 + 新会话话术（2026-11-25）

> 用途：当前主/评审会话超长，切换到新会话继续。本文只写现状、基线、下一步与话术；**未改代码、未启停实例、未调模型、未做 git**。
> 新会话先把本文与 `AGENTS.md`、`docs/STATUS.md`、`docs/plans/2026-11-24-capability-packs-and-code-layout-c0-design.md` 一起读。

## 1. 当前结论

- P1—P6-4 已评审；P7-1～P7-6c + P7-4b + P8-1/P8-2 + P9/P10/P10b/P11/P12 + P7-7a/b/c 仍为**已实施（待评审）**。
- **C1a—C3b、D1、D2 已实施（待评审）**：
  - C1a 应用目录 `code/backend|frontend`；
  - C1b 能力/基座机制（manifest/注册表/安装同步/选择/镜像/AGENTS 区块/prompt 目录）；
  - C2a 新 EOS 基座 `templates/bases/eos-app`（旧 `templates/eos-app|afc-remote` 已删除）；
  - C2b `eos-dev-kit` 能力包 + 新建应用默认启用（6 skills + 2 plugins + config/scripts/docs/tests；插件 2.2.5 spike PASS）；
  - C3a 创建应用 UI（基座/能力/configSchema）+ 只读 API；
  - C3b 能力中心 + 应用能力增删 + 安装/删除 API + `e2e:capabilities`；
  - D1 接口「让 AI 修」等待 Agent 终态（ack→running 间隙「已发送 · 等待 Agent…」）、思考原文默认隐藏 + 「显示思考」、开发右侧卡片折叠/文件滚动；
  - D2 开发右侧改为**单张「开发信息」卡 + 4 行类目 + 右侧非模态详情浮层**（文件变化按路径聚合 `+A -D`、全量最多 200、滚动/刷新；主卡可收成胶囊）。
- 用户已确认：能力包先高内聚、后续按耦合拆；插件默认启用；不设计能力版本升级；`skill-test` 是工作台自测评工具，不是应用能力；D2 按推荐（右栏单卡 + 右浮层；文件全量滚动；默认展开不持久化）。

## 2. 最新基线（各批实跑；新会话不要盲信，跑前先看实际）

| 项 | 最新值 |
| --- | --- |
| 后端单测 | **298 / 298** |
| 前端单测 | **245 / 245** |
| `validate:capabilities` | **2 包（base + kit），0 error / 0 warning** |
| `smoke:workspace` / `smoke:assets` | 通过（opencode 2.2.5，不调模型） |
| `e2e:p2` | **105** |
| `e2e:p3` | **177** |
| `e2e:p4` | **191**（D2；D1 为 159） |
| `e2e:p7-3b` | **87** |
| `e2e:p7-7c` | **118** |
| `e2e:p7-6a` | **21** |
| `e2e:api-design` | **30**（D1） |
| `e2e:capabilities` | **46**（C3b） |
| 其余最近口径 | preview **93** / p9 **69** / p10 **81** / p7-4b **57** / design-interaction **30**（未在 D2 重跑） |
| ui3b 截图 | 23 张 / 22 次无溢出 / 27 次口径 |
| typecheck / check:vue / 前后端 build | 通过（各批实跑） |

## 3. 当前运行态（只读）

- 2026-11-25 结束前只读核对：**3300 LISTEN PID 27844**、**4771 LISTEN PID 2452**，`/api/health` 200（用户启动，非本轮启停）。
- D2 只改前端；`frontend/dist` 已重建，Express 静态托管刷新即生效；后端未改，无需为 D2 重启。D1 的 `CHINESE_INSTRUCTION` 属后端改动，用户已在 D1 后重启过。
- 新会话仍按“以实际为准”：**不启停真实 3300/4771**，需要重启/验收由用户执行 `restart.cmd` / `restart.sh`。

## 4. 关键文件与机制（新会话定位用）

- 基座：`templates/bases/eos-app/`（`pack.json`、`AGENTS.base.md`、`backend/**`、`frontend/**`，含 PageTemplates/GlobalPreference）。
- 能力：`templates/capabilities/eos-dev-kit/`（skills/plugins(+config/lib)/scripts/docs/tests/docs-md；e2e 归基座）。
- 后端能力机制：`backend/src/capabilities/{types,paths,manifest,registry,selection,install,agents,catalog,local-packs,routes}.ts`。
- 应用创建：`backend/src/apps/{scaffold,routes,payload}.ts`。
- 前端：`frontend/src/workbench/{NewAppDialog,CapabilityCenter,AppCapabilitiesDialog,DesignView,AgentChatPanel,ApiDesignPanel}.vue`、`frontend/src/workbench/capability-helpers.js`、`frontend/src/dev/DevView.vue`、`frontend/src/dev/dev-files.js`。
- 应用选择：`docs/capabilities.json`（权威）+ `app_settings` 镜像 + `docs/capabilities/index.md`；AGENTS 区块 base → workbench → capabilities → user；`opencode.json` 对 `.opencode/{skills,commands,plugins,scripts,docs,tests}/**` edit deny。
- 对话终态：`AgentChatPanel` 的 `awaitingAgent/agentActive/waitForTerminal`；接口修复 `DesignView.fixApiWithAi` 按终态收尾。

## 5. 下一步 C4（你称 D4）建议范围

> C4 前用户已处理 D1/D2；C4 仍**未开始**。新会话先只读定位，给影响面/分批/测试，等用户确认后派**唯一**实施会话。

1. **fidelity 能力检查**（应用级，只报告不阻断）：
   - `app-layout`（`code/backend|frontend`，无旧根目录）
   - `capabilities-doc`（`docs/capabilities.json` 与受管目录/镜像一致）
   - `capability-assets`（skills/plugins/scripts/docs/tests 存在、`_manifest` hash 一致）
   - `agents-blocks`（base/workbench/capabilities/user 区块；P0 权威 `skill-priority.json`）
   - `permission-floor`（`opencode.json` 受管目录 edit deny）
   - `base-cleanliness`（基座无业务样例/真实凭据）
   - 现有 14 项保留；更新 `fidelity-core.cjs`、`check-fidelity.mjs`、`e2e:p7-6a`、`smoke:workspace` 的实际数量。
2. **ui-check 能力列**：在 `docs/design/ui-check.md` 增加「能力/平台约束」列（用户/组织/字典/租户/权限/附件边界）；未填不阻断。
3. **`tools/agent-eval`（原 `skill-test` 归位）**：
   - 作为工作台自己的开发 agent 测评工具，**不进应用、不进默认测试**；
   - 真实模型只在用户明确授权时跑，产物写临时/证据目录；
   - 具体形态先与用户确认（保留现有用例/评分逻辑，迁到工作台工具目录）。
4. **token 实测**：能力目录（≤500 token）+ `skill-compaction-policy` 每次请求注入 P0 的实际体积；必要时收紧。
5. **回归**：backend/frontend 单测、typecheck/check:vue/build、`validate:capabilities`、smoke、e2e p2/p3/p4/p7-6a/p7-7c（能力相关）；真实模型按授权另记。

## 6. 已知限制/风险（C4 前后都要记住）

- 能力安装对整树校验，比 `validate:capabilities` 更严（无扩展名 `LICENSE` 会被拒）。
- 删除保护以 `app_settings` 镜像为准；镜像异常缺失时理论上有漏判（正常 scaffold/PATCH/ensure 会写镜像）。
- 旧应用不迁移；能力中心/应用能力对旧应用只读。
- 能力版本暂不设计（一个能力一个版本），不做升级/回滚/zip/网络市场。
- 思考语言只能提示词 best-effort；产品策略是默认不展示原文（CLI 对齐），不做实时翻译。
- 真实模型闭环/插件真实 edit/browser/MCP 拒绝端到端未复测；生成应用前后端未安装/构建/运行（EOS/AFCenter 外部前提）。
- `docs/report/**` 在 C2b 重建过；D1/D2 后未再重建（如需发布再统一 `build:report`）。
- 真实 3300 视觉/人工验收仍需用户执行。

## 7. 硬约束（原样保留）

- 不做任何 git 操作（含 status）。
- 不启停真实 3300/4771；不读写真实 `data/`/`projects/`/`.env`（需只读真实应用文件先确认）。
- 不调真实模型，除非用户明确同意。
- 不改需求模板中心/DB 表；不改 `templates/**`，除非用户明确同意。
- 主会话/评审会话不直接改代码；实施只派**唯一**一个会话；同一时间只允许一个会话改文件。
- 不自行开工；先收集目标/期望/约束，只读定位，给根因/影响面/分批/每批测试与回归，等用户确认后派实施。
- 测试进程禁止隐式启动真实 serve：`NODE_TEST_CONTEXT` 下 4771 被 `assertSafeTestServePort` 拒绝；单测 stub opencode，smoke/e2e 用独立端口；临时目录/端口。
- 安装依赖只用 `npm run install:all`。

## 8. 新会话可直接复制的话术

```text
你是新的“主会话 + 评审会话”，工作目录 E:\work_space_primeton\ai-dev-workbench。
你不直接改代码；需要实施时只派唯一一个实施会话；同一时间只允许一个会话改文件。

【第一步：只读了解，不改任何文件、不启停实例】
按顺序读：
1) AGENTS.md
2) docs/STATUS.md
3) docs/plans/2026-11-25-c4-handover-and-next-session-prompt.md（本交接单）
4) docs/plans/2026-11-24-capability-packs-and-code-layout-c0-design.md（C0）
5) C1a/C1b/C2a/C2b/C3a/C3b/D1/D2 各 brief
6) README.md、docs/ops/switch-to-agent-first.md

【当前状态（以只读核对为准）】
- P1—P6-4 已评审；P7 系列与 C1a—C3b、D1、D2 已实施（待评审）；不要自行改成“已评审/已完成”。
- 最新基线：后端 298/298、前端 245/245；e2e p2 105 / p3 177 / p4 191 / p7-3b 87 / p7-7c 118 / p7-6a 21 / api-design 30 / capabilities 46；其余最近口径 preview 93 / p9 69 / p10 81 / p7-4b 57 / design-interaction 30。
- 真实 3300/4771：结束前只读核对 3300 PID 27844、4771 PID 2452，health 200（用户启动）；以实际为准，不启停。
- 下一步默认 C4（能力 fidelity、ui-check 能力列、tools/agent-eval/skill-test 归位、token 实测）；C5 Spring Boot 等用户产物；C6 MCP 未来。

【硬约束】
- 不做任何 git 操作；不启停真实 3300/4771；不读写真实 data/projects/.env；不调真实模型除非明确同意；不改 DB/需求模板中心；不改 templates/** 除非明确同意。
- 主/评审会话不改代码；实施只派唯一会话；不自行开工；先只读定位给影响面/分批/测试，等确认再派。
- 测试进程禁止隐式启动真实 serve；NODE_TEST_CONTEXT 下 4771 被拒绝；单测 stub opencode；smoke/e2e 独立端口/临时目录；安装只用 npm run install:all。

【下一步】
先听我本轮目标，不要假设就是 C4。收到目标后只读定位代码/文档/复现路径，给根因、影响面、分批、每批测试与回归（单测、e2e、build/typecheck/check:vue/smoke）与未验证项；等我确认后再派唯一实施会话。
完成后更新 docs/STATUS.md 与当轮 brief/交接单，写清命令、结果、偏差、未验证项；不要把历史流水账写回 AGENTS.md。
```

## 9. 相关文档索引

- 当前状态：`docs/STATUS.md`（第 13—22 行为 C0/C1a—C3b/D1/D2）
- C0：`docs/plans/2026-11-24-capability-packs-and-code-layout-c0-design.md`
- C1a：`docs/plans/2026-11-24-code-layout-c1a-brief.md`
- C1b：`docs/plans/2026-11-24-capability-hooks-c1b-brief.md`
- C2a：`docs/plans/2026-11-24-eos-base-replacement-c2a-brief.md`
- C2b：`docs/plans/2026-11-24-eos-dev-kit-c2b-brief.md`
- C3a：`docs/plans/2026-11-25-capability-ui-c3a-brief.md`
- C3b：`docs/plans/2026-11-25-capability-center-c3b-brief.md`
- D1：`docs/plans/2026-11-25-dev-ux-fix-d1-brief.md`
- D2：`docs/plans/2026-11-25-dev-info-card-d2-brief.md`
