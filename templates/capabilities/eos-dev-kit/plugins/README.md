# OpenCode 本地插件（V2）

## 禁令拦截 `prohibition-guard.js`

默认业务模式启用六类窄规则，不调用大模型：

1. 直接编辑 `.opencode/skills`，以及明确包含该目录的常见 Shell 写入。
2. 执行脚本直接访问 `.__vueParentComponent`、`.__vue__` 或对应括号访问。
3. 明确反编译器、`javap -c/-private`、对已知恢复目录/缓存目标的直接扫描。
4. 明确端口扫描命令及 `nc -z` 端口范围。
5. 直接读取/复制已知凭据源：默认测试账号存储、显式 `$E2E_ACCOUNTS_FILE`、SSH 常见私钥、AWS credentials、GCloud 默认凭据、系统 shadow；覆盖常见直接读文件工具/命令和 Node/Python 字面量读文件调用。

6. 读取/内容搜索 `.opencode` 下的平台 JS/CJS/MJS 工具及测试源码；文档与业务代码不受此规则限制。

正常编译、启动 Jar、可见 DOM 读取、单端口健康检查、公开配置读取和已有账号配置/登录入口放行。工具前置 Hook 调用自定义权限断言，权限 evaluate Hook 返回 deny；shell create.before 补充将命中命令替换为返回 126 的提示，不运行原命令。

- 内部实现：`lib/prohibition-guard.cjs`（禁令匹配）、`lib/tool-source-guard.cjs`（工具源码读取防护）；仅由插件和维护回归引用，不是独立插件入口。
- 测试：`node --test .opencode/tests/prohibition-guard.test.cjs`。
- 脱敏日志：`.opencode/plugins/logs/prohibition-guard-events.jsonl`，不保存原始命令、参数或正文。
- `plugin.ready` 只证明注册完成，`permission.denied` 证明作出拒绝决策；均不单独证明真实工具未执行。
- 项目本地插件按现有自动发现方式加载。`opencode plugin list` 仅作辅助检查，最终以新会话的实际加载及 Hook 审计为准；已经运行的实例需要由操作者重新加载配置或重新启动。不自动重启其他会话。

### 维护例外

只有用户明确要求 Skill 维护时，由操作者在公开插件配置的 options 中设置 `skillMaintenance: true`。默认 false；不从会话文本推断，也不提供让模型自行切换的工具。该选项只放开 Skill 写入，其余禁令不变。配置完成后核对实际插件 options 是否生效，避免重复注册同一插件。

### 有限覆盖

这是高置信模式匹配，不是 Shell 解析器或安全沙箱。未匹配正常放行；不保证覆盖编码拼接、外部脚本内容、相对目标配合 cd、子进程、所有 MCP 参数或新工具名称。不会遍历依赖、读取平台运行介质或扫描所有脚本，也不会阻止普通文件写入仅因正文包含禁词。没有平台介质清单，因此首版不拦所有 jar/unzip 操作。

### 只读 sed 误拦修正（2026-11-19）

- `sed` 原地修改按直接命令的选项参数识别，不再将路径中的 `-integration` 或 `-e/-f` 参数中的 `i` 误判成 `-i`。
- 保留对 `-i`、组合 `-ni`、备份后缀、`--in-place`、输出重定向及复合命令中实际写入的拦截；不取消内部实例访问等原有规则。
- 仍是窄规则，不解释任意 Shell 包装、动态展开或引号内的命令分隔符，不是完整 Shell 安全解析器。
- 已运行的 OpenCode 实例需要由操作者重新加载插件或重启后使用新规则；静态与模拟 Hook 回归不等于真实会话已生效。

### 验证状态

- 规则单测、模拟 V2 宿主的权限拒绝、shell 替换后的原命令不执行检查均通过。
- **当前工作台验证 opencode 2.2.5**（独立端口 spike PASS）：项目本地插件按现有自动发现方式加载，`plugin.ready` 产生且 V2 hooks 可用；能力包不维护 opencode 版本矩阵，遵循“一个工作台版本 ↔ 一个 opencode 版本”的支持策略。
- 尚未完成真实会话端到端的 edit/browser/MCP 拒绝测试，不能宣称这些入口已全部验证。

公开 Hook 契约参考：https://opencode.ai/docs/build/plugins/server

## 规则保留 `skill-compaction-policy.js`

- `ctx.session.hook("compaction")`：压缩时追加 P0/P1/P2/P3 自定义摘要。
- `ctx.session.hook("context")`：每次模型请求重新注入结构化 P0 规则。
- P0/P1 清单：`.opencode/plugins/config/skill-priority.json`。
- 文件级策略：`.opencode/plugins/config/skill-compaction-policy.json`。

本项目不复制 OpenCode 运行时依赖；上下文注入不能替代执行前拦截。


## 原生测试迁移

浏览器测试由项目 `@playwright/test` 执行，旧 testing-guard 与 runner 输出管道门禁已移除。P0 禁令、工具源码访问边界与 skill-compaction-policy 保留。运行中的宿主需要重载插件后生效；本地回归不等于真实宿主已重载。
