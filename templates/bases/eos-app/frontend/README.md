# 前端（AFCenter 子应用基座）

应用前端基座：Vue 3 + Element Plus + Vue Router，webpack 5 + Module Federation。
由工作台复制到 `code/frontend/`，创建应用时替换应用标识与平台接入配置。

## 双模式

同一份代码支持两种运行方式：

- **standalone（独立运行）**：开发服务器直接打开 `http://<host>:<port>/<app.name>/`，
  自带登录页、菜单、路由守卫、请求封装与 pm-* 注册（`src/standalone/**`）。
- **MF remote（被 AFCenter 宿主加载）**：暴露 `./index`（`src/views/index.vue`）、
  `./store`（`src/store/index.js`）、`./<app.name>DynamicView`（`src/components/DynamicView.vue`），
  `vue` / `vue-router` / `element-plus` 通过 `shared` 单例共享。
  宿主注入 `window.__POWERED_BY_WUJIE__` 等标记时跳过 standalone 登录/菜单安装。

## 安装与运行

```bash
npm install          # 在本目录执行（内部 npm 仓库）
npm run dev          # 开发服务器：http://127.0.0.1:3002/<app.name>/
npm run build:prod   # 产物：dist/<app.name>/（remoteEntry.js + index.html + assets/）
npm run build:api    # 按平台 OpenAPI 生成 src/actions（可选）
```

`npm run dev` / `build:prod` 依赖 `setting.json`；端口被占用时改 `webpack.dev.port`，
不要改动 `app.name`（它是 remote 名称与产物目录名）。

## 配置（setting.json）

| 键 | 用途 | 模板值 |
| --- | --- | --- |
| `app.name` | remote 名称 / 产物目录 | `{{APP_ID}}` |
| `afcenter.server` | 平台服务地址（`build:api` swagger 用） | `{{AFCENTER_SERVER}}` |
| `afcenter.gateway` | AFCenter 网关（开发代理 `/api/afc`、`/afc`） | `{{AFCENTER_GATEWAY}}` |
| `afcenter.sourcesyskey` | 开发代理 `X-EOS-SourceSysKey` | `{{AFCENTER_SOURCESYSKEY}}` |
| `afcenter.appid` | 应用菜单 appId | `{{AFCENTER_APPID}}` |
| `afcenter.client.hostname` / `port` | 宿主/开发基座地址 | `{{AFCENTER_CLIENT_HOSTNAME}}` / `{{AFCENTER_CLIENT_PORT}}` |
| `webpack.dev.hostname` / `port` | 开发服务器 | `{{WEBPACK_DEV_HOST}}` / `{{WEBPACK_DEV_PORT}}` |
| `components.client.url` | pm-components remoteEntry | `{{COMPONENTS_CLIENT_URL}}` |

未提供的值由工作台写为 `CHANGE_ME`；不要提交真实凭据或内网地址。
`afcenter.sourcesyskey` 是敏感值，只放本工程 `setting.json`；不要把真实值提交到仓库或贴进聊天。

开发代理（`build/webpack.dev.js`）：

- `/api/afc`、`/afc` → `afcenter.gateway`（自动附带 `X-EOS-SourceSysKey`）；
- `/api` → 业务后端（默认 `http://127.0.0.1:8081`，可用 `BACKEND_URL` 覆盖）；
- `/components` → `components.client.url` 的 origin（路径按 remoteEntry 所在目录重写）。

环境变量 `AFCENTER_GATEWAY`、`COMPONENTS_CLIENT_URL`、`BACKEND_URL` 可覆盖对应配置。

## 页面放在哪里

1. 读 `AGENTS.md`、`docs/design/design-system.json`（应用类型/风格/页面库）；
2. 读 `docs/design/entities.json`、`docs/design/pages.json`（页面契约）、`docs/design/api-design.md`（接口）；
3. 读 `docs/design/template/<applicationType>/pages/*.vue` 蓝图与 `structure.css`；
4. 先填 `docs/design/ui-check.md` 的对照表（软门禁，不阻断），再把蓝图复制到 `src/views/`，
   保留结构/样式/组件，替换 mock/接口；
5. 把新页面挂到 `src/router/index.js`；需要给宿主单独消费时在 `build/mfp.config.js` 的 `exposes` 追加。

`src/views/index.vue` 是开发导航页（扫描 `src/views/**`），不是业务页面；不要把业务实现写进它。

## PageTemplates 与 GlobalPreference

- `src/components/PageTemplates/`：团队页面模板（`BusinessListPage` / `TreeListPage` /
  `StandardFormPage`(FormPage) / `FormSection` / `QueryPanel` / `RowActions` / `ThreePartPagination` 等）。
  列表/树/表单优先复用；新增/编辑默认 `pm-form-dialog`；`el-table` 统一 `v-auto-height`；
  业务字段 > 8 用双列；批量操作放 `batch-actions`；树节点菜单用 `MoreFilled`。
- `src/preferences/GlobalPreference.js`：应用级偏好单例，统一导入；预设只在页面 `computed` 合并，
  不要直接修改全局单例。
- **pm-* 组件由 AFCenter 宿主全局提供**，不要在本工程重复注册/打包；缺少 pm-* 或 PageTemplates 时停下说明，
  不要自造同名组件。

## 平台边界

- AFCenter/EOS/PM 由平台提供：登录态、菜单、权限、附件、字典、组织/人员、工作流、低代码模型等。
  只读公开契约，不探测平台源码、不复制平台运行时、不猜接口或凭据。
- 业务接口走 `/api/**`；平台接口走 `/api/afc/**`，需要登录态与功能码授权。
- `src/components/PageRender.vue` 依赖宿主的 `ide/pageViewer` remote，`src/store/index.js` 依赖 `base/utils`；
  它们是宿主集成地雷，默认不用于独立运行，也不要为了本地跑通而复制平台运行时。

## 目录

```text
build/                  webpack + Module Federation 配置（mfp.config.js 暴露 ./index 等）
public/index_app.html   独立/dev HTML 模板
scripts/                buildApi / config / fileUtil / tpl（接口生成）
src/main.js             入口（异步加载 bootstrap）
src/bootstrap.js        创建 Vue 应用（standalone 安装 / MF 跳过）
src/App.vue             <router-view />
src/router/index.js     基础路由（登录/布局/页面）
src/views/              页面实现（业务页面从蓝图复制）
src/components/         DynamicView / PageRender / GenericSelect / PrintDialog / PageTemplates
src/preferences/        GlobalPreference.js
src/standalone/         登录/菜单/守卫/dispatch/pm 注册/请求/api views
src/store/              remote 暴露的 store 入口
src/actions/            接口生成的 controller（可选）
static/                 随包静态资源
e2e/                    Playwright 账号库/登录/fixture（账号规则见 e2e/README.md）
tests/                  node:test 前端回归
```

## E2E 账号

- 账号元数据可入库，密码只放本机 600 权限文件或环境变量；见 `e2e/README.md`。
- 默认不自动启动 Playwright；需要真实登录时由用户明确要求并提供本机账号，密码不进聊天。
- `npm run test:e2e:fixtures` 只验证隔离登录机制，不代表真实业务验收。
