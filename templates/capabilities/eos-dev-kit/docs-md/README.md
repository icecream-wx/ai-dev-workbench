# EOS 开发能力套件（eos-dev-kit）

- 能力名：EOS 开发能力套件
- 能力 id / 版本：`eos-dev-kit` / `1.0.0`
- 来源：工作台内置能力包 `templates/capabilities/eos-dev-kit/`（受管副本，勿手改）
- 适用基座 / 运行时：`eos-app` / `eos-9`
- 选择权威：`docs/capabilities.json`；索引：`docs/capabilities/index.md`；安装清单：`docs/capabilities/eos-dev-kit/_manifest.json`

## 已安装内容

| 区块 | 位置 | 说明 |
| --- | --- | --- |
| skills | `.opencode/skills/` | 6 个 `eos-*`：`eos-development-efficiency`、`eos-pm-page-dev`、`eos-afcenter-integration`、`eos-data-access`、`eos-app-validation`、`eos-skill-maintenance`（含 references / assets / `_meta.json`） |
| plugins | `.opencode/plugins/` | `prohibition-guard.js`（执行前禁令拦截）、`skill-compaction-policy.js`（P0—P3 压缩与上下文注入）、`lib/` 内部依赖、`README.md` |
| pluginConfig | `.opencode/plugins/config/` | `skill-priority.json`（P0/P1 唯一权威）、`skill-compaction-policy.json`（文件级策略） |
| scripts | `.opencode/scripts/` | `test-account.cjs` 与 `lib/test-account-store.cjs`（本机账号库入口） |
| docs | `.opencode/docs/` | `tool-usage.md`、`tool-docs/commands.md`、`tool-docs/testing-api.md` |
| tests | `.opencode/tests/` | 4 个插件/防护/文档回归 `*.test.cjs`（只声明，不自动执行） |
| e2e | `code/frontend/e2e/` | **由基座提供**（账号存储入口、登录、auth setup、fixture 与 README；不含 `artifacts/`、`.auth/`）；kit 不重复安装 |

## 使用入口

- 入口 skill：`eos-development-efficiency`（先判断任务范围，再按需加载其它 skill）。
- 页面：`eos-pm-page-dev`；平台能力：`eos-afcenter-integration`；数据访问：`eos-data-access`；
  验收：`eos-app-validation`；skill/压缩策略维护：`eos-skill-maintenance`。
- 工具与命令说明：`.opencode/docs/tool-usage.md`、`.opencode/docs/tool-docs/*`。

## 护栏状态

- `prohibition-guard` **已启用**（项目本地插件自动发现；V2 hooks：`permission.evaluate`、`tool.execute.before`、`shell.create.before`）。
- P0 规则唯一权威：`.opencode/plugins/config/skill-priority.json`；AGENTS 只给入口，不复述全文。
- 审计日志：`.opencode/plugins/logs/*.jsonl` 只记元数据，不记命令、正文或凭据；日志目录不进仓库。

## 平台边界

- 只使用公开契约与平台已保证的组件/接口，**不探测平台源码、不复制运行时**。
- 缺授权或契约时记录阻塞，**不猜接口、凭据或数据**；不直接读账号文件、平台 JS 源码或运行介质。

## 验收与账号

- **默认不自动启动 Playwright**；只有用户明确要求浏览器验证时才执行 `eos-app-validation` 流程。
- 真实登录账号与密码只保存在本机账号库（如 `~/.config/eos-e2e/accounts.json`，权限 600），
  密码不写入仓库、聊天、日志或报告；测试进程只通过别名解析账号。
- 账号配置成功不等于真实登录、交互或持久化已验证；未执行即如实报告未验证范围。

## 降级说明

- 若当前 opencode 不提供所需 V2 hooks，`prohibition-guard` 会在加载时显式报错，**不会假装已启用**；
  agent 必须报告“护栏降级”，不得据此宣称受保护。
- 当前工作台验证版本为 **opencode 2.2.5**（插件 spike PASS）；遵循“一个工作台版本 ↔ 一个 opencode 版本”，
  不设计多版本矩阵。运行中的实例需重载插件或重启后才生效。
