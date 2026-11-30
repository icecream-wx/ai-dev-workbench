# 常用写法

## 1. 分页列表（关键字 + 状态）

```java
public IPage<Order> page(long pageNo, long pageSize, String kw, String status) {
    try (SqlSession session = Mybatis3SqlSessionFactoryManager.INSTANCE.getSqlSession("default")) {
        return session.getMapper(OrderMapper.class).selectPage(
                new Page<>(pageNo, pageSize),
                Wrappers.<Order>lambdaQuery()
                        .like(StringUtils.hasText(kw), Order::getOrderNo, kw)
                        .eq(StringUtils.hasText(status), Order::getStatus, status)
                        .orderByDesc(Order::getCreateTime));
    }
}
```

Controller 层转成前端约定的结构：

```java
Map<String, Object> data = new LinkedHashMap<>();
data.put("total", page.getTotal());
data.put("records", page.getRecords());
return Map.of("data", data);
```

## 2. 详情（含不存在处理）

```java
public Order detail(String id) {
    try (SqlSession session = Mybatis3SqlSessionFactoryManager.INSTANCE.getSqlSession("default")) {
        Order order = session.getMapper(OrderMapper.class).selectById(id);
        if (order == null) throw ApiException.notFound("订单不存在: " + id);
        return order;
    }
}
```

## 3. 新增 / 修改 / 删除

```java
@Transactional
public String create(Order input) {
    input.setId(null);
    input.setDelFlag("0");
    input.setCreateTime(LocalDateTime.now());
    input.setCreateUser(CurrentUser.name());
    try (SqlSession s = Mybatis3SqlSessionFactoryManager.INSTANCE.getSqlSession("default")) {
        s.getMapper(OrderMapper.class).insert(input);
    }
    return input.getId();
}

@Transactional
public void update(Order input) {
    try (SqlSession s = Mybatis3SqlSessionFactoryManager.INSTANCE.getSqlSession("default")) {
        OrderMapper mapper = s.getMapper(OrderMapper.class);
        if (mapper.selectById(input.getId()) == null) throw ApiException.notFound("订单不存在");
        mapper.updateById(input);       // 只更新非 null 字段
    }
}

@Transactional
public void delete(String id) {
    try (SqlSession s = Mybatis3SqlSessionFactoryManager.INSTANCE.getSqlSession("default")) {
        s.getMapper(OrderMapper.class).deleteById(id);
    }
}
```

> `updateById` 默认跳过 null 字段；要把字段置空，用 `Wrappers.lambdaUpdate().set(Order::getXxx, null)` 或写自定义 update。

## 4. 主子表（一个事务写多张表）

```java
@Transactional
public void save(Order order, List<OrderItem> items) {
    try (SqlSession s = Mybatis3SqlSessionFactoryManager.INSTANCE.getSqlSession("default")) {
        OrderMapper om = s.getMapper(OrderMapper.class);
        OrderItemMapper im = s.getMapper(OrderItemMapper.class);

        om.insert(order);
        for (OrderItem item : items) {
            item.setId(null);
            item.setOrderId(order.getId());
            im.insert(item);
        }
    }
}
```

同一个 `SqlSession` 内复用 Mapper，事务由外层 `@Transactional` 统一提交/回滚。

## 5. 关联查询（避免 N+1）

子查询 / join 都写在 `.mybatis3`，用 `@TableField(exist = false)` 接聚合字段：

```xml
<select id="selectWithStats" resultType="com.example.business.order.Order">
    SELECT o.ID, o.ORDER_NO, o.SUPPLIER_ID, o.TOTAL_AMOUNT,
           (SELECT COUNT(1) FROM t_order_item i WHERE i.ORDER_ID = o.ID) AS ITEM_COUNT
    FROM t_order o
    WHERE o.DEL_FLAG = '0'
    ORDER BY o.CREATE_TIME DESC
</select>
```

```java
@TableField(exist = false)
private Long itemCount;      // 列别名 ITEM_COUNT -> itemCount
```

EOS 在构建 `MybatisConfiguration` 时**强制** `mapUnderscoreToCamelCase = true`，所以 `ITEM_COUNT` 能自动映射到 `itemCount`。
只有别名不符合下划线转驼峰规则时，才需要显式 `resultMap`：

```xml
<resultMap id="WithStats" type="...Order">
  <id column="ID" property="id"/>
  <result column="ORDER_NO" property="orderNo"/>
  <result column="ITEM_COUNT" property="itemCount"/>
</resultMap>
```

## 6. 批量写

```java
@Transactional
public void batchInsert(List<OrderItem> items) {
    try (SqlSession s = Mybatis3SqlSessionFactoryManager.INSTANCE.getSqlSession("default")) {
        OrderItemMapper mapper = s.getMapper(OrderItemMapper.class);
        for (OrderItem item : items) mapper.insert(item);   // 数据量小够用
    }
}
```

量大时（>1000）在 `.mybatis3` 用 `<foreach>` 写多值 insert，别在循环里一条条发。

## 7. 逻辑删除

两种方式二选一，不要混用：

- `@TableLogic` 注解：`selectXxx` 自动加 `DEL_FLAG='0'`，`deleteById` 变成 update；
- 手写：所有查询显式 `.eq(Xxx::getDelFlag, "0")`，删除用 `update` 置 1。

## 8. 统计/存在性

```java
Long count = mapper.selectCount(Wrappers.<Order>lambdaQuery().eq(Order::getStatus, "1"));
boolean exists = mapper.exists(Wrappers.<Order>lambdaQuery().eq(Order::getOrderNo, no));
```

## 9. 排序字段白名单

前端传 `sortField` 时不要直接拼进 SQL：

```java
private static final Map<String, SFunction<Order, ?>> SORT = Map.of(
        "orderNo", Order::getOrderNo,
        "createTime", Order::getCreateTime,
        "totalAmount", Order::getTotalAmount);

SFunction<Order, ?> column = SORT.getOrDefault(sortField, Order::getCreateTime);
query.orderBy(true, "asc".equalsIgnoreCase(sortOrder), column);
```

## 10. 日期范围

```java
LocalDateTime start = LocalDate.parse(startDate).atStartOfDay();
LocalDateTime end = LocalDate.parse(endDate).plusDays(1).atStartOfDay();
query.ge(start != null, Order::getCreateTime, start)
     .lt(end != null, Order::getCreateTime, end);
```

## 11. 并发安全的流水号（订单号/单据号）

场景：编号规则 `前缀 + yyyyMMdd + 3 位流水`，多用户同时建单不能撞号。

**不要**用 `SELECT MAX(编号) ... FOR UPDATE` 取号：范围查询会加间隙锁，并发下容易
`Deadlock found when trying to get lock`。

用单行计数表，靠主键行锁串行化，一条语句完成“自增 + 返回新值”：

```sql
CREATE TABLE IF NOT EXISTS t_order_seq (
  SEQDAY CHAR(8) NOT NULL COMMENT 'yyyyMMdd',
  SEQ    INT      NOT NULL DEFAULT 0,
  PRIMARY KEY (SEQDAY)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- 已有历史单据时回填一次（可重复执行）
INSERT INTO t_order_seq (SEQDAY, SEQ)
SELECT SUBSTRING(ORDERNO, 6, 8), MAX(CAST(SUBSTRING(ORDERNO, 14) AS UNSIGNED))
FROM t_order WHERE ORDERNO LIKE 'ORDER%'
GROUP BY SUBSTRING(ORDERNO, 6, 8)
ON DUPLICATE KEY UPDATE SEQ = GREATEST(SEQ, VALUES(SEQ));
```

`.mybatis3`：

```xml
<insert id="nextSeq">
    INSERT INTO t_order_seq (SEQDAY, SEQ)
    VALUES (#{day}, LAST_INSERT_ID(1))
    ON DUPLICATE KEY UPDATE SEQ = LAST_INSERT_ID(SEQ + 1)
</insert>

<select id="lastInsertId" resultType="long">
    SELECT LAST_INSERT_ID()
</select>
```

Java（**两条语句必须同一个 SqlSession / 同一连接**）：

```java
static String nextOrderNo(SqlSession session) {
    String day = LocalDate.now().format(DateTimeFormatter.ofPattern("yyyyMMdd"));
    OrderMapper mapper = session.getMapper(OrderMapper.class);
    mapper.nextSeq(day);
    long seq = mapper.lastInsertId();
    return "ORDER" + day + String.format("%03d", seq);
}
```

兜底：若计数器落后于实际数据（例如历史数据没回填），插入会报 1062。
MySQL 的重复键错误**只回滚当前语句**，事务仍可用，所以在同一事务里重新自增重试即可：

```java
for (int attempt = 0; attempt < 10; attempt++) {
    order.setOrderNo(nextOrderNo(session));
    try {
        mapper.insertOrder(order, user);
        break;
    } catch (RuntimeException e) {
        if (!isDuplicateKey(e)) throw e;   // 1062 / Duplicate entry
    }
}
```

不要把这个循环放到事务方法外面：外层事务会被标记 rollback-only，见 SKILL.md 规则 5。
