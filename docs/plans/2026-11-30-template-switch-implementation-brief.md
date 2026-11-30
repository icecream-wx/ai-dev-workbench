# 模板切换（需求 / 设计）实施单（2026-11-30，待评审）

> 状态：**实施单，待评审；未开始编码**。
> 范围：需求视图「切换需求模板并重写文档」+ 设计视图「切换设计模板（风格 / 类型·pack）」。
> 开发视图不加入口，保持现有逻辑；能力/skill/MCP 不做动态修改。
> 本文不含代码改动；评审通过后按 B1—B4 派唯一实施会话。

## 0. 一页结论

- **需求模板切换**：任意时刻（无 Agent 回合时）可直接切换；后端更新绑定/frontmatter/模板 skill，agent **整篇重写** `requirements.md`；保留业务事实与 EP/US ID；**不触发设计同步**；无备份/无撤销；校验结果只在聊天/界面展示，不写进文档。
- **设计模板切换**：
  - **只换风格**（同 pack/type）：只更新 design-system/style/assets/tokens，**`pages.json` 不动**，不需要 agent。
  - **换应用类型 / pack**：更新 design-system + 模板资产/skill 后，agent **按新模板重新生成整个 `pages.json`**（pages-only，逻辑与首次生成设计一致）；`entities.json`、`api-design.md` **只读且必须不变**；页面 id 由生成结果自然决定，**不做 id 稳定性特殊处理**。
- 两类切换都：**Agent 回合运行中禁用**；自定义设计 pack 只列已发布；无备份文件。
- 实现方式：新增两个内部 command（`switch-requirements-template`、`regenerate-design-pages`）+ 两个切换/校验 API；前端加选择器与进度；不新增用户可见的默认命令按钮。

---

## 1. 已确认决策

| # | 决策 |
| --- | --- |
| 1 | 需求模板：直接切换并重写，不备份、不撤销；每次重新生成 |
| 2 | 需求重写：内容强行并入新模板最接近章节；**不写“来自旧模板/待确认”迁移说明**；只输出模板内章节 |
| 3 | 需求重写：不自动同步设计（entities/pages/api-design 不动） |
| 4 | 需求/设计切换：有 agent 回合在跑时禁用（前后端都拦） |
| 5 | 不保留多份需求文档/页面集备份；不建 `.history` |
| 6 | 设计只换风格：仅 design-system/style/assets/tokens；`pages.json` 不动 |
| 7 | 设计换类型/pack：按新模板**完整重新生成页面集**；`entities.json`、`api-design.md` 不变 |
| 8 | 设计缺页面类型：按现有 `adw-design-artifacts` 规则，用最接近的通用配方兜底（不写 catalogRef/blueprint），不阻断 |
| 9 | 页面 id：跟随重新生成结果，**不做保持/兼容逻辑**；只校验正确性 |
| 10 | 开发视图不加切换入口；开发期能力/skill/MCP 保持现状 |

---

## 2. 现状与影响面（代码事实）

### 2.1 需求模板

- 绑定：`apps.requirement_template_id`；创建应用时确定（`backend/src/apps/routes.ts`、`scaffold.ts`）。
- 文档：`docs/requirements/requirements.md`，单文档；frontmatter 只有 `title`/`template`（`backend/src/requirements/doc-file.ts`）。
- 模板使用：
  - 创建/文档缺失时 `renderRequirementsMarkdown(template, …)` 渲染骨架（`backend/src/templates/render.ts`）；
  - 应用内 `adw-template-req-<id>` skill（`backend/src/templates/distribution.ts#writeRequirementTemplateSkill`）；
  - `syncAppTemplates` 写新 skill 并清理旧 skill。
- frontmatter `template` 用于模板删除保护（`requirementDocTemplateOf`）。
- 目前**没有切换 API/UI**；`TemplateLibraryDialog` 只是全局模板 CRUD。
- 现有 `update-requirements` command 要求“不要整篇重写”，不能直接复用。

### 2.2 设计模板

- 绑定：`app_settings` 三键 `app.<id>.design.pack|applicationType|style`；`PATCH /api/apps/:id/design-system` 目前只写选择（`backend/src/apps/design-system.ts#updateAppDesignSelection`）。
- 资产同步：`ensureWorkspaceAssets` → `writeDesignSystemWorkspace`（`docs/design/design-system.json` + `docs/design/template/**`）+ `syncAppTemplates`（`adw-template-proto-<type>` skill）。**要等下次打开应用/发消息才同步**。
- 设计视图：`design-template-badge` / 「模板页面库」打开 `DesignTemplateCenter mode="browse"`；`mode="picker"` 已由新建应用使用（`NewAppDialog`），可直接复用。
- `updateAppDesignSystem` 前端已定义但**无调用**。
- `pages.json`：页面集 = Epic + 页面契约（`recipe/catalogRef/blueprint/columns/filters/rowActions/toolbarActions/selection/pagination/form/tree/subTables/components/actionTargets`）。
- `entities.json` / `api-design.md` 与模板无关。
- 生成入口：`DesignView.runGenerate()` → `runCommand('generate-design')`；agent 加载 `adw-design-artifacts` + `adw-api-design` + `adw-template-proto-<type>`，同轮生成三份设计文件并跑 validator。
- 缺页面类型规则（现有 skill）：不写 `catalogRef`/`blueprint`，`recipe` 用最接近的通用配方，并在 `design-brief.md` 说明。

---

## 3. 需求模板切换

### 3.1 交互

- 需求视图工具栏新增「**切换模板**」（与「模板库」并列）。
- 打开选择器：列出 `stage=requirements` 的模板（内置 + 私有），当前项高亮；显示名称/分类/章节数/描述。
- 选中即执行（无二次确认、无备份）；有 Agent 回合时按钮禁用，并提示“当前有任务在运行”。
- 文档不存在/仅骨架：直接按新模板渲染骨架（不调模型）；否则走重写流程。
- 同模板：no-op（提示“已是当前模板”）。

### 3.2 API

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| `PATCH` | `/api/apps/:id/requirement-template` | body `{templateId}`；校验、更新绑定/frontmatter/skill；返回 `{template, command, baseline, warnings}`；`409 agent-busy` / `400` 非法 |
| `POST` | `/api/apps/:id/requirement-template/validate` | body `{templateId}`；用切换前 baseline 校验新文档；返回 `{ok, issues[], summary}` |

- `command` 固定为 `switch-requirements-template`（前端用内部命令通道发送）。
- `baseline`（**只存统计，不存全文**）：旧模板 id、EP/US ID 列表、h2/h3 标题、字符数；后端内存保存（TTL 2h）供 validate 使用；同时返回给前端用于展示（可选）。

### 3.3 后端步骤

```text
1. 校验应用/模板（stage=requirements；模板存在）
2. assertNoActiveRun(appId) → 409
3. 读取旧文档：
   - 不存在：按新模板渲染骨架 → 更新绑定/frontmatter/skill → 返回（无需 agent）
   - 存在：提取 baseline（template/IDs/headings/chars）
4. 更新 apps.requirement_template_id
5. 更新 frontmatter template=<newId>（title 不变；若 frontmatter 缺失则补）
6. syncAppTemplates(appId)（新 skill；清理旧 skill）
7. 保存 baseline（内存，TTL）
8. 返回 { template, command: 'switch-requirements-template', baseline }
```

### 3.4 Agent 指令（新 command）

新增 `templates/agent/commands/switch-requirements-template.md`（内部命令，不加入 `view-commands` 默认按钮）：

```text
【模板切换 · 需求文档重写】
工作台已将本应用的需求模板切换为当前 frontmatter 的 template。
1. 先读 .opencode/skills/adw-template-req-<id>/SKILL.md 与 assets/template.md（新模板唯一权威）。
2. 读现有 docs/requirements/requirements.md（旧内容）。
3. 按新模板章节完整重写 requirements.md（模板切换允许整篇重写，不是增量）。
4. 保留全部业务事实、范围、角色、Epic/Story 的 ID 与标题、功能规则、非功能、验收标准；不得新增无关业务。
5. 只输出新模板定义的章节；不得新增模板外章节；不得写“来自旧模板/待确认”等迁移说明；无法直接对应的内容并入最接近章节。
6. frontmatter 保持 title，template=<id>；不要写 module/order。
7. 不修改 docs/design/**、code/**、.opencode/**；不执行 git。
8. 完成后中文汇报：章节映射、Epic/Story 是否变化、未确认项（只放汇报，不写文档）。
```

- 命令无参数；模板 id 从 frontmatter/当前 skill 推导。
- 若 agent 找不到新模板 skill：报告失败，不猜测。

### 3.5 校验（`validate`）

| 校验 | 规则 | 级别 |
| --- | --- | --- |
| frontmatter | `template` == 新模板；只有 `title`/`template` | error |
| 必填章节 | 新模板 `required` 章节按 title/level 存在 | error |
| 模板外章节 | h2/h3 只允许模板章节 + `EP-xxx`（h3）；h4 只允许 `US-xxx` | error（列前 10） |
| EP/US ID | 旧 ID 全部保留；缺失=error；新增=warning；疑似重编号=error | error/warning |
| 内容量 | 新字符数 < 旧 50% → warning | warning |
| 旧模板说明 | 文档中不得出现“来自旧模板/迁移/待确认”迁移说明 | warning |
| baseline 丢失 | 只能做模板/章节/额外章节校验，提示无法比对旧 ID | warning |

- 校验结果只在聊天/界面展示；不写入文档。
- 有问题 → 复用「让 AI 修」：填充修复 prompt（列出 issues），由用户发送或自动发送（按现有「让 AI 修」交互）。

### 3.6 边界

- 有运行中 Agent → 409；前端按钮 disabled。
- 模板被删除/不存在 → 400，不切换。
- 旧模板已删除（应用回退默认）→ 以当前 frontmatter/默认模板为旧基线。
- 旧文档只有骨架（与旧模板渲染结果一致）→ 直接渲染新骨架，不调模型。
- 旧文档非常大 → 重写可能超时；失败后再次切换/让 AI 修。
- 不建 `.history`/备份；只有 baseline 统计在内存。

### 3.7 测试

- 单测：绑定/frontmatter/skill 同步、旧 skill 清理、baseline 提取、同模板 no-op、骨架重渲染、并发守卫、各校验规则（必填/额外章节/ID 缺失/新增/重编号/内容量）。
- e2e：切换后 frontmatter/skill/文档更新；EP/US 保留；设计文件 hash 不变；运行中 409/按钮禁用；文档外章节被校验拦截。

---

## 4. 设计模板切换

### 4.1 两种模式

| 输入变化 | 模式 | 动作 |
| --- | --- | --- |
| pack/type 不变，仅 style 变 | `style-only` | 更新 design-system/style/assets/tokens；`pages.json` 不动；无 agent |
| pack 或 applicationType 变 | `regenerate-pages` | 更新 design-system + 模板资产/skill；agent 只重写 `pages.json`；entities/api 只读 |

- 自定义 pack 只列**已发布**。
- 有 Agent 回合 → 409；前端禁用。

### 4.2 交互

- 设计视图工具栏新增「**切换模板**」（与「模板页面库」并列）。
- 打开 `DesignTemplateCenter mode="picker"`（复用现有选择器），传入当前 selection。
- 选择器内提示：
  - 只换风格：不会重写页面集；
  - 换应用类型/pack：将按新模板重新生成页面集，实体/接口不变。
- 选中即执行（无备份）；进度在聊天/设计视图显示；完成后刷新。

### 4.3 API

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| `POST` | `/api/apps/:id/design-system/switch` | body `{pack?, applicationType?, style?}`；识别模式；返回 `{mode, designSystem, command?, baseline?, warnings}` |
| `POST` | `/api/apps/:id/design-system/switch/validate` | body `{mode, baseline?}`；校验 pages/entities/api；返回 `{ok, issues[], designSystem}` |

- 保留现有 `PATCH /design-system` 行为（只写选择），避免破坏现有测试；切换走新 `POST /switch`。
- `mode=style-only`：**同步完成**，返回新 designSystem，无 command。
- `mode=regenerate-pages`：返回 `command: 'regenerate-design-pages'` + baseline（entities/api hash；内存保存全文供恢复）。

### 4.4 后端步骤（type/pack）

```text
1. 校验选择（pack/type/style；自定义 pack 必须已发布）
2. assertNoActiveRun(appId) → 409
3. 读取旧 selection，判定模式
4. 写 selection；writeDesignSystemWorkspace(appDir, selection)；syncAppTemplates(appId)
   （立即同步，不等下次打开应用）
5. 内存快照 entities.json / api-design.md 全文（TTL 2h）
6. 计算 baseline hash；返回 command + baseline
7. 前端发送 command，等待终态
8. validate：
   - entities/api hash 与 baseline 不一致 → 用内存快照写回 + error
   - pages.json schema/refs 校验（复用 readArtifacts 解析）
   - pageSet.epic 必须存在于需求 Epic
   - columns/filters/form/tree/subTables 字段 code 必须存在于 entities
   - actionTargets 目标存在且同页面集
   - page ids 唯一；recipe 合法
   - 缺页面类型：允许（最接近配方兜底），不阻断
9. 更新 tokens.json（按新 style 重新生成）
10. 返回 designSystem + issues；前端刷新
```

### 4.5 Agent 指令（新 command）

新增 `templates/agent/commands/regenerate-design-pages.md`（内部命令）：

```text
【模板切换 · 页面集重新生成】
工作台已将设计模板切换为当前 docs/design/design-system.json 的 pack/applicationType/style。
1. 先读：
   - docs/design/design-system.json 与 docs/design/template/<type>/**（新页面库/结构/风格）
   - .opencode/skills/adw-template-proto-<applicationType>/SKILL.md
   - docs/requirements/requirements.md（页面集 = Epic）
   - docs/design/entities.json、docs/design/api-design.md（只读）
   - docs/design/pages.json（旧页面集，仅参考；需按新模板重新生成）
2. 只重写 docs/design/pages.json；不得修改 entities.json、api-design.md、design-brief.md、code/**、.opencode/**。
3. 页面集 = Epic；页面按需求生成；页面 id 自然生成且唯一。
4. 新模板有对应页面：写 catalogRef/blueprint/recipe；没有：不写 catalogRef/blueprint，recipe 用最接近的通用配方（与 adw-design-artifacts 规则一致）。
5. actionTargets 同轮生成；字段引用使用 entities 的字段 code。
6. 运行 pages validator（adw-design-artifacts/scripts/validate.mjs）；errors 必须清零。
7. 汇报：页面→模板映射、兜底页面、未确认项（只放汇报，不写文档）。
```

### 4.6 entities/api 保护

- 切换前读取两份文件全文，存内存（TTL 2h）。
- 校验时 hash 不一致 → **写回快照**，返回 error；页面集结果视为失败，提示重试。
- 后端重启导致快照丢失 → 只能报告“无法恢复”，不静默放过。
- 不创建备份文件。

### 4.7 过期/派生产物

| 产物 | 处理 |
| --- | --- |
| `tokens.json` | 按新 style 重新生成（工作台写） |
| `prototypes/*.png` | 设计 hash 变化 → 显示“原型已过期”，用户「重新导出」（不自动） |
| `ui-check.md` | 不自动改；提示“设计模板已切换，需重新核对”（非阻断） |
| `design-brief.md` | **不改**（按“只重新生成页面集”）；已知会陈旧，后续可让 AI 补 |
| `entities.json` / `api-design.md` | 不变（快照保护） |

### 4.8 测试

- 单测：模式识别（style-only / type / pack）、PATCH 兼容、切换同步（design-system/assets/skill）、style-only 不改 pages、type 切换返回 command/baseline、entities/api 快照与回滚、校验（epic/字段/actionTargets/recipe/页面 id 唯一/兜底）、自定义 pack 未发布拒绝、并发守卫。
- e2e：设计视图切换风格（pages 不变、预览变）；切换类型（stub agent 写新 pages；entities/api hash 不变；页面集更新；PNG 过期提示）；运行中禁用；开发视图无入口。

---

## 5. 并发守卫（两类切换共用）

- 后端 `assertNoActiveRun(appId)`：
  - 取该应用所有 `status='active'` 的会话；
  - 对有 `opencode_session_id` 的会话，调用 opencode `session.get` + `session.context`，用现有 `sessionCompletion` 判定；
  - 任一会话返回 `null`（运行中/等权限）→ `409 {code:'agent-busy'}`；
  - opencode 不可用/超时（2s）→ `503`（fail-closed），提示稍后重试；
  - 无活跃会话/全部终态 → 放行。
- 前端：`chatBusy` / `agentActive` 时按钮禁用，展示原因。
- 多实例：当前单实例；未来需要 Redis/DB 共享运行状态（非本期）。

---

## 6. 文件级改动清单

### 6.1 后端

| 文件 | 改动 |
| --- | --- |
| `backend/src/requirements/switch.ts`（新） | 绑定切换、frontmatter、skill 同步、baseline、validate |
| `backend/src/apps/design-switch.ts`（新） | 模式识别、立即同步、entities/api 快照、command/baseline、validate、tokens |
| `backend/src/dev/active-run.ts`（新） | `assertNoActiveRun`（opencode + sessionCompletion） |
| `backend/src/apps/routes.ts` | 新增 4 个端点（requirement switch/validate、design switch/validate） |
| `backend/src/chat/service.ts` | `APP_EXPECTED_COMMANDS` 6 → 8（新增两个内部命令） |
| `backend/src/templates/distribution.ts` | 命令复制自动；如有期望清单同步 |
| 测试 | `requirements/switch.test.ts`、`apps/design-switch.test.ts`、`dev/active-run.test.ts`；`backend/package.json` test 列表 |
| 脚本 | 新增 `backend/scripts/template-switch-e2e.ts` + `e2e:template-switch` |

### 6.2 模板/命令

| 文件 | 改动 |
| --- | --- |
| `templates/agent/commands/switch-requirements-template.md`（新） | 见 §3.4 |
| `templates/agent/commands/regenerate-design-pages.md`（新） | 见 §4.5 |
| `backend/scripts/verify-agent-assets.ts` / `workspace-smoke.ts` | 期望 command 6→8 |
| `backend/scripts/p2-e2e.ts` / `p3-e2e.ts` | 断言命令清单/数量如涉及 |

### 6.3 前端

| 文件 | 改动 |
| --- | --- |
| `frontend/src/workbench/RequirementTemplatePickerDialog.vue`（新） | 需求模板选择器（当前高亮、分类/章节数） |
| `frontend/src/workbench/RequirementsView.vue` | 「切换模板」按钮 + 流程（PATCH → 内部命令 → waitForTerminal → validate → refresh） |
| `frontend/src/workbench/DesignView.vue` | 「切换模板」按钮 + 复用 `DesignTemplateCenter mode="picker"` + 流程 |
| `frontend/src/workbench/AgentChatPanel.vue` | 允许发送内部命令（不要求在 `view-commands` 中） |
| `frontend/src/workbench/api.ts` | 新 API 客户端 |
| `frontend/src/shared/design-system-api.ts` | switch API |
| `frontend/src/workbench/template-switch-helpers.js`（新） | 纯函数：模式提示、issue 文案、baseline 摘要；`.test.mjs` |

### 6.4 文档

- 本实施单；`docs/plans/README.md` 索引；`docs/STATUS.md` 记录（实施后）。
- 实施完成后更新 `AGENTS.md`（命令数 6→8、模板切换行为）与 `README.md`。

---

## 7. 分批

| 批 | 内容 | 验收 |
| --- | --- | --- |
| **B1 需求切换后端** | 绑定/frontmatter/skill、baseline、并发守卫、命令文件、validate、单测 | `npm test --prefix backend`；fixture 切换成功；skill 新旧正确；校验规则覆盖 |
| **B2 需求切换前端** | 选择器、按钮、命令发送、等待终态、校验展示、刷新、禁用 | `e2e:p2` + 新增断言；前端单测 |
| **B3 设计切换后端** | 模式识别、立即同步、entities/api 快照、命令文件、validate、tokens、单测 | style-only 不改 pages；type 返回 command；快照回滚；校验覆盖 |
| **B4 设计切换前端 + e2e** | DesignView picker/按钮、进度、过期提示、开发视图不变；`e2e:template-switch` | 风格切换预览变/pages 不变；类型切换 pages 重生成/entities-api 不变；运行中禁用 |

> 估时：B1 3—4 人日，B2 2—3，B3 4—5，B4 3—4；合计约 **12—16 人日**（含测试）。

---

## 8. 测试矩阵（实施时按实际跑）

| 命令 | 用途 |
| --- | --- |
| `npm test --prefix backend` | 单测（新模块 + 回归） |
| `npm test --prefix frontend` | 前端纯函数回归 |
| `npm run typecheck --prefix frontend` / `check:vue` / `build` | 前端 |
| `npm run build --prefix backend` | 后端 |
| `npm run smoke:workspace` / `smoke:assets` | 工作区资产/命令清单 6→8 |
| `npm run e2e:p2` / `p3` / `p4` / `p7-6a` / `p7-7c` | 回归 |
| `npm run e2e:template-switch`（新） | 两类切换：成功/校验/并发/风格 vs 类型 |
| `npm run validate:capabilities` | 模板/能力包未被破坏（如涉及） |

约束：临时目录 + 独立端口 + stub opencode；不调真实模型；不启停真实 3300/4771。

---

## 9. 风险 / 非目标 / 验收

### 9.1 风险

| 风险 | 对策 |
| --- | --- |
| 无备份，模型重写可能丢细节/加章节 | 指令 + 校验（ID/必填/额外章节/内容量）+ 「让 AI 修」；不写迁移说明 |
| 模型改 entities/api | 内存快照 + hash 校验 + 写回；失败即报错 |
| baseline/快照丢失（后端重启） | 降级为部分校验；设计切换报告“无法恢复”；后续可换 DB/Redis |
| 运行中判定依赖 opencode | 2s 超时 fail-closed；前端同样禁用 |
| 页面 id 变化导致 PNG/ui-check 过期 | 标记过期；重新导出；提示重新核对（接受） |
| 设计模板缺少页面类型 | 现有最接近配方兜底，不阻断 |
| 新增命令影响资产清单 | 同步 expectedCommands 6→8、smoke/e2e 断言 |

### 9.2 非目标

- 不做备份/撤销/版本历史。
- 不做需求与设计自动同步（需求切换不碰设计；设计切换不碰需求）。
- 不做开发视图切换；不动能力/skill/MCP。
- 不做多实例运行状态共享（后续）。
- 不做模板切换记录表。

### 9.3 验收

1. 需求视图任意时刻（无运行中任务）可切换模板；文档按新模板重写；业务事实/EP/US 保留；设计文件 hash 不变；无备份文件；文档无迁移说明。
2. 设计视图：
   - 只换风格：`pages.json` 不变；预览/风格/资产更新；PNG 过期提示；
   - 换类型/pack：`pages.json` 按新模板完整重生成；entities/api hash 不变；缺页面类型按通用配方兜底；PNG 过期提示；
   - 开发视图无切换入口。
3. 运行中切换返回 409/按钮禁用。
4. 单测/前端/后端构建/既有 e2e 回归通过；新增 e2e 通过。

---

## 10. 评审检查点

- [ ] 需求重写的“整篇重写 + 不写迁移说明 + 只输出模板章节”是否符合预期？
- [ ] 需求切换不做设计同步、只做校验提示，是否接受？
- [ ] 设计 style-only 与 type/pack 两种模式的分界是否清楚？
- [ ] 设计 type/pack 采用 **pages-only 重新生成**、entities/api 只读+快照保护，是否接受？
- [ ] 页面 id 不做兼容、下游产物标记过期，是否接受？
- [ ] 新增两个内部命令（不进默认按钮）与 expectedCommands 6→8，是否接受？
- [ ] baseline/快照仅在内存（单实例），是否接受？
