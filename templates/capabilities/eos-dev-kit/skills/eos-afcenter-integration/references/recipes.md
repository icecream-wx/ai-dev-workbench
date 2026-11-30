# 端到端配方

> 约定：`appCode = leave`，`microMark = leave`，菜单叶子 code 如 `leave-apply-list`。
> 业务表/Mapper 按 `eos-data-access` 的写法，这里只写“接平台”的部分。

## 0. 后端解析当前用户（微应用必读）

微应用没有 AFCenter 登录过滤器，`UserManager` 默认匿名。用 token 换用户对象：

```java
@Component
public class CurrentUserResolver {

    @Value("${afc.application.name}")           // 支持 http://host:port
    private String afcName;

    private final RestTemplate rest = new RestTemplate();
    // 示例用 Caffeine；项目里没有就直接用 ConcurrentHashMap
    private final Cache<String, UserObject> cache = Caffeine.newBuilder()
            .expireAfterWrite(Duration.ofMinutes(5)).maximumSize(10_000).build();

    public UserObject resolve(HttpServletRequest request) {
        String token = request.getHeader("Authorization");
        if (token == null || token.isBlank()) return null;
        return cache.get(token, t -> {
            HttpHeaders h = new HttpHeaders();
            h.set("Authorization", t);
            h.setContentType(MediaType.APPLICATION_JSON);
            return rest.postForObject(
                    base() + "/api/afc/login/user-object",
                    new HttpEntity<>(null, h), UserObject.class);
        });
    }

    public String userId(HttpServletRequest req) {
        UserObject u = resolve(req);
        return u == null ? null : u.getUserId();
    }

    private String base() {
        return afcName.contains("://") ? afcName
                : "http://" + afcName; // 生产建议用服务发现或网关地址
    }
}
```

控制器里：

```java
@GetMapping
public PageResult<Leave> list(@RequestParam(defaultValue = "0") int pageIndex, HttpServletRequest req) {
    String userId = currentUserResolver.userId(req);
    ...
}
```

> 不要让前端把 userId 放 body 里传进来——那是可以伪造的。

## 1. 列表页：字典下拉 + 分页

### 1.1 前端

```vue
<PmToolbar :buttons="[]">
  <PmSelectDict v-model="query.status" dict-type-code="leave_status" clearable placeholder="全部状态" />
  <PmToolbarItem type="primary" @click="load">查询</PmToolbarItem>
</PmToolbar>

<PmTable :table-data="rows" :columns="columns" border>
  <template #status="{ row }">{{ statusText(row.status) }}</template>
</PmTable>
<PmPagination :total="total" :current-page="query.pageIndex + 1" :page-size="query.pageSize" @current-change="n => { query.pageIndex = n - 1; load() }" @size-change="n => { query.pageIndex = 0; query.pageSize = n; load() }" />
```

```js
// 字典回显（列表里只有 code）
const dict = ref([])
onMounted(async () => {
  dict.value = await request('/api/afc/afc-proxy/dictentry/query-by-type-code', {
    method: 'POST', body: JSON.stringify({ typeCode: 'leave_status' }),
  })
})
const statusText = code => dict.value.find(d => d.code === code)?.name || code
```

> `PmSelectDict` 的运行时由宿主/公共开发框架提供，缺失时修复公共开发环境，不能在业务应用重写 dispatchProxy。上面的请求示例用于业务明确需要字典数据的场景，不是独立开发的替代运行时。

### 1.2 后端分页

统一返回：

```java
@GetMapping
public Map<String, Object> page(@RequestParam(defaultValue = "0") int pageIndex,
                                @RequestParam(defaultValue = "10") int pageSize,
                                @RequestParam(required = false) String status) {
    List<Leave> rows = service.page(pageIndex, pageSize, status);
    long total = service.count(status);
    return Map.of("data", Map.of("data", rows, "total", total));
}
```

## 2. 附件上传/下载

普通附件使用 PmUpload 和平台框架默认 Controller；准确路径、上传字段、返回结构、编辑回显与已知风险见[完整附件契约](../../eos-pm-page-dev/references/attachments.md)。不需要业务实现同名 Controller，不因协议路径包含 lowcode 就引入设计器。

### 2.1 默认使用

```vue
<PmUpload v-model="form.attachmentIds" v-model:entity-model="attachmentRecords"
  multiple list-type="list" />
```

应用业务表只存附件 ID/业务关联，不写平台附件表。取消草稿和未绑定附件的清理策略由设计明确。

### 2.2 AFCenter 附件不是默认组件服务

AFCenter 有独立的 `/api/afc/attachments` 服务，使用 appName/targetType/targetId 等业务定位以及对应功能码。**它与组件默认的 `/api/lowcode/models/attachments` 不是同一通道。**

仅显式选用该服务且公共层已确认上传、按 ID 查询、下载、删除、预览、批量下载及认证完整适配时才接入。覆盖 action/removeAction/fileUrl 不能替换初始查询；不得再把只有三个 URL 的片段当作开箱即用示例。

### 2.3 业务自定义

只有需求/设计明确要求业务专用文件上传时才允许业务 FileController；先确定职责、协议、存储、安全边界、调用方与回收策略。平台能力缺失时报告环境缺口，不通过直写平台表或补接口来消除报错。

## 3. 主数据回查：业务表只存 ID

### 3.1 存

```sql
CREATE TABLE t_leave (
  ID VARCHAR(32) PRIMARY KEY,
  APPLICANT_ID VARCHAR(32) NOT NULL,   -- 平台 userId
  ORG_ID VARCHAR(32),
  LEAVE_TYPE VARCHAR(32),              -- 字典项 code
  TENANT_ID VARCHAR(32),
  ...
);
```

### 3.2 批量回查（避免 N+1）

```java
public List<User> users(Set<String> ids) {
    if (ids.isEmpty()) return List.of();
    // 一次传逗号分隔的 id（也接受 code）
    return afc.getUserAPI().queryUsersByIdOrCodes(String.join(",", ids));
}
```

- 员工同理：`IEmployeeAPI.queryEmployeesByIdOrCodes(String idOrCodes)`。
- 组织：`IOrgAPI.queryOrgsByIds(Set<String> ids)`。
- 数据量大时再叠本地缓存（Caffeine/Redis），不要在一次列表请求里串行查几十个用户。

### 3.3 组织

```java
Org org = afc.getOrgAPI().getOrgById(orgId);
List<Org> path = afc.getOrgAPI().queryParentOrgsByOrgCode(org.getCode(), "def_dimension");
```

### 3.4 字典批量

```java
Map<String, List<DictEntry>> cache = new ConcurrentHashMap<>();
List<DictEntry> list = cache.computeIfAbsent(typeCode, afc.getDictEntryAPI()::queryByTypeCode);
```

## 4. 业务审计日志（MyBatis）

平台日志没有远程写入口（见 `design.md` §7），微应用用业务审计表：

```sql
CREATE TABLE t_audit_log (
  ID          VARCHAR(32) PRIMARY KEY,
  TENANT_ID   VARCHAR(32),
  USER_ID     VARCHAR(32),
  USER_NAME   VARCHAR(64),
  TARGET_TYPE VARCHAR(64),
  TARGET_ID   VARCHAR(64),
  ACTION      VARCHAR(32),
  DETAIL      TEXT,
  CREATE_TIME DATETIME
);
```

```java
@Service
public class AuditService {
    private final AuditMapper mapper;

    public void record(String targetType, String targetId, String action, Object detail) {
        AuditLog log = new AuditLog();
        log.setId(IdUtil.next());
        log.setTenantId(TenantContext.current());   // 自己封装
        log.setUserId(CurrentUserContext.userId());
        log.setTargetType(targetType);
        log.setTargetId(targetId);
        log.setAction(action);
        log.setDetail(JSON.toJSONString(detail));
        log.setCreateTime(new Date());
        mapper.insert(log);
    }
}
```

在 Service 的事务方法里调用，确保业务成功才记日志。

需要平台日志时（可选，注意参数是 SDO）：

```xml
<dependency>
  <groupId>com.primeton.gocom</groupId>
  <artifactId>com.primeton.gocom.afcenter.operationlog</artifactId>
  <version>${eos.version}</version>
</dependency>
```

```java
import commonj.sdo.DataObject;
import com.primeton.gocom.afcenter.common.constants.AFCActionType;
import com.primeton.gocom.afcenter.common.service.IOperationLogService;

// 方法签名：logOperation(AFCActionType, targetType, targetModelId, targetModelName, DataObject... models)
operationLogService.logOperation(AFCActionType.UPDATE, "LEAVE", leave.getId(), leave.getTitle(), beforeDo, afterDo);
```

- 最后两个参数是 `commonj.sdo.DataObject`（EOS 数据模型对象），**普通 MyBatis POJO 传不进去**。纯 MyBatis 应用直接用上面的 `t_audit_log`，不要为了日志引入 SDO。
- 平台日志模块无 SDK API、无 proxy，REST 也只有查询（`GET /api/afc/operation-logs`），所以微应用写不进去是设计如此。

## 5. 站内信 / 邮件

SDK 远程调用（`stationmessage` / `notification` / `thirdmessage` 都有 proxy）：

```java
import com.primeton.gocom.afcenter.entity.StationMessage;

// 站内信：必填 7 项（stationType/messageTitle/sender/senderType/senderName/receiver/receiverType）
StationMessage msg = new StationMessage();
msg.setStationParentType("LEAVE");
msg.setStationType("LEAVE_APPROVED");
msg.setMessageTitle("请假审批通过");
msg.setMessageContext("你的请假申请已通过");     // 正文
msg.setSender("leave");                          // 发送方编码
msg.setSenderType("3");                          // 账号
msg.setSenderName("请假管理");                    // 发送方名称
msg.setReceiver(userId);                         // 多个用英文逗号分隔
msg.setReceiverType("3");                        // 0=员工 1=组织 2=角色 3=账号
msg.setReceiverName(userCode);
msg.setMessageUrl("/app/leave/module/leave/page/leave-apply-list");  // 可选，点击跳转
afc.getStationMessageAPI().sendMessage(msg);

// 邮件
afc.getNotificationAPI().sendMail(
    List.of("someone@example.com"), List.of(), List.of(),
    "请假审批通过", "<p>已通过</p>", true);

// 短信
afc.getNotificationAPI().sendSms(List.of("13800000000"), "您的申请已通过");
```

注意：

- 站内信没有 `setTitle/setContent`，只有 `setMessageTitle/setMessageContext`；`receiverType` 决定 `receiver` 是员工/组织/角色/账号 ID。
- 邮件/短信需要平台侧先配好实现（`sendCommonMail`/`sendCommonSms` 用 `implementCode`）。
- 收件人优先用平台 `userId`，由平台解析邮箱/手机号。
- 发送失败不要回滚业务事务，用异步/事件解耦。

## 6. 应用定时任务

平台用 xxl-job，`JobInfo` 字段是 xxl 风格（**没有** `setJobName/setCron/setHandler`）：

```java
import com.primeton.gocom.afcenter.model.job.JobInfo;

@Service
public class LeaveReminderJob {

    @Autowired private IAFCClient afc;

    /** 平台按 executorHandler + executorParam 触发（bean 名.方法名 或注册的 handler） */
    public void execute(String params) {
        // 查即将到期的请假，发提醒
    }

    public void register() {
        JobInfo info = new JobInfo();
        info.setJobDesc("请假到期提醒");                 // 必填
        info.setExecutorHandler("leaveReminderJob");     // 必填，执行器里注册的 handler
        info.setExecutorParam("{}");                     // 可选
        info.setScheduleType("CRON");                    // 必填：CRON / FIX_RATE / NONE
        info.setScheduleConf("0 0 9 * * ?");             // 必填，CRON 表达式
        afc.getJobApi().createJob(info, "leave", "leave", "bean", true);
        // 参数依次为：businessType, appName(=JobGroup.appName), jobType, start
        // jobType 只有两种：bean（普通 bean 任务）/ bizx（走业务注册，需应用实现 biz 注册端点）
    }
}
```

前提与坑：

- 应用必须先注册成执行器（`JobGroup.appName`），否则 `createJob` 抛 `The jobGroup 'xxx' does not exist`。
  查执行器：`GET /api/afc/app-jobs/groups/{appName}`。
- `createJob` 会用 `UserManager.getCurrentUserName()` 写 `author`；微应用匿名时为空，建议在平台侧或带身份调用。
- 平台 REST：`GET/POST /api/afc/app-jobs/infos`、`PUT /api/afc/app-jobs/infos`。
- 任务实现放应用内，调度/启停/日志看平台；幂等要自己保证（任务可能重试）。

## 7. 注册菜单（上线前一次性）

```bash
curl -X POST http://127.0.0.1/api/afc/menus/register-mfp-app \
  -H "Authorization: <token>" \
  -H "Content-Type: application/json" \
  -d @menu-tree.example.json
```

请求体见 `assets/menu-tree.example.json`，字段说明：

| 字段 | 说明 |
| --- | --- |
| `appCode` | 应用编码 |
| `appName` | 应用名称 |
| `microMark` | 必须等于前端 MF `name` |
| `microUrl` | 前端静态资源根，建议以 `/` 结尾 |
| `menus` | 菜单树；`children` 为空 = 叶子页面 |
| `menus[].code` | 叶子必须等于 MF expose 名 |
| `menus[].icon` | 目录图标（可选） |

注册后：

1. 平台会自动绑定租户管理员角色；
2. 普通用户还需要在平台里授权；
3. 前端 `remoteEntry.js` 必须已可访问。

## 8. 功能码导入（可选）

```bash
# 1) 解析：不传文件时，平台会调应用的 /actuator/mappings 自动扫描
curl -X POST "http://127.0.0.1/api/afc/function-code-tools/{appId}/parse-function-codes-by-file?resSubType=highcode" \
  -H "Authorization: <token>" -H "Content-Type: application/json" \
  -o parsed.json

# 2) 导入：map 转 list，作为 functionResWappers 提交，resGroupId 走 query
curl -X POST "http://127.0.0.1/api/afc/function-code-tools/{appId}/import-function-codes?resGroupId=<resGroupId>" \
  -H "Authorization: <token>" -H "Content-Type: application/json" \
  -d "{\"functionResWappers\": $(jq '[.[]]' parsed.json)}"
```

解析接口返回 `Map<String, FunctionResWapper>`；导入接口会跳过 `exist=true` 和已存在的功能码。`appId` 和 `resGroupId` 从 `GET /api/afc/apps`、`GET /api/afc/res-groups?appId=...` 拿。

## 9. 排错顺序

1. 401 → token 有没有带？过期没有？
2. 500 `Content-Type is not supported` → 加 `Content-Type: application/json`
3. 100010 → 功能码没授权，或当前用户是匿名
4. 页面白屏 → `remoteEntry.js` 能否直接访问、`microMark` 是否等于 MF `name`
5. 字典/组织下拉空 → 宿主/公共开发框架的 `dispatchProxy`、接口归属、代理与认证；不在业务层补写
6. 附件 403 → `appName`/`targetType` 与授权是否匹配
