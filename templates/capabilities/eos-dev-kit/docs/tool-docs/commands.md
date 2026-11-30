# 平台命令使用说明

以下命令从项目根目录运行；尖括号为项目输入，不可照抄。路径/数据/报告属于项目，平台目录不保存业务账号与测试产物。命令失败保留原结果、查本页或链接，禁止读 JS 实现推测参数。不要为了找帮助而执行可能产生副作用的无参命令。

## 正式测试与账号

- `node .opencode/scripts/test-account.cjs list`：只列非密账号；`check` 检查可用性；`ensure` 缺账号时交互配置；`add-interactive` 用户自行新增；`select` 用户选择/新增；`use --alias <别名>` 设置默认。优先安全交互，只需用户提供用户名、密码、角色，其他配置复用已有公开配置。无终端时请用户本机运行，不索取聊天密码。
- 账号高级管理：`init [--force]` 初始化（force 覆盖须明确确认），`add --alias <a> --username <u> [--role <r>] --password-stdin`，`update --alias <a> [字段]`、`remove --alias <a>`；其他密码来源支持 `--password-env <变量名>`、`--password-cmd <命令>`；可选公开配置 `--tenant`/`--app-id`/`--description`，非默认提问项。不得在命令参数放密码。
- 自定义测试从 `scripts/lib/test-account-store.cjs` 仅使用 `getAccount(alias?)` 获取包含 username/password/baseUrl 的授权对象；不打印返回值。缺项按 ensure 恢复，不读存储文件或库源码。不以账号配置就绪替代真实登录验证。

## 插件、内部库与回归

`plugins/` 下 JS 由 OpenCode 自动加载，不手动 Node 执行；启用、降级、重载和错误恢复见 [插件说明](../../plugins/README.md)。防护内部库由插件调用，账号库由账号命令和前端 E2E 使用，不直接探索内部导出。

维护相关工具时执行 `node --test .opencode/tests/*.test.cjs`；这些回归不替代业务或浏览器验收。完整入口见 [工具索引](../tool-usage.md)。
