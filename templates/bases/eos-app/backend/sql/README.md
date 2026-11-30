# 业务表 DDL

模板不包含业务表。新增模块时把建表脚本放在本目录，命名建议 `NN-<module>-ddl.sql`。

约定：

- 表名小写，前缀 `t_`，例如 `t_contract`。
- 主键用 32 位无横线 UUID（`VARCHAR(32)`），与后端 `UUID.randomUUID().toString().replace("-", "")` 一致。
- 外键列与主键同名大小写保持一致；EOS 的实体映射对列名大小写敏感。
- 时间字段统一 `DATETIME`，创建/修改时间用 `CREATE_TIME` / `UPDATE_TIME`。
- 金额用 `DECIMAL(18,2)`，数量用 `DECIMAL(18,4)`。
- 需要逻辑删除时用 `DEL_FLAG CHAR(1) DEFAULT '0'`。

示例：

```sql
CREATE TABLE IF NOT EXISTS t_example (
  ID          VARCHAR(32) NOT NULL,
  CODE        VARCHAR(64) NOT NULL,
  NAME        VARCHAR(200) NOT NULL,
  AMOUNT      DECIMAL(18,2) NOT NULL DEFAULT 0,
  CREATE_USER VARCHAR(64),
  CREATE_TIME DATETIME,
  UPDATE_TIME DATETIME,
  DEL_FLAG    CHAR(1) NOT NULL DEFAULT '0',
  PRIMARY KEY (ID),
  UNIQUE KEY UK_EXAMPLE_CODE (CODE)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
```
