# 开发时：后端接口卡

> 以下为已固化的 AFC SDK 契约。执行任务时禁止访问后端源码目录、jar 或介质；契约不足时报告证据缺口。

## 1. 依赖与自动装配

```xml
<dependency>
  <groupId>com.primeton.gocom</groupId>
  <artifactId>com.primeton.gocom.afcenter.sdk</artifactId>
  <version>${eos.version}</version>
</dependency>
```

- 自动装配类：`com.primeton.gocom.afcenter.sdk.AFCSDKConfiguration`
  - 注册 `IAFCClient`（`@Primary`）、`BoundeFunctionScanner`、`AFCEntityHandlerConfigsListener`、`AFCDefaultRestTemplateInitialization`
  - 带 `@ComponentScan("com.primeton.gocom.afcenter")`：会顺带加载 classpath 上 afcenter 的公共切面（如 `FunctionPermissionAspect`）
- 因此只引 `sdk` 时，功能码切面仍然生效（这是 100010 的来源之一）。

## 2. 配置

```properties
# 服务名（走 Nacos 发现）或直连地址 http://host:port
afc.application.name=AFCENTER
# 默认租户（无登录上下文时用于 SDK 远程调用）
afc.application.tenant=sys_tenant
# 是否启用 AFC 登录过滤器（由 afcenter.oauth 模块注册；sdk-only 应用不生效）
afc.user.login.filter.enable=true
# 功能码校验总开关
eos.function.permission.check.enable=true
```

租户来源优先级（`AfcSdkApiRemoteMethodInvocationHandler` 构造时确定）：

1. 配了 `afc.application.tenant` → 固定用它，并把 `afc.application.appCode` / `appSecret` 一起放进请求头；
2. 没配 → 读当前请求头/参数的 `afc-tenantId`（兼容 `tenant`），有则透传；
3. 都没有 → 不带租户头，由 AFCenter 按当前登录态处理。

## 3. 注入与远程调用规则

```java
@Autowired
private IAFCClient afc;

User u = afc.getUserAPI().findUserByCode("admin");
List<DictEntry> entries = afc.getDictEntryAPI().queryByTypeCode("gender");
```

远程模式下的 HTTP 映射（`AbstractSdkApiRemoteMethodInvocationHandler`）：

```
POST {afcRoot}/api/afc/afc-proxy/{接口名去 I 和 API，转小写}/{方法名转 dash-case}
Body: { "参数名": 值, ... }
```

示例（实测通过）：

```bash
curl -X POST http://127.0.0.1/api/afc/afc-proxy/dictentry/query-by-type-code \
  -H "Authorization: <token>" \
  -H "Content-Type: application/json" \
  -d '{"typeCode":"gender"}'
```

- 参数名取自编译后的 `Parameter#getName()`，业务应用编译需保留参数名（`-parameters`，Spring Boot 默认开启）。
- token 透传顺序（`AbstractSdkApiRemoteMethodInvocationHandler#setToken`）：
  1. `AFCTokenContext.getToken()` → `Authorization: afc-token:<token>`（跨服务透传链）
  2. 当前请求头已有 `Authorization` → 原样透传
  3. 请求参数 `Authorization`
  4. 请求头 `afc-token` → 写 `afc-token` 头、删 `Authorization`
  5. Cookie `Admin-Token-coframe` → 写 `Authorization`
  6. 主子线程场景取 MUO 里的 `Authorization`
- 前端 token 就存在 Cookie `Admin-Token-coframe` 里，同域请求会自动带上；后端也可以显式传 `Authorization`。
- 额外透传：`Locale`（`AFC_HHN_LOCALE`）、当前应用名（`AFC_HHN_RESOURCE_SHARE_APPNAME`）、租户（`afc-tenantId`）。

## 4. IAFCClient 全量 API

`IAFCClient` 共 28 个 getter：

```java
IAuthAPI getAuthAPI();
IOrgAPI getOrgAPI();
IResAPI getResAPI();                       // 已废弃，空接口
IUserAPI getUserAPI();
IDimensionAPI getDimensionAPI();
IPositionAPI getPositionAPI();
IWorkGroupAPI getWorkGroupAPI();
IEmployeeAPI getEmployeeAPI();
IRoleApI getRoleApI();
IBusinessObjectAPI getBusinessObjectAPI();
IResourceAPI getResourceAPI();
IApplicationAPI getApplicationAPI();
ICommonInfoAPI getCommonInfoAPI();
IPartyRoleAPI getPartyRoleAPI();
ISystemVariableAPI getSystemVariableAPI();
ITokenAPI getTokenAPI();
IResGroupAPI getResGroupAPI();
IThirdMessageAPI getThirdMessageAPI();
IStationMessageAPI getStationMessageAPI();
IDictEntryAPI getDictEntryAPI();
IDictTypeAPI getDictTypeAPI();
ICalendarAPI getCalendarAPI();
INotificationAPI getNotificationAPI();
IJobApi getJobApi();
ILoginApi getLoginApi();
IConnectorApi getConnectorApi();
ITenantDataSourceAPI getTenantDataSourceAPI();
ITenantAPI getTenantAPI();
```

### 4.0 远程代理路径速查

SDK 远程模式对应的 proxy 模块（`/api/afc/afc-proxy/{module}/{dash-case-method}`）：

| API | module | API | module |
| --- | --- | --- | --- |
| `IAuthAPI` | `auth` | `IOrgAPI` | `org` |
| `IUserAPI` | `user` | `IEmployeeAPI` | `employee` |
| `IPositionAPI` | `position` | `IWorkGroupAPI` | `workgroup` |
| `IRoleApI` | `role` | `IPartyRoleAPI` | `partyrole` |
| `IDictTypeAPI` | `dicttype` | `IDictEntryAPI` | `dictentry` |
| `IApplicationAPI` | `application` | `IResourceAPI` | `resource` |
| `IResGroupAPI` | `resgroup` | `IBusinessObjectAPI` | `businessobject` |
| `ISystemVariableAPI` | `systemvariable` | `ICommonInfoAPI` | `commoninfo` |
| `ITenantAPI` | `tenant` | `ITenantDataSourceAPI` | `tenantdatasource` |
| `IDimensionAPI` | `dimension` | `ICalendarAPI` | `calendar` |
| `INotificationAPI` | `notification` | `IStationMessageAPI` | `stationmessage` |
| `IThirdMessageAPI` | `thirdmessage` | `IJobApi` | `job` |
| `ILoginApi` | `login` | `ITokenAPI` | `token` |
| `IConnectorApi` | `connector` | `IResAPI` | 无（已废弃） |

> **没有 proxy 的接口**：`IOperationLogService`（属于 common，不是 SDK API）。微应用无法远程写平台操作日志，见 `recipes.md` 第 4 节。

### 4.1 用户 IUserAPI（13）

```java
User findUserByCode(String userCode);
User findUserById(String userId);
PageResultList<Role> queryRolesByUserCode(String userCode, int pageSize, int pageIndex, String orderFields, String orderDirection);
PageResultList<Resource> queryResourcesByUserCode(String userCode, int pageSize, int pageIndex, String orderFields, String orderDirection);
List<User> queryUsersByRoleCode(String roleCode);
List<User> queryUsersByIdOrCodes(String idOrCodes);
List<User> queryUsersByEmployeeIds(String employeeIds);
void updateUserPassword(User oldUser, User newUser);
PageResultList<User> queryUsers(String code, String status, String isLock, int pageSize, int pageIndex, String orderFields, String orderDirection);
PageResultList<User> queryUsersInOrg(String[] orgIds, String userCode, String userStatus, int pageIndex, int pageSize);
void enableUser(String userId);
void disableUser(String userId);
PageResultList<User> queryListByCodes(String[] codes, String empName, int pageSize, int pageIndex);
```

### 4.2 组织 IOrgAPI（36）

```java
Org queryOrgByUserCode(String userCode, String dimensionCode);
Org getParentOrgByOrgCode(String orgCode, String dimensionCode);
List<Org> queryParentOrgsByOrgCode(String orgCode, String dimensionCode);
Org getOrgByCode(String orgCode);
List<Employee> queryManagersByOrgCode(String orgCode);
PageResultList<Role> queryRolesByOrgCode(String orgCode, String dimensionCode, String roleName, String status, int pageIndex, int pageSize, String orderFields, String orderDirection);
PageResultList<ResRole> queryManagerResourcesByOrgCode(String orgCode, String resourceType, int pageSize, int pageIndex, String orderFields, String orderDirection);
PageResultList<Employee> queryEmployeesByOrgCode(String orgCode, int pageIndex, int pageSize, String orderFields, String orderDirection);
List<Resource> queryResourcesByOrgCode(String orgCode);
List<Org> queryOrgsByRoleCode(String roleCode);
Org queryOrgByEmployeeCode(String employeeCode, String dimensionCode);
PageResultList<Org> findOrgsByName(String name, int pageIndex, int pageSize);
List<OrgEmployees> findOrgEmployeesByOrgIds(String ids);
Org getOrgById(String id);
List<Org> getAllChildOrgByParentId(String id);
List<Org> getChildOrgByParentId(String id, String dimensionId, String code, String name);
List<Org> getFirstOrgs(String dimensionId);
Org getLevelDepartmentByEmployeeId(String level, String empId, String dimensionCode);
Org getSuperDepartmentByEmployeeId(String empId, String dimensionCode);
List<Org> getThisOrgAndAllSubOrg(String orgId);
Set<String> findOrgEmployeeIdsByOrgIds(String ids);
Map<String,Org> getMainOrgByEmployeeId(List<String> empIds);
Map<String,List<Org>> queryOrgsByEmployeeIds(List<String> employeeIds);
List<Org> queryOrgsByManagerId(String empId);
List<Org> queryOrgsByChargerId(String empId);
List<Org> queryOrgsAndTheirAllSubOrgsByManagerId(String empId);
List<Org> queryOrgsAndTheirAllSubOrgsByChargerId(String empId);
List<Org> queryOrgsByIds(Set<String> ids);
Boolean isOrgLeaderForCurrentEmp();
List<Org> getOrgsForCurrentEmp();
Org getUpperOrgByCode(String orgCode);
List<Employee> getEmpListByOrgCodeAndRoleCode(String orgCode, String roleCode);
List<Employee> getEmpListByOrgCodeAndPos(String orgCode, String positionCode);
List<Org> getsubOrgsByOrgCode(String orgCode);
List<Employee> getEmpListByOrgCode(String orgCode);
List<Org> getOrgsForEmp(String empCode);
```

> 带 `ForCurrentEmp` 后缀的方法依赖登录上下文；微应用默认匿名，会返回空。

### 4.3 员工 IEmployeeAPI（45）

```java
Employee findEmployeeByCode(String employeeCode);
Employee findEmployeeById(String employeeId);
List<User> queryUsersByEmployeeCode(String employeeCode);
PageResultList<Role> queryRolesByEmployeeCode(String employeeCode, int pageSize, int pageIndex, String orderFields, String orderDirection);
PageResultList<Resource> queryResourcesByEmployeeCode(String employeeCode, int pageSize, int pageIndex, String orderFields, String orderDirection);
List<Employee> queryEmployeesByRoleCode(String roleCode);
List<Employee> queryEmployeesByIdOrCodes(String idOrCodes);
List<EmployeeOrg> queryEmployeeOrgsByEmpIds(String ids);
Employee queryEmployeeById(String id);
Employee queryEmployeeByUserId(String id);
Employee queryEmployeeByUserCode(String userCode);
List<Employee> queryEmployeeByOrgCode(String orgCode);
List<Employee> getThisOrgAndAllSubOrgEmployees(String orgId);
List<Employee> queryEmployeeByOrgId(String orgId);
List<Employee> queryEmployeeByRoleId(String roleId);
List<Employee> queryEmployeeByOrgAndPostId(String orgId, String positionId);
List<Employee> queryEmpByOrgAndPostIdAndScope(String orgId, String positionId, Map<String, Object> scope);
Org getFirstOrg(String empId);
Org getCurrentOrg(String empId);
Employee getCurrentOrgLeader(String empId);
Org getUpperOrg(String empId);
Employee getUpperOrgLeader(String empId);
Employee getEmpLeader(String empId);
Employee getEmpVp(String empId);
Boolean isVp(String empId);
List<Position> getPositions(String empId);
Boolean isContainPosition(String empId, String positionId);
Boolean isContainPositionOrg(String empId, String orgId, String positionId);
List<Role> getRoles(String empId);
Boolean isContainRole(String empId, String roleId);
Org getFirstOrgForCurrentEmp();
Org getCurrentOrgForCurrentEmp();
Employee getCurrentOrgLeaderForCurrentEmp();
Org getUpperOrgForCurrentEmp();
Employee getUpperOrgLeaderForCurrentEmp();
Employee getEmpLeaderForCurrentEmp();
Employee getEmpVpForCurrentEmp();
Boolean isVpForCurrentEmp();
List<Position> getPositionsForCurrentEmp();
Boolean isContainPositionForCurrentEmp(String positionId);
Boolean isContainPositionOrgForCurrentEmp(String orgId, String positionId);
List<Role> getRolesForCurrentEmp();
Boolean isContainRoleForCurrentEmp(String roleId);
List<Employee> getEmpsByPhones(List<String> phones);
List<Employee> queryAllEmployeesUnderTheRole(String roleId);
```

### 4.4 岗位 IPositionAPI（7）

```java
PageResultList<Position> queryPositionsByPositionCode(String code, String name, String typesCode, String typesName, int pageSize, int pageIndex, String orderFields, String orderDirection);
PageResultList<Role> queryRolesByPositionCode(String positionCode, int pageSize, int pageIndex, String orderFields, String orderDirection);
PageResultList<OrgPositionEmployee> queryEmployeesByPositionCode(String positionCode, int pageSize, int pageIndex, String orderFields, String orderDirection);
List<Position> queryPositionsByEmployeeCode(String employeeCode, String dimensionCode);
Position findPositionByPositionCode(String positionCode);
PageResultList<Resource> queryResourceByPositionCode(String positionCode, int pageSize, int pageIndex, String orderFields, String orderDirection);
List<Position> queryPositionsByRoleCode(String roleCode);
```

### 4.5 工作组 IWorkGroupAPI（7）

```java
List<WorkGroupEmployee> queryEmployees(List<String> workGroupIds);
PageResultList<WorkGroupEmployee> queryEmployeesByWorkGroupCode(String workGroupCode, String name, int pageSize, int pageIndex, String orderFields, String orderDirection);
PageResultList<Role> queryRolesByWorkGroupCode(String workGroupCode, int pageSize, int pageIndex, String orderFields, String orderDirection);
WorkGroup findWorkGroupByCode(String code);
List<WorkGroup> queryWorkGroupsByEmployeeCode(String employeeCode);
PageResultList<Resource> queryResourceByWorkGroupCode(String workGroupCode, int pageSize, int pageIndex, String orderFields, String orderDirection);
List<WorkGroup> queryWorkGroupsByRoleCode(String roleCode);
```

### 4.6 角色 IRoleApI（9）

```java
Role findRoleByCode(String code);
PageResultList<Role> findRoleByName(String name, int pageIndex, int pageSize);
List<RoleOrgEmployee> findOrgEmployeesByRoleIds(String ids);
void createRole(Role role);
Role findRoleById(String id);
PageResultList<Role> queryRolesByBusinessObjectCodeWithPage(String businessObjCode, int pageSize, int pageIndex, String orderFields, String orderDirection);
Set<String> findOrgEmployeeIdsByRoleIds(String ids);
Role findAppRoleByCode(String roleCode, String appCode);
PageResultList<Role> queryAppRolesWithPageNoRes(String roleName, String roleCode, String appId, int pageSize, int pageIndex);
```

### 4.7 授权 IAuthAPI（10）

```java
void handlePartyAuth(PartyRole partyRole);
List<String> queryBusinessObjInstIdsByUserId(String userId, String businessObjId);
void delPartyAuth(PartyRole... partyRoles);
void handlePartyAuthBatch(PartyRole... partyRoles);
void handlePartyAuthBatchWithRoleId(String roleId, PartyRole[] partyRoles);
void handlePartyAuthBatchWithPartyRole(String[] roleIds, PartyRole partyRole);
PageResultList<PartyRole> queryPartysWithBusObjInst(String businessObjId, String businessObjInstId, int pageSize, int pageIndex);
void delPartyAuthWithBusObjInst(String businessObjId, String businessObjInstId, PartyRole[] partyRoles);
List<PartyRole> queryPartyRolesByUserId(String userId, String businessObjId);
List<PartyRole> queryPartyRolesByUserIdAndBusinessObjInstId(String userId, String businessObjInstId);
```

### 4.8 字典 IDictTypeAPI（1）/ IDictEntryAPI（5）

```java
// IDictTypeAPI
PageResultList<DictType> queryDictTypesByCriteria(String code, String name, String parentId, String levels, int pageSize, int pageIndex, String orderFields, String orderDirection);

// IDictEntryAPI
void create(DictEntry dictEntry);
List<DictEntry> queryByTypeCode(String typeCode);
List<DictEntry> queryByParentEntryCode(String typeCode, String parentEntryCode);
DictEntry getByCode(String code);
DictEntry getById(String id);
```

字段映射（实测）：`DictEntry.name` 是显示文本，`code` 是值，`extend` 常放颜色/扩展。

### 4.9 应用/资源/菜单

```java
// IApplicationAPI（5）
Application findApp(String appId);
List<Application> queryAppsByTenantId();
Application getAppByClientCodeAndTenantId(String appCode);
void updateApplication(Application application);
PageResultList<Application> queryAppsByCriteria(String name, String code, String tenantId, String isLowcode, int pageSize, int pageIndex, String orderFields, String orderDirection);

// IResourceAPI（3）
void createResource(Resource resource);
Resource findResourceByCode(String code);
Menu findMenuByCode(String code);

// IResGroupAPI（6）
void create(ResGroup resGroup);
ResGroup findResGroup(String id);
PageResultList<ResGroup> queryResGroupsByCriteria(String name, String code, String appId, String businessObjId, String types, String tenantId, String resType, int pageSize, int pageIndex, String orderFields, String orderDirection);
ResGroup findResGroupByCodeAndTenantId(String code, String tenantId);
List<ResGroup> queryResGroupsByTenantId(String tenantId);
List<ResGroup> queryResGroupsByAppId(String appId);
```

### 4.10 租户/维度/系统变量

```java
// ITenantAPI（1）
ResultList<Tenant> queryTenants(String name, String code);

// ITenantDataSourceAPI（4）
Map<String, List<String>> queryAllTenantRelation();
Map<String, Map<String, List<String>>> queryAllAppRelation(String tenantId);
List<String> queryDatasourceWithTenantId(String tenantId);
String getDatasourceWithAppName(String appName, String tenantId);

// IDimensionAPI（1）
Dimension getDimensionByCode(String dimensionCode, String tenantId);

// ISystemVariableAPI（6）
SystemVariable findSystemVariableById(String id);
PageResultList<SystemVariable> querySysVariablesByCriteria(String name, String code, String resGroupId, String tenantId, String appId, String types, int pageSize, int pageIndex, String orderFields, String orderDirection);
String replaceWithSystemVariables(String url);
SystemVariable findSystemVariableByCode(String code);
Map<String, Map<String, String>> getSysVariablesWithPlateformAndApp(List<String> codes, List<String> appSystemVarCodes, String appIdOrCode);
void update(SystemVariable systemVariable);
```

### 4.11 消息

```java
// IStationMessageAPI（1）
void sendMessage(StationMessage message);

// INotificationAPI（4）
boolean sendSms(List<String> mobiles, String content);
String sendMail(Collection<String> tos, Collection<String> ccs, Collection<String> bccs, String subject, String content, boolean isHtml, File... files);
boolean sendCommonSms(String implementCode, String templateCode, List<String> mobiles, String content);
String sendCommonMail(String implementCode, Collection<String> tos, Collection<String> ccs, Collection<String> bccs, String subject, String content, boolean isHtml, File... files);

// IThirdMessageAPI（4）
boolean sendMessage(String type, List<String> phoneNums, String content);
boolean sendMessageWithUserId(String type, List<String> userIds, String content);
boolean sendCommonMessage(String type, String implementCode, List<String> phoneNums, String content);
boolean sendCommonMessageWithUserId(String type, String implementCode, List<String> userIds, String content);
```

### 4.12 日历/任务/登录/令牌/连接器

```java
// ICalendarAPI（1）
Map<String, List<DataObject>> queryCalendarInfos(List<String> calendarIds);

// IJobApi（3）
JobInfo createJob(JobInfo info, String businessType, String appName, String jobType, boolean start);
JobInfo cancel(int jobId, boolean delete);
JobInfo start(int jobId);

// ILoginApi（1）
String loginWithAppSercet(String clientId, String secret);

// ITokenAPI（2）
AfcApiToken findByToken(String token);
UserObject rebuildToken(AfcApiToken token, String orgId);

// IConnectorApi（1）
ApiResponse executeRequest(String actionId, String authId, Map<String, Object> pathParams, Map<String, Object> queryParams, Object body, String bodyType, HttpHeaders customHeaders, long timeoutTime);
```

### 4.13 其他小接口

```java
// IBusinessObjectAPI（1）
BusinessObject findBusinessObjectByCode(String code);

// ICommonInfoAPI（1）
PageResultList<AfcProcessCommon> findCommonInfo(String appCode, String commonType, int pageSize, int pageIndex, String orderFields, String orderDirection);

// IPartyRoleAPI（1）
List<PartyRole> queryPartyRolesByRoleIdAndType(String roleId, String partyType);
```

## 5. 工具类（SDK 内置，不依赖平台）

```java
// 附件：注意这是【本地模式】封装，内部 BeanFactory.getBean(IAttachmentService)
new AttachmentApi()
  String getContent(String attachmentId, String encoding)
  static FileStore get(String attachmentId)
  static List<FileStore> query(String attachmentIds)
  static InputStream getInputStream(String attachmentId)
  static FileStore remove(String attachmentId, boolean logicRemove)
  static List<FileStore> upload(String appName, String targetType, String targetId, String attachmentGroup, Map extendObj, List<File> files)

// 日期
DateTimeApi.now() / format(Date,String) / parse / addDays / startOfDay / diffMillis ...

// Excel
ExcelFileAPI.createExcel() / loadExcel(String attachmentId) / setCellValue / saveExcel / downloadExcel

// 字符串
StringApi.isEmpty / isBlank / join / split / isNumeric ...

// 加密
CryptoApi.md5 / sha256 / encryptAES / decryptAES / encryptRSA / signRSA / verifyRSA / sm3 / encryptSM4 / signSM2 ...

// 当前 UserObject（本地数据上下文，微应用通常为空）
UserObjectApi.getUserObject();

// 日志
LogApi.logInfo / logWarn / logError(message, cause, params...)

// 数据库（DAS，业务应用不要用）
DatabaseApi.queryByNamedSql / queryEntitiesByTemplate ...
```

> **重要**：`AttachmentApi` 通过 `BeanFactory.getBean(IAttachmentService)` 取本地服务，**只引 sdk 的微应用没有这个 Bean**，调用会失败。附件请走 REST。

## 6. 上下文与注解

```java
import com.primeton.gocom.afcenter.common.context.TenantManager;
import com.primeton.gocom.afcenter.common.context.UserManager;
import com.primeton.gocom.afcenter.common.context.AFCHeaderContext;

// 用户（依赖登录过滤器）
UserManager.getCurrentUserId();
UserManager.getCurrentEmpId();
UserManager.getCurrentUser();
UserManager.getCurrentUserName();
UserManager.queryCurrentUserPlatformFunctionCodes();   // 当前用户功能码 Set

// 租户（无登录上下文时取不到；见 §2 的 afc.application.tenant）
TenantManager.getCurrentTenantID();

// 请求头（appName 等）
AFCHeaderContext.getAppName();
```

```java
// 接口级功能码
@BoundFunction(code = "leave-f-apply-add", name = "提交申请")

// 类级
@ClassBoundFunctions({ @BoundFunction(code = "...", name = "...") })

// 垂直权限（精细化）
@VerticalPermission({ "leave-f-apply-audit" })

// 数据权限（实体清单）
@DataPrivilege
```

## 7. REST 端点（常用）

| 用途 | 方法与路径 |
| --- | --- |
| 登录 | `POST /api/afc/login` |
| 密码公钥 | `GET /api/afc/login/password/key` |
| 当前用户对象 | `POST /api/afc/login/user-object` |
| 应用列表 | `GET /api/afc/apps` |
| 菜单 | `GET /api/afc/menus` |
| 资源 | `GET /api/afc/resources` |
| 当前用户功能码 | `GET /api/afc/resources/current/function` |
| 应用功能码 | `GET /api/afc/resources/current/app-functions/{appId}` |
| 微应用注册 | `POST /api/afc/menus/register-mfp-app` |
| 功能码解析 | `POST /api/afc/function-code-tools/{appId}/parse-function-codes` |
| 功能码导入 | `POST /api/afc/function-code-tools/{appId}/import-function-codes` |
| 字典类型 | `GET /api/afc/dict-types` |
| 字典条目 | `GET /api/afc/dict-entries` |
| 附件上传 | `POST /api/afc/attachments/actions/upload` |
| 附件查询 | `GET /api/afc/attachments` |
| 附件下载 | `GET /api/afc/attachments/{id}/actions/download` |
| 附件删除 | `DELETE /api/afc/attachments/{id}` |
| 操作日志 | `GET /api/afc/operation-logs/tenant` |
| 应用任务 | `/api/afc/app-jobs` |
| SDK 代理 | `POST /api/afc/afc-proxy/{module}/{method}` |

调用约定：

1. **必须带 `Authorization: <token>`**（登录返回的响应头；直接调 REST 就传原始 token，不要加 `afc-token:` 前缀）。
2. **GET 也要带 `Content-Type: application/json`**，否则 500 `Content-Type is not supported`。
3. 返回体不统一：裸对象、`PageResultList`、`{"total","data"}` 都有；业务侧统一适配。
4. 登录密码是 RSA 加密的（`GET /api/afc/login/password/key` 返回 `{type:"RSA", data:"<SPKI base64>"}`，PKCS#1 v1.5）。

## 8. 常见错误码

| 码 | 含义 | 处理 |
| --- | --- | --- |
| 401 | 未登录/token 失效 | 重新登录，检查 `Authorization` |
| `100010` | 无功能码权限 | 授权功能码，或去掉 `@BoundFunction` |
| `100301` | 用户名或密码错误 | 检查登录流程/密码加密 |
| `100340` | Token 不存在 | 别把裸 token 写成 `afc-token:` 给 REST |
| `EOS_COMMON_OTHER_ERROR` + `Content-Type is not supported` | 请求缺 Content-Type | 加 `application/json` |
