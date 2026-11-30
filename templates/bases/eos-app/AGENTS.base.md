## 基座：EOS 9 应用

本应用基于 **EOS 9.0 + Spring Boot** 基座（`runtime: eos-9`），代码固定在：

- `code/backend/`：Java + Spring Boot 后端（`pom.xml`、`src/`、`sql/`、`tests/`）。
- `code/frontend/`：Vue 3 前端（webpack + Module Federation remote + standalone 双模式）。

目标：明确功能正常运行、界面美观且风格一致，同时保持实现简单、可维护，并减少无效探索。

## 开发约定

- 先了解与当前任务直接相关的项目约定、接口契约和现有组件用法；只读取完成任务所需的参考资料，不要求通读与开发无关的文档。
- 复用本地 PM 的公开契约与现有组件用法；平台保证组件本体，不重复实现平台能力。不探测平台源码或复制运行时。
- 前端优先复用 `code/frontend/src/components/PageTemplates/` 与宿主提供的 `pm-*` 组件，
  统一使用 `code/frontend/src/preferences/GlobalPreference.js`；缺少 pm-* 时停下说明，不自造同名组件。
- 后端遵守平台边界：不复制 AFCenter 请求运行时/附件适配，不直连平台内部实现；
  附件、字典、组织/人员/角色、工作流、低代码模型由平台提供。
- 先明确功能范围，直接实现。优先复用现有组件、公共样式和既有交互模式；不新增重复分类器、确认流程或通用框架。
- 修改应与现有代码结构和风格保持一致，优先采用清晰、局部、易维护的方案；避免引入不必要的依赖或抽象。
- 开发完成后运行与改动相关的检查或测试，修复由本次改动引起的问题；无法运行检查时，说明原因和未验证范围。
- 交付时简要说明改动内容、涉及文件以及已运行的检查；无法验证的部分如实说明，不猜接口、凭据或业务数据。

## 构建与运行

```bash
# 后端（code/backend）
mvn -o -q clean package
mvn -o -q dependency:build-classpath -Dmdep.outputFile=target/classpath.txt
java -cp "target/classes:$(cat target/classpath.txt)" com.primeton.gocom.lowcode.Application

# 前端（code/frontend）
npm install
npm run dev
npm run build:prod
```

依赖内部 Maven/npm 仓库、EOS 制品与 AFCenter 平台；这些是外部前提，未验证前不要宣称可构建或可运行。

## 配置与密钥

- 配置只写本应用工作区内的文件（`code/backend/src/...`、`code/frontend/setting.json`）。
- 未提供/未确认的值保持 `CHANGE_ME`；不要把真实 DB/邮件/Nacos/Redis/AFCenter 凭据写进仓库、聊天或报告。
- 平台地址、sys-key、应用 appId 等只在应用配置中出现；不要硬编码到业务代码。

## 能力与技能

- 开发方法 skill（`adw-frontend-implementation` 等）、需求/设计模板 skill 由工作台分发到 `.opencode/skills/`，是受管资源，不要修改。
- 页面/数据/平台/验收等能力 skill 由已启用的能力包提供；当前未启用时，按工作台方法 skill 执行。
- 能力与基座选择以 `docs/capabilities.json` 为准，索引见 `docs/capabilities/index.md`。
