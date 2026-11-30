# 报错排查

## 启动阶段

| 现象 | 原因 | 处理 |
| --- | --- | --- |
| `cannot found datasource with name 'default'` / `C3P0PooledConnectionPool` 连接失败 | 数据源没配好 | 检查 `code/backend/src/META-INF/_srv/config/user-config.xml` 的 `<group name="default">`：驱动、URL、账号密码；确认库已启动、库名存在 |
| 启动卡在 Nacos | Nacos 未启动或地址错 | `application-nacos.properties` 的 `${NACOS_ADDR:127.0.0.1:8848}`；本地可临时关掉 Nacos 注册 |
| 启动报 Redis 连不上 | `eos.cache.mode=redis` | 本地无 Redis 时改配置或启动 Redis；与 MyBatis 无关，但会阻塞启动 |

## 运行阶段

| 报错 | 原因 | 处理 |
| --- | --- | --- |
| `Invalid bound statement (not found): com.x.XxxMapper.selectXxx` | `.mybatis3` 未加载 / namespace 不匹配 / statement id 拼错 | ① 确认文件在 `target/classes` 对应包下；② namespace 必须是接口全名；③ `<select id>` 必须与方法名一致 |
| `Mapper 接口能注入但方法全报 not found` | 只有 Java 接口，没有同名 `.mybatis3` | MyBatis 不会自动扫描接口；补一个 `<mapper namespace="..."/>` 文件（可以为空） |
| `Type interface com.x.XxxMapper is not known to the MapperRegistry` | 同上 | 同上 |
| 查询结果字段全 `null` | 缺 getter/setter；或列名大小写/下划线不匹配 | 实体加 `@TableField("大写列名")`；或写 `resultMap` |
| `Unknown column 'xxx' in 'field list'` | `@TableField` 写的列名在表里不存在 | 对照 `SHOW COLUMNS FROM t_xxx` 修正 |
| 插入后 `id` 为 `null` | 手动把 id 设成空串，或用了 `IdType.AUTO` 但表不是自增 | 用 `IdType.ASSIGN_UUID` 并 `setId(null)` |
| 查询查不到刚插入的数据 | 插入走的是另一个数据源/另一个库；或事务未提交 | 确认 `getSqlSession(dsName)` 一致；写方法加 `@Transactional` |
| `TooManyResultsException` | `selectOne` 查出多条 | 加唯一条件，或改用 `selectList` 取第一条 |
| 分页返回 `total=0`、`records` 是全部数据 | 没装分页插件 | 加 `mybatis-plus-jsqlparser` 依赖 + `PaginationInnerInterceptor` Bean，重启 |
| `ClassNotFoundException: PaginationInnerInterceptor` | 同上，类在 `mybatis-plus-jsqlparser` 里 | 同上 |
| 改了 `.mybatis3` 没生效 | EOS 不热加载 classpath 里的 mapper | `mvn compile` 后重启后端 |
| `Connection is closed` / 连接池耗尽 | SqlSession 没 close；或用了 `getMapperProxy` 不关 | 一律 try-with-resources |
| 事务不回滚 | 方法不是 Spring Bean；异常被吞；方法非 public；同类内部调用绕过代理 | 把事务方法放到独立 `@Service`，异常往外抛 |
| 500 但数据已落库 / `Transaction rolled back because it has been marked as rollback-only` | 在事务外重试，或异常被 catch 后继续写（EOS 对所有 Bean 方法都套了事务） | 重试放进同一事务做语句级重试；写方法命名 `create*/update*/delete*` |
| 并发取号 `Deadlock found` | 用 `SELECT MAX(...) FOR UPDATE` 取号，间隙锁互相死锁 | 用单行计数表 + `LAST_INSERT_ID(SEQ+1)` 原子自增 |
| `LAST_INSERT_ID()` 为 0/旧值 | 自增与读取不在同一连接 | 放在同一个 `SqlSession` 内 |

## 定位手段

```bash
# 1. 确认 mapper 是否进了 classpath
find code/backend/target/classes -name "*.mybatis3"

# 2. 看后端日志有没有 mapper 加载/绑定错误
grep -iE "mybatis|mapper|Invalid bound|BindingException" code/backend/target/*.log | tail -50

# 3. 直接连库验证表和列
mysql -h127.0.0.1 -uroot -p afc_standalone -e "SHOW COLUMNS FROM t_xxx;"

# 4. 确认数据源名
grep -n '<group name=' code/backend/src/META-INF/_srv/config/user-config.xml
```

## 一个最小自检

出现问题时先用最小集合排除“框架没通”还是“SQL/映射错”：

1. 新建一张两列的表；
2. 实体 + `BaseMapper` + 只含 namespace 的 `.mybatis3`；
3. `selectList(null)` 能返回数据 → 框架通了；
4. 再加自定义 `<select>`，报错就是 XML/映射问题。
