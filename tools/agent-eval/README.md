# tools/agent-eval（工作台维护者自测评工具）

> **定位**：工作台维护者评估「开发 agent」的确定性评分工具，**不随应用分发**、**不进入任何 `npm test` / `npm run` 默认链路**、不进入应用能力包（替代原 `skill-test`，C4 重建最小骨架）。

## 用途

用固定用例 + 应用目录静态检查，评估一次开发 agent 产出的工作区是否满足基本要求（目录布局、页面落点、ui-check、fidelity、能力受管资产、AGENTS/P0）。评分是**确定性静态检查**，不依赖模型判定。

## 授权与真实模型边界

- **默认 dry-run**：只打印计划（用例清单/目标应用/输出目录），不写任何文件、不调用模型。
- 真实模式必须同时满足：
  1. 环境变量 `AGENT_EVAL_ALLOW_REAL_MODEL=1`；
  2. 显式 `--model <provider/model>`；
  3. 显式 `--app <应用目录>`；
  4. `--dry-run=false`（或 `--no-dry-run`）。
- 缺少授权/参数 → 拒绝并退出码 **2**。
- **本工具自身不调用 opencode/模型**：真实模型会话由维护者用工作台/opencode 另行执行；本工具对**产出目录**做确定性评分，并在结果中记录 `model`。真实模型执行本轮（C4）未验证。

## 用法

```bash
# 默认 dry-run（推荐）
node tools/agent-eval/run.mjs --dry-run --json
node tools/agent-eval/run.mjs --cases tools/agent-eval/cases --json

# 示例：对真实模型产出的应用目录评分（需授权；本轮未执行）
AGENT_EVAL_ALLOW_REAL_MODEL=1 node tools/agent-eval/run.mjs \
  --app <应用目录> --model <provider/model> --dry-run=false --out <输出目录>
```

参数：`--cases <dir>`、`--app <dir>`、`--out <dir>`、`--model <provider/model>`、`--dry-run`（默认 true）、`--json`。

## 产物目录

- 默认 `%TEMP%/adw-agent-eval/`（`os.tmpdir()`），仅在真实模式写结果 JSON；
- 不写仓库、不写应用目录；不记录凭据、聊天正文或文件内容（只记录用例结果与路径/摘要）。

## 用例

`cases/*.json` 字段：`id` / `title` / `description` / `expect`。`expect` 支持：

| 字段 | 含义 |
| --- | --- |
| `files` | 相对应用根必须存在的文件 |
| `absentPaths` | 相对应用根必须不存在的路径/目录 |
| `dirsNonEmpty` | 必须存在且至少 1 个文件的目录 |
| `uiCheckStatus` | `docs/design/ui-check.md` 状态：`missing` / `skeleton` / `filled` |
| `fidelity` | `{ file, maxFail?, maxWarn?, requireCheckIds? }`：读取指定 fidelity JSON（如 `.agent-eval/fidelity.json`） |
| `capabilityAssetsIntact` | `docs/capabilities.json` 的受管文件存在且 sha256 一致 |
| `agentsBlocks` | AGENTS.md 必须包含的受管区块（`base`/`workbench`/`capabilities`/`user`） |
| `skillPriority` | `.opencode/plugins/config/skill-priority.json` 存在 |

## 自测

```bash
node --test tools/agent-eval/self-test.mjs
```

自测使用合成临时目录，不读取真实 `projects/`、不调用模型。

## 已知限制

- 评分只覆盖静态可判定项；页面视觉还原、交互正确性、构建/运行结果不在本工具范围。
- 真实模式没有内建模型执行器（C4 最小骨架）；`--model` 只用于标注与授权。
- 不使用第三方依赖（仅 Node 内置）。
