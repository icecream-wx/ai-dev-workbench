# D2 · 开发信息单卡 + 右侧详情浮层（2026-11-25，待评审）

> 范围：开发视图右侧由 D1 的「设计参考/会话/文件变化/工作区」四张独立折叠卡，改为**一张「开发信息」卡 + 4 行类目 + 右侧非模态详情浮层**；文件变化按路径聚合 `+A -D`，详情全量列表 + 滚动 + 刷新。
> 约束：只改开发视图前端（`DevView.vue` + 纯函数/单测 + e2e/截图脚本）；不改后端/API/DB/模板/能力包；无新增依赖、无 git、不调模型、不启停真实实例、不读写真实 `data/`/`projects/`/`.env`。

## 1. 交互设计

### 1.1 右侧单卡

- 四张 section 合并为 `.dev-info-card`（`data-testid=dev-info-card`）：
  - 头部：标题「开发信息」+ 状态/摘要 chip（`dev-info-summary`，如 `运行中 · 8 文件` / `未开始 · 0 文件`）+ 折叠按钮 `dev-info-toggle`（`aria-expanded`）。
  - 默认展开、不持久化（每次进入默认展开）；收起后仅保留同一行（标题 + chip + 展开按钮），即胶囊形态。
  - 行数固定 4，主卡高度不随文件数增长。
- 4 行均为按钮（`aria-haspopup="dialog"`，`aria-expanded` 表示对应详情是否打开）：
  - `dev-info-row-design`：设计参考，摘要 `N 页面集 · M 页` / `未生成`，状态点按 ui-check（ok/warn/neutral）。
  - `dev-info-row-sessions`：会话，摘要 `运行中 / 本轮完成 / 只读 · N 消息 · M 工具`，状态点复用会话状态色。
  - `dev-info-row-files`：文件变化，摘要 `无变化` / `N 个文件 · +A -D`。
  - `dev-info-row-workspace`：工作区，摘要 `docs/ · AGENTS.md`。
  - 行 hover/focus/active 有背景反馈；行标题/摘要均带 tooltip。

### 1.2 详情浮层

- `Teleport` 到 body 的 `dev-info-panel`（`role=dialog`、`aria-modal=false`）：
  - 桌面：非模态右侧浮卡（宽 400、`top: 60px`、`max-height: calc(100vh - 80px)`、内部滚动、圆角/边框/阴影）。
  - **位置偏差**：`right: calc(280px + 12px)`，即贴在右侧信息卡左边；若整栏收起则 `right: 12px`。原因是 `right: 12px` 会被 280px 右侧栏完全遮住，无法点击另一行切换；该实现仍为右侧浮卡、非模态。
  - ≤1024：全高右侧抽屉（`drawer` 类，宽 `min(420px, 92vw)`）+ 半透明遮罩 `dev-info-mask`；Esc/关闭/遮罩退出。
- 一次只开一个：点击其它行切换内容；再次点击当前行关闭。
- 关闭方式：`dev-info-panel-close`（`×`）、Esc、点击浮层外；整栏收起/切换会话/新建/恢复/归档/切换应用/窄屏布局变化时关闭。
- Esc 优先级：有详情浮层先关浮层；没有浮层才执行原有抽屉关闭逻辑。
- 头部：标题 + 计数/状态；会话面板头部「刷新/新会话」，文件面板头部「刷新」（`dev-info-panel-refresh`），设计面板保留原操作按钮；body 独立滚动。

### 1.3 各详情内容

- 设计参考：沿用应用类型/视觉风格/页面库/Epic/页面集/实体/接口/ui-check/蓝图根 + 软门禁说明 +「查看设计/检查一致性/打开模板中心」+ fidelity 报告；`dev-design-ref`、`dev-fidelity-*` 等 testid 不变。
- 会话：沿用 dl（标题/状态/视图/模型/开始/耗时/消息/工具/上下文/Token）+ 刷新/新会话。
- 文件变化：全量列表（最多 200，超出头部提示「仅显示最近 200」）+ 逐行路径/模式/`+A -D`（0 省略）；`dev-file-changes` 列表固定可视高度约 236px 并纵向滚动。
- 工作区：沿用需求/设计/约定路径与说明。

### 1.4 保留 D1

- 「显示思考」开关默认关闭、折叠块「思考（模型原文）」与 testid 不变。
- 接口修复等待 Agent 终态（`AgentChatPanel`/`DesignView`）未改。
- `dev-status`、`dev-design-ref`、`dev-file-changes`、`dev-fidelity-*` 等 testid 保留（内容位置改为详情浮层）。

## 2. 文件变化聚合

新增纯函数 `frontend/src/dev/dev-files.js`：

- `aggregateChangedFiles(steps)`：
  - `item.diff.path` → 路径；模式取 diff（`create` → 新建，其余 → 修改），`added/removed` 累加（同路径多次出现）。
  - 无 diff 的 `write/edit/patch/multiedit/apply_patch` + `target` → 路径，行数记 0；同路径已有 diff 时不覆盖行数。
  - Map 插入顺序，结果确定。
- `summarizeChangedFiles(entries, limit=200)`：`{ total, added, removed, truncated, shown }`，`shown` 为最近 200 条。
- `fileDeltaLabel(entry)`：`+A` / `-D` / `+A -D`（0 省略；全 0 为空串）。
- `changedFilesSummaryLabel(summary)`：`无变化` / `N 个文件 · +A -D`。
- 单测 `dev-files.test.mjs`（6 项）：同路径累加、无 diff 写入、已有 diff 不被覆盖、空/非法输入、200 上限与 `shown`、摘要/行数文案。

## 3. 测试与实跑

| 命令 | 结果 |
| --- | --- |
| `npm test --prefix frontend` | **245/245 pass**（原 239；+6 dev-files） |
| `npm run typecheck --prefix frontend` | 通过（vue-tsc） |
| `npm run check:vue --prefix frontend` | 通过 |
| `npm run build --prefix frontend` | 成功（vite，exit 0） |
| `npm test --prefix backend`（临时 `RG_DATA_DIR`/`RG_PROJECTS_DIR`、`OPENCODE_AUTO_START=false`） | **298/298 pass**（后端源码未改） |
| `npm run e2e:p4 --prefix backend` | **191 条断言**（D1 为 159；重写单卡/4 行/详情/切换/关闭/胶囊 + 文件详情滚动/`+A -D`/刷新 + 1024/768/390 详情抽屉） |
| `npm run e2e:p2 --prefix backend` | 105（回归） |
| `npm run e2e:p3 --prefix backend` | 177（回归） |
| `npm run e2e:p7-3b --prefix backend` | 87（回归） |
| `npm run e2e:api-design --prefix backend` | 30（回归） |
| `npm run e2e:p7-6a --prefix backend` | 21（设计详情改为先开浮层，断言不变） |
| `npm run e2e:p7-7c --prefix backend` | 118（同上） |
| `npx tsx scripts/ui3b-shots.ts`（`UI3B_SHOTS_DIR` 指向临时目录） | 23 张截图 / 22 次无溢出 / 27 次口径测量；`.dev-info-card` 卡片口径通过 |

### e2e 断言要点（p4）

- 单卡 + 4 行存在；默认展开、默认无详情、默认不渲染设计正文。
- 打开文件详情 → `dev-info-panel` 仅一个、刷新/关闭存在；点击另一行切换且旧内容隐藏、行 `aria-expanded` 正确。
- Esc / 点击浮层外 / `×` 关闭；主卡收起后只保留胶囊行（`开发信息` + `未开始` + `0 文件`），再展开恢复 4 行。
- 设计详情内 `dev-design-ref`、ui-check、fidelity 操作仍可用（p7-6a/p7-7c 同步改为先开设计详情）。
- 多文件 fixture（8 文件 + 需求文档）→ 主卡行 `N 个文件 · +A`、详情 `+A -D` 汇总、逐文件 `.file-delta` ≥ 8、列表 `scrollHeight > clientHeight`、高度受控、刷新后仍全量。
- 思考开关回归：默认不渲染、打开为折叠块、展开见原文与语言提示、再关闭不渲染。
- 矩阵 1024/768/390：详情以右侧抽屉（贴右、宽 >300）+ 遮罩打开；Esc 先关详情、再关整栏抽屉。

## 4. 偏差与未验证

- **偏差 1**：详情浮层桌面 `right` 为 `292px`（并非 12px），避免遮挡 4 行导致无法切换；整栏收起时回到 12px。
- **偏差 2**：文件列表固定可视高度约 236px（约 7 行），而非「约 10—14 行」，以保证 8 文件 fixture 实际出现滚动并可断言；数据上限仍为 200，未引入虚拟滚动。
- **偏差 3**：p4 原「四卡独立折叠」断言整体替换为单卡/详情断言；`fidelity-e2e`、`custom-template-app-e2e`、`ui3b-shots` 因内容进入详情浮层同步更新（断言未削弱）。
- **未验证**：真实 3300/4771 人工验收（本轮只读核对，未启停）；真实模型下的文件行数/大量文件表现（仅 stub 8 文件）；实时 SSE 高频刷新时浮层内滚动位置保持（刷新只更新数据，不重置滚动位置，未做专项断言）。

## 5. 结束端口核对

- e2e/截图仅使用临时端口 3422/3423/3425/3427/3430/3438/3449 及对应 44xx harness；结束后 3400—3599 / 4400—4999 **无临时监听**（排除真实 4771）。
- **真实 3300/4771 只读核对（2026-11-25 结束）为在运行**：3300 PID **27844**、4771 PID **2452**，`GET /api/health` **200**；**非本轮启停**，本轮未对真实实例做任何写操作。
