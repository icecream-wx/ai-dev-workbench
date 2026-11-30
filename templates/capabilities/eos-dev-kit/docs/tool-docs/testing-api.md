# 原生 Playwright 测试

从 `code/frontend` 执行：

```bash
npm run test:e2e:list
npm run test:e2e:fixtures
npm run test:e2e -- --grep '业务场景'
```

- `playwright.config.cjs` 使用原生 runner、JSON/HTML reporter 和每轮独立 `e2e/artifacts/<run>/`。
- `fixtures` 是无账号隔离测试；`auth` setup 仅随 app 项目运行；`*.app.spec.cjs` 是真实业务用例。本次未凭空生成业务用例。
- `CHROME_PATH` 可指定已安装 Chromium；否则使用 Playwright 标准浏览器路径。缺浏览器时安装对应 Chromium，不扫描服务或猜测安装路径。
- `account-store.cjs` 的 `getAccount(alias?)` 解析外部授权账号；缺账号运行 `npm run e2e:account:ensure`，不向聊天提供密码。
- `login.cjs` 的 `login(page, account, { timeout?, username?, password?, submit?, ready? })` 识别启动错误并登录；默认预算 40 秒。auth setup 将登录态写入权限 600 的忽略目录 `e2e/.auth/`，不能提交。
- PM 选择器按项目公开 DOM 交互：点击只读输入、选择候选并关闭弹层；不使用测试组件专用 API，不以 fixture 成功替代真实业务验收。
- trace 默认关闭、失败截图保留；ARIA 快照/附件可能含业务数据，仅在授权隔离环境运行，发布前脱敏。认证 setup 禁用截图和 trace。
- 缺账号、服务、数据、契约或业务用例时明确失败/未验证；fixture 成功不能替代业务验收。失败必须有证据才能归因。

## 联调边界

- 只使用本轮授权的隔离环境与测试数据，不自动沿用业务库或历史凭据。服务、账号或契约缺失时报告阻塞，不扫描环境补齐。
- 临时脚本和产物不写入平台工具目录；仅清理本轮登记且确认可删除的测试数据，不扩大清理范围。
- 按改动范围定向复测；真实接口、持久化和视觉结论必须有对应证据，Mock 或静态检查不能代替。
