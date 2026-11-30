# 平台 JavaScript 工具使用总索引

## 业务开发与自测的读取边界

- **使用工具只读 Markdown 使用说明、当前项目公开配置与业务源码；不允许读取平台工具 JS/CJS/MJS 源码或测试源码补契约。** 包括 read、cat、grep/rg、动态 import 探索导出、反编译等变体；正常执行公开命令、按文档 import API 不属于阅读源码。

- 说明不够时报告“工具名、缺少的参数/行为、原始失败证据”，停止猜测该调用；仍可继续不依赖缺口的工作，不扩大到源码/凭据/环境探测。

- 仅用户明确要求维护、修复或审计平台工具本身时，可读本次相关实现；这不豁免平台凭据、接口与源码访问的其他禁令。当前文档维护属于此例外。

- 新增/修改公开工具时同步更新用途、参数/默认值、调用示例、输出、失败处理和安全边界。内部模块必须标明“不直接调用”和公共替代入口，不为每个内部导出新增业务 API。

- 本规则已接入 prohibition-guard 的工具前置、权限和 Shell Hook；业务默认拒绝直接读取/内容搜索平台 JS。常见覆盖、维护例外及有限边界见 [插件说明](../plugins/README.md)。已运行实例须重载后核对审计；不能将本地回归当作真实会话已启用。

## 按需入口

- 日常业务测试：[测试 API](tool-docs/testing-api.md)。

- 账号命令：[命令说明](tool-docs/commands.md)。


## 全量文件覆盖

路径相对于 `.opencode/`。每个文件有明确的公开入口或内部使用边界；不要求业务通读表格。

| 文件 | 类型 | 如何使用 | 说明 |
| --- | --- | --- | --- |
| `plugins/prohibition-guard.js` | 自动加载插件 | OpenCode 加载，重载与故障按插件说明 | [说明](../plugins/README.md) |
| `plugins/skill-compaction-policy.js` | 自动加载插件 | OpenCode 加载，重载与故障按插件说明 | [说明](../plugins/README.md) |
| `plugins/lib/prohibition-guard.cjs` | 内部库（非业务入口） | 禁令实现；由插件调用，不由业务手动调用 | [说明](tool-docs/commands.md) |
| `scripts/lib/test-account-store.cjs` | 公开账号读取 / 内部存储 | 仅 getAccount(alias?) 供项目测试读取；管理走 test-account 命令 | [说明](tool-docs/commands.md) |
| `plugins/lib/tool-source-guard.cjs` | 内部库（非业务入口） | 工具源码读取防护；由插件调用，维护配置与覆盖边界见插件说明 | [说明](../plugins/README.md) |
| `scripts/test-account.cjs` | 公开维护命令 | 命令参数、产物与失败边界见命令说明 | [说明](tool-docs/commands.md) |
| `tests/prohibition-guard.test.cjs` | 平台回归（非业务入口） | 按影响范围 node --test；smoke 按平台维护任务执行 | [说明](tool-docs/commands.md) |
| `tests/skill-priority.test.cjs` | 平台回归（非业务入口） | 压缩插件策略等级、Hook 与 P0 保留规则回归 | [说明](tool-docs/commands.md) |
| `tests/tool-documentation.test.cjs` | 平台回归（非业务入口） | 按影响范围 node --test；smoke 按平台维护任务执行 | [说明](tool-docs/commands.md) |
| `tests/tool-source-guard.test.cjs` | 平台回归（非业务入口） | 源码读取防护的拒绝/放行、权限及 Shell 模拟回归 | [说明](../plugins/README.md) |
