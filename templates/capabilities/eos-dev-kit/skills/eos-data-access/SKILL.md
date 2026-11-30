---
name: eos-data-access
description: >-
  为 Primeton EOS 9.0 微应用实现业务数据访问：表结构、实体、MyBatis Mapper、查询、分页、事务和 Service/Controller。
  适用于业务表 CRUD、复杂查询、动态 SQL、多数据源和事务问题；不负责前端页面或 AFCenter 平台主数据接口。
---

# EOS 业务数据访问

## 职责边界

本 Skill 只负责**当前微应用自己的业务数据层**。平台用户、组织、岗位、字典、附件和租户数据必须通过 `eos-afcenter-integration` 的公开接口访问，不复制平台表。

默认使用 EOS 已提供的 MyBatis-Plus / MyBatis3 能力；只有项目公开配置或契约明确要求时，才采用其他数据访问方式。

## 最小实现路径

```text
确认表结构与租户/软删要求
→ 建表脚本
→ 实体与显式列映射
→ Mapper / .mybatis3
→ Service（事务边界）
→ Controller / 请求模型
→ 直接相关的查询、分页和持久化检查
```

- 复杂查询、联表和动态条件仍放在 Mapper / `.mybatis3`，不要把 SQL 散落到 Controller。
- 数据库列名、Java 属性、请求字段和返回字段明确映射；不要依赖不确定的命名转换。
- 写操作明确事务边界；多步写入必须在同一事务中完成，事务内不手动提交。
- `SqlSession` 等资源按项目约定关闭；不要自行创建平台已提供的数据源、`SqlSessionFactory` 或分页插件。
- 分页参数、排序、软删和租户条件遵循当前项目已有约定，不凭经验引入另一套规则。
- 业务表只存平台对象的 ID/Code 等引用，不建立平台主数据影子表。

## 按需参考

- API 和约束：`references/api.md`
- 常用查询/分页/事务模式：`references/patterns.md`
- 替代方案及适用边界：`references/alternatives.md`
- 报错排查：`references/troubleshooting.md`

## 完成检查

- 表结构、实体、Mapper 和 SQL 的字段一致。
- 查询具备明确条件、排序和分页边界；没有把用户输入直接拼进 SQL。
- 多步写入的事务、异常和回滚边界清楚。
- Controller 不承载数据访问细节，且未复制 AFC 平台数据。
- 只运行与本次数据层改动直接相关的检查；真实业务验收由 `eos-app-validation` 决定。
