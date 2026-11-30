# C3a 交接单：只读基座/能力 API + 新建应用选择（基座/能力/config）

> 状态：**已实施（待评审）**，2026-11-25。
> 依据：`docs/plans/2026-11-24-capability-packs-and-code-layout-c0-design.md` §6.1、§12.1、§12.3；C1b/C2a/C2b 机制与模板。
> 范围：**只读注册表 API + 新建应用 UI/提交**；不做能力中心（C3b）、应用能力增删、安装/删除 API、MCP、能力版本升级。

## 1. 范围

- 后端新增只读 `GET /api/bases`、`GET /api/bases/:id`、`GET /api/capabilities`、`GET /api/capabilities/:id`。
- `templates/bases/eos-app/pack.json` 的 `configSchema` 增加可选 `group`/`type`，补全原硬编码 DB/邮件字段，供 UI 分组渲染。
- 新建应用对话框加载基座/能力；选择基座、多选能力（默认后端 `defaults`，可全取消）、按 schema 渲染基座配置；提交 `base/capabilities/config`。
- 后端确认 `config` 优先级并补测试：显式 `config` > legacy `secrets` > configSchema 默认值 > `CHANGE_ME`；`APP_ID/APP_NAME/PORT` 计算值最高。
- 纯逻辑抽到 `frontend/src/workbench/capability-helpers.js` 并登记测试。

## 2. 后端 API

新增 `backend/src/capabilities/routes.ts`，在 `backend/src/index.ts` 以 `/api` 挂载（`/api/bases`、`/api/capabilities`）。

| 方法 | 路径 | 返回 |
| --- | --- | --- |
| GET | `/api/bases` | `{ bases: [{ id, name, version, runtime, summary, source, configSchema, secrets }] }` |
| GET | `/api/bases/:id` | `{ base: <manifest>, source }`；不存在 404 |
| GET | `/api/capabilities` | `{ capabilities: [{ id, name, version, summary, kind, source, requires, providesSummary, referencedApps }], defaults }` |
| GET | `/api/capabilities/:id` | `{ capability: { ...manifest, source, providesSummary, referencedApps } }`；不存在 404 |

- `does not` 返回包内绝对路径（`dir` 不输出）与堆栈；错误统一 `{ error }`，状态取 `CapabilityError.status`。
- `providesSummary`：`skills/plugins/pluginConfig/scripts/docs/tests/e2e/capabilityDocs` 计数 + `checks`（只取 id）。
- `defaults` 为后端常量 `DEFAULT_CAPABILITY_IDS`（当前 `['eos-dev-kit']`）；能力兼容性由 UI 按所选基座过滤、后端创建时严格校验。
- `referencedApps` 读 `app_settings` 镜像（文件仍是权威）。
- 基座列表只列**存在且 manifest 校验通过**的包（避免 UI 选到不可创建的静态描述符）。

## 3. 基座 `configSchema`

`templates/bases/eos-app/pack.json` 的 12 项扩展到 **18 项**：

- 新增 `DB_HOST/DB_PORT/DB_NAME/DB_USER/MAIL_HOST/MAIL_USERNAME`（原硬编码表单字段，schema 化后不丢功能）。
- `group`：`platform`（AFCenter server/gateway/sourcesyskey/appid/client host+port/components URL）、`dev`（webpack host/port）、`backend`（EOS sys-key/DB）、`mail`（邮件）。
- `type`：`string | secret | number`；`AFCENTER_CLIENT_PORT`、`WEBPACK_DEV_PORT` 为 `number`，其余端口（如 `DB_PORT`）保持 `string`。
- 保留原有 key/default；`secrets` 4 项不变；`manifest.ts` 无需新增强校验（`group` 原样保留，`type` 只校验字符串）。

## 4. 新建应用 UI

`frontend/src/workbench/NewAppDialog.vue`：

- 打开时并行加载 `GET /api/bases`、`GET /api/capabilities`；失败显示可读提示，不阻塞取消/创建（后端使用默认值并严格校验）。
- **技术基座**单选（`new-app-base-select`）：默认 `eos-app`，显示名称/版本/runtime；切换基座重置配置默认值与能力默认选择。
- **能力**多选（`new-app-capabilities` / `new-app-capability-<id>`）：默认选中后端 `defaults`；显示名称/版本/摘要/requires；与基座 runtime/base 不兼容时禁用并提示；可全部取消。
- **基座配置**按 `group` 分 4 组（`new-app-config-group-<group>`，平台接入/开发服务/后端与数据库/邮件）；每项 `new-app-config-<KEY>`：`secret` → password（不回显）、`number` → number、其余文本；默认值预填；留空由后端写 `CHANGE_ME`。
- 保留「后端端口」「需求模板」「设计模板」及既有 testid；旧的硬编码 EOS/DB/邮件字段已移除（功能由 schema 承接）。
- 提交：`base`、`capabilities`（正常加载后**永远显式数组**；全取消 `[]`）、`config`（只含非空值，值字符串，secret 照常放 `config`）。若能力列表请求失败，则提交时**省略 `capabilities`**，由后端保留默认能力（不静默关闭 kit）。

`frontend/src/workbench/capability-helpers.js`（无 Vue/DOM）：

- `defaultSelectedCapabilities(capabilities, defaults)`
- `capabilityCompatibleWithBase(capability, base)` / `capabilityIncompatibilityReason` / `capabilityRequirementLabel`
- `groupConfigSchema(schema)`（固定分组顺序）
- `configPayloadForCreate(schema, values)`（去空/数字转字符串/secret 保留/只取 schema key）
- `createCapabilitySummary(...)`

`frontend/src/workbench/api.ts`：新增 `BaseDescriptorInfo`、`CapabilityInfo` 等类型、`listBases()`、`listCapabilities()`；`CreateAppInput` 增加 `base/capabilities/config`（保留旧 secret 字段兼容）；`AppInfo` 增加 `base/capabilities` 读回字段。

## 5. 测试（实跑）

| 命令 | 结果 |
| --- | --- |
| `npm test`（backend，临时 `RG_DATA_DIR`/`RG_PROJECTS_DIR`，`OPENCODE_AUTO_START=false`） | **289/289 pass**（C2b 283 → +5 routes +1 scaffold） |
| `npm test`（frontend） | **236/236 pass**（+6 capability helpers） |
| `npm run typecheck` / `check:vue` / `build`（frontend） | 通过 |
| `npm run build`（backend） | 成功（tsc） |
| `npm run validate:capabilities`（临时 `RG_DATA_DIR`） | **2 包**，error **0**，warning **0**，退出 0 |
| `npm run smoke:workspace`（临时目录，端口 3461） | 通过（新增基座/能力注册表断言） |
| `npm run smoke:assets`（真实 opencode 2.2.5，3419/4719，不调模型） | 通过（6 个 kit skill 加载、`plugin.ready` 已记录） |
| `npm run e2e:p2`（105） | 通过，**105** 断言 |
| `npm run e2e:p3`（177） | 通过，**177** 断言 |
| `npm run e2e:p4`（135） | 通过，**135** 断言 |
| `npm run e2e:p7-3b` | 通过，**87** 断言（C2b 77 → +10：基座/能力/配置/提交透传） |
| `npm run e2e:p7-7c` | 通过，**118** 断言 |
| `npm run e2e:p7-6a` | 通过，**21** 断言 |

- 新增 `backend/src/capabilities/routes.test.ts`（5 条：列表/详情/默认能力与 referencedApps/404/无绝对路径 + `summarizeProvides`）。
- `backend/src/apps/scaffold.test.ts`：`config` 覆盖 setting.json/DB/mail/**EOS key**；新增 legacy `secrets` 仍兼容且 `config` 优先（含未知 config key 不报错）。
- 结束端口核对：**3400—3599 / 4400—4999 无残留**；真实 3300/4771 **无 LISTEN**（本轮未启停）。

## 6. 偏差

1. **configSchema 补 6 项**：任务只列分组；为使旧硬编码 DB/邮件字段不丢功能，补 `DB_HOST/DB_PORT/DB_NAME/DB_USER/MAIL_HOST/MAIL_USERNAME`（12 → 18 项）。
2. **基座列表过滤**：只返回能读到合法 `pack.json` 的基座；静态内置描述符缺包时不列出（创建也会 400）。
3. **能力兼容性「基座未知」放行**：基座列表请求失败时 UI 无法证明不兼容，`capabilityCompatibleWithBase` 返回 true，避免静默关闭默认 kit；提交后由后端严格校验。
4. **`defaults` 不做兼容过滤**：接口返回后端声明值；UI 在已知基座下过滤不兼容项。与 C2b「默认能力存在且兼容才启用」在后端保持一致。
5. **UI 提交所有非空配置**（含预填默认值）：后端优先级下仍是显式 config 覆盖默认；不会写 DB、响应不回显。
6. **旧字段兼容**：`POST /api/apps` 仍接受 legacy `eosSysKey/dbHost/...`（类型与后端解析保留），UI 不再发送；`config` 优先。
7. **`DB_PORT` 类型仍为 string**：任务仅要求 `AFCENTER_CLIENT_PORT`、`WEBPACK_DEV_PORT` 用 number；沿用原 1—5 位数字校验。
8. **p7-3b 断言增加而非削弱**：新增基座默认值、kit 默认勾选、4 配置组、secret/number 输入类型、默认值预填、创建透传 `base/capabilities`、EOS/DB 配置写入文件。
9. **workspace-smoke 增加只读 API 断言**：`/api/bases` 的 configSchema group/type、`/api/capabilities` 的 defaults/referencedApps。
10. **能力列表加载失败时省略 `capabilities`**：正常路径始终显式数组（全取消 `[]`）；仅请求失败时省略，让后端按 C2b 默认启用 kit，避免“用户未取消却静默关闭”。

## 7. 未验证 / 待确认

- 除 `eos-app` / `eos-dev-kit` 外没有其它基座/能力包，多基座切换、不可兼容能力禁用仅由纯函数测试覆盖。
- 能力安装/删除/版本升级、能力中心、应用内能力增删（C3b）未做。
- 未调用真实模型；未启停真实 3300/4771（核对时均无 LISTEN）；真实实例需用户 `restart.cmd` / `restart.sh` 后验收。
- 未 `npm install` 生成应用依赖，未构建 EOS 后端 / 应用前端。
- 配置项仅做 ASCII/数字/主机名浅校验；真实平台连通性不在本批范围。

## 8. 阻塞项

无。
