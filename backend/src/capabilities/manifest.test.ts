/**
 * 能力包 manifest（C1b）：必填/类型/id/kind/路径安全/文件存在/未知 section/禁止文件
 *
 * 不依赖 DB/opencode；全部在临时目录。
 */
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test, { after } from 'node:test'
import { readCapabilityManifest } from './manifest'

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'wb-cap-manifest-'))
let counter = 0

after(() => {
  fs.rmSync(root, { recursive: true, force: true })
})

function writePack(files: Record<string, string | Buffer>): string {
  counter += 1
  const dir = path.join(root, `pack-${counter}`)
  fs.mkdirSync(dir, { recursive: true })
  for (const [relative, content] of Object.entries(files)) {
    const file = path.join(dir, relative)
    fs.mkdirSync(path.dirname(file), { recursive: true })
    fs.writeFileSync(file, content)
  }
  return dir
}

function manifestJson(overrides: Record<string, unknown> = {}): string {
  return JSON.stringify(
    {
      schemaVersion: 1,
      kind: 'capability',
      id: 'demo-kit',
      name: '演示能力',
      version: '1.0.0',
      summary: '演示能力包',
      requires: { base: ['eos-app'], runtime: ['eos-9'] },
      provides: {
        skills: ['skills/demo-skill'],
        plugins: ['plugins/guard.js'],
        pluginConfig: ['plugins/config/policy.json'],
        scripts: ['scripts/tool.cjs'],
        docs: ['docs/usage.md'],
        tests: ['tests/demo.test.cjs'],
        e2e: [{ from: 'app/e2e', to: 'code/frontend/e2e' }],
        capabilityDocs: [{ from: 'docs-md', to: 'docs/capabilities/demo-kit' }],
        checks: [{ id: 'demo-check', kind: 'command', command: 'node --test tests/demo.test.cjs' }]
      },
      ...overrides
    },
    null,
    2
  )
}

function fixtureFiles(): Record<string, string> {
  return {
    'pack.json': manifestJson(),
    'skills/demo-skill/SKILL.md': '---\nname: demo\n---\n',
    'plugins/guard.js': 'module.exports = {}\n',
    'plugins/config/policy.json': '{}\n',
    'scripts/tool.cjs': 'module.exports = {}\n',
    'docs/usage.md': '# usage\n',
    'tests/demo.test.cjs': '// test\n',
    'app/e2e/login.cjs': '// e2e\n',
    'docs-md/README.md': '# demo\n'
  }
}

test('合法能力包：读取 manifest + packHash；未知 section 只 warning', () => {
  const files = fixtureFiles()
  files['pack.json'] = manifestJson({ provides: { ...JSON.parse(files['pack.json']).provides, mcp: [] } })
  const dir = writePack(files)
  const result = readCapabilityManifest(dir)
  assert.equal(result.ok, true, result.errors.join('；'))
  assert.deepEqual(result.errors, [])
  assert.ok(result.warnings.some(warning => warning.includes('未知 section：mcp')), result.warnings.join('；'))
  assert.equal(result.manifest?.id, 'demo-kit')
  assert.equal(result.manifest?.kind, 'capability')
  assert.deepEqual(result.manifest?.provides.skills, ['skills/demo-skill'])
  assert.deepEqual(result.manifest?.provides.e2e, [{ from: 'app/e2e', to: 'code/frontend/e2e' }])
  assert.match(result.packHash ?? '', /^[a-f0-9]{64}$/)
})

test('缺字段/坏 id/坏 kind/坏 schemaVersion → error', () => {
  const missingName = writePack({ ...fixtureFiles(), 'pack.json': manifestJson({ name: undefined }) })
  assert.equal(readCapabilityManifest(missingName).ok, false)
  assert.match(readCapabilityManifest(missingName).errors.join('\n'), /name/)

  const badId = writePack({ ...fixtureFiles(), 'pack.json': manifestJson({ id: 'Bad_Id' }) })
  assert.equal(readCapabilityManifest(badId).ok, false)
  assert.match(readCapabilityManifest(badId).errors.join('\n'), /id 不合法/)

  const badKind = writePack({ ...fixtureFiles(), 'pack.json': manifestJson({ kind: 'widget' }) })
  assert.equal(readCapabilityManifest(badKind).ok, false)
  assert.match(readCapabilityManifest(badKind).errors.join('\n'), /kind/)

  const badSchema = writePack({ ...fixtureFiles(), 'pack.json': manifestJson({ schemaVersion: 2 }) })
  assert.equal(readCapabilityManifest(badSchema).ok, false)
  assert.match(readCapabilityManifest(badSchema).errors.join('\n'), /schemaVersion/)
})

test('provides 路径穿越/缺失文件/glob/禁止文件 → error', () => {
  const traversal = writePack({
    ...fixtureFiles(),
    'pack.json': manifestJson({ provides: { skills: ['../escape.md'] } })
  })
  const traversalResult = readCapabilityManifest(traversal)
  assert.equal(traversalResult.ok, false)
  assert.match(traversalResult.errors.join('\n'), /相对路径|禁止/)

  const missing = writePack({ ...fixtureFiles(), 'pack.json': manifestJson({ provides: { skills: ['skills/nope'] } }) })
  const missingResult = readCapabilityManifest(missing)
  assert.equal(missingResult.ok, false)
  assert.match(missingResult.errors.join('\n'), /路径不存在/)

  const glob = writePack({ ...fixtureFiles(), 'pack.json': manifestJson({ provides: { skills: ['skills/eos-*'] } }) })
  const globResult = readCapabilityManifest(glob)
  assert.equal(globResult.ok, false)
  assert.match(globResult.errors.join('\n'), /通配符/)

  const forbidden = writePack({
    ...fixtureFiles(),
    'node_modules/evil.js': 'module.exports = {}\n',
    'pack.json': manifestJson({ provides: { skills: ['node_modules'] } })
  })
  const forbiddenResult = readCapabilityManifest(forbidden)
  assert.equal(forbiddenResult.ok, false)
  assert.match(forbiddenResult.errors.join('\n'), /禁止路径段/)

  const envFile = writePack({
    ...fixtureFiles(),
    '.env': 'SECRET=1\n',
    'pack.json': manifestJson({ provides: { docs: ['.env'] } })
  })
  const envResult = readCapabilityManifest(envFile)
  assert.equal(envResult.ok, false)
  assert.match(envResult.errors.join('\n'), /禁止路径段/)
})

test('section 前缀：6 个字符串 section 的条目必须在对应前缀下', () => {
  const cases: Array<[string, string]> = [
    ['skills', 'demo/SKILL.md'],
    ['plugins', 'guard.js'],
    ['pluginConfig', 'plugins/policy.json'],
    ['scripts', 'tool.cjs'],
    ['docs', 'usage.md'],
    ['tests', 'demo.test.cjs']
  ]
  for (const [section, entry] of cases) {
    const dir = writePack({ 'pack.json': manifestJson({ provides: { [section]: [entry] } }) })
    const result = readCapabilityManifest(dir)
    assert.equal(result.ok, false, `${section} 错误前缀应被拒绝`)
    assert.match(result.errors.join('\n'), new RegExp(`provides\\.${section} 条目必须在 .+/ 下`))
  }
})

test('扩展名 allowlist：不允许 .exe', () => {
  const dir = writePack({
    ...fixtureFiles(),
    'scripts/run.exe': 'MZ',
    'pack.json': manifestJson({ provides: { scripts: ['scripts/run.exe'] } })
  })
  const result = readCapabilityManifest(dir)
  assert.equal(result.ok, false)
  assert.match(result.errors.join('\n'), /扩展名不允许/)
})

test('base：必须声明 runtime；base 扩展 section 不算未知', () => {
  const baseFiles = {
    'pack.json': JSON.stringify(
      {
        schemaVersion: 1,
        kind: 'base',
        id: 'eos-app',
        name: 'EOS 基座',
        version: '2.0.0',
        runtime: 'eos-9',
        summary: 'EOS 9 基座',
        provides: {
          backend: { from: 'backend', to: 'code/backend' },
          frontend: { from: 'frontend', to: 'code/frontend' },
          configSchema: [],
          secrets: ['DB_PASSWORD'],
          agentsFragment: 'AGENTS.base.md',
          checks: [{ id: 'base-check', kind: 'static', paths: ['code/backend/pom.xml'] }]
        }
      },
      null,
      2
    ),
    'AGENTS.base.md': '# base\n',
    'backend/pom.xml': '<project />\n',
    'frontend/package.json': '{}\n'
  }
  const dir = writePack(baseFiles)
  const result = readCapabilityManifest(dir, { requireKind: 'base' })
  assert.equal(result.ok, true, result.errors.join('；'))
  assert.deepEqual(result.warnings, [])
  assert.equal(result.manifest?.runtime, 'eos-9')

  const noRuntime = writePack({
    ...fixtureFiles(),
    'pack.json': JSON.stringify({ ...JSON.parse(manifestJson()), kind: 'base' }, null, 2)
  })
  const missing = readCapabilityManifest(noRuntime, { requireKind: 'base' })
  assert.equal(missing.ok, false)
  assert.match(missing.errors.join('\n'), /runtime/)
})

function baseManifest(overrides: Record<string, unknown> = {}): string {
  return JSON.stringify(
    {
      schemaVersion: 1,
      kind: 'base',
      id: 'eos-app',
      name: 'EOS 基座',
      version: '2.0.0',
      runtime: 'eos-9',
      summary: 'EOS 9 基座',
      provides: {
        backend: {
          from: 'backend',
          to: 'code/backend',
          placeholders: ['APP_ID', 'PORT', 'EOS_SYS_KEY']
        },
        frontend: {
          from: 'frontend',
          to: 'code/frontend',
          modes: ['mf-remote', 'standalone'],
          placeholders: ['APP_ID']
        },
        configSchema: [
          { key: 'AFCENTER_GATEWAY', label: 'AFCenter 网关', type: 'string', default: 'http://127.0.0.1:28077' },
          { key: 'AFCENTER_SOURCESYSKEY', label: 'SourceSysKey', type: 'secret' }
        ],
        secrets: ['EOS_SYS_KEY', 'AFCENTER_SOURCESYSKEY'],
        agentsFragment: 'AGENTS.base.md',
        checks: [{ id: 'base-check', kind: 'static', paths: ['code/backend/pom.xml', 'code/backend/src'] }]
      },
      ...overrides
    },
    null,
    2
  )
}

function baseFixtureFiles(): Record<string, string> {
  return {
    'pack.json': baseManifest(),
    'AGENTS.base.md': '# base\n',
    'backend/pom.xml': '<project />\n',
    'backend/.classpath': '<classpath />\n',
    'backend/.gitignore': 'target/\n',
    'backend/.settings/org.eclipse.jdt.core.prefs': 'x=1\n',
    'backend/src/.eos': 'contributionName=demo\n',
    'backend/src/App.java': 'class App {}\n',
    'backend/src/MANIFEST.MF': 'Manifest-Version: 1.0\n',
    'backend/a.sql': 'select 1;\n',
    'backend/a.html': '<div />\n',
    'backend/a.scss': '$x: 1;\n',
    'frontend/package.json': '{}\n',
    'frontend/.npmrc': 'legacy-peer-deps=true\n'
  }
}

test('base：代码目录/AGENTS/配置 schema 校验 + 扩展 allowlist（.java/.eos/.mf/.sql/.html/.scss/.prefs/点文件）', () => {
  const dir = writePack(baseFixtureFiles())
  const result = readCapabilityManifest(dir, { requireKind: 'base' })
  assert.equal(result.ok, true, result.errors.join('；'))
  assert.deepEqual(result.warnings, [])
  const provides = result.manifest?.provides as Record<string, unknown>
  const backend = provides.backend as Record<string, unknown>
  assert.deepEqual(backend.placeholders, ['APP_ID', 'PORT', 'EOS_SYS_KEY'])
  assert.equal(backend.to, 'code/backend')
  assert.equal(provides.agentsFragment, 'AGENTS.base.md')
  assert.equal((provides.configSchema as unknown[]).length, 2)

  // 代码目录里的扩展名仍受 allowlist 约束
  const bad = writePack({ ...baseFixtureFiles(), 'backend/run.exe': 'MZ' })
  const badResult = readCapabilityManifest(bad, { requireKind: 'base' })
  assert.equal(badResult.ok, false)
  assert.match(badResult.errors.join('\n'), /扩展名不允许/)

  // AGENTS 片段必须存在
  const missingAgents = writePack({
    ...baseFixtureFiles(),
    'pack.json': baseManifest({ provides: { ...JSON.parse(baseManifest()).provides, agentsFragment: 'AGENTS.none.md' } })
  })
  const missingResult = readCapabilityManifest(missingAgents, { requireKind: 'base' })
  assert.equal(missingResult.ok, false)
  assert.match(missingResult.errors.join('\n'), /路径不存在/)

  // 占位符/密钥/schema key 形状
  const badKey = writePack({
    ...baseFixtureFiles(),
    'pack.json': baseManifest({
      provides: {
        ...JSON.parse(baseManifest()).provides,
        secrets: ['bad-key'],
        configSchema: [{ key: 'lowercase', label: 'x', type: 'string' }]
      }
    })
  })
  const badKeyResult = readCapabilityManifest(badKey, { requireKind: 'base' })
  assert.equal(badKeyResult.ok, false)
  assert.match(badKeyResult.errors.join('\n'), /provides\.secrets 的 key 不合法/)
  assert.match(badKeyResult.errors.join('\n'), /configSchema\.key 不合法/)
})

test('单包大小上限：maxBytes 可注入', () => {
  const dir = writePack(fixtureFiles())
  const result = readCapabilityManifest(dir, { maxBytes: 10 })
  assert.equal(result.ok, false)
  assert.match(result.errors.join('\n'), /大小超限/)
})

test('符号链接：可创建时拒绝（Windows 无权限时跳过）', () => {
  const dir = writePack(fixtureFiles())
  const outside = path.join(root, 'outside.txt')
  fs.writeFileSync(outside, 'x')
  const link = path.join(dir, 'scripts', 'link.md')
  try {
    fs.symlinkSync(outside, link, 'file')
  } catch {
    return
  }
  const result = readCapabilityManifest(dir)
  assert.equal(result.ok, false)
  assert.match(result.errors.join('\n'), /符号链接/)
})
