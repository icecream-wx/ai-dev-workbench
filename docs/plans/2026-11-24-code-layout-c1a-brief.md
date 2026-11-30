# C1a 交接单：应用工作区统一 `code/backend` + `code/frontend`

> 状态：**已实施（待评审）**，2026-11-24。
> 依据：`docs/plans/2026-11-24-capability-packs-and-code-layout-c0-design.md` §4（目标应用目录）、§14.2（硬切）、§15.1/§15.2/§15.3/§15.4 的 C1a 部分、§16 的 C1a 行、§18.1。
> 范围：**只做目录/路径迁移**，不改产品语义 / UI 交互 / API / 模板内容；不接能力包（C1b/C2 未开始）。

## 1. 范围

- 新生成的应用工作区：后端模板 → `<app>/code/backend`，前端 MF remote 模板 → `<app>/code/frontend`。
- `<app>/docs`、`<app>/.opencode`、`<app>/AGENTS.md`、`<app>/README.md`、`<app>/opencode.json` 仍在应用根。
- 应用根**不再生成** `backend/`、`frontend/`。
- 失败清理、`appDirOf`、`removeAppDir` 行为不变。
- AGENTS/README 布局文案、开发 prompt/digest 路径、fidelity 脚本路径、smoke/e2e fixture、当前有效文档口径同步为 `code/...`。
- 历史文档不改写（旧记录中的 `frontend/` 属旧口径）。

## 2. 改动清单

### 后端（工作台）

| 文件 | 改动 |
| --- | --- |
| `backend/src/apps/scaffold.ts` | 复制目标 `code/backend` / `code/frontend`；`cleanTemplateReadme` 路径；AGENTS/README 布局与开发规则路径改 `code/frontend/...`、`code/backend/` |
| `backend/src/apps/scaffold.test.ts` | 全部 fixture/断言改 `code/`；新增：应用根存在 `code/backend/pom.xml`、`code/frontend/package.json`，且根不存在 `backend/`、`frontend/`（含无设计系统场景） |
| `backend/src/chat/service.ts` | 开发 prompt：`code/frontend/src/views/`、`code/frontend/src/preferences/GlobalPreference.js`、`code/frontend/` 现有代码、MF remote 边界 |
| `backend/src/dev/service.ts` | 开发首条提示路径；`SECRET_CONFIG_FILES`（应用配置扫描）改 `code/backend/src/...` |
| `backend/src/design/system-file.ts` | 注释：蓝图复制到 `code/frontend/src/views/` |
| `backend/src/templates/distribution.ts` | 设计模板 skill 文案：`code/frontend/src/views/` |
| `backend/src/dev/fidelity.test.ts` | fixture 改 `code/frontend/src/...`；缺前端用例删 `code/frontend`；evidence 断言 `/code\/frontend\/src/` |
| `backend/src/dev/timeline.test.ts` | 用户消息字面量 `code/backend/README.md`（原 `backend/README.md`） |
| `backend/src/templates/distribution.test.ts` | 注释：`code/frontend` 与 docs 正文不被覆盖 |
| `backend/scripts/workspace-smoke.ts` | 工作区断言改 `code/backend/pom.xml`、`code/frontend/...`；新增根不存在 `backend/`、`frontend/`；`setting.json` 读取改 `code/frontend/` |

### 模板（只改应用路径文案）

| 文件 | 改动 |
| --- | --- |
| `templates/agent/skills/adw-frontend-implementation/scripts/lib/fidelity-core.cjs` | 前端根 `code/frontend/src`；路由探测列表；`rel` 去前缀正则；各 hint/evidence 路径 |
| `templates/agent/skills/adw-frontend-implementation/SKILL.md` | 读取顺序/蓝图复制/PageTemplates/GlobalPreference/启动 README 路径 |
| `templates/agent/skills/adw-frontend-implementation/scripts/check-fidelity.mjs` | 头部说明 `code/frontend/src/` |
| `templates/agent/commands/preview-app.md` | `code/backend/`、`code/frontend/` |
| `templates/agent/commands/check-consistency.md` | `code/frontend/` 代码 |
| `templates/afc-remote/README.md` | 生成目标 `projects/<app-id>/code/frontend/` |
| `templates/eos-app/README.md` | 生成 `code/backend/` 起步结构 |

### 前端（工作台 UI）

| 文件 | 改动 |
| --- | --- |
| `frontend/src/workbench/NewAppDialog.vue` | 应用目录说明：代码统一 `code/`（后端 `code/backend/`、前端 `code/frontend/`）；敏感项文案 `code/backend/` |

### 文档

| 文件 | 改动 |
| --- | --- |
| `README.md` | 目录说明：`templates/eos-app`→应用 `code/backend/`、`templates/afc-remote`→应用 `code/frontend/` |
| `AGENTS.md` | 目录说明同上（只改当前约定） |
| `docs/ops/switch-to-agent-first.md` | 应用工作区说明（约 L88/L118/L132）改 `code/frontend/`、补 `code/backend/`；工作台自身 `frontend/dist`、`backend/.env` 不改 |
| `docs/STATUS.md` | 顶部追加 C1a 记录 |
| `docs/plans/README.md` | 索引 +1 行 |
| 本文件 | 新增 C1a 交接单 |

## 3. 明确未改（容易误伤）

- 工作台仓库自身 `frontend/`（Vue UI）与 `backend/`（Express）目录结构不变。
- `backend/src/index.ts`：`path.resolve(__dirname, '../../frontend/dist')` 与「在 frontend/ 执行 npm run build」是工作台 UI，保持原样。
- `frontend/src/**` 注释里的 `frontend/preview.html`、`frontend/src/shared/...` 等是工作台 UI，保持原样。
- `templates/agent/skills/adw-api-design/scripts/lib/api-design-core.cjs` 的 `backend/src/dev/api-design.ts`、`fidelity-core.cjs` 的 `backend/src/design/hash.ts` 是**工作台源码**引用，保持原样。
- `templates/agent/skills/afcenter-page-generation/**`、`pm-components-usage/**`：路径是「目标工程根下 `src/...`」的相对口径（无 `frontend/` 前缀），无需改。
- 各 e2e / 截图脚本中的 `frontendDist = ../frontend/dist`、`backend/dist/index.js` 是**工作台**构建产物，保持原样；只有 `workspace-smoke.ts` 含应用工作区 fixture，已改。
- DB/表、需求模板中心、`templates/design-system/**`、`templates/workshop/**` 未改；未新增依赖；未做 git。

## 4. 命令与结果（本轮实跑）

| 命令 | 结果 |
| --- | --- |
| `npm test --prefix backend`（临时 `RG_DATA_DIR`/`RG_PROJECTS_DIR`） | **243/243 pass**，0 fail |
| `npm test --prefix frontend` | **230/230 pass** |
| `npm run typecheck --prefix frontend` | 通过（无输出） |
| `npm run check:vue --prefix frontend` | 通过（全部 SFC 导入完整） |
| `npm run build --prefix backend` | 成功（tsc） |
| `npm run build --prefix frontend` | 成功（vite built，约 29s） |
| `npm run smoke:workspace --prefix backend`（临时目录 + `WORKSPACE_SMOKE_PORT=3461`） | 全部通过 |
| `npm run smoke:assets --prefix backend`（真实 opencode 2.2.5，不调模型，临时端口 3419/4719） | 通过（方法 skill + 团队 skill + 设计模板 skill + 需求模板 skill + 6 command 已加载） |
| `e2e:p2`（3422/4422，stub） | **105** 断言 |
| `e2e:p3`（3423/4423，stub） | **177** 断言 |
| `e2e:p4`（3425/4425，stub） | **135** 断言 |
| `e2e:p7-3b`（stub） | **77** 断言 |
| `e2e:p7-7c`（stub） | **118** 断言 |
| `e2e:p7-6a`（3427/4427，stub） | **21** 断言 |
| `e2e:preview`（stub） | **93** 断言 |
| `e2e:p9`（3446/4446，stub） | **69** 断言 |
| `e2e:p10`（3447/4447，stub） | **81** 断言 |
| `e2e:p7-4b`（3444/4444，stub） | **57** 断言 |
| `e2e:api-design`（3449/4449，stub） | **28** 断言 |
| `e2e:design-interaction`（3451/4451，stub） | **30** 断言 |

- 断言数为本轮实跑记录，不沿用旧基线；**`e2e:p7-4b` 本轮输出为 57**（B6—B7 记录中该值为 47，属历史口径，以本轮实跑输出为准），其余与 B6—B7 记录一致（本轮无 UI/交互语义变化）。
- 结束核对：测试端口 **3400—3500 / 4400—4900 无残留 LISTEN**。
- 真实 3300/4771：本轮**只读核对**为在运行（3300 PID 23060 `node dist/index.js`、4771 PID 33452 `opencode serve` 2.2.5，均启动于 **2026-11-24 14:03:00**，非本轮启停）；未启停、未读写真实 `data/`/`projects/`/`.env`。

## 5. 偏差

1. `backend/src/dev/service.ts` 的 `SECRET_CONFIG_FILES`（应用配置扫描）不在原逐文件清单中，但它读取的是**应用** `backend/src/...` 配置；目录迁移后必须同步为 `code/backend/src/...`，否则创建应用后的密钥脱敏失效。已一并修改。
2. `backend/src/dev/timeline.test.ts` 中的 `backend/README.md` 是 dev 视图用户消息字面量（示例路径），已改为 `code/backend/README.md` 以与当前布局一致；属文案，不影响逻辑。
3. `templates/agent/skills/afcenter-page-generation/**`、`pm-components-usage/**` 中的 `src/views`、`src/components` 是「目标工程根」相对路径，迁移后仍成立，未改。
4. `docs/report/**` 未更新（按 C0 §15.4，后续统一更新）。

## 6. 未验证 / 待确认

- 真实 3300/4771 **未重启**（当前运行实例启动于本轮构建之前）；C1a 生效需用户执行 `restart.cmd` / `restart.sh` 后验收新建应用的 `code/` 目录。
- 应用 `code/frontend` 的 `npm install` / `npm run dev` / EOS 后端构建未执行（依赖内部仓库/AFCenter/EOS 环境，属外部前提）。
- 未调真实模型（本轮 C1a 不涉及模型行为）。
- 现有旧应用不迁移（硬切，按 C0 §14.2）；本轮未对旧工作区做任何读写或清理。

## 7. 阻塞项

无。
