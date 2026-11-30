# C2a 交接单：EOS 基座替换（`templates/bases/eos-app`）

> 状态：**已实施（待评审）**，2026-11-24。
> 依据：`docs/plans/2026-11-24-capability-packs-and-code-layout-c0-design.md` §5.2、§8、§10.1、§14.2、§15.1、§15.3、§16；C1b 的 base/capability 机制。
> 范围：**只做新 EOS 基座包 + scaffold/注册表切换 + 旧模板删除**；不启用 `eos-dev-kit`（C2b）、不做 UI、不做 MCP、不改 DB。

## 1. 基座包

新增 `templates/bases/eos-app/`：

```text
pack.json               schemaVersion 1 / kind base / id eos-app / version 2.0.0 / runtime eos-9
AGENTS.base.md          基座开发约定（EOS 9 + Spring Boot、code/backend|frontend、构建/边界/配置/能力）
backend/**              目标 code/backend（48 文件，业务为空）
frontend/**             目标 code/frontend（85 文件；含 PageTemplates/GlobalPreference）
```

`provides`：`backend{from,to,placeholders}`、`frontend{from,to,modes,placeholders}`、`configSchema`（12 项）、`secrets`（4 项）、`agentsFragment`、`checks`（2 项静态路径）。

## 2. backend 清理与参数化

来源：只读 `test-app/code/backend`；保留：

- `pom.xml`（EOS parent + 现有依赖，不改版本）、`src/application*.properties`、`bootstrap.properties`、`logback-spring.xml`、`serialkiller.xml`、`src/.eos`、`src/META-INF/**`（含示例 license）。
- `Application.java`、`common/{ApiException,BaseController,CurrentUser,CurrentUserService,HealthController}`、`config/MybatisPlusConfig.java`。
- `sql/README.md`、`tests/app-boundary.test.cjs`、`META-INF/{additional-spring-configuration-metadata,spring-configuration-metadata}.json`。
- 从旧 `templates/eos-app` 合并 Eclipse 工程元数据：`.classpath`、`.project`、`.library`、`.settings/**`（`test-app` 源中不存在）。

剥离：`order/**`、`supplier/**`、`MaterialFileController.java`、`sql/01-supplier-order-ddl.sql`、`sql/02-test-data.sql`、`logs/`、`target/`、`.DS_Store`；README 重写，去掉业务接口/示例数据/真实地址。

参数化：

| 文件 | 占位符 |
| --- | --- |
| `pom.xml` | `{{APP_ID}}`（artifactId） |
| `src/application.properties` | `{{PORT}}`、`{{APP_ID}}`、`{{EOS_SYS_KEY}}`；Redis/Nacos 环境变量保留 |
| `src/application-afc.properties` | `{{AFCENTER_GATEWAY}}`；脱敏第三方回调 URL |
| `src/application-job.properties` | `{{MAIL_HOST}}`、`{{MAIL_USERNAME}}`、`{{MAIL_PASSWORD}}` |
| `src/META-INF/_srv/config/user-config.xml` | `{{DB_HOST/PORT/NAME/USER/PASSWORD}}`；Email 组 `{{MAIL_*}}` |
| `src/META-INF/MANIFEST.MF` | `{{APP_ID}}`（Bundle-SymbolicName/Bundle-Name/eos-webCtxPath） |
| `HealthController.java` | `{{APP_ID}}` |

真实值清理：`433cd50f…`、`dc6baaed…`、`192.168.9.x`、`test_app_catalog`/`root`/`primeton`、`#redis.password=primeton`、`test.ecoding.primeton.com` 已全部移除/占位。

## 3. frontend 清理、合并与参数化

来源：只读 `test-app/code/frontend`；保留双模式骨架：

- `build/**`（webpack + MF + dev/prod + `mfp.config.js`）、`public/index_app.html`、`src/{main.js,bootstrap.js,App.vue,router/index.js}`。
- `src/standalone/**`（登录/菜单/守卫/dispatch/pm 注册/请求/api views）、`src/components/{DynamicView,PageRender,GenericSelect,PrintDialog}.vue`、`src/store/**`、`src/actions/**`、`src/views/index.vue`（开发导航）+ `src/views/components/**`。
- `scripts/**`、`playwright.config.cjs`、`tests/**`、`package.json`、`package-lock.json`、`babel.config.js`、`pm2.config.js`、`.gitignore`、`.npmrc`、`static/**`。
- `e2e/{account-store.cjs,login.cjs,accounts.example.json,README.md,auth.setup.cjs,login.fixture.spec.cjs}`。

剥离：`src/views/config/BusinessOwnerConfig.vue`、`src/views/dev/PmSelectors.vue`、`examples/`、`opencode.json`、`tools/skill-test/**`、`public/assets/test.txt`、`node_modules/`、`dist/`、`reports/`、`e2e/debug.app.spec.cjs`、`e2e/artifacts/**`、`e2e/.auth/**`、`.DS_Store`。

合并：`src/components/PageTemplates/**`（19 个运行时文件，来自 `templates/afc-remote`，与团队 skill assets 同源）、`src/preferences/GlobalPreference.js`。

参数化：

- `setting.json`：`app.name={{APP_ID}}`、AFCenter server/gateway/sourcesyskey/appid/client host+port、webpack dev host+port、`components.client.url`；数字占位不加引号。
- `package.json` / `package-lock.json` 的 `name` → `{{APP_ID}}`；`public/index_app.html` title → `{{APP_ID}}`。
- README 重写：双模式、命令、配置、页面位置、PageTemplates/GlobalPreference、pm-* 宿主提供、平台边界、e2e 账号规则；删除 `.agents/skills`、`E:\…`、内部 IP/sys-key。
- `e2e/accounts.example.json` 脱敏为通用 `editor/viewer/approver` + `appId CHANGE_ME`。
- `tests/standalone-dev.test.cjs` 的演示模板断言改为“基座不包含演示/业务页面”。
- `package-lock.json` 中 3 条内部 registry URL（`http://192.168.2.45/...`）改为 `https://registry.npmjs.org/`（integrity 不变）。

## 4. 代码切换

| 文件 | 改动 |
| --- | --- |
| `backend/src/capabilities/registry.ts` | 新增 `getBasePack(id)` / `listBasePacks()`（本机覆盖内置；返回 `{id,dir,manifest,source,packHash,warnings}`）；`listBaseDescriptors` 保留内置 `eos-app` 兼容并接受 base pack 覆盖 |
| `backend/src/apps/scaffold.ts` | 删除 `TEMPLATE_DIR`/`REMOTE_TEMPLATE_DIR`；按 `provides.backend/frontend` 复制；后端/前端**始终生成**；`config` 输入 + `configSchema` 默认值 + `secrets` + 计算值（APP_ID/APP_NAME/PORT）合成占位符，缺值 `CHANGE_ME`；数值占位符校验；README/AGENTS 使用基座名称/runtime；AGENTS 增加 base 区块 |
| `backend/src/apps/routes.ts` | `POST /api/apps` 可选 `config`（对象、字符串值、key 形状/长度校验，非法 400），透传 scaffold；镜像/选择写入不变 |
| `backend/src/capabilities/agents.ts` | `composeAgentsDocument` 增加可选 `base`；顺序 **base → workbench → capabilities → user**；未传 base 不输出区块（兼容旧应用/测试） |
| `backend/src/capabilities/manifest.ts` | base 扩展校验：`backend/frontend`（from/to/placeholders/modes，递归校验文件）、`agentsFragment`（存在性）、`configSchema`（key/label/type/default）、`secrets`（key 形状/去重） |
| `backend/src/capabilities/paths.ts` | allowlist 增加 `.java/.html/.scss/.sql/.mf/.prefs` 与 basename `.gitignore/.editorconfig/.npmrc/.classpath/.project/.library/.eos`；禁止段不变 |
| `frontend/.../fidelity-core.cjs` | 基座自证排除 `code/frontend/src/views/index.vue` 与 `src/views/components/**`（不当业务实现）；hint 改为 `templates/bases/eos-app` |
| 删除 | `templates/eos-app/**`、`templates/afc-remote/**`（新基座通过测试后删除；`rg` 确认无代码/当前文档引用） |

## 5. 文档

- 本文件；`docs/STATUS.md` 顶部 C2a；`docs/plans/README.md` 索引 +1。
- `README.md`/`AGENTS.md`：目录、设计→开发关联、license 路径、基座包约定、后端测试基线 281、smoke command 数。
- `docs/ops/switch-to-agent-first.md`：应用工作区口径（基座包 + 前端始终生成）。
- `docs/report/ai-dev-workbench-overview.{md,html}`：模板目录口径。
- 历史 `docs/plans/**`、`docs/STATUS.md` 旧记录不改写。

## 6. 命令与结果（本轮实跑）

| 命令 | 结果 |
| --- | --- |
| `npm run validate:capabilities --prefix backend`（临时 `RG_DATA_DIR`） | **1** 个基座包，error **0**，warning **0**，退出 0 |
| `npm test --prefix backend`（临时 `RG_DATA_DIR`/`RG_PROJECTS_DIR`） | **281/281 pass**，0 fail |
| `npm test --prefix frontend` | **230/230 pass** |
| `npm run typecheck --prefix frontend` | 通过 |
| `npm run check:vue --prefix frontend` | 通过（全部 SFC 导入完整） |
| `npm run build --prefix backend` | 成功（tsc） |
| `npm run build --prefix frontend` | 成功（vite，约 29s） |
| `npm run smoke:workspace --prefix backend`（临时目录 + 端口 3461/3462） | 全部通过（含 `code/`、基座文件、无业务代码、AGENTS base 区块） |
| `npm run smoke:assets --prefix backend`（真实 opencode 2.2.5，端口 3419/4719，不调模型） | 通过（4 方法/开发 skill + 2 团队 skill + 设计模板 skill + 需求模板 skill + 6 command 已加载） |
| `e2e:p2`（3422/4422，stub） | **105** 断言 |
| `e2e:p3`（3423/4423，stub） | **177** 断言 |
| `e2e:p4`（3425/4425，stub） | **135** 断言 |
| `e2e:p7-3b`（3431 起，stub） | **77** 断言 |
| `e2e:p7-7c`（3430/4430，stub） | **118** 断言 |
| `e2e:p7-6a`（3427/4427，stub） | **21** 断言 |
| `e2e:p9`（3446/4446，stub） | **69** 断言 |
| `e2e:p10`（3447/4447，stub） | **81** 断言 |
| `e2e:api-design`（3449/4449，stub） | **28** 断言 |
| `e2e:design-interaction`（3451/4451，stub） | **30** 断言 |

- `e2e:p7-3b` 首跑失败（旧 `backend/dist` 早于本轮 registry/scaffold 变更，创建应用时缺少 `getBasePack`）；重新 `npm run build --prefix backend` 后 **77** 通过。其它 e2e 均使用最新源码/构建。
- 后端总数 276→281：新增 base 区块、base manifest 校验、base registry 读取、scaffold config、基座缺失 400 五组断言。
- 结束核对：测试端口 **3400—3500 / 4400—4900 无残留 LISTEN**。真实 3300/4771 本轮**只读核对**（运行中，非本轮启停）；未读写真实 `data/`/`projects/`/`.env`、未调模型、未做 git。

## 7. 偏差

1. **前端始终生成**：base `provides.frontend` 是基座内容，不再依赖 `designSystem`；`scaffold.test` 的“未提供设计系统不生成前端”断言改为“前端基座存在、设计系统文件不生成”。
2. **base manifest 校验增强**：C1b 只把 base 扩展 section 原样保留；C2a 为让 `validate:capabilities` 真正有效，增加 `backend/frontend/agentsFragment/configSchema/secrets` 的路径/形状/存在性校验（仍不执行 `checks`）。
3. **Eclipse 元数据从旧模板合并**：`test-app` 源不含 `.classpath/.project/.library/.settings`，从旧 `templates/eos-app` 原样保留（无个人/环境路径）。
4. **`.prefs` 等扩展名**：首轮 `validate:capabilities` 报 `.settings/*.prefs` 不允许，已补 allowlist；`.classpath` 等点文件用 basename 白名单。
5. **本地 E2E 账号库**：基座不能 require `../../.opencode/scripts`（kit C2b 才安装），故 `e2e/account-store.cjs` 提供同约定最小本地实现；启用 kit 后账号文件可直接复用，平台入口以 `.opencode/scripts/test-account.cjs` 为准。
6. **邮件配置**：除 `application-job.properties` 外，`user-config.xml` 的 Email 组也参数化为 `{{MAIL_*}}`，避免残留 `127.0.0.1` 邮件主机。
7. **`package-lock.json` 脱敏**：内部 npm registry URL 改为公共 registry（integrity 不变）；锁文件由 `test-app` 原样保留，未重新 install。
8. **`config` 数值校验**：`AFCENTER_CLIENT_PORT`/`WEBPACK_DEV_PORT` 若不是 1—5 位数字，scaffold/routes 返回 400；避免 setting.json 出现非法 JSON。
9. **fidelity 基座自证排除**：新增 `views/index.vue` 与 `views/components/**` 排除，防止开发导航被当成业务页面实现；旧 `AppIndex.vue` 排除保留。
10. **旧模板删除时点**：新基座测试通过后删除；`rg` 已确认无代码/当前文档引用（历史 brief/STATUS 记录保留原文）。

## 8. 未验证 / 待确认

- 未 `npm install`/`npm run dev`/`npm run build:prod` 生成的应用前端（依赖内部 npm 仓库与 AFCenter 宿主）；未构建 EOS 后端（依赖内部 Maven/EOS 制品）。
- 未启用 `eos-dev-kit`（C2b）、未合并能力插件/权限；`opencode.json` 仍只有 C1b 的 edit 底线。
- 未调真实模型；未启停真实 3300/4771；未做 git。
- 新建应用 UI 尚未暴露 `config` 输入（C3）；当前只能通过 API 传入。
- `templates/agent` 仅在 fidelity hint 处改旧模板路径，未改方法/团队 skill 内容；`templates/design-system/**`、`templates/workshop/**` 未改。

## 9. 阻塞项

无。
