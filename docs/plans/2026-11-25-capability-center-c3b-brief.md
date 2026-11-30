# C3b 交接单：能力中心 + 应用能力增删（安装/删除 API + UI + e2e）

> 状态：**已实施（待评审）**，2026-11-25。
> 依据：`docs/plans/2026-11-24-capability-packs-and-code-layout-c0-design.md` §6.1、§6.2、§12.2、§12.3、§14.1；C1b/C2b/C3a 机制与模板。
> 范围：能力注册表安装/删除 API、应用能力 GET/PATCH、能力中心与应用能力 UI、外壳能力 chip、`e2e:capabilities`。**不做** MCP、能力版本升级/回滚、zip/网络市场、DB/表变更、真实模型调用、真实 3300/4771 启停、git。

## 1. 范围

- `POST /api/capabilities/install`：只从**本机绝对目录**安装能力包到 `<dataDir>/capabilities/<id>`（临时目录 + rename；不复制符号链接；失败清理）。
- `DELETE /api/capabilities/:id`：内置 403；不存在 404；被应用引用 409 `{code:'capability-referenced', apps:[{id,name}]}`；仅删本机副本。
- `GET/PATCH /api/apps/:id/capabilities`：基座固定；PATCH 严格校验能力并同步受管副本、选择文件、index、`app_settings` 镜像与 AGENTS 区块；旧应用无选择文件 `selection:null` / PATCH 400（不迁移）。
- 前端：`CapabilityCenter.vue`（内置/本机列表、详情、安装、删除/引用冲突）、`AppCapabilitiesDialog.vue`（基座只读 + 能力多选 + 保存 + 旧应用只读提示）、AppShell 能力 chip 与「更多 → 应用能力」、HomeShell 能力中心入口。
- 纯函数：`frontend/src/workbench/capability-helpers.js` 增加 chip 文案、能力 diff/警告、受管资产摘要。
- 新增 `backend/scripts/capability-e2e.ts` + `npm run e2e:capabilities`。

## 2. 后端 API

### 2.1 能力注册表（`backend/src/capabilities/routes.ts` + `local-packs.ts`）

| 方法 | 路径 | 行为 |
| --- | --- | --- |
| POST | `/api/capabilities/install` | body `{ path }`（本机绝对目录）；必须含合法 `pack.json`（`kind: capability`）且整树安全；id 与内置冲突/本机已存在 → 409；成功返回 `{ ok, capability }`（摘要，不含绝对路径） |
| DELETE | `/api/capabilities/:id` | 内置 403；不存在/非法 id 404；被引用 409 `{error, code:'capability-referenced', apps}`；成功 `{ ok:true }` |
| GET | `/api/bases`、`/api/capabilities`、`/api/capabilities/:id` | 保留 C3a 行为（含 `defaults`/`referencedApps`/`providesSummary`） |

- `validateCapabilityDir(dir)`：`readCapabilityManifest(..., {requireKind:'capability'})` + **整树**禁止段/扩展名检查（设计 §6.2）；0 error 才复制。不执行包内脚本、不联网。
- 复制：逐个文件写入 `<dataDir>/capabilities/.install-<id>-<pid>-<rand>/`，完成后 `rename`；复制/rename 失败清理临时与目标残留。
- `CapabilityError` 增加可选 `extra`，错误出口透传附加字段（409 的 `code/apps`）；不发堆栈/绝对路径。
- `referencedAppDetails(id)` 复用 `app_settings` 镜像并补应用名（DB 缺行回退 id）。

### 2.2 应用能力（`backend/src/apps/routes.ts`）

| 方法 | 路径 | 返回 / 行为 |
| --- | --- | --- |
| GET | `/api/apps/:id/capabilities` | `{ appId, selection, base, capabilities, packs, defaults, warnings }`；`selection` 来自 `docs/capabilities.json`，旧应用为 `null`；`capabilities` 为已选摘要（未安装给 `{id,missing:true}` + warning） |
| PATCH | `/api/apps/:id/capabilities` | body `{ capabilities: string[] }`；基座固定（忽略 `base`）；未知/不兼容 400；旧应用无选择文件 400（不迁移）；成功 `{ selection, warnings, installed }` |

PATCH 顺序（按本批要求）：

1. `resolveAppCapabilitySelection({ base: 当前 base, capabilities })` 严格校验；
2. `syncAppCapabilities` 先同步受管副本（409 冲突/失败时**不改选择文件**）；
3. 写 `docs/capabilities.json` → `docs/capabilities/index.md` → `app_settings` 镜像（失败只 warning，文件仍权威）；
4. `updateCapabilitiesFile` 只改 AGENTS capabilities 区块（无区块 → warning，不改旧应用）；
5. 移除能力 warning 明示「已移除能力：…（代码中的能力引用需 agent 清理）」。

错误走现有 `appsErrorHandler`（`CapabilityError.status` 映射 400/409）。

## 3. 前端 UI

- **能力中心**（`CapabilityCenter.vue`，testid `capability-center`）：
  - 内置/本机分组；名称/版本/摘要/来源/被引用应用；选中显示 requires、受管资产计数（skills/plugins/pluginConfig/scripts/docs/tests/e2e/capabilityDocs/checks）、检查声明、来源。
  - 安装：本机绝对路径输入 → `POST /capabilities/install`；错误可读；成功刷新并选中新能力。
  - 删除：仅本机显示；二次确认；409 显示引用应用列表；内置不显示删除（API 403）。
  - 不做版本升级/回滚。
- **应用能力**（`AppCapabilitiesDialog.vue`，testid `app-capabilities-dialog`）：
  - 打开 `GET /api/apps/:id/capabilities`；基座只读；能力多选（当前选择）；不兼容禁用并显示原因；显示 requires/摘要/受管资产/引用数。
  - 保存 `PATCH`；成功 emit `updated`（AppShell `refreshApp`）+ 显示后端 warnings；失败显示错误。
  - 提示「新会话生效；移除能力只清受管副本，代码引用需 agent 清理」；保存前显示 diff 警告。
  - 旧应用 `selection:null` → 只读提示「旧应用未登记能力选择，请新建应用」。
- **外壳**：
  - AppShell 更多菜单新增「应用能力」（`app-capabilities`），保留设置/删除；当前能力 chip `app-capability-chip`（`eos-dev-kit` / `能力 N` / `工作台原生`，tooltip 列全），≤560 隐藏。
  - HomeShell hero 新增「能力中心」（`home-capability-center`）+ 快捷开始第 4 项；既有 `home-new-app`/`home-template-library`/`home-design-templates` testid 与计数不变。
- **API 客户端**（`frontend/src/workbench/api.ts`）：`installCapability`、`deleteCapability`、`getAppCapabilities`、`updateAppCapabilities` 与类型；`ApiError` 增加 `payload`（409 `apps` 等错误透传）。

## 4. 测试与实跑

| 命令 | 结果 |
| --- | --- |
| `npm test`（backend，临时 `RG_DATA_DIR`/`RG_PROJECTS_DIR`，`OPENCODE_AUTO_START=false`） | **298/298 pass**（C3a 289 → +3 routes install/delete +6 apps/capabilities） |
| `npm test`（frontend） | **239/239 pass**（+3 capability helpers） |
| `npm run typecheck` / `check:vue` / `build`（frontend） | 通过 |
| `npm run build`（backend） | 成功（tsc） |
| `npm run validate:capabilities`（临时 `RG_DATA_DIR`） | **2 包**，error **0**，warning **0**，退出 0 |
| `npm run smoke:workspace`（临时目录，端口 3416） | 通过 |
| `npm run smoke:assets`（真实 opencode 2.2.5，3419/4719，不调模型） | 通过（6 个 kit skill 加载、`plugin.ready` 已记录） |
| `npm run e2e:capabilities`（stub，3452/4452） | 通过，**46 条断言**，0 console error/pageerror/请求失败/外部请求 |
| `npm run e2e:p2` | 通过，**105** |
| `npm run e2e:p3` | 通过，**177** |
| `npm run e2e:p4` | 通过，**135** |
| `npm run e2e:p7-3b` | 通过，**87**（未改断言） |
| `npm run e2e:p7-7c` | 通过，**118** |
| `npm run e2e:p7-6a` | 通过，**21** |

新增/扩展测试：

- `backend/src/capabilities/routes.test.ts`：install（合法/相对路径/空/非法包/内置 id 冲突/已存在）、delete（内置 403/不存在 404/被引用 409 含应用/本机成功/非法 id）、安装后列表、无绝对路径。
- `backend/src/apps/capabilities.test.ts`：默认 kit、未知能力 400 且不改选择文件、取消 kit（受管 skill/清单删除、选择文件/index/镜像/AGENTS 未启用）、恢复 kit、旧应用 `selection:null` + PATCH 400、AGENTS 无区块 warning。
- `frontend/src/workbench/capability-helpers.test.mjs`：chip 文案、能力 diff、移除提示、受管资产摘要。
- `backend/scripts/capability-e2e.ts`：API 安装/删除边界 + 首页能力中心（内置无删除、引用数）+ UI 安装/删除本机能力 + 应用能力取消/恢复（文件/AGENTS/chip）+ 0 错误审计。

结束端口核对：**3400—3599 / 4400—4999 无本轮残留**（仅 WPS 4709，非本工作台；排除 4771）；真实 3300/4771 **无 LISTEN**（只读核对，本轮未启停）。

## 5. 偏差

1. **整树安装校验更严**：`validateCapabilityDir` 除 manifest 声明条目外，对包内所有文件做禁止段（`.env*`/`.auth*`/`node_modules`/`target`/`dist`/`.git`）与扩展名 allowlist 检查（设计 §6.2）；`validate:capabilities` CLI 仍按 manifest 条目校验（保持既有口径），因此理论上存在「CLI 通过但安装拒绝」的包（例如包根放 `LICENSE`）。
2. **GET 应用能力一次返回可用能力包**：额外返回 `packs` + `defaults`，UI 无需再请求 `/api/capabilities`（任务中 `packs?` 为可选）。
3. **PATCH 忽略 `base`**：基座固定，不通过本接口修改；不返回 400，避免旧客户端误传导致失败。
4. **PATCH 先同步受管副本再写选择文件**：与本批要求一致；若第 3 步落盘失败，副本可能已按新选择安装（下一次打开/保存会对齐），选择文件仍是旧值。
5. **`CapabilityError` 增加 `extra`**：用于 409 `{code, apps}`；原有调用（两参）不变。
6. **前端 `ApiError` 增加 `payload`**：错误透传，兼容既有 `new ApiError(status, message)` 用法。
7. **能力中心入口两处**：hero `home-capability-center` + 快捷开始第 4 项；p7-3b 未断言快捷开始项数，未改其断言。
8. **e2e 端口**：后端 3452 起 + stub opencode 4452 起（按本批要求）；未使用真实 4771。
9. **未修改 `templates/capabilities/eos-dev-kit` 源内容**。
10. **`docs/STATUS.md` 前端基线 239**：C3a 交接单记 236，本批 +3 纯函数测试。

## 6. 未验证 / 待确认

- 未调用真实模型；未启停真实 3300/4771；真实实例需用户 `restart.cmd` / `restart.sh` 后验收。
- 只做本机目录安装；未做 zip/网络市场/能力版本升级/回滚。
- 「不兼容能力禁用」只用纯函数测试覆盖（当前仅有 `eos-dev-kit`，无可安装的不兼容能力 fixture）。
- 安装整树校验对「CLI 通过但安装拒绝」的包（如 `LICENSE`）未做端到端样例；口径见偏差 1。
- 旧应用无 AGENTS capabilities 区块路径只由单测覆盖（PATCH 仍更新文件/镜像并 warning）；未做 UI 端到端。
- 未 `npm install` 生成应用依赖，未构建 EOS 后端 / 应用前端。

## 7. 阻塞项

无。
