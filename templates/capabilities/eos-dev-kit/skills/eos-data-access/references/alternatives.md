# 其它数据访问方式（什么时候不用 MyBatis）

EOS 平台同时提供多套数据能力，选错会带来维护成本。默认用 MyBatis-Plus，下面是例外场景。

## 1. `SimpleConnectionHelper` 裸 JDBC

平台最底层取连接方式；以下仅为模式说明，不代表当前存在业务模块。

```java
try (Connection conn = SimpleConnectionHelper.getConnection();
     PreparedStatement ps = conn.prepareStatement("SELECT ... WHERE ID = ?")) {
    ps.setString(1, id);
    try (ResultSet rs = ps.executeQuery()) { ... }
}
```

适合：

- 一两条报表/统计 SQL，不想建实体和 Mapper；
- 维护已有裸 JDBC 代码（保持一致性）；
- 需要精细控制批处理/游标。

不适合：常规业务 CRUD（手写 ResultSet 映射、无分页、无事务声明，容易写漏）。

> 迁移建议：新模块用 MyBatis；老模块改动时再顺手迁，不做一次性重写。

## 2. 命名 SQL（`.namingsql`）

EOS 自带 iBATIS 2 风格的命名 SQL，后缀 `.namingsql`，由 `NamedSqlFileLoader` 加载：

```xml
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE sqlMap PUBLIC "-//iBATIS.com//DTD SQL Map 2.0//EN" "http://www.ibatis.com/dtd/sql-map-2.dtd">
<sqlMap namespace="com.example.sql.order">
    <select id="selectById" parameterClass="java.lang.String" resultClass="java.util.HashMap">
        SELECT * FROM t_order WHERE ID = #id#
    </select>
</sqlMap>
```

调用：

```java
try (Connection conn = SimpleConnectionHelper.getConnection()) {
    INamedSqlSession session = NamedSqlSessionFactory.createSQLMapSession(conn);
    List list = session.queryForList("com.example.sql.order.selectById", id);
}
```

适合：只想要「SQL 外置到文件」、不引入 Mapper 接口的老式写法。
缺点：iBATIS 2 DTD、`#xx#` 占位符、无 MyBatis-Plus 能力。**新代码不推荐**。

## 3. 既有 DAS 代码

仅在项目已经存在 `.hbm`、`DASManager` 或 `AbstractDatabaseDao` 且本次需求必须保持兼容时沿用；新业务默认不要新建这套映射，优先 MyBatis-Plus。

## 4. 平台 AFC 接口（不是本应用数据）

这些数据在 AFCenter 基座，不要在应用库里建同构表：

| 能力 | 接口 |
| --- | --- |
| 业务字典 | `/api/afc/dict-types`、`/api/afc/dict-entries`（按类型取项：`POST /api/afc/dict-entries/type-code/dicts`） |
| 组织/人员/角色/租户 | `/api/afc/orgs`、`/api/afc/employees`、`/api/afc/roles`、`/api/afc/tenants` |
| 附件 | `/api/afc/attachments/**`（受功能码 `afc-f-attachment-upload` 控制） |

调用要点：

- 开发态 `/api` 默认代理到本应用后端，调基座接口要在 `code/frontend/build/webpack.dev.js` 额外加 `/api/afc` 代理；
- 这些接口需要登录态/功能码，匿名直连会返回 `100010 No permission`；
- 附件默认由平台附件能力提供；业务应用不得因为“有附件需求”就新增或复用未经当前需求确认的 `FileController`。只有业务设计明确要求自定义上传时，才单独确认职责、协议、存储和安全边界。

## 5. 决策表

| 需求 | 选择 |
| --- | --- |
| 本应用业务表 CRUD | **MyBatis-Plus** |
| 复杂查询/报表 SQL | MyBatis-Plus + `.mybatis3` |
| 一次性统计、迁移脚本 | `SimpleConnectionHelper` |
| 已有 iBATIS 命名 SQL | 保留 `.namingsql`，新代码不再加 |
| 需要平台实体元数据/数据权限 | DAS 实体 + `.hbm`（评估成本后再说） |
| 字典/组织/人员/附件 | AFC 接口 |
