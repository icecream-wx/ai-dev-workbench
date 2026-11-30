# PM 组件选型与值契约

以下为已固化的 PM 组件契约；执行任务时不得访问组件源码目录。以下是 PC 注册表启用的常用组件，不是设计器字段 schema。

| 场景 | 使用 |
| --- | --- |
| 文本 / 多行 / 数字 | PmInput / PmTextarea / PmNumber |
| 开关 / 单复选 | PmSwitch / PmRadioGroup / PmCheckboxGroup |
| 静态选项 | PmSelect（options 的 label/value） |
| 平台字典 | PmSelectDict（dict-type-code） |
| 日期 / 日期区间 / 时间 | PmDatePicker / PmDatePickerRange / PmTimeSelect |
| 组织 / 人员 / 岗位 | PmSelectOrg / PmSelectUser / PmSelectPosition |
| 附件 | PmUpload |
| 表格 / 分页 | PmTable / PmPagination |
| 弹窗 / 卡片 / 空态 | PmDialog / PmCard / PmEmpty |
| 操作区 | PmToolbar / PmToolbarItem |

## 平台选择器：不要猜返回类型

- `PmSelectDict`：必填 `dict-type-code`；选项来自平台字典，label=name、value=code。无需业务页自己拉接口造字典组件。
- `PmSelectUser` / `PmSelectOrg`：默认绑定 ID，`is-bind-code` 为 true 才绑定 Code；多选是 separator 拼接字符串，不是数组。完整记录通过 `v-model:selected`，`selectedSuccess(items)` 返回数组；`change` 不提供所谓“第二个对象参数”。
- `PmSelectPosition`：ID 值；多选同样为分隔字符串，完整记录用 `v-model:entity-model`，不要照抄人员的 selected。
- 初值与完整记录分别绑定；不要用显示名称覆盖 ID/Code。

```vue
<PmSelectDict v-model="form.status" dict-type-code="leave_status" />
<PmSelectUser v-model="form.applicantId" v-model:selected="applicant" />
<PmSelectOrg v-model="form.orgId" v-model:selected="organization" />
<PmSelectPosition v-model="form.positionId" v-model:entity-model="position" />
```

## 人员 / 机构：值、记录和事件

本节来自用户授权维护时对 `frontEndV3/primeton-form-components-v3` 的源码提取（2026-11-22，`pm-select-user/pc.vue`、`pm-select-org/pc.vue`、共享选择面板与 `getValIsEmpty`）。这是所读源码的行为契约，不代表当前部署版本已实测；不授权日常业务任务继续查平台源码。接入与回填见 [integration-recipes.md](integration-recipes.md)。

| 项目 | 已确认行为 | 页面使用规则 |
| --- | --- | --- |
| 单/多选 | 默认单选；`multiple` 或 `props.multiple` 任一为 true 即多选 | 不同时设置互相冲突的配置；单选不必额外声明 |
| `modelValue` | 默认 ID，`is-bind-code` 才改 Code；单选保持所选 ID/Code 原类型；多选为 `separator` 拼接字符串，默认 `,` | 多选不能绑定 ID 数组；页面空值推荐 `''` |
| `selected` | 记录字段为 `id`、`name`、按绑定需要的 `code`；可能带 `type`。交互提交时单选对象/null、多选数组；初始化/回查 watcher 在恰好一条时会发对象，即使多选 | 消费时归一化 `Array.isArray(v) ? v : v ? [v] : []`，不能假定多选永远是数组 |
| `selectedSuccess(items)` | 用户选择提交后的记录数组（单选也是数组） | 用于处理选择结果；不是所有程序性回填/重置的通知 |
| `change(value)` | `modelValue` watcher 触发，包含初始化和程序性更新；没有第二个记录参数 | 不当作“用户主动选择专用”事件，不凭此取完整记录 |
| 更新时机 | 人员交互提交防抖 200ms；机构提交同步；回查仍可能异步 | 不以弹窗关闭作为业务状态已更新的证明，不用固定 sleep 补偿 |
| 编辑态显示 | 多选姓名以 `, `（逗号加空格）连接；`showCode` 会改变文本；只读展示可不同 | `separator` 控制保存值，不控制显示文本；测试按页面配置写精确预期 |

`showMode` 默认 `all`，同时提供只读输入框与搜索按钮；输入框打开树形下拉，搜索按钮打开双面板弹窗。`showMode="button"` 只有按钮。输入框本身为 readonly，不能用 `fill` 完成选择；这不等于组件业务上禁止选择。`disabled` / 组件 `readonly` 与输入框的原生 readonly 不同。

只使用已确认的限制项。不要因为声明了 `clearable` 就断言清除图标一定隐藏（所读实现按值及 disabled/readonly 判断）；也不把尚未确认接入生效的叶子限制等属性承诺为已支持。需求依赖这些限制时报告具体契约/版本缺口，不自行探测内部实现。

## 附件

`PmUpload` 的值是逗号拼接的 fileId 字符串，完整记录用 `v-model:entity-model`。上传、删除、下载、初始记录回显是一组协议；仅指定 action 不等于完成整组适配。默认使用平台提供的附件上传 Controller 和既定协议，见[默认附件完整契约](attachments.md)。只有需求/设计明确要求业务专用文件上传时，才使用业务 `FileController`；不得因组件适配困难或契约不清自行新增。

未列出的 prop/事件不要猜测，也不要访问组件源码；报告契约缺口，等待补充 Skill。

日期区间不是单数组，绑定开始和 value2 两个字段；级联保存值也不能直接照搬 Element 类型。见[扩展组件契约](advanced-components.md)。
