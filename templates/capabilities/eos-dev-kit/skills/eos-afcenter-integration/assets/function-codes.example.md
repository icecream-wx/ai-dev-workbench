# 功能码：命名、声明、导入

## 1. 命名规范

```
{appCode}-f-{模块}-{动作}
```

| 示例 | 含义 |
| --- | --- |
| `leave-f-apply-add` | 请假申请-新增 |
| `leave-f-apply-edit` | 请假申请-编辑 |
| `leave-f-apply-del` | 请假申请-删除 |
| `leave-f-apply-submit` | 请假申请-提交 |
| `leave-f-approve-pass` | 审批-通过 |
| `leave-f-approve-reject` | 审批-驳回 |
| `leave-f-export` | 导出 |

规则：

- 全小写，`-` 分隔，不要用下划线/中文。
- 动作统一：`add` / `edit` / `del` / `query` / `submit` / `audit` / `export` / `import`。
- 平台内置功能码以 `afc-f-` 开头，业务应用不要占用。

## 2. 后端声明

```java
import com.primeton.gocom.afcenter.common.annotation.BoundFunction;

@RestController
@RequestMapping("/api/leave")
public class LeaveController {

    @BoundFunction(code = "leave-f-apply-add", name = "发起申请")
    @PostMapping
    public Leave create(@RequestBody LeaveForm form) { ... }

    @BoundFunction(code = "leave-f-apply-edit", name = "编辑申请")
    @PutMapping("/{id}")
    public Leave update(@PathVariable String id, @RequestBody LeaveForm form) { ... }

    @BoundFunction(code = "leave-f-apply-del", name = "删除申请")
    @DeleteMapping("/{id}")
    public void delete(@PathVariable String id) { ... }
}
```

- 只有标注的方法才校验；未标注 = 放行。
- 方法名/类名不能重复，切面用 `类名 + 方法名` 做键。
- 微应用默认匿名，标注前先解决用户上下文（见 `recipes.md` 第 0 节），否则一律 100010。

## 3. 前端使用

```js
// utils/permission.js
export function hasFunc(code) {
  const fns = window.baseVueStore?.getters?.permissions?.functions || []
  return (Array.isArray(code) ? code : [code]).some(c => fns.includes(c))
}
```

```vue
<el-button v-if="hasFunc('leave-f-apply-add')" type="primary" @click="openCreate">发起申请</el-button>
```

> 不要依赖 `v-permission`：它在 Vue 3 下不生效。

## 4. 解析与导入

### 4.1 拿到 appId

```bash
curl -s "http://127.0.0.1/api/afc/apps?pageIndex=0&pageSize=50" \
  -H "Authorization: <token>" -H "Content-Type: application/json"
```

### 4.2 解析（扫描 `@BoundFunction`）

应用在跑、且暴露了 `/actuator/mappings` 时，**不用传文件**，让平台自己去发现：

```bash
# resSubType: highcode（后端）| column（列权限）
curl -X POST "http://127.0.0.1/api/afc/function-code-tools/{appId}/parse-function-codes-by-file?resSubType=highcode" \
  -H "Authorization: <token>" -H "Content-Type: application/json"
```

返回结构（`Map<类.方法, FunctionResWapper>`）：

```json
{
  "com.example.LeaveController.create": {
    "funcCode": "leave-f-apply-add",
    "funcName": "发起申请",
    "namespace": "com.example.LeaveController.create",
    "type": "highcode",
    "scopes": [],
    "exist": false
  }
}
```

也可以上传文件解析：同一个接口带 `-F "file=@mappings.json"`；或走老接口
`POST .../parse-function-codes`（参数 `file` 或 `importUrl`，**没有** `resSubType`）。

### 4.3 导入到资源组

把上一步的 map 原样转成列表，作为 `functionResWappers` 字段提交：

```bash
# 用 jq 把 map 转成 list
jq '[.[]]' parsed.json > list.json

curl -X POST "http://127.0.0.1/api/afc/function-code-tools/{appId}/import-function-codes?resGroupId={resGroupId}" \
  -H "Authorization: <token>" -H "Content-Type: application/json" \
  -d "{\"functionResWappers\": $(cat list.json)}"
```

- `resGroupId` 走 query，`functionResWappers` 走请求体。
- 导入接口会跳过 `exist=true` 和已存在的 `funcCode`，返回 `AFCImportTask`。

### 4.4 授权

导入只是把功能码挂到应用资源树；**还要在平台给角色授权**，否则 `100010` 依旧。

## 5. 自检

- [ ] 命名符合 `{appCode}-f-{模块}-{动作}`
- [ ] 每个按钮/接口的功能码唯一
- [ ] 前端用的功能码与后端注解一致
- [ ] 已解析 + 导入 + 授权
- [ ] 用普通用户（非管理员）验证过无权限时的表现
