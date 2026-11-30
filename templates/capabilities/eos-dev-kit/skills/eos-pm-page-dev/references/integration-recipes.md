# 按需接入配方

普通 CRUD 不涉及的能力不读、不加。这里只复用已固化契约，不提供猜测接口或宿主替代实现。

## 字典

输入：平台正式提供的字典编码、业务字段类型。缺编码时只记录缺口，不自行造码、插 AFC 表或硬编码业务枚举替代。

```vue
<PmSelectDict v-model="form.typeCode" :dict-type-code="dictTypeCode" />
```

保存 Code，显示名称；列表/详情需要字典映射时复用工程已有、契约明确的查询能力。mock 里的示例 Code 不代表平台字典已创建。正常验收一次选择→保存→编辑回显→列表/详情名称。

## 人员与机构

输入：单/多选、绑定 ID 或 Code、业务保存字段、回填来源和当前项目公开运行配置。值与事件细节先见 [field-types.md](field-types.md)；本节为授权源码提取的接入规则，不声称部署验证已完成。

```vue
<PmSelectUser v-model="form.ownerId" v-model:selected="ownerSelected" />
<PmSelectOrg v-model="form.orgId" v-model:selected="orgSelected" />
<PmSelectUser v-model="form.memberIds" v-model:selected="memberSelected" multiple />
```

- 新增：绑定值使用 `''`；selected 单选使用 null、多选可用 []。多选保存 separator 拼接字符串，不是数组；消费 selected 时兼容对象/数组。
- 编辑回填仅沿两条已有路径，二选一：
  1. 设置已保存标识，同时清空旧 selected，让组件按公开链路回查；需要当前 Standalone 登录、Token 和相应公开接口授权。
  2. 同一批更新标识与匹配的完整记录（含正确 `id/name`，绑定 Code 时还需 `code`，其他字段按实际契约）。来源应是有契约的数据，不伪造 `{ id }`。
- 回填 watcher 只监听 modelValue，不保证仅修改 selected 就更新显示。非空 selected 数组不会逐项验证是否匹配新标识；旧数组配新 ID 可能错显。仅有匹配 id 的不完整对象还可能跳过回查并显示 undefined。
- 重置/切换单据：同批清理绑定标识、selected，以及业务另存的姓名等派生字段。modelValue 清空会清内部显示，但 watcher 不发送 `update:selected`，页面不能等它自动清外部记录。不要为此引入重挂载或复制平台查询逻辑的补偿框架。
- 业务另存姓名时，从归一化后的有效记录派生，并在清空时清理；不能保留旧姓名作为优先值。程序性重置与交互清空分别检查，不能假定所有事件相同。

### 交互与测试交接

- 输入框：树形下拉；单选目标后会关闭，多选下拉也不能假定可连续勾选。搜索按钮：双面板弹窗，左候选/右已选，单选替换、多选累计，点击“确定 (N)”才提交；取消不得提交预选。dialog 挂在 body，不是业务字段容器的后代。
- 自测按项目公开 DOM 交互：单选和多人弹窗分别使用实际可见输入、搜索、候选和确认/取消控件；不依赖测试组件专用适配器，不复制组件探针。
- 正常流程等待项目可观察的业务值就绪，再提交并精确核对保存值/名称/编辑回显；人员防抖与回查不通过固定等待解决。快速提交专项如需求涉及，保留原时序，不用等待掩盖同步缺陷。
- 仅覆盖本次业务用到的单/多选、取消、改选、清空及回填，不重测组件全部内部能力。具体人员/机构数据、用例和证据留在项目测试目录。
- 源码行为与部署不一致时，保留版本、配置及最小可见失败证据，报告具体缺口；不访问内部实例、不反编译、不找管理员/数据库凭据，不擅自改平台实现。

## 附件

输入：业务附件 ID 字段、明确要求的动作、数量/类型/大小限制；本地宿主与公共附件能力已就绪。

```vue
<PmUpload v-model="form.attachmentIds" v-model:entity-model="attachmentRecords"
  multiple list-type="text" />
```

保存逗号分隔 fileId；切换单据同时清理 ID 与记录。上传成功完整记录可能是对象或数组，消费端归一化。上传/下载去应用，详情查询去 AFC；删除/预览等按明确契约，不由上述归属推断。不设猜测 action，不新增默认 FileController。

正常验收需求要求的上传→保存→编辑回显→下载，并核对 fileId 与请求归属；未要求的动作不扩展。具体值与事件见 [attachments.md](attachments.md)。缺宿主、URL 或返回结构就标缺口，不改公共组件掩盖。
