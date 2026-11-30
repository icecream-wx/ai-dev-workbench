# C4 能力质量与测评实施单（2026-11-25）

> 范围：fidelity 能力检查、ui-check 能力列、`tools/agent-eval` 最小骨架、token 实测。
> 状态：**已实施（待评审）**。只改工作台源码/模板 skill/命令/文档/新增 `tools/agent-eval/**`；未改 DB、`templates/bases/eos-app/**`、`templates/capabilities/eos-dev-kit/**`；未做 git、未启停真实 3300/4771、未读写真实 `data/`/`projects/`/`.env`、未调真实模型。

## 1. 范围与决策

| 项 | 决策 |
| --- | --- |
| fidelity | 新增 **7 项**（`app-layout`、`capabilities-doc`、`capability-assets`、`agents-blocks`、`permission-floor`、`base-cleanliness`、`e2e-harness`），总数 **14 → 21**；新增项**只可能 pass/warn**，旧应用不因新增项升级为 fail |
| 无设计分支 | 7 项与设计无关，同样执行：2 项设计检查 + 7 项能力检查 = **9 项** |
| `base-cleanliness` | 仅当提供基座目录时扫描：API 从注册表取当前选择基座；CLI 增加可选 `--base <dir>`；未提供 → warn「未提供基座目录，未检查」 |
| ui-check | 仅「实现前」表**追加**「能力/平台约束」列（位于「差异/决策」之前），表下加六维说明；实现后表不变；未填不阻断；已存在文件永不重写；marker/hash 逻辑不变 |
| agent-eval | 重建最小骨架（原 `skill-test` 已不存在，无可迁移源）；默认 dry-run；真实模型需 `AGENT_EVAL_ALLOW_REAL_MODEL=1` + 显式 `--model`；**不进任何 `npm test`/`npm run` 默认链路** |
| token | 用**真实插件** stub ctx 执行 hook 测量；能力目录复用后端真实文本构造函数；不改 policy/config |

## 2. fidelity 7 项定义（warn-only）

| ID | label | pass 条件 | warn 条件 |
| --- | --- | --- | --- |
| `app-layout` | 应用目录布局 | `code/backend/pom.xml`、`code/frontend/package.json` 存在且应用根无 `backend/`、`frontend/` | 缺失文件或存在旧根目录（列出） |
| `capabilities-doc` | 能力选择文件 | `docs/capabilities.json` 可解析；`capabilities[].id` 与 `docs/capabilities/<id>/_manifest.json` 目录集合一致；`index.md` 存在且含每个 id | 文件缺失/损坏；目录缺失/多余；index 缺失/漏 id |
| `capability-assets` | 能力受管资产 | 每个已选能力的 `_manifest.json` 合法；每个 `files[].target` 存在且 sha256 一致 | 清单缺失/损坏；文件缺失/路径非法/hash 不一致（列前 5 + 总数）；未启用能力 → pass |
| `agents-blocks` | AGENTS 受管区块 | `AGENTS.md` 含 base/workbench/capabilities/user 四区块；启用能力时 `skill-priority.json` 存在 | 缺区块 / 缺 P0 权威文件 |
| `permission-floor` | 受管目录编辑底线 | `opencode.json` 的 `permission.edit` 对 `.opencode/{skills,commands,plugins,scripts,docs,tests}/**` 六条均为 `deny` | 文件缺失或任一条未 deny（列出） |
| `base-cleanliness` | 基座清洁度 | 提供 baseDir 且未命中业务标识/凭据 | 未提供/不存在；命中 `MaterialFileController`、`BusinessOwnerConfig`、`PmSelectors`、`01-supplier-order-ddl`、`02-test-data`、`EffectProbeDashboard`、`\b[0-9a-f]{32}\b`、`192.168.\d{1,3}.\d{1,3}`（跳过 `node_modules|dist|target|.auth|artifacts|reports|.git`） |
| `e2e-harness` | e2e 底座 | 基座=eos-app 时 `code/frontend/e2e/README.md` 与 `account-store.cjs` 存在；其它基座 pass | 缺失文件 / 无选择文件 |

### 基座实扫结论（只读，未改基座）

`node` 直接调用核心、`baseDir=templates/bases/eos-app` 结果：

```text
warn · 3 处命中：frontend/tests/standalone-dev.test.cjs（标识 BusinessOwnerConfig）、
frontend/tests/standalone-dev.test.cjs（标识 PmSelectors）、
frontend/tests/standalone-dev.test.cjs（标识 EffectProbeDashboard）
```

- 命中位置是基座**负向断言测试**（断言这些文件不存在），不是业务代码；
- **未修改基座**；作为「基座待确认项」由基座维护方决定是否调整扫描白名单或测试写法；
- 真实凭据正则（32 hex / `192.168.`）在基座 **0 命中**。

## 3. ui-check 新列

- 表头：`| 设计页 | 类型/来源 | 蓝图 | 契约 | 字段/列 | 操作 | 布局/交互 | 能力/平台约束 | 差异/决策 |`
- 每行新增一个 `待填`（能力列），差异列保持 `待填`；
- 表下说明：`> 能力/平台约束六维：用户/组织/字典/租户/权限/附件（记录本页使用的平台能力与边界）；未填不阻断。`
- 同步文案：`backend/src/dev/ui-check.ts`、`templates/agent/skills/adw-frontend-implementation/SKILL.md`、`backend/src/apps/scaffold.ts`、`backend/src/chat/service.ts`、`backend/src/templates/distribution.ts`。

## 4. tools/agent-eval

- 位置：`tools/agent-eval/`（不随应用分发，不进默认 npm 链路）；
- `README.md`：用途/授权/dry-run 与真实模型边界/产物目录（默认 `%TEMP%/adw-agent-eval/`）/不记凭据与正文；
- `run.mjs`：`--cases/--app/--out/--model/--dry-run/--json`；默认 dry-run；真实模式缺少 `AGENT_EVAL_ALLOW_REAL_MODEL=1`、`--model` 或 `--app` → 退出码 2；**本工具不调用模型**，只对产出目录做确定性评分；
- `cases/*.json`：5 个用例（目录布局/页面落点、ui-check 已填、fidelity 无 fail、受管资产未改、AGENTS/P0）；
- `lib/score.mjs`：纯函数静态检查（文件/禁止路径/非空目录/ui-check 状态/fidelity JSON/受管资产 hash/AGENTS 区块/P0）；
- `self-test.mjs`：`node:test` 合成 fixture，自测 9 条。

## 5. token 口径与结果

- 纯函数 `backend/src/dev/token-budget.ts`：`chars` / `bytes` / `estimatedTokens`（CJK 约 1 token/字，ASCII 约 1 token/4 字；**估算非 tokenizer 实测**）、预算（能力目录 2000 字符、P0 每请求 2000 字符）与 `withinBudget`；
- `backend/src/capabilities/catalog-text.ts`：从 `catalog.ts` 抽出的纯文本构造函数（输出与旧实现逐字一致）；`catalog.ts` 只负责读取选择/注册表并调用它；
- `backend/scripts/measure-token-budget.ts`：真实插件 + stub ctx 执行 `context`/`compaction` hook；能力目录用真实构造函数；
- 证据：`docs/plans/evidence/2026-11-25-c4-token/README.md`；
- 实跑：P0 每请求 **538 字符 / 1050 字节 / 约 327 token**（预算 2000，在预算内）；压缩摘要 983 字符 / 1935 字节 / 约 603 token（信息性）；能力目录 **111 字符 / 207 字节 / 约 64 token**（预算 2000，在预算内）。

## 6. 实施记录（命令与结果）

> 全部业务测试/ e2e / smoke 使用临时目录 + 独立端口 + stub opencode；不启停真实 3300/4771。

| 命令 | 结果 |
| --- | --- |
| `npm test --prefix backend`（`RG_DATA_DIR`/`RG_PROJECTS_DIR` 临时） | **315 / 315** 通过（基线 298，+17：fidelity 7 + catalog 5 + token-budget 5） |
| `npm run validate:capabilities --prefix backend`（临时数据目录） | 2 个包，**error 0 / warning 0** |
| `npm run smoke:workspace --prefix backend` | 通过（含 21 项 fidelity、7 项能力检查、无设计 9 项） |
| `npm run e2e:p7-6a --prefix backend` | 通过，**25 条断言**（原 21；新增 app-layout/permission-floor 断言） |
| `npm run e2e:p7-7c --prefix backend` | 通过，**118 条断言**（fidelity 21 项） |
| `npm run e2e:capabilities --prefix backend` | 通过，**46 条断言** |
| `npm run e2e:p4 --prefix backend` | 通过，**191 条断言**（ui-check 新列不回归） |
| `node --test tools/agent-eval/self-test.mjs` | **9 / 9** 通过 |
| `node tools/agent-eval/run.mjs --dry-run --json` | 退出 0；5 个用例；`mode=dry-run`，不写文件 |
| `npx tsx backend/scripts/measure-token-budget.ts` | P0 538 字符/约 327 token；能力目录 111 字符/约 64 token（均在 2000 预算内） |
| `npm test --prefix frontend` | **245 / 245** 通过 |
| `npm run typecheck --prefix frontend` | 通过 |
| `npm run check:vue --prefix frontend` | 通过（全部 SFC 导入完整） |
| `npm run build --prefix frontend` | 成功（exit 0） |
| `npm run build --prefix backend` | 成功（exit 0） |
| `npm run smoke:assets --prefix backend` | 通过（真实 opencode 2.2.5，独立端口 4719，不调模型） |

结束核对：3400—3499 / 4400—4499 / 4719 **无残留监听**；未触碰 3300/4771。

## 7. 偏差与未验证项

- **旧应用 CLI 副本仍是旧规则**：应用内 `.opencode/skills/adw-frontend-implementation/scripts/lib/fidelity-core.cjs` 是分发副本；旧应用不迁移，仍为 14 项。后端 API 优先加载仓库内置规则（21 项）。新建应用由分发获得新副本。
- **`base-cleanliness` 对基座 warn**：`templates/bases/eos-app/frontend/tests/standalone-dev.test.cjs` 的负向断言含 3 个业务标识（见 §2）；按约束未改基座，列为「基座待确认项」。
- **agent-eval 未跑真实模型**：本轮只跑 self-test 与 dry-run；真实模式需要用户单独授权；工具本身不调用模型（无真实执行器）。
- **`docs/report/**` 未重建**（HTML/PDF/截图仍是 C2b/D3 口径），需要发布时统一 `build:report`。
- **token 为估算**：不是真实 tokenizer，也未验证真实模型会话的上下文占用。
- **未重跑** p2/p3/p9/p10/p7-4b/preview；本批未改其路径，按阶段清单执行 p3/p4/p7-6a/p7-7c/capabilities 相关回归。
- **真实 3300/4771 未启停**；真实人工验收仍由用户执行 `restart.cmd` / `restart.sh`。
