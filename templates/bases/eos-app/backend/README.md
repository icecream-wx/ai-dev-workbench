# 后端（EOS 9.0 + Spring Boot）

应用后端基座：EOS 9.0.0 + Spring Boot，业务为空。由工作台复制到 `code/backend/`，
创建应用时替换应用标识、端口、EOS sys-key、数据库/邮件占位符。

## 结构

```text
pom.xml                       parent = com.primeton.eos:eos-pom:9.0.0；artifactId = 应用 ID
src/                          EOS 源码根（不是 src/main/java）
  .eos                        EOS 构件描述（contribution boot）
  application.properties      端口、应用名、sys-code/sys-key、上传限制
  application-afc.properties  附件持久化模式、AFCenter 集成、附件存储
  application-nacos.properties Nacos 注册（环境变量占位）
  application-job.properties  xxl-job / 邮件
  bootstrap.properties        Nacos 配置中心
  com/primeton/gocom/lowcode/
    Application.java          启动类
    common/                   ApiException / BaseController / CurrentUser / CurrentUserService / HealthController
    config/MybatisPlusConfig   MyBatis-Plus 分页插件配置
  META-INF/_srv/config/       EOS 数据源、缓存、邮件、handler 配置
  META-INF/_srv/primetonlicense.xml  示例 license（正式环境替换为团队 license）
sql/                          业务表 DDL（约定见 sql/README.md；模板不含业务表）
tests/app-boundary.test.cjs   平台边界回归（不复制平台运行时/附件适配）
```

## 配置占位

| 文件 | 占位符 |
| --- | --- |
| `pom.xml` | `{{APP_ID}}` |
| `src/application.properties` | `{{PORT}}`、`{{APP_ID}}`、`{{EOS_SYS_KEY}}` |
| `src/application-afc.properties` | `{{AFCENTER_GATEWAY}}` |
| `src/application-job.properties` | `{{MAIL_HOST}}`、`{{MAIL_USERNAME}}`、`{{MAIL_PASSWORD}}` |
| `src/META-INF/_srv/config/user-config.xml` | `{{DB_HOST}}`、`{{DB_PORT}}`、`{{DB_NAME}}`、`{{DB_USER}}`、`{{DB_PASSWORD}}`、`{{MAIL_HOST}}`、`{{MAIL_USERNAME}}`、`{{MAIL_PASSWORD}}` |

- 未提供的值由工作台写为 `CHANGE_ME`；不要提交真实凭据。
- Redis/Nacos 地址使用环境变量（`REDIS_HOST`/`REDIS_PORT`、`NACOS_ADDR` 等），按部署环境注入。
- 数据库连接在 `src/META-INF/_srv/config/user-config.xml` 的 `DataSource/default` 组。
- `src/META-INF/_srv/primetonlicense.xml` 只是示例形态，正式环境替换为团队 license，不要改成个人 license。

## 构建与运行

```bash
mvn -o -q clean package
mvn -o -q dependency:build-classpath -Dmdep.outputFile=target/classpath.txt
java -Djava.net.preferIPv4Stack=true -Duser.timezone=Asia/Shanghai -Dfile.encoding=UTF-8 \
     -cp "target/classes:$(cat target/classpath.txt)" com.primeton.gocom.lowcode.Application
```

说明：`maven-jar-plugin` 只产出不含依赖、也没有 `Main-Class` 的薄 jar，
直接 `java -jar target/<app>-9.0.0.jar` 会报“没有主清单属性”；
用上面的 `-cp target/classes:<依赖 classpath>` 方式启动，与平台内其它 EOS 应用一致。

依赖内部 Maven 仓库中的 EOS 9.0.0 制品；无内部仓库/平台环境时不要宣称可构建或可运行。

## 平台能力（由平台提供，不要重复实现）

附件（`/api/afc/attachments`）、业务字典（`/api/afc/dict-types`、`/api/afc/dict-entries`）、
组织/人员/角色/租户、工作流 BFP、低代码模型等都由 AFCenter 提供。这些接口需要登录态与功能码授权；
未登录直接调用会返回 `100010 No permission`。

- 平台组件/接口只读公开契约，不探测平台源码、不复制平台运行时、不猜接口或凭据。
- `HealthController` 提供 `GET /api/health`，供前端确认连通性，不参与平台鉴权功能码。
