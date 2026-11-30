# C4 token 实测证据（2026-11-25）

> 静态 hook 实测；**未调用真实模型/opencode**。估算口径：CJK ≈ 1 token/字，ASCII ≈ 1 token/4 字（**估算，不是 tokenizer 实测**）。
> 不修改 `skill-compaction-policy.js` / `skill-priority.json` / `skill-compaction-policy.json`。

## 命令

```bash
npx tsx backend/scripts/measure-token-budget.ts
```

- 用真实插件 `templates/capabilities/eos-dev-kit/plugins/skill-compaction-policy.js`；
- stub ctx 捕获并在临时应用目录（`%TEMP%/adw-token-budget-*`）执行 `context` 与 `compaction` hook；
- 临时应用结构：基座 `AGENTS.base.md`（复制为 `AGENTS.md`）+ 能力入口 skill `eos-development-efficiency/SKILL.md` + kit 两个 config json；
- 能力目录复用后端真实文本构造函数 `backend/src/capabilities/catalog-text.ts`（`capabilityCatalogText` + 截断）。

## 结果（2026-11-25 实跑）

| 指标 | 字符 | 字节 | 估算 token | 预算（字符） | 结论 |
| --- | ---: | ---: | ---: | ---: | --- |
| P0 每请求注入（`session.context`） | **538** | 1050 | **327** | 2000 | 在预算内 |
| 压缩摘要（`session.compaction`，信息性） | 983 | 1935 | 603 | — | 仅记录 |
| 能力目录（`capabilityCatalogText`，截断后） | **111** | 207 | **64** | 2000 | 在预算内 |

- 插件 id：`eos-skill-compaction-policy`；能力包 `eos-dev-kit` v1.0.0；基座 `eos-app`。
- P0 注入内容 = 4 条 P0 规则原文 + 来源清单（AGENTS.md、eos-development-efficiency SKILL.md）。
- 能力目录文本示例：`已启用能力：eos-dev-kit（EOS 开发能力套件 v1.0.0）（基座 eos-app）。入口与路由见 docs/capabilities/index.md；开发前先按能力入口判断范围，再按需加载对应 skill。`

## JSON 输出（摘要）

```json
{
  "mode": "static-hook-measure",
  "plugin": "eos-skill-compaction-policy",
  "budget": { "capabilityCatalogChars": 2000, "p0PerRequestChars": 2000 },
  "p0PerRequest": { "hook": "session.context", "chars": 538, "bytes": 1050, "estimatedTokens": 327, "limit": 2000, "withinBudget": true },
  "compactionSummary": { "hook": "session.compaction", "chars": 983, "bytes": 1935, "estimatedTokens": 603 },
  "capabilityCatalog": { "chars": 111, "bytes": 207, "estimatedTokens": 64, "limit": 2000, "withinBudget": true }
}
```

## 结论

- 能力目录远低于 2000 字符预算（111 字符，约 64 估算 token），无需收紧；
- P0 每请求注入 538 字符（约 327 估算 token），在 2000 字符预算内；
- 压缩摘要是信息性指标，不设预算；policy/config 未修改；
- **未验证**：真实 tokenizer 计数、真实模型会话中的实际上下文占用（本轮不调模型）。
