# E2E 测试账号目录

目标：让测试 agent 在开发/验收阶段能**按角色选择账号**完成真实登录，同时避免把密码写进仓库、聊天记录和日志。

## 为什么不是仓库里的明文账号表

仓库中的明文密码会随 Git 历史、截图、CI 日志、AI 上下文扩散，即使之后删除也无法真正收回。业界通行做法是：

- 非密元数据（别名、角色、租户、说明）可以进仓库；
- 真实密码放本地受限文件或 Secret Manager，运行时注入；
- 测试只通过 `alias` 选择账号，密码在登录前一刻解析。

## 快速开始

```bash
# 检查并准备账号；没有可用账号时引导添加或选择（不执行 E2E）
npm run e2e:account:ensure

# 用户也可随时自行添加账号（已有账号也能继续新增）
npm run e2e:account:add

# 查看非密账号信息、交互选择默认账号
npm run e2e:accounts
npm run e2e:account:select
```

交互配置只询问用户名、角色（可选）和密码，不再询问别名、应用入口、租户、应用 ID 或存储确认。
内部账号标识自动生成；同用户名再次添加时更新该本地账号。密码输入不回显，只保存到仓库外的本机账号文件
（权限 600，**非加密存储**），不打印到日志。角色/租户/应用 ID 是账号说明，不会创建平台用户或授予权限；
真实权限仍由登录和服务校验。

非交互终端和 CI 不收集密码：未预配置时明确失败并给出本机配置命令；AI 应提示用户在自己的终端运行该命令，
用户完成后继续原测试，不要求把密码发到聊天中。CI 使用外部账号文件及 Secret。

下面保留非交互账号维护方式：

1. 初始化账号目录（默认 `~/.config/eos-e2e/accounts.json`，权限 600）：

   ```bash
   node e2e/account-store.cjs init
   ```

   也可以通过 `E2E_ACCOUNTS_FILE` 指定其他位置。

2. 新增账号：

   ```bash
   # 密码从环境变量读取（推荐）
   node e2e/account-store.cjs add --alias editor --username e2e_editor \
     --role editor --tenant e2e --app-id CHANGE_ME --description "示例账号：可编辑" \
     --password-env E2E_EDITOR_PASSWORD

   # 或从 stdin 读取，避免出现在 shell 历史中
   node e2e/account-store.cjs add --alias viewer --username e2e_viewer \
     --role viewer --password-stdin
   ```

3. 设置默认账号（测试未传 `E2E_ACCOUNT` 时使用）：

   ```bash
   node e2e/account-store.cjs use --alias editor
   ```

4. 按需修改账号与密码来源，三种方式任选：

   | 方式 | 字段 | 适用场景 |
   | --- | --- | --- |
   | 环境变量（推荐） | `passwordEnv` | 本地 shell / CI Secret 注入 |
   | 系统钥匙串 | `passwordCmd` | macOS Keychain、1Password CLI、pass |
   | 本地明文 | `password` | 仅限 600 权限的本地文件，禁止入库 |

5. 查看可选账号（不含密码，默认账号标记 `selected: true`）：

   ```bash
   node e2e/account-store.cjs list
   # 或 npm run e2e:accounts
   ```

6. 检查账号是否可用（不打印密码）：

   ```bash
   node e2e/account-store.cjs check
   # 或 npm run e2e:accounts:check
   ```

## 账号维护

```bash
# 修改账号元数据
node e2e/account-store.cjs update --alias editor --role admin --description "临时管理员"

# 替换密码来源
node e2e/account-store.cjs update --alias editor --password-env E2E_NEW_PASSWORD

# 清除密码配置
node e2e/account-store.cjs update --alias editor --clear-password

# 删除账号（若为默认账号，自动切换到下一个）
node e2e/account-store.cjs remove --alias viewer
```

所有写操作都会以 600 权限原子写入账号文件。

## 账号文件格式

```json
{
  "baseUrl": "http://127.0.0.1:3002/",
  "defaultAccount": "editor",
  "accounts": [
    {
      "alias": "editor",
      "role": "editor",
      "tenant": "e2e",
      "appId": "CHANGE_ME",
      "description": "示例账号：可编辑",
      "username": "e2e_editor",
      "passwordEnv": "E2E_EDITOR_PASSWORD"
    }
  ]
}
```

`baseUrl` 填应用真实入口（独立开发服务通常是 `http://127.0.0.1:3002/<app.name>/`），也可用 `E2E_BASE_URL` 覆盖。

## 测试代码如何使用

```js
const { getAccount } = require('./account-store.cjs')

const account = getAccount(process.env.E2E_ACCOUNT || 'editor')
// account.username / account.password / account.baseUrl
// 不要打印 account.password
```

CI 中指定账号：

```bash
E2E_ACCOUNT=editor E2E_EDITOR_PASSWORD=*** npx playwright test
```

## 真实登录 E2E

前置条件：

1. 开发服务已启动（默认 `http://127.0.0.1:3002/<app.name>/`）；
2. 已按上面的方式准备好账号目录；
3. 本机有可用的 Chromium（`CHROME_PATH` 或 Playwright 标准浏览器安装路径）。

当前基座未配置项目业务 E2E 用例；原生框架与隔离 fixture 已接入，但不代表真实业务通过。

- 使用原生 Playwright：`npm run test:e2e:list` 列出用例，`npm run test:e2e:fixtures` 运行隔离 fixture；
  业务用例命名为 `*.app.spec.cjs` 后使用 `npm run test:e2e`。
- 后续接入业务用例时，再登记真实存在的用例和对应命令，并补充实际覆盖范围、数据及产物说明。
- 账号准备成功不代表真实登录、组件交互或持久化已验证。

## 规则

- 账号文件不得提交到 Git，不得贴进聊天、工单、截图。
- 文件权限必须为 600；解析器会拒绝读取权限过宽的文件。
- 每个角色独立账号，最小权限，只绑定测试租户与应用菜单。
- 定期轮换；人员变动或疑似泄露时立即吊销。
- 凭据缺失时用例应显式 skip/fail，并报告“缺少授权账号”，不得回退到 mock 或组件自测。
- 当前尚未配置业务 E2E 用例；需接入实际用例后才能验证业务链路。

原生配置在 `../playwright.config.cjs`；每次执行报告在 `artifacts/<run>/`。授权登录由 `auth.setup.cjs` 执行一次，
登录态保存在忽略的 `.auth/`（权限 600）；不要提交 cookies/token。trace 默认关闭，失败截图和 ARIA 快照仍可能含业务数据，
只在隔离环境运行。
