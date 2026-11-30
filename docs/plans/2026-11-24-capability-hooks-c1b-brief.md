# C1b 交接单：能力钩子（机制先落地，注册表暂时为空）

> 状态：**已实施（待评审）**，2026-11-24。
> 依据：`docs/plans/2026-11-24-capability-packs-and-code-layout-c0-design.md` §5—§10、§13、§15.1、§16 的 C1b 行。
> 范围：**只做后端能力机制 + 新建应用最小集成**；不做 UI、不接具体能力包、不替换基座、不改模板内容。

## 1. 范围

- 新增 `backend/src/capabilities/`：包类型、路径安全、manifest 校验、注册表、应用选择/索引/镜像、受管资产安装/同步/清理、AGENTS 区块组合、prompt 能力目录。
- 新建应用可选 `base`（当前仅 `eos-app`）与 `capabilities`（多选，默认空）；写 `docs/capabilities.json` + `docs/capabilities/index.md`，安装受管资产，组合 AGENTS.md，写 `app_settings` 镜像。
- 应用 payload 返回 `base` 与 `capabilities`（文件优先、镜像兜底；旧应用 `null`/`[]`）。
- 需求/设计/开发三视图 prompt 在“有选择”时追加一行能力目录；无能力时输出与之前完全一致。
- 新增能力包校验 CLI `npm run validate:capabilities`（无包 = 0）。
- **不做**：能力中心 API/UI、具体 `eos-dev-kit` 包、`templates/bases` 实际包、基座替换、opencode.json 能力合并、MCP、能力版本升级。

## 2. 改动清单

### 新增后端模块 `backend/src/capabilities/`

| 文件 | 内容 |
| --- | --- |
| `types.ts` | `CapabilityManifest` / `CapabilitySelection` / `BaseDescriptor` / `CapabilityError` |
| `paths.ts` | 内置 `templates/capabilities|bases`、本机 `<dataDir>/capabilities|bases`；id/相对路径/符号链接/禁止段/扩展名/大小上限；roots 可注入 |
| `manifest.ts` | 读 `pack.json`：必填/类型/id/version/requires/provides；文件存在/扩展名/禁止文件/大小/符号链接；未知 section 只 warning；显式路径（glob 直接 error）；`packHash` |
| `registry.ts` | `listCapabilityPacks` / `getCapabilityPack`（本机覆盖内置 + warning）、`listBaseDescriptors`（内置 `eos-app` + `runtime: eos-9`，`templates/bases` 包覆盖）、`referencedApps`（读镜像，DB 延迟加载） |
| `selection.ts` | `docs/capabilities.json` 读写、`docs/capabilities/index.md`（无时间戳/幂等）、`app.<id>.capabilities` 镜像、`resolveAppCapabilitySelection`（存在性/requires/去重/400） |
| `install.ts` | skills/plugins/pluginConfig/scripts/docs/tests 显式路径 + **section 前缀**（去前缀后的相对子路径原样保留，不压平）；e2e/capabilityDocs 显式 `{from,to}`；`docs/capabilities/<id>/_manifest.json`（`packHash` + 文件 sha256，无时间戳）；幂等；冲突 409；按 manifest 白名单清理（用户改过保留 + warning）；不执行 checks |
| `agents.ts` | `# 应用约定` + workbench/capabilities/user 受管区块；`updateCapabilitiesBlock` 只改 capabilities；无标记原样返回；user 永不覆盖 |
| `catalog.ts` | `capabilityCatalogForApp`：短能力目录（≤2000 字符）；无能力返回空串 |

### 集成

| 文件 | 改动 |
| --- | --- |
| `backend/src/apps/scaffold.ts` | `ScaffoldInput` 增 `base/capabilities`；建目录前解析校验；写选择/索引/镜像；安装能力资产（在方法/团队/设计模板 skill 之后，冲突可显式报错）；AGENTS 用受管区块组合；返回 `selection/base/capabilities`；失败清理沿用既有 catch |
| `backend/src/apps/routes.ts` | `POST /api/apps` 接受 `base`/`capabilities`（类型校验、去重、未知/不兼容 400）；事务内写镜像；登记失败时清理能力镜像 |
| `backend/src/apps/payload.ts` | `appPayload` 增 `base`/`capabilities`（文件优先、镜像兜底） |
| `backend/src/templates/distribution.ts` | `ensureWorkspaceAssets`：有选择文件时同步能力受管副本 + 索引 + AGENTS capabilities 区块 + 修复镜像；旧应用无选择文件不迁移；`expectedSkillIds` 加入能力 skills（basename，缺包跳过） |
| `backend/src/chat/service.ts` | `buildViewPrompt` 增可选 `capabilities`（framing 之后、用户消息之前）；空值输出不变；`appChatTarget.buildPrompt` 注入 `capabilityCatalogForApp`；工作室 target 不传 |
| `backend/scripts/validate-capabilities.ts` | `--pack <dir>` 校验单包；无参数扫描内置/本机（可不存在）；有 error 退出 1 |
| `backend/package.json` | 新增 `validate:capabilities`；`test` 列表加入 5 个能力测试文件（未删现有） |
| `backend/scripts/workspace-smoke.ts` | 工作区断言新增 `docs/capabilities.json`、`docs/capabilities/index.md`、payload `base`/`capabilities` |

### 测试（新增）

`manifest.test.ts`、`install.test.ts`、`selection.test.ts`、`agents.test.ts`、`registry.test.ts`；`chat/service.test.ts` 增能力目录三视图断言；`apps/scaffold.test.ts` 增选择文件/索引/AGENTS 区块、fixture 能力资产/清单/镜像/`expectedSkillIds`、未知能力/基座 400。

### 文档

- 本文件。
- `docs/STATUS.md` 顶部追加 C1b 记录。
- `docs/plans/README.md` 索引 +1。
- `AGENTS.md` 当前方向补一条最小说明（能力选择文件权威 + 镜像）。

## 3. 命令与结果（本轮实跑）

| 命令 | 结果 |
| --- | --- |
| `npm test --prefix backend`（临时 `RG_DATA_DIR`/`RG_PROJECTS_DIR`） | **276/276 pass**，0 fail |
| `npm test --prefix frontend` | **230/230 pass** |
| `npm run typecheck --prefix frontend` | 通过 |
| `npm run check:vue --prefix frontend` | 通过（全部 SFC 导入完整） |
| `npm run build --prefix backend` | 成功（tsc） |
| `npm run build --prefix frontend` | 成功（vite，约 29s） |
| `npm run validate:capabilities --prefix backend`（临时 `RG_DATA_DIR`） | 检查 **0** 个包，error 0，warning 0，退出 0 |
| `npm run smoke:workspace --prefix backend`（临时目录 + `WORKSPACE_SMOKE_PORT=3461`） | 全部通过 |
| `npm run smoke:assets --prefix backend`（真实 opencode 2.2.5，端口 3419/4719，不调模型） | 通过（方法/团队/设计模板/需求模板 skill + 6 command 已加载） |
| `npm run e2e:p2 --prefix backend`（3422/4422，stub） | **105** 断言 |
| `npm run e2e:p3 --prefix backend`（3423/4423，stub） | **177** 断言 |
| `npm run e2e:p4 --prefix backend`（3425/4425，stub） | **135** 断言 |
| `npm run e2e:p7-7c --prefix backend`（3430/4430，stub） | **118** 断言 |
| `npm run e2e:p7-6a --prefix backend`（3427/4427，stub） | **21** 断言 |

- 结束核对：测试端口 **3400—3500 / 4400—4900 无残留**（唯一 4771 为真实 opencode 实例，非本轮启停）。
- 真实 3300/4771：**只读核对为在运行**（3300 PID 23060 `node`、4771 PID 33452 `opencode`，均启动于 2026-11-24 14:03:00，非本轮启停）；未启停、未读写真实 `data/`/`projects/`/`.env`、未调真实模型、未做 git。

## 4. 偏差

1. **provides 用显式路径 + section 前缀，且保留子路径**：C0 示例写 `skills/eos-*`、`plugins/**`；C1b 安装器只接受显式文件/目录清单，`*` 直接 error（C2 的 `eos-dev-kit` 包使用显式清单）。6 个字符串 section 的条目必须以对应前缀开头（`skills/`、`plugins/`、`plugins/config/`、`scripts/`、`docs/`、`tests/`），去前缀后的相对子路径原样保留到目标根下（如 `plugins/lib/x.cjs` → `.opencode/plugins/lib/x.cjs`），**不压平 basename**；前缀不匹配在 manifest 校验与安装阶段均报 400/error。未知 section 仍只 warning。
2. **能力 API 未做**：C0 §6.1 的 `/api/capabilities*` / `/api/bases` 留给 C3；本批只落地机制、注册表函数、创建应用集成与 CLI。
3. **镜像写入位置**：`scaffoldApp` 在创建时写一次镜像（供测试与创建即生效），`routes` 事务内再写一次（幂等）；登记失败由 routes 清理该 key，避免孤儿设置。文件仍是唯一权威。
4. **`base` 包模型只落地读取**：`listBaseDescriptors` 支持未来 `templates/bases` 包并覆盖内置描述，但本批不创建任何基座包（`eos-app` 仍走内置静态描述符 + 现有模板）。
5. **`expectedSkillIds` 先读能力文件再读 DB**：即使只跑 scaffold（测试场景未登记 DB 行）也能校验能力 skill；设计/需求模板 skill 仍需应用行。
6. **`capabilityDocs` 与 `docs/capabilities/index.md` 同目录**：能力文档写入 `docs/capabilities/<id>/`，索引由工作台单独生成；能力包不应声明同名 `index.md` 目标（冲突会 409）。

## 5. 未验证 / 待确认

- 未创建任何具体能力包/基座包（C2），因此 `validate:capabilities` 当前为“扫描 0 个包”通过；真实包校验需 C2 实跑。
- 未做 UI（新建应用能力选择、能力中心、应用能力增删）。
- 未接 opencode.json 权限合并、MCP、插件 spike/版本矩阵（C0 §10.2、§14.3、C6）。
- 未启动/重启真实 3300/4771；C1b 生效需用户执行 `restart.cmd` / `restart.sh` 后验收。
- 未调真实模型（本批不涉及模型行为）。

## 6. 阻塞项

无。
