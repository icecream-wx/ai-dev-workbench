/**
 * 应用脚手架：EOS 渲染 + 共享工作区结构（含 skills/commands/模板副本）
 *
 * 使用临时 SQLite + 临时 projects 目录；不启动 opencode、不调用模型。
 */
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test, { after } from 'node:test'

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'wb-scaffold-'))
const projects = path.join(root, 'projects')
process.env.RG_DATA_DIR = path.join(root, 'data')
process.env.RG_PROJECTS_DIR = projects
process.env.OPENCODE_AUTO_START = 'false'

interface Setup {
  scaffold: typeof import('./scaffold')
  distribution: typeof import('../templates/distribution')
  db: typeof import('../db').db
}

let setupPromise: Promise<Setup> | null = null

function setup(): Promise<Setup> {
  if (setupPromise) return setupPromise
  setupPromise = (async () => {
    const dbModule = await import('../db')
    const scaffold = await import('./scaffold')
    const distribution = await import('../templates/distribution')
    return { scaffold, distribution, db: dbModule.db }
  })()
  return setupPromise
}

after(async () => {
  if (setupPromise) {
    const { db } = await setupPromise
    db.close()
  }
  fs.rmSync(root, { recursive: true, force: true })
})

function walk(dir: string, files: string[] = []): string[] {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) walk(full, files)
    else if (entry.isFile()) files.push(full)
  }
  return files
}

test('scaffoldApp：EOS 渲染 + 工作区结构 + 受管资源', async () => {
  const { scaffold, distribution, db } = await setup()
  scaffold.scaffoldApp(
    {
      appId: 'leave-test',
      appName: '请假管理',
      backendPort: 18081,
      secrets: {
        eosSysKey: 'TEST_SYS_KEY',
        dbHost: 'db.example',
        dbPort: '3307',
        dbName: 'leave_db',
        dbUser: 'leave_user',
        dbPassword: 's3&cret',
        mailHost: 'smtp.example',
        mailUsername: 'mail_user',
        mailPassword: 'mail_pass'
      },
      requirementTemplateId: 'builtin-prd-lite'
    },
    projects
  )

  const appDir = scaffold.appDirOf('leave-test', projects)
  for (const relative of [
    'AGENTS.md',
    'README.md',
    'opencode.json',
    'code/backend/pom.xml',
    'code/backend/README.md',
    'code/backend/sql/README.md',
    'code/backend/tests/app-boundary.test.cjs',
    'code/backend/.classpath',
    'code/backend/.project',
    'code/backend/.settings/org.eclipse.jdt.core.prefs',
    'code/backend/META-INF/spring-configuration-metadata.json',
    'code/backend/src/.eos',
    'code/backend/src/META-INF/_srv/primetonlicense.xml',
    'code/backend/src/com/primeton/gocom/lowcode/Application.java',
    'code/backend/src/com/primeton/gocom/lowcode/common/HealthController.java',
    'code/backend/src/com/primeton/gocom/lowcode/config/MybatisPlusConfig.java',
    'code/frontend/package.json',
    'code/frontend/setting.json',
    'code/frontend/.gitignore',
    'code/frontend/.npmrc',
    'code/frontend/playwright.config.cjs',
    'code/frontend/build/mfp.config.js',
    'code/frontend/public/index_app.html',
    'code/frontend/src/main.js',
    'code/frontend/src/bootstrap.js',
    'code/frontend/src/standalone/index.js',
    'code/frontend/src/views/index.vue',
    'code/frontend/src/components/PageTemplates/index.js',
    'code/frontend/src/components/PageTemplates/ListPage.vue',
    'code/frontend/src/preferences/GlobalPreference.js',
    'code/frontend/e2e/account-store.cjs',
    'code/frontend/tests/standalone-dev.test.cjs',
    'docs/requirements',
    'docs/design',
    '.opencode/skills/adw-requirements-document/SKILL.md',
    '.opencode/skills/adw-template-req-builtin-prd-lite/SKILL.md',
    '.opencode/skills/adw-template-req-builtin-prd-lite/assets/template.md',
    '.opencode/skills/adw-template-req-builtin-prd-lite/_manifest.json',
    '.opencode/skills/adw-design-artifacts/SKILL.md',
    '.opencode/skills/adw-design-artifacts/references/entities.schema.json',
    '.opencode/skills/adw-design-artifacts/references/pages.schema.json',
    '.opencode/skills/adw-design-artifacts/references/entities-example.json',
    '.opencode/skills/adw-design-artifacts/references/pages-example.json',
    '.opencode/skills/adw-design-artifacts/scripts/validate.mjs',
    '.opencode/skills/adw-api-design/SKILL.md',
    '.opencode/skills/adw-api-design/scripts/lib/api-design-core.cjs',
    '.opencode/skills/adw-api-design/scripts/validate-api-design.mjs',
    '.opencode/commands/update-requirements.md',
    '.opencode/commands/generate-design.md',
    '.opencode/commands/generate-api-design.md',
    '.opencode/commands/preview-app.md',
    '.opencode/commands/check-consistency.md',
    'docs/capabilities.json',
    'docs/capabilities/index.md',
    // 默认能力 eos-dev-kit（skills / plugins / config / scripts / docs / tests / e2e / 能力说明）
    '.opencode/skills/eos-development-efficiency/SKILL.md',
    '.opencode/skills/eos-pm-page-dev/SKILL.md',
    '.opencode/skills/eos-afcenter-integration/SKILL.md',
    '.opencode/skills/eos-data-access/SKILL.md',
    '.opencode/skills/eos-app-validation/SKILL.md',
    '.opencode/skills/eos-skill-maintenance/SKILL.md',
    '.opencode/plugins/prohibition-guard.js',
    '.opencode/plugins/skill-compaction-policy.js',
    '.opencode/plugins/lib/prohibition-guard.cjs',
    '.opencode/plugins/README.md',
    '.opencode/plugins/config/skill-priority.json',
    '.opencode/plugins/config/skill-compaction-policy.json',
    '.opencode/scripts/test-account.cjs',
    '.opencode/scripts/lib/test-account-store.cjs',
    '.opencode/docs/tool-usage.md',
    '.opencode/docs/tool-docs/commands.md',
    '.opencode/docs/tool-docs/testing-api.md',
    '.opencode/tests/prohibition-guard.test.cjs',
    '.opencode/tests/skill-priority.test.cjs',
    '.opencode/tests/tool-documentation.test.cjs',
    '.opencode/tests/tool-source-guard.test.cjs',
    'docs/capabilities/eos-dev-kit/README.md',
    'docs/capabilities/eos-dev-kit/_manifest.json'
  ]) {
    assert.ok(fs.existsSync(path.join(appDir, relative)), `缺少 ${relative}`)
  }
  // 退役 req/design agent；不创建任何 git 文件
  assert.equal(fs.existsSync(path.join(appDir, '.opencode', 'agents')), false)
  assert.equal(fs.existsSync(path.join(appDir, '.git')), false)
  assert.equal(fs.existsSync(path.join(appDir, '.gitignore')), false)

  // 应用代码统一在 code/ 下：应用根不再出现 backend/ 与 frontend/
  assert.ok(fs.existsSync(path.join(appDir, 'code', 'backend', 'pom.xml')), '缺少 code/backend/pom.xml')
  assert.ok(fs.existsSync(path.join(appDir, 'code', 'frontend', 'package.json')), '缺少 code/frontend/package.json')
  assert.equal(fs.existsSync(path.join(appDir, 'backend')), false, '应用根不应再有 backend/')
  assert.equal(fs.existsSync(path.join(appDir, 'frontend')), false, '应用根不应再有 frontend/')

  // 基座剥离业务/演示：order/supplier/MaterialFileController/SQL 示例/前端业务页/opencode.json
  for (const relative of [
    'code/backend/src/com/primeton/gocom/lowcode/order',
    'code/backend/src/com/primeton/gocom/lowcode/supplier',
    'code/backend/src/com/primeton/gocom/lowcode/common/MaterialFileController.java',
    'code/backend/sql/01-supplier-order-ddl.sql',
    'code/backend/sql/02-test-data.sql',
    'code/backend/logs',
    'code/backend/target',
    'code/frontend/src/views/config/BusinessOwnerConfig.vue',
    'code/frontend/src/views/dev/PmSelectors.vue',
    'code/frontend/examples',
    'code/frontend/tools',
    'code/frontend/opencode.json',
    'code/frontend/e2e/debug.app.spec.cjs',
    'code/frontend/e2e/artifacts',
    'code/frontend/e2e/.auth'
  ]) {
    assert.equal(fs.existsSync(path.join(appDir, relative)), false, `基座不应包含 ${relative}`)
  }

  const appAgents = fs.readFileSync(path.join(appDir, 'AGENTS.md'), 'utf8')
  assert.match(appAgents, /所有面向用户的文字.*一律使用中文/)
  assert.match(appAgents, /受管资源/)
  assert.match(appAgents, /不要执行任何 git 操作/)
  assert.match(appAgents, /<!-- adw:base:begin -->/)
  assert.match(appAgents, /<!-- adw:workbench:begin -->/)
  assert.match(appAgents, /<!-- adw:capabilities:begin -->/)
  assert.match(appAgents, /<!-- adw:user:begin -->/)
  assert.match(appAgents, /基座：EOS 9 应用|EOS 9\.0 \+ Spring Boot/)
  assert.ok(appAgents.indexOf('<!-- adw:base:begin -->') < appAgents.indexOf('<!-- adw:workbench:begin -->'))
  assert.match(appAgents, /已启用能力：eos-dev-kit；开发期先加载能力入口 skill/)
  assert.match(appAgents, /与团队 skill 冲突时以能力 skill 为准/)

  const selection = JSON.parse(fs.readFileSync(path.join(appDir, 'docs', 'capabilities.json'), 'utf8')) as {
    schemaVersion: number
    base: { id: string }
    capabilities: unknown[]
  }
  assert.equal(selection.schemaVersion, 1)
  assert.equal(selection.base.id, 'eos-app')
  assert.deepEqual(selection.capabilities, [{ id: 'eos-dev-kit' }])

  // 默认能力：镜像 + expectedSkillIds + 能力说明/manifest
  const defaultMirror = db.prepare('SELECT value FROM app_settings WHERE key = ?').get('app.leave-test.capabilities') as
    | { value: string }
    | undefined
  assert.ok(defaultMirror, '缺少默认能力的 app_settings 镜像')
  assert.deepEqual((JSON.parse(defaultMirror.value) as { capabilities: Array<{ id: string }> }).capabilities, [
    { id: 'eos-dev-kit' }
  ])
  const defaultSkills = distribution.expectedSkillIds('leave-test')
  for (const skill of [
    'eos-development-efficiency',
    'eos-pm-page-dev',
    'eos-afcenter-integration',
    'eos-data-access',
    'eos-app-validation',
    'eos-skill-maintenance'
  ]) {
    assert.ok(defaultSkills.includes(skill), `expectedSkillIds 缺少默认能力 skill：${skill}`)
  }
  const kitManifest = JSON.parse(
    fs.readFileSync(path.join(appDir, 'docs', 'capabilities', 'eos-dev-kit', '_manifest.json'), 'utf8')
  ) as { managed: boolean; kind: string; id: string; version: string; files: Array<{ target: string }> }
  assert.equal(kitManifest.managed, true)
  assert.equal(kitManifest.kind, 'capability')
  assert.equal(kitManifest.id, 'eos-dev-kit')
  assert.equal(kitManifest.version, '1.0.0')
  assert.ok(kitManifest.files.some(file => file.target === '.opencode/skills/eos-development-efficiency/SKILL.md'))
  assert.ok(kitManifest.files.some(file => file.target === '.opencode/plugins/config/skill-priority.json'))
  assert.ok(kitManifest.files.some(file => file.target === 'docs/capabilities/eos-dev-kit/README.md'))
  // e2e 底座归基座（kit 不再提供/不覆盖 code/frontend/e2e）
  assert.equal(
    kitManifest.files.some(file => file.target.startsWith('code/frontend/e2e/')),
    false,
    '能力包不应安装 code/frontend/e2e（由基座提供）'
  )
  const e2eAccountStore = fs.readFileSync(path.join(appDir, 'code', 'frontend', 'e2e', 'account-store.cjs'), 'utf8')
  assert.match(e2eAccountStore, /本地 E2E 账号目录（基座自带的最小实现）/, 'e2e 账号入口应保持基座实现')

  const config = JSON.parse(fs.readFileSync(path.join(appDir, 'opencode.json'), 'utf8')) as {
    permission: { edit: Record<string, string> }
  }
  assert.equal(config.permission.edit['*'], 'allow')
  for (const managed of [
    '.opencode/skills/**',
    '.opencode/commands/**',
    '.opencode/plugins/**',
    '.opencode/scripts/**',
    '.opencode/docs/**',
    '.opencode/tests/**'
  ]) {
    assert.equal(config.permission.edit[managed], 'deny', `opencode.json 未拒绝编辑 ${managed}`)
  }
  assert.equal('plugin' in config, false, '不应写入 plugin 配置项（项目本地插件自动发现）')

  const pom = fs.readFileSync(path.join(appDir, 'code', 'backend', 'pom.xml'), 'utf8')
  assert.match(pom, /<artifactId>leave-test<\/artifactId>/)
  const props = fs.readFileSync(path.join(appDir, 'code', 'backend', 'src', 'application.properties'), 'utf8')
  assert.match(props, /server\.port=18081/)
  assert.match(props, /spring\.application\.name=leave-test/)
  assert.match(props, /eos\.application\.sys-code=leave-test/)
  assert.match(props, /eos\.application\.sys-key=TEST_SYS_KEY/)
  const userConfig = fs.readFileSync(
    path.join(appDir, 'code', 'backend', 'src', 'META-INF', '_srv', 'config', 'user-config.xml'),
    'utf8'
  )
  assert.match(userConfig, /jdbc:mysql:\/\/db\.example:3307\/leave_db/)
  assert.match(userConfig, /<configValue key="C3p0-UserName">leave_user<\/configValue>/)
  assert.equal(userConfig.includes('s3&cret'), false)
  assert.equal(userConfig.includes('s3&amp;cret'), true)
  const jobProps = fs.readFileSync(
    path.join(appDir, 'code', 'backend', 'src', 'application-job.properties'),
    'utf8'
  )
  assert.match(jobProps, /spring\.mail\.host=smtp\.example/)
  assert.match(jobProps, /spring\.mail\.username=mail_user/)
  const manifest = fs.readFileSync(path.join(appDir, 'code', 'backend', 'src', 'META-INF', 'MANIFEST.MF'), 'utf8')
  assert.match(manifest, /Bundle-SymbolicName: leave-test/)
  assert.match(manifest, /eos-webCtxPath: leave-test/)
  const health = fs.readFileSync(
    path.join(appDir, 'code', 'backend', 'src', 'com', 'primeton', 'gocom', 'lowcode', 'common', 'HealthController.java'),
    'utf8'
  )
  assert.match(health, /"leave-test"/)

  // setting.json：应用名与安全默认值（未提供的敏感项 CHANGE_ME；端口保持数字）
  const setting = JSON.parse(fs.readFileSync(path.join(appDir, 'code', 'frontend', 'setting.json'), 'utf8')) as Record<
    string,
    unknown
  >
  assert.equal(setting['app.name'], 'leave-test')
  assert.equal(setting['afcenter.sourcesyskey'], 'CHANGE_ME')
  assert.equal(setting['afcenter.appid'], 'CHANGE_ME')
  assert.equal(setting['afcenter.client.hostname'], '127.0.0.1')
  assert.equal(setting['afcenter.client.port'], 8000)
  assert.equal(setting['webpack.dev.hostname'], '127.0.0.1')
  assert.equal(setting['webpack.dev.port'], 3002)
  assert.equal(setting['components.client.url'], 'http://127.0.0.1/components/remoteEntry.js')
  const pkg = JSON.parse(fs.readFileSync(path.join(appDir, 'code', 'frontend', 'package.json'), 'utf8')) as {
    name: string
    author?: string
  }
  assert.equal(pkg.name, 'leave-test')
  assert.equal(pkg.author, undefined)
  const html = fs.readFileSync(path.join(appDir, 'code', 'frontend', 'public', 'index_app.html'), 'utf8')
  assert.match(html, /<title>leave-test<\/title>/)

  // 基座不含真实 sys-key/内网 IP；前端不残留占位符
  const allFiles = walk(path.join(appDir, 'code')).concat(
    ['AGENTS.md', 'README.md', 'opencode.json'].map(file => path.join(appDir, file))
  )
  for (const file of allFiles) {
    const text = fs.readFileSync(file, 'utf8')
    assert.equal(/433cd50f[0-9a-f]+/i.test(text), false, `残留真实 sys-key：${path.relative(appDir, file)}`)
    assert.equal(/192\.168\./.test(text), false, `残留内网 IP：${path.relative(appDir, file)}`)
    assert.equal(/dc6baaed[0-9a-f]+/i.test(text), false, `残留真实 sourcesyskey：${path.relative(appDir, file)}`)
  }
  const residual = allFiles.filter(file => /\{\{[A-Z][A-Z0-9_]*\}\}/.test(fs.readFileSync(file, 'utf8')))
  assert.deepEqual(residual.map(file => path.relative(appDir, file)), [])

  // 未提供设计系统：不生成设计系统文件；前端基座仍存在（基座自带，不依赖设计系统）
  assert.equal(fs.existsSync(path.join(appDir, 'docs', 'design', 'design-system.json')), false)
  assert.equal(
    fs.existsSync(path.join(appDir, '.opencode', 'skills', 'adw-template-proto-builtin-prototype-minimal')),
    false
  )

  // 单需求文档骨架：title/template，无 module/order，含 Epic/Story 约定
  const requirementFile = path.join(appDir, 'docs', 'requirements', 'requirements.md')
  assert.ok(fs.existsSync(requirementFile), '缺少需求文档骨架')
  const requirementText = fs.readFileSync(requirementFile, 'utf8')
  assert.match(requirementText, /^---\n/)
  assert.match(requirementText, /^title: "请假管理"$/m)
  assert.match(requirementText, /^template: builtin-prd-lite$/m)
  assert.doesNotMatch(requirementText, /^module:/m)
  assert.doesNotMatch(requirementText, /^order:/m)
  assert.match(requirementText, /### EP-001 <Epic 标题>/)

  // 模板 skill：每个被选中的模板一个 skill（示例骨架是 requirements.md 占位）
  const reqSkillDir = path.join(appDir, '.opencode', 'skills', 'adw-template-req-builtin-prd-lite')
  const templateCopy = fs.readFileSync(path.join(reqSkillDir, 'assets', 'template.md'), 'utf8')
  assert.match(templateCopy, /^title: "<应用名>"$/m, '模板副本应是示例占位，不是具体应用')
  assert.match(templateCopy, /^template: builtin-prd-lite$/m)
  assert.match(templateCopy, /模板示例：本文件是受管副本/)
})

test('未提供的敏感项写成 CHANGE_ME；removeAppDir 只删本地目录', async () => {
  const { scaffold } = await setup()
  scaffold.scaffoldApp({ appId: 'bare-test', appName: 'Bare', backendPort: 18082 }, projects)
  const appDir = scaffold.appDirOf('bare-test', projects)
  const props = fs.readFileSync(path.join(appDir, 'code', 'backend', 'src', 'application.properties'), 'utf8')
  assert.match(props, /eos\.application\.sys-key=CHANGE_ME/)
  const userConfig = fs.readFileSync(
    path.join(appDir, 'code', 'backend', 'src', 'META-INF', '_srv', 'config', 'user-config.xml'),
    'utf8'
  )
  assert.match(userConfig, /<configValue key="C3p0-Password">CHANGE_ME<\/configValue>/)
  assert.match(userConfig, /jdbc:mysql:\/\/CHANGE_ME:CHANGE_ME\/CHANGE_ME/)
  const setting = JSON.parse(fs.readFileSync(path.join(appDir, 'code', 'frontend', 'setting.json'), 'utf8')) as Record<
    string,
    unknown
  >
  assert.equal(setting['afcenter.sourcesyskey'], 'CHANGE_ME')
  assert.equal(setting['afcenter.appid'], 'CHANGE_ME')
  assert.ok(fs.existsSync(path.join(appDir, 'code', 'frontend', 'src', 'preferences', 'GlobalPreference.js')))
  scaffold.removeAppDir('bare-test', projects)
  assert.equal(fs.existsSync(appDir), false)
})

test('应用目录已存在 → 409；assertAsciiSecrets/assertScaffoldConfig 拒绝非法值', async () => {
  const { scaffold } = await setup()
  assert.throws(
    () => scaffold.scaffoldApp({ appId: 'leave-test', appName: 'dup', backendPort: 18081 }, projects),
    (error: Error & { status?: number }) => error.status === 409
  )
  assert.doesNotThrow(() => scaffold.assertAsciiSecrets({ eosSysKey: 'ABC-123' }))
  assert.throws(() => scaffold.assertAsciiSecrets({ dbPassword: '密码' }), /ASCII/)
  assert.doesNotThrow(() => scaffold.assertScaffoldConfig({ AFCENTER_GATEWAY: 'http://127.0.0.1:28077' }))
  assert.throws(() => scaffold.assertScaffoldConfig({ 'bad-key': 'x' }), /key 不合法/)
  assert.throws(() => scaffold.assertScaffoldConfig({ AFCENTER_GATEWAY: '网关' }), /ASCII/)
  assert.throws(() => scaffold.assertScaffoldConfig({ WEBPACK_DEV_PORT: '3002x' }), /数字/)
})

test('带设计系统：MF remote 骨架 + PageTemplates + design-system.json + 蓝图 + 团队/设计模板 skill', async () => {
  const { scaffold } = await setup()
  const designSystem = {
    pack: 'afcenter-app-templates-v1',
    applicationType: 'enterprise-application-platform',
    style: 'platform-blue'
  }
  scaffold.scaffoldApp(
    {
      appId: 'mf-app',
      appName: 'MF 应用',
      backendPort: 18083,
      requirementTemplateId: 'builtin-prd-lite',
      designSystem
    },
    projects
  )
  const appDir = scaffold.appDirOf('mf-app', projects)

  for (const relative of [
    // 前端基座（MF remote + standalone）+ PageTemplates/GlobalPreference
    'code/frontend/package.json',
    'code/frontend/setting.json',
    'code/frontend/babel.config.js',
    'code/frontend/build/mfp.config.js',
    'code/frontend/build/webpack.config.js',
    'code/frontend/build/webpack.dev.js',
    'code/frontend/build/webpack.prod.js',
    'code/frontend/build/utils.js',
    'code/frontend/public/index_app.html',
    'code/frontend/src/main.js',
    'code/frontend/src/bootstrap.js',
    'code/frontend/src/App.vue',
    'code/frontend/src/router/index.js',
    'code/frontend/src/views/index.vue',
    'code/frontend/src/standalone/index.js',
    'code/frontend/src/standalone/views/LoginView.vue',
    'code/frontend/src/preferences/GlobalPreference.js',
    'code/frontend/src/components/PageTemplates/index.js',
    'code/frontend/src/components/PageTemplates/ListPage.vue',
    'code/frontend/src/components/PageTemplates/TreeListPage.vue',
    'code/frontend/src/components/PageTemplates/BlueListPage.vue',
    'code/frontend/src/components/PageTemplates/utils.js',
    'code/frontend/src/components/PageTemplates/style.css',
    'code/frontend/src/components/PageTemplates/table-blue.css',
    'code/frontend/e2e/account-store.cjs',
    'code/frontend/e2e/login.cjs',
    'code/frontend/e2e/accounts.example.json',
    // 设计系统与蓝图
    'docs/design/design-system.json',
    'docs/design/template/enterprise-application-platform/pages/OrganizationUsers.vue',
    'docs/design/template/enterprise-application-platform/structure.css',
    'docs/design/template/styles/shared.css',
    'docs/design/template/styles/platform-blue/style.css',
    // 团队 skill + 设计模板 skill
    '.opencode/skills/afcenter-page-generation/SKILL.md',
    '.opencode/skills/afcenter-page-generation/assets/PageTemplates/index.js',
    '.opencode/skills/pm-components-usage/SKILL.md',
    '.opencode/skills/adw-template-proto-enterprise-application-platform/SKILL.md',
    '.opencode/skills/adw-template-proto-enterprise-application-platform/assets/design-system.json',
    '.opencode/skills/adw-template-proto-enterprise-application-platform/_manifest.json'
  ]) {
    assert.ok(fs.existsSync(path.join(appDir, relative)), `缺少 ${relative}`)
  }

  // 应用根统一 code/：code/backend + code/frontend，根目录不再有 backend/ 与 frontend/
  assert.ok(fs.existsSync(path.join(appDir, 'code', 'backend', 'pom.xml')), '缺少 code/backend/pom.xml')
  assert.ok(fs.existsSync(path.join(appDir, 'code', 'frontend', 'package.json')), '缺少 code/frontend/package.json')
  assert.equal(fs.existsSync(path.join(appDir, 'backend')), false, '应用根不应再有 backend/')
  assert.equal(fs.existsSync(path.join(appDir, 'frontend')), false, '应用根不应再有 frontend/')

  // 页面模板只复制运行所需文件，不含 examples/docs/verify
  for (const relative of ['examples', 'docs', 'verify.cjs', 'install.js']) {
    assert.equal(
      fs.existsSync(path.join(appDir, 'code', 'frontend', 'src', 'components', 'PageTemplates', relative)),
      false,
      `不应复制 ${relative}`
    )
  }
  // 基座不随应用分发窄权限 opencode.json / 演示页 / 工作台测评工具
  for (const relative of [
    'code/frontend/opencode.json',
    'code/frontend/examples',
    'code/frontend/tools',
    'code/frontend/src/views/config/BusinessOwnerConfig.vue',
    'code/frontend/src/views/dev/PmSelectors.vue',
    'code/frontend/e2e/artifacts',
    'code/frontend/e2e/.auth'
  ]) {
    assert.equal(fs.existsSync(path.join(appDir, relative)), false, `基座不应包含 ${relative}`)
  }

  // 不再生成任何旧原型模板 skill
  assert.equal(
    fs.existsSync(path.join(appDir, '.opencode', 'skills', 'adw-template-proto-builtin-prototype-enterprise')),
    false
  )

  // setting/package 的应用名替换；前端不残留占位符
  const setting = JSON.parse(fs.readFileSync(path.join(appDir, 'code', 'frontend', 'setting.json'), 'utf8')) as Record<string, unknown>
  assert.equal(setting['app.name'], 'mf-app')
  const pkg = JSON.parse(fs.readFileSync(path.join(appDir, 'code', 'frontend', 'package.json'), 'utf8')) as { name: string }
  assert.equal(pkg.name, 'mf-app')
  const frontendResidual = walk(path.join(appDir, 'code', 'frontend')).filter(file => fs.readFileSync(file).includes('{{APP_ID}}'))
  assert.deepEqual(frontendResidual, [])

  // design-system.json：pack/类型/风格/蓝图/页面/skill
  const summary = JSON.parse(fs.readFileSync(path.join(appDir, 'docs', 'design', 'design-system.json'), 'utf8')) as {
    schemaVersion: number
    pack: string
    packVersion: string
    applicationType: string
    style: string
    styles: { shared: string | null; style: string; styleId: string }
    blueprintRoot: string
    templateDir: string
    pages: Array<{ id: string; blueprint: string; recipe: string }>
    skills: string[]
  }
  assert.equal(summary.schemaVersion, 1)
  assert.equal(summary.pack, 'afcenter-app-templates-v1')
  assert.equal(summary.packVersion, '1.0.0')
  assert.equal(summary.applicationType, 'enterprise-application-platform')
  assert.equal(summary.style, 'platform-blue')
  assert.deepEqual(summary.styles, {
    shared: 'docs/design/template/styles/shared.css',
    style: 'docs/design/template/styles/platform-blue/style.css',
    styleId: 'platform-blue'
  })
  assert.equal(summary.blueprintRoot, 'docs/design/template')
  assert.equal(summary.templateDir, 'docs/design/template/enterprise-application-platform')
  assert.equal(summary.pages.length, 5)
  assert.ok(summary.pages.every(page => fs.existsSync(path.join(appDir, page.blueprint))))
  assert.ok(summary.pages.some(page => page.id === 'organization' && page.recipe === 'tree-list'))
  assert.deepEqual(summary.skills, ['afcenter-page-generation', 'pm-components-usage'])

  // 只复制选中类型，不复制其它应用类型
  assert.equal(fs.existsSync(path.join(appDir, 'docs', 'design', 'template', 'operations-management')), false)

  // 设计模板 skill：相对引用两个团队 skill + 页面库/ui-check
  const skillMd = fs.readFileSync(
    path.join(appDir, '.opencode', 'skills', 'adw-template-proto-enterprise-application-platform', 'SKILL.md'),
    'utf8'
  )
  assert.match(skillMd, /afcenter-app-templates-v1/)
  assert.match(skillMd, /enterprise-application-platform/)
  assert.match(skillMd, /platform-blue/)
  assert.match(skillMd, /\.\.\/afcenter-page-generation\/SKILL\.md/)
  assert.match(skillMd, /\.\.\/pm-components-usage\/SKILL\.md/)
  assert.match(skillMd, /docs\/design\/template\/enterprise-application-platform\/pages\/OrganizationUsers\.vue/)
  assert.match(skillMd, /## 一致性清单（conformance）/)
  assert.match(skillMd, /ui-check\.md/)

  const manifest = JSON.parse(
    fs.readFileSync(
      path.join(appDir, '.opencode', 'skills', 'adw-template-proto-enterprise-application-platform', '_manifest.json'),
      'utf8'
    )
  ) as { managed: boolean; kind: string; sourceId: string; templateName: string; hash: string }
  assert.equal(manifest.managed, true)
  assert.equal(manifest.kind, 'design-system')
  assert.equal(manifest.sourceId, 'enterprise-application-platform')
  assert.equal(manifest.templateName, '企业级应用管理平台')
  assert.match(manifest.hash, /^[a-f0-9]{64}$/)

  // AGENTS/README 指向 frontend 与蓝图
  const agentsMd = fs.readFileSync(path.join(appDir, 'AGENTS.md'), 'utf8')
  assert.match(agentsMd, /MF remote/)
  assert.match(agentsMd, /设计系统与开发规则/)
  assert.match(agentsMd, /docs\/design\/design-system\.json/)
  assert.match(agentsMd, /ui-check\.md/)
  assert.match(agentsMd, /PageTemplates/)
  assert.match(agentsMd, /pm-form-dialog/)
  assert.match(agentsMd, /GlobalPreference/)
  assert.match(agentsMd, /需求 > design-system\/pages\.json 契约 > entities\.json > 蓝图/)
  assert.match(agentsMd, /api-design\.md/)
  assert.match(agentsMd, /adw-api-design/)
  assert.match(agentsMd, /EOS 后端不吃风格/)
  assert.match(fs.readFileSync(path.join(appDir, 'README.md'), 'utf8'), /code\/frontend\/.*MF remote/)
})

test('config：替换 setting.json/DB/邮件；声明值优先于默认与敏感项', async () => {
  const { scaffold } = await setup()
  scaffold.scaffoldApp(
    {
      appId: 'cfg-app',
      appName: '配置应用',
      backendPort: 18088,
      config: {
        AFCENTER_GATEWAY: 'http://gw.test:28077',
        AFCENTER_SOURCESYSKEY: 'CFG_SOURCE_KEY',
        AFCENTER_APPID: '42',
        AFCENTER_CLIENT_PORT: '9000',
        WEBPACK_DEV_PORT: '3901',
        COMPONENTS_CLIENT_URL: 'http://cdn.test/components/remoteEntry.js',
        EOS_SYS_KEY: 'CFG_EOS_KEY',
        DB_HOST: 'cfg-db',
        DB_PORT: '3309',
        DB_NAME: 'cfg_db',
        DB_USER: 'cfg_user',
        DB_PASSWORD: 'cfg_pass',
        MAIL_HOST: 'smtp.cfg',
        MAIL_USERNAME: 'cfg_mail',
        MAIL_PASSWORD: 'cfg_mail_pass'
      }
    },
    projects
  )
  const appDir = scaffold.appDirOf('cfg-app', projects)
  const setting = JSON.parse(fs.readFileSync(path.join(appDir, 'code', 'frontend', 'setting.json'), 'utf8')) as Record<
    string,
    unknown
  >
  assert.equal(setting['app.name'], 'cfg-app')
  assert.equal(setting['afcenter.gateway'], 'http://gw.test:28077')
  assert.equal(setting['afcenter.sourcesyskey'], 'CFG_SOURCE_KEY')
  assert.equal(setting['afcenter.appid'], '42')
  assert.equal(setting['afcenter.client.port'], 9000)
  assert.equal(setting['webpack.dev.port'], 3901)
  assert.equal(setting['components.client.url'], 'http://cdn.test/components/remoteEntry.js')
  assert.equal(setting['afcenter.server'], '0.0.0.0:28084', '未提供的 configSchema 默认值应保留')

  const properties = fs.readFileSync(path.join(appDir, 'code', 'backend', 'src', 'application.properties'), 'utf8')
  assert.match(properties, /eos\.application\.sys-key=CFG_EOS_KEY/)

  const userConfig = fs.readFileSync(
    path.join(appDir, 'code', 'backend', 'src', 'META-INF', '_srv', 'config', 'user-config.xml'),
    'utf8'
  )
  assert.match(userConfig, /jdbc:mysql:\/\/cfg-db:3309\/cfg_db/)
  assert.match(userConfig, /<configValue key="C3p0-UserName">cfg_user<\/configValue>/)
  assert.match(userConfig, /<configValue key="C3p0-Password">cfg_pass<\/configValue>/)
  assert.match(userConfig, /<configValue key="Host">smtp.cfg<\/configValue>/)
  const afcProps = fs.readFileSync(path.join(appDir, 'code', 'backend', 'src', 'application-afc.properties'), 'utf8')
  assert.match(afcProps, /afc\.client\.base-url=http:\/\/gw\.test:28077/)
  const jobProps = fs.readFileSync(
    path.join(appDir, 'code', 'backend', 'src', 'application-job.properties'),
    'utf8'
  )
  assert.match(jobProps, /spring\.mail\.host=smtp\.cfg/)
  assert.match(jobProps, /spring\.mail\.username=cfg_mail/)

  // 非法 config：创建前 400，不建目录
  assert.throws(
    () => scaffold.scaffoldApp({ appId: 'cfg-bad', appName: 'bad', backendPort: 18089, config: { WEBPACK_DEV_PORT: 'x' } }, projects),
    (error: Error & { status?: number }) => error.status === 400
  )
  assert.equal(fs.existsSync(scaffold.appDirOf('cfg-bad', projects)), false)
})

test('legacy secrets 仍兼容；显式 config 优先于 secrets；未知 config key 不报错', async () => {
  const { scaffold } = await setup()
  scaffold.scaffoldApp(
    {
      appId: 'cfg-legacy',
      appName: 'legacy',
      backendPort: 18092,
      secrets: {
        eosSysKey: 'LEGACY_KEY',
        dbHost: 'legacy-db',
        dbPort: '3310',
        dbName: 'legacy_db',
        dbUser: 'legacy_user',
        dbPassword: 'legacy_pass',
        mailHost: 'smtp.legacy',
        mailUsername: 'legacy_mail',
        mailPassword: 'legacy_mail_pass'
      },
      config: {
        EOS_SYS_KEY: 'CONFIG_KEY',
        DB_PASSWORD: 'config_db_pass',
        UNKNOWN_EXTRA_KEY: 'ignored-by-templates'
      }
    },
    projects
  )
  const appDir = scaffold.appDirOf('cfg-legacy', projects)
  const properties = fs.readFileSync(path.join(appDir, 'code', 'backend', 'src', 'application.properties'), 'utf8')
  assert.match(properties, /eos\.application\.sys-key=CONFIG_KEY/, 'config 应优先于 legacy secrets')
  const userConfig = fs.readFileSync(
    path.join(appDir, 'code', 'backend', 'src', 'META-INF', '_srv', 'config', 'user-config.xml'),
    'utf8'
  )
  assert.match(userConfig, /jdbc:mysql:\/\/legacy-db:3310\/legacy_db/, 'legacy secrets 应继续生效')
  assert.match(userConfig, /<configValue key="C3p0-UserName">legacy_user<\/configValue>/)
  assert.match(userConfig, /<configValue key="C3p0-Password">config_db_pass<\/configValue>/, 'config 应覆盖 legacy 密码')
  const jobProps = fs.readFileSync(
    path.join(appDir, 'code', 'backend', 'src', 'application-job.properties'),
    'utf8'
  )
  assert.match(jobProps, /spring\.mail\.host=smtp\.legacy/)
  assert.match(jobProps, /spring\.mail\.username=legacy_mail/)
  assert.match(jobProps, /spring\.mail\.password=legacy_mail_pass/)
})

test('基座包缺失：即使内置描述符存在也 400，不建目录', async () => {
  const { scaffold } = await setup()
  const empty = path.join(root, 'empty-root')
  const roots = {
    builtinCapabilities: path.join(empty, 'capabilities'),
    builtinBases: path.join(empty, 'bases'),
    localCapabilities: path.join(empty, 'local-capabilities'),
    localBases: path.join(empty, 'local-bases')
  }
  assert.throws(
    () => scaffold.scaffoldApp({ appId: 'no-base', appName: 'no base', backendPort: 18090 }, projects, roots),
    (error: Error & { status?: number }) => error.status === 400
  )
  assert.equal(fs.existsSync(scaffold.appDirOf('no-base', projects)), false)
})

function writeCapabilityFixture(id: string): void {
  const dataDir = process.env.RG_DATA_DIR as string
  const packDir = path.join(dataDir, 'capabilities', id)
  fs.mkdirSync(path.join(packDir, 'skills', 'demo-skill'), { recursive: true })
  fs.writeFileSync(
    path.join(packDir, 'pack.json'),
    `${JSON.stringify(
      {
        schemaVersion: 1,
        kind: 'capability',
        id,
        name: '演示能力',
        version: '1.0.0',
        summary: '演示能力包',
        requires: { base: ['eos-app'], runtime: ['eos-9'] },
        provides: { skills: ['skills/demo-skill'] }
      },
      null,
      2
    )}\n`,
    'utf8'
  )
  fs.writeFileSync(path.join(packDir, 'skills', 'demo-skill', 'SKILL.md'), '---\nname: demo-skill\n---\n', 'utf8')
}

test('带 fixture 能力：受管资产/清单/AGENTS 区块/镜像/expectedSkillIds', async () => {
  const { scaffold, distribution, db } = await setup()
  writeCapabilityFixture('demo-kit')
  const result = scaffold.scaffoldApp(
    { appId: 'cap-app', appName: '能力应用', backendPort: 18085, capabilities: ['demo-kit'] },
    projects
  )
  assert.equal(result.base, 'eos-app')
  assert.deepEqual(result.capabilities, ['demo-kit'])
  const appDir = scaffold.appDirOf('cap-app', projects)
  for (const relative of [
    '.opencode/skills/demo-skill/SKILL.md',
    'docs/capabilities/demo-kit/_manifest.json'
  ]) {
    assert.ok(fs.existsSync(path.join(appDir, relative)), `缺少 ${relative}`)
  }
  const manifest = JSON.parse(
    fs.readFileSync(path.join(appDir, 'docs', 'capabilities', 'demo-kit', '_manifest.json'), 'utf8')
  ) as { managed: boolean; kind: string; id: string; files: Array<{ target: string }> }
  assert.equal(manifest.managed, true)
  assert.equal(manifest.kind, 'capability')
  assert.equal(manifest.id, 'demo-kit')
  assert.ok(manifest.files.some(file => file.target === '.opencode/skills/demo-skill/SKILL.md'))

  const agents = fs.readFileSync(path.join(appDir, 'AGENTS.md'), 'utf8')
  assert.match(agents, /已启用能力：demo-kit；开发期先加载能力入口 skill/)
  const index = fs.readFileSync(path.join(appDir, 'docs', 'capabilities', 'index.md'), 'utf8')
  assert.match(index, /demo-kit/)
  assert.match(index, /演示能力包/)

  const mirror = db.prepare('SELECT value FROM app_settings WHERE key = ?').get('app.cap-app.capabilities') as
    | { value: string }
    | undefined
  assert.ok(mirror, '缺少 app_settings 镜像')
  const parsed = JSON.parse(mirror.value) as { capabilities: Array<{ id: string }> }
  assert.deepEqual(parsed.capabilities, [{ id: 'demo-kit' }])

  const skills = distribution.expectedSkillIds('cap-app')
  assert.ok(skills.includes('demo-skill'), `expectedSkillIds 缺少能力 skill：${skills.join('、')}`)
})

test('显式 capabilities: []：不安装默认能力，AGENTS 为工作台原生', async () => {
  const { scaffold, distribution, db } = await setup()
  const result = scaffold.scaffoldApp(
    { appId: 'no-cap-app', appName: '无能力应用', backendPort: 18091, capabilities: [] },
    projects
  )
  assert.equal(result.base, 'eos-app')
  assert.deepEqual(result.capabilities, [])
  assert.deepEqual(result.selection.capabilities, [])
  const appDir = scaffold.appDirOf('no-cap-app', projects)
  const selection = JSON.parse(fs.readFileSync(path.join(appDir, 'docs', 'capabilities.json'), 'utf8')) as {
    capabilities: unknown[]
  }
  assert.deepEqual(selection.capabilities, [])
  assert.equal(fs.existsSync(path.join(appDir, '.opencode', 'skills', 'eos-development-efficiency')), false)
  assert.equal(fs.existsSync(path.join(appDir, 'docs', 'capabilities', 'eos-dev-kit')), false)
  assert.match(fs.readFileSync(path.join(appDir, 'AGENTS.md'), 'utf8'), /未启用额外能力（工作台原生）/)
  const mirror = db.prepare('SELECT value FROM app_settings WHERE key = ?').get('app.no-cap-app.capabilities') as
    | { value: string }
    | undefined
  assert.ok(mirror, '缺少空能力镜像')
  assert.deepEqual((JSON.parse(mirror.value) as { capabilities: unknown[] }).capabilities, [])
  const skills = distribution.expectedSkillIds('no-cap-app')
  assert.equal(skills.includes('eos-development-efficiency'), false, '显式空能力不应包含 kit skill')
})

test('未知能力 / 未知基座：创建前 400，不建目录', async () => {
  const { scaffold } = await setup()
  assert.throws(
    () => scaffold.scaffoldApp({ appId: 'bad-cap', appName: 'bad', backendPort: 18086, capabilities: ['ghost-kit'] }, projects),
    (error: Error & { status?: number }) => error.status === 400
  )
  assert.equal(fs.existsSync(scaffold.appDirOf('bad-cap', projects)), false)
  assert.throws(
    () => scaffold.scaffoldApp({ appId: 'bad-base', appName: 'bad', backendPort: 18087, base: 'ghost-base' }, projects),
    (error: Error & { status?: number }) => error.status === 400
  )
  assert.equal(fs.existsSync(scaffold.appDirOf('bad-base', projects)), false)
})

test('非法设计系统：创建前拒绝，不产生应用目录', async () => {
  const { scaffold } = await setup()
  for (const designSystem of [
    { pack: 'afcenter-app-templates-v1', applicationType: 'not-a-type', style: 'platform-blue' },
    { pack: 'afcenter-app-templates-v1', applicationType: 'enterprise-application-platform', style: 'not-a-style' },
    { pack: 'not-a-pack', applicationType: 'enterprise-application-platform', style: 'platform-blue' }
  ]) {
    assert.throws(() => scaffold.scaffoldApp({ appId: 'bad-ds', appName: 'bad', backendPort: 18084, designSystem }, projects))
    assert.equal(fs.existsSync(scaffold.appDirOf('bad-ds', projects)), false, `非法设计系统不应建目录：${JSON.stringify(designSystem)}`)
  }
})
