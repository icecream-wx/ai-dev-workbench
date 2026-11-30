# C2b 交接单：`eos-dev-kit` 能力包 + 默认启用

> 状态：**已实施（待评审）**，2026-11-24。
> 依据：`docs/plans/2026-11-24-capability-packs-and-code-layout-c0-design.md` §5.3、§6、§9、§10、§16 C2；C1b 的 base/capability 机制；C2a 的 `templates/bases/eos-app`。
> 范围：**新增能力包 + 新建应用默认启用 + 权限底线扩展 + 测试/文档回归**；不做 UI（C3）、不做 MCP、不改 DB、不调模型、不启停真实 3300/4771、不做 git。
> 前置：opencode 2.2.5 插件 spike **PASS**（V2 hooks 可用，`prohibition-guard`/`skill-compaction-policy` 在临时项目成功加载）。

## 1. 能力包内容（新增 `templates/capabilities/eos-dev-kit/`）

```text
templates/capabilities/eos-dev-kit/
  pack.json                  kind=capability / id=eos-dev-kit / version 1.0.0 / requires eos-app + eos-9
  skills/                    6 个 eos-*（SKILL.md + references/assets + _meta.json）
  plugins/                   prohibition-guard.js、skill-compaction-policy.js、lib/*.cjs、README.md
  plugins/config/            skill-priority.json（P0/P1 唯一权威）、skill-compaction-policy.json
  scripts/                   test-account.cjs、lib/test-account-store.cjs
  docs/                      tool-usage.md、tool-docs/{commands,testing-api}.md
  tests/                     4 个 *.test.cjs（插件/防护/文档回归）
  docs-md/README.md          能力说明（安装到 docs/capabilities/eos-dev-kit/README.md）
```

- 显式路径 + section 前缀（C1b 规则），不使用 glob；`checks` 只声明、不自动执行。
- **e2e 底座归基座**（`templates/bases/eos-app/frontend/e2e/**` → `code/frontend/e2e/`）；kit 不再提供 `app/e2e`，也不声明 `provides.e2e`，避免重复与覆盖。`eos-app-validation` 仍指向 `code/frontend/e2e`（基座提供）。
- 排除：`logs/**`、`node_modules`、`target`、`dist`、`.DS_Store`；不复制 `.opencode/README.md` 与 `.opencode/docs/README.md`（能力说明由 `docs-md/README.md` 承担）。
- 脱敏：`192.168.9.56` → `127.0.0.1`（`menu-tree.example.json`、`references/design.md`）；不含真实 sys-key/`E:\` 本地路径。
- `eos-data-access` 参考文档的应用路径统一为 `code/backend/src|target`、`code/frontend/build`（与 C1a 布局一致）。
- `plugins/README.md` 镜像/验证说明改为：**当前工作台验证 opencode 2.2.5（spike PASS）**，并写明“一个工作台版本 ↔ 一个 opencode 版本”；删除 2.2.6 口径。
- `docs-md/README.md` 写明：能力名/版本/来源；已安装 skills/plugins/config/scripts/docs/tests（e2e 由基座提供、kit 不重复安装）；入口 `eos-development-efficiency`；护栏已启用；平台边界（只读公开契约、不探测源码、不猜接口/凭据）；默认不自动启动 Playwright；账号密码只在本机账号库；降级说明。

### `pack.json` 关键点

- `provides.skills`：6 个显式目录；`plugins`：两个插件入口 + `plugins/lib` + **`plugins/README.md`**（工具文档与回归链接依赖它）；`pluginConfig`：`plugins/config`；`scripts`：`scripts/test-account.cjs` + `scripts/lib`；`docs`：`docs/tool-usage.md` + `docs/tool-docs`；`tests`：`tests`。
- `capabilityDocs`：`{from:'docs-md', to:'docs/capabilities/eos-dev-kit'}`；**不再有 `e2e`**。
- `checks`：`plugin-regression`、`backend-boundary`、`frontend-unit`（只声明）。

## 2. 默认启用与接入（后端）

| 文件 | 改动 |
| --- | --- |
| `backend/src/capabilities/selection.ts` | 新增 `DEFAULT_CAPABILITY_IDS = ['eos-dev-kit']`；`resolveAppCapabilitySelection`：`capabilities` 未传 → 取**存在且与基座/runtime 兼容**的默认能力（缺失/不兼容静默跳过）；显式 `[]` → 不启用；显式未知 id 仍 400；兼容性校验抽为 `compatibilityError`，消息不变 |
| `backend/src/apps/scaffold.ts` | 新建应用按默认选择安装 kit（skills/plugins/config/scripts/docs/tests/capabilityDocs）；能力安装保持严格 409、不覆盖任何已存在目标；`opencode.json` 受管目录 edit deny 增加 `.opencode/plugins|scripts|docs|tests/**`（不写 `plugin` 配置项） |
| `backend/src/capabilities/agents.ts` | capabilities 区块文案：`已启用能力：…；开发期先加载能力入口 skill（见 docs/capabilities/index.md）；与团队 skill 冲突时以能力 skill 为准。`（无能力文案不变） |
| `backend/src/capabilities/catalog.ts` | prompt 能力目录前缀统一为「已启用能力：」；无能力仍返回空串 |
| `backend/src/capabilities/install.ts` | 保持严格“目标已存在且不属于本能力 → 409”，**不提供覆盖选项**；section 条目允许等于前缀根（`tests`、`plugins/config`） |
| `backend/src/capabilities/manifest.ts` | section 前缀校验允许“条目 == 前缀根”（与 C1b 显式路径规则兼容，仍禁止 glob/越界） |

说明：`docs/capabilities.json` 仍是选择权威；`app_settings` 的 `app.<id>.capabilities` 是镜像；`docs/capabilities/index.md` 与 `docs/capabilities/eos-dev-kit/_manifest.json` 由工作台生成。`ensureWorkspaceAssets` 继续按文件同步受管副本（不覆盖用户区块/正文/代码）。

## 3. 测试更新

- `selection.test.ts`：新增“默认能力：存在则默认启用 / 显式 `[]` 不启用 / 缺失静默跳过 / 不兼容静默跳过 / 显式未知 400”。
- `agents.test.ts`：新区块文案。
- `apps/scaffold.test.ts`：默认 kit 资产（6 skills + plugins/config/scripts/docs/tests + `docs/capabilities/eos-dev-kit/README.md` + `_manifest.json`；**无 kit e2e**、基座 e2e 保持原实现）、`docs/capabilities.json` 含 kit、AGENTS 区块、镜像、`expectedSkillIds` 含 6 个、opencode.json 六个受管目录 deny；新增“显式 `capabilities: []` 不安装 kit”；fixture 能力文案更新。
- `templates/distribution.test.ts`：`expectedSkillIds` 增加 6 个 `eos-*`。
- `chat/service.test.ts`：能力目录文案「已启用能力」。
- `backend/scripts/workspace-smoke.ts`：默认 kit 资产/索引/manifest/AGENTS/payload/opencode.json 底线。
- `backend/scripts/verify-agent-assets.ts`：期望 skills +6，并输出 `plugin.ready` 诊断。

## 4. 命令与结果（本轮实跑）

| 命令 | 结果 |
| --- | --- |
| `npm run validate:capabilities --prefix backend`（临时 `RG_DATA_DIR`） | 检查 **2** 个包（`eos-dev-kit` + `eos-app`），error **0**，warning **0**，退出 0 |
| `npm test --prefix backend`（临时 `RG_DATA_DIR`/`RG_PROJECTS_DIR`，`OPENCODE_AUTO_START=false`） | **283/283 pass**，0 fail（C2a 281 → +2） |
| `npm test --prefix frontend` | **230/230 pass** |
| `npm run typecheck --prefix frontend` | 通过 |
| `npm run check:vue --prefix frontend` | 通过（全部 SFC 导入完整） |
| `npm run build --prefix backend` | 成功（tsc） |
| `npm run build --prefix frontend` | 成功（vite，约 28s） |
| `npm run smoke:workspace --prefix backend`（临时目录 + `WORKSPACE_SMOKE_PORT=3461`） | 全部通过（含 kit 资产/索引/manifest/AGENTS/opencode.json 底线） |
| `npm run smoke:assets --prefix backend`（真实 opencode 2.2.5，3419/4719，不调模型） | 通过：方法/开发/团队/6 个 `eos-*`/设计模板/需求模板 skill + 6 command 已加载；`prohibition-guard：plugin.ready 已记录` |
| `npm run e2e:p2`（3422/4422，stub） | **105** 断言 |
| `npm run e2e:p3`（3423/4423，stub） | **177** 断言 |
| `npm run e2e:p4`（3425/4425，stub） | **135** 断言 |
| `npm run e2e:p7-3b`（独立端口，stub） | **77** 断言 |
| `npm run e2e:p7-7c`（3430/4430，stub） | **118** 断言 |
| `npm run e2e:p7-6a`（3427/4427，stub） | **21** 断言 |
| `npm run e2e:p9`（3446/4446，stub） | **69** 断言 |
| `npm run e2e:p10`（3447/4447，stub） | **81** 断言 |
| `npm run e2e:api-design`（3449/4449，stub） | **28** 断言 |
| `npm run e2e:design-interaction`（3451/4451，stub） | **30** 断言 |
| `npm run build:report --prefix backend` | 成功：HTML 25.9 KB、流程图 PNG 54.4 KB、**PDF 186.4 KB（约 15 页）**；md/html/PDF 同步重建 |
| 结束端口核对（3400—3599 / 4400—4999） | 无测试端口残留；真实 **3300（PID 23060）/ 4771（PID 33452，opencode 2.2.5）** 只读核对为运行中（非本轮启停），`/api/health` 200 |

- 后端 281→283：+1 默认能力选择、+1 显式空能力 scaffold。
- e2e 断言数与 C2a 完全一致（默认 kit 未改变 UI/交互路径）。
- 另做“能力包回归可执行性”实跑：先按 `.opencode` 布局 → 27/27；再在**真实 scaffold 生成的应用工作区**（含工作台方法/团队/模板 skill 与 6 command）运行 `node --test .opencode/tests/*.test.cjs` → **27 tests / 27 pass / 0 fail**（4 个文件：prohibition-guard 13、skill-priority 5、tool-documentation 2、tool-source-guard 7）。

## 5. 偏差

1. **`provides.plugins` 增加 `plugins/README.md`**：任务示例未列，但 `.opencode/docs/tool-usage.md`、`tool-docs/commands.md` 与 `tool-documentation.test.cjs` 都链接插件说明，必须安装。
2. **section 前缀允许“条目 == 前缀根”**：C1b 只允许 `prefix/...`，而本包按任务要求使用 `tests`、`plugins/config` 这类目录根条目；manifest 校验与安装映射同步放宽（仍拒绝 glob、越界、`.`/`..`）。
3. **e2e 归基座（收尾修正）**：`code/frontend/e2e/**` 由基座提供；kit 已删除 `app/e2e`、`pack.json` 不再声明 `provides.e2e`，`install.ts` 的 `overwriteExisting` 与 `scaffold` 的传入一并移除，恢复严格 409、不覆盖已存在目标。`eos-app-validation` 仍指向 `code/frontend/e2e`。
4. **默认能力“静默跳过”**：`DEFAULT_CAPABILITY_IDS` 缺失或与基座/runtime 不兼容时不报错（为未来 Spring Boot 基座留空间）；显式能力仍然严格 400。
5. **未复制 `.opencode/docs/README.md` 与 `.opencode/README.md`**：任务目录清单未包含；`docs/tool-usage.md` 作为工具入口。若后续需要目录索引，可作为 docs 显式条目补入。
6. **`eos-data-access` 应用路径已统一（收尾修正）**：`references/{api,troubleshooting}.md` 的 `backend/src|target`、`references/alternatives.md` 的 `frontend/build` 已改为 `code/backend/...`、`code/frontend/...`；工作台自身 `backend/src` 引用未动。
7. **e2e 目录（收尾修正）**：kit 不再携带/安装 e2e；`accounts.example.json` 等 e2e 资产只在基座模板中维护（上述脱敏后的 `accounts.example.json` 已随 kit 目录删除）。
8. **回归测试的跨平台适配（不改断言语义）**：
   - `tool-documentation.test.cjs` 的 JS 清单只扫描能力包自己的 `plugins/scripts/tests`（真实应用 `.opencode` 还含工作台方法 skill/command；原实现按“整个 `.opencode` 都是 kit”假设）。
   - `tool-source-guard.test.cjs` 的目录别名 fixture 在 Windows 用 `junction`（非管理员也能创建，`realpath` 同样可解析）。
   - 两个含 `spawnSync('sh' …)` 的“替换后原命令不执行”检查在无 POSIX `sh` 的平台跳过**实际执行**，但保留 Hook 替换断言（`event.command` 必须变化），POSIX 环境仍全量执行。

## 6. 未验证 / 待确认

- 能力包 `checks`：`plugin-regression` 在真实生成的应用工作区实跑 **27/27 pass**；`backend-boundary` 实跑 **3/3 pass**；`frontend-unit` 需要先在生成应用 `code/frontend` 执行 `npm install`（否则缺 `playwright-core`/`@babel/core`，本轮只跑通 3/5），**未安装依赖、未验证**。生成应用的 EOS/前端构建仍依赖内部仓库与宿主，未验证。
- 插件端到端拒绝（edit/browser/MCP）未在真实会话复测；本轮真实 opencode 2.2.5 只确认 `plugin.ready` 与 skills 加载（C0 spike 已确认 V2 hooks 可用）。
- 未 `npm install`/构建生成应用的前端，未构建 EOS 后端（依赖内部仓库/制品/宿主）。
- 未做 UI（新建应用能力选择、能力中心、应用能力增删）；未接 MCP；未设计能力版本升级。
- 未调真实模型；未启停真实 3300/4771（只读核对）；未读写真实 `data/`/`projects/`/`.env`；未做 git。
- 生效需用户执行 `restart.cmd` / `restart.sh`（构建前后端 → 启动 → 健康检查）。

## 7. 阻塞项

无。

## 8. 收尾修正（同批，2026-11-24）

1. **e2e 归属基座**：删除 `templates/capabilities/eos-dev-kit/app/e2e/**`；`pack.json` 移除 `provides.e2e`；`install.ts` 删除 `overwriteExisting` 与覆盖分支，`scaffold.ts` 不再传入，恢复严格 409（不覆盖任何已存在目标）。`eos-app-validation` 仍指向 `code/frontend/e2e`（基座提供）；`docs-md/README.md` 的 e2e 行标注“由基座提供、kit 不重复安装”。
2. **`eos-data-access` 应用路径统一**：`references/api.md`（`code/backend/src/...`、文件树 `code/backend/`）、`references/troubleshooting.md`（`code/backend/src|target`）、`references/alternatives.md`（`code/frontend/build/webpack.dev.js`）；工作台自身 `backend/src` 未改。
3. **回归（修正后实跑）**：`validate:capabilities` **2 包 / error 0 / warning 0**；`npm test --prefix backend` **283/283**；`npm run build --prefix backend` 成功；`smoke:workspace` 通过；`smoke:assets`（真实 opencode 2.2.5）通过（6 个 kit skill 加载、`plugin.ready` 已记录）；`e2e:p2` **105**、`e2e:p7-7c` **118**；端口 3400—3599/4400—4999 无残留（真实 3300/4771 未启停）。
