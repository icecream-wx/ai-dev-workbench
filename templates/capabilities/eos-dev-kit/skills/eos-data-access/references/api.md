# EOS MyBatis API 速查

## 入口：`Mybatis3SqlSessionFactoryManager`

`com.primeton.das.sql.impl.mybatis3.Mybatis3SqlSessionFactoryManager`（平台 `eos-ptp-das-sql`）：

```java
SqlSession session = Mybatis3SqlSessionFactoryManager.INSTANCE.getSqlSession("default");
session.getMapper(XxxMapper.class);
session.close();          // 用 try-with-resources
```

| 方法 | 说明 |
| --- | --- |
| `getSqlSession(String dsName)` | 取 SqlSession，内部 `openSession(false)`；**必须手动 close** |
| `getSqlSessionFactory(String dsName)` | 取 `SqlSessionFactory`（`SqlSessionFactoryWrapper`） |
| `getMapperProxy(String dsName, Class<T>)` | 返回 Mapper 代理，但**不 close session**，长跑会泄漏连接，不建议 |
| `getMapperResources()` | 已登记的 `.mybatis3` 资源 |
| `addMapperResources(Object...)` | 运行时补登记资源（极少用） |
| `refresh()` | 重新构建工厂（EOS 模型刷新时自动调用） |

数据源名就是 `code/backend/src/META-INF/_srv/config/user-config.xml` 里 `<group name="...">` 的名字，平台默认叫 `default`。

## 平台内建版本

| 组件 | 版本 | 说明 |
| --- | --- | --- |
| mybatis | 3.5.19 | 平台传递依赖 |
| mybatis-spring | 3.0.5 | `SpringManagedTransactionFactory` |
| mybatis-plus | 3.5.16 | `MybatisConfiguration` + `ExtendDefaultSqlInjector` |
| mybatis-plus-jsqlparser | 3.5.16 | **不在传递依赖里**，分页需要自己加 |

EOS 对 `MybatisConfiguration` 做了定制：

- `ObjectFactory` / `ObjectWrapperFactory` 换成 `DataObjectFactory` / `DataObjectWrapperFactory`（兼容 EOS 数据对象）；
- `SqlInjector` 换成 `ExtendDefaultSqlInjector`（`BaseMapper` 方法可用）；
- 事务用 `ExtendSpringManagedTransaction`，会读 `TransactionSynchronizationManager`，因此**Spring 事务生效**；
- 启动时从 Spring 容器收集 `InnerInterceptor` Bean 并加入 `MybatisPlusInterceptor`。

## 实体注解（MyBatis-Plus）

```java
@TableName("t_order")                       // 表名
public class Order {
    @TableId(value = "ID", type = IdType.ASSIGN_UUID)   // 32 位无横线 UUID
    private String id;

    @TableField("ORDER_NO")                 // 列名显式声明，避免驼峰/大写差异
    private String orderNo;

    @TableField(exist = false)              // 非数据库字段（例如聚合出来的 materialCount）
    private Long itemCount;

    @TableLogic                             // 可选：逻辑删除字段，select 自动过滤、delete 变 update
    private String delFlag;
}
```

有用到的类型：`String`、`Integer/Long`、`BigDecimal`、`LocalDateTime`、`java.util.Date`、`byte[]`。

## 常用查询构造器

```java
// 链式 lambda（类型安全，推荐）
Wrappers.<Order>lambdaQuery()
        .eq(Order::getSupplierId, supplierId)
        .in(CollUtil.isNotEmpty(ids), Order::getId, ids)
        .like(StringUtils.hasText(kw), Order::getOrderNo, kw)
        .between(start != null, Order::getCreateTime, start, end)
        .orderByDesc(Order::getCreateTime);

// 字符串列名（动态列/复杂条件时才用）
Wrappers.<Order>query().apply("DATE(CREATE_TIME) = {0}", day);
```

`BaseMapper` 常用方法：`selectById`、`selectBatchIds`、`selectOne`、`selectList`、`selectCount`、`selectPage`、`insert`、`updateById`、`deleteById`、`delete(Wrapper)`。

## `.mybatis3` 支持的写法

标准 MyBatis 3 全部支持：

```xml
<select id="..." resultType="全类名" | resultMap="...">
  <if test="..."> ... </if>
  <where> ... </where>
  <foreach collection="ids" item="id" open="(" separator="," close=")">#{id}</foreach>
  <choose><when test="...">...</when><otherwise>...</otherwise></choose>
  <include refid="..."/>
</select>

<insert id="..." useGeneratedKeys="false"> ... </insert>
<update id="..."> ... </update>
<delete id="..."> ... </delete>

<sql id="Base_Column_List">ID, CODE, NAME</sql>
<resultMap id="..." type="全类名"> ... </resultMap>
```

注意：

- `#{}` 走预编译；`${}` 是字符串拼接，只有动态表名/排序字段才用，且必须白名单校验；
- Oracle/MySQL 差异可用 `databaseId`（EOS 会按数据源自动设置 `databaseId`，如 `mysql`）；
- 分页不要自己拼 `LIMIT`，除非没装分页插件。

## 事务

```java
@Service
public class OrderService {

    @Transactional
    public void createWithItems(Order order, List<OrderItem> items) {
        try (SqlSession s = Mybatis3SqlSessionFactoryManager.INSTANCE.getSqlSession("default")) {
            OrderMapper om = s.getMapper(OrderMapper.class);
            OrderItemMapper im = s.getMapper(OrderItemMapper.class);
            om.insert(order);
            for (OrderItem item : items) im.insert(item);
        }   // 不 commit，交给 Spring 事务
    }
}
```

- 生效条件：`@Transactional` 方法在 Spring Bean 上、`public`、异常向外抛（`RuntimeException` 默认回滚）。
- 平台事务管理器：`com.primeton.spring.DASTransactionManager`（实现 `PlatformTransactionManager`），Bean 名 `DefaultTransactionManager`。
- 只读查询可加 `@Transactional(readOnly = true)`，但非必需。
- 跨数据源事务：不要指望一个 `@Transactional` 覆盖两个数据源，需要按数据源分别控制。

### EOS 还会额外套一层按方法名匹配的事务

`code/backend/src/META-INF/_srv/config/spring.xml`：

```xml
<bean id="DefaultNamingTransactionAttribute" class="org.springframework.transaction.interceptor.NameMatchTransactionAttributeSource">
  <property name="properties">
    <props>
      <prop key="insert*">PROPAGATION_REQUIRED</prop>
      <prop key="create*">PROPAGATION_REQUIRED</prop>
      <prop key="update*">PROPAGATION_REQUIRED</prop>
      <prop key="delete*">PROPAGATION_REQUIRED</prop>
      <prop key="save*">PROPAGATION_REQUIRED</prop>
      <prop key="remove*">PROPAGATION_REQUIRED</prop>
      <prop key="query*">PROPAGATION_REQUIRED,readOnly</prop>
      <prop key="*">PROPAGATION_REQUIRED,readOnly</prop>
    </props>
  </property>
</bean>
```

要点：

- **每个 Spring Bean 方法都在事务里**；叫 `list/get/count` 的方法是 `readOnly` 事务。
- 写方法建议按 `create*/update*/delete*` 命名；否则即使方法体里写库，外层也是 `readOnly`（MySQL 下通常仍能写，但不该依赖）。
- 事务方法不要“catch 异常后继续用同一请求重试”：异常穿过事务代理后事务已被标记 rollback-only，
  后面即使写成功，最终提交也会抛
  `IllegalStateException: Transaction rolled back because it has been marked as rollback-only`，
  甚至出现 500 但数据已落库。重试要么在同一事务内做语句级重试，要么用原子计数（见 patterns 第 11 节）。
- 查询方法被 `readOnly` 包裹时，不要在里面执行写操作。

## 返回结构与异常

沿用应用约定：

```java
return Map.of("data", payload);                       // 成功
throw ApiException.badRequest("code 不能为空");        // 4xx，BaseController 转 {"errorMessage": "..."}
```

列表统一返回 `{"data": {"total": n, "records": [...]}}`，前端 `request()` 直接拿 `data`。

## 文件位置

```
code/backend/
  sql/NN-module-ddl.sql                         建表脚本
  src/com/example/business/<module>/
      Xxx.java                                  实体
      XxxMapper.java                            Mapper 接口
      XxxMapper.mybatis3                        MyBatis 映射（同包同名）
      XxxService.java                           业务 + 事务
      XxxController.java                        接口
      MybatisConfig.java                        分页插件（全应用一份即可）
```

`mvn compile` 会把 `src` 下的非 `.java` 文件一起复制到 `target/classes`，所以 `.mybatis3` 会随包发布。
