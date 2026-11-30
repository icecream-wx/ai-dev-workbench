/**
 * 能力包安装/同步/清理（C1b）
 *
 * 临时目录 fixture；不依赖真实 data/projects，不启动 opencode。
 */
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test, { after } from 'node:test'
import { syncAppCapabilities } from './install'
import { readCapabilityManifest } from './manifest'
import type { CapabilityRoots } from './paths'
import type { CapabilitySelection } from './types'

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'wb-cap-install-'))

after(() => {
  fs.rmSync(root, { recursive: true, force: true })
})

interface Fixture {
  roots: CapabilityRoots
  appDir: string
  packDir: string
}

function writeFile(file: string, content: string | Buffer): void {
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(file, content)
}

function createFixture(name: string, manifestOverrides: Record<string, unknown> = {}): Fixture {
  const base = path.join(root, name)
  const packDir = path.join(base, 'capabilities', 'demo-kit')
  const appDir = path.join(base, 'app')
  fs.mkdirSync(appDir, { recursive: true })
  const manifest = {
    schemaVersion: 1,
    kind: 'capability',
    id: 'demo-kit',
    name: '演示能力',
    version: '1.0.0',
    summary: '演示能力包',
    requires: { base: ['eos-app'], runtime: ['eos-9'] },
    provides: {
      skills: ['skills/demo-skill'],
      plugins: ['plugins/guard.js', 'plugins/lib'],
      pluginConfig: ['plugins/config/policy.json'],
      scripts: ['scripts/tool.cjs', 'scripts/lib/store.cjs'],
      docs: ['docs/usage.md', 'docs/tool-docs/usage.md'],
      tests: ['tests/demo.test.cjs', 'tests/nested/a.test.cjs'],
      e2e: [{ from: 'app/e2e', to: 'code/frontend/e2e' }],
      capabilityDocs: [{ from: 'docs-md', to: 'docs/capabilities/demo-kit' }],
      checks: [{ id: 'plugin-regression', kind: 'command', command: 'node --test .opencode/tests/demo.test.cjs' }]
    },
    ...manifestOverrides
  }
  writeFile(path.join(packDir, 'pack.json'), `${JSON.stringify(manifest, null, 2)}\n`)
  writeFile(path.join(packDir, 'skills/demo-skill/SKILL.md'), '---\nname: demo\n---\n')
  writeFile(path.join(packDir, 'skills/demo-skill/references/notes.md'), '# notes\n')
  writeFile(path.join(packDir, 'skills/demo-skill/assets/extra.md'), '# extra\n')
  writeFile(path.join(packDir, 'plugins/guard.js'), 'module.exports = {}\n')
  writeFile(path.join(packDir, 'plugins/lib/helper.cjs'), 'module.exports = {}\n')
  writeFile(path.join(packDir, 'plugins/config/policy.json'), '{}\n')
  writeFile(path.join(packDir, 'scripts/tool.cjs'), 'module.exports = {}\n')
  writeFile(path.join(packDir, 'scripts/lib/store.cjs'), 'module.exports = {}\n')
  writeFile(path.join(packDir, 'docs/usage.md'), '# usage\n')
  writeFile(path.join(packDir, 'docs/tool-docs/usage.md'), '# tool docs\n')
  writeFile(path.join(packDir, 'tests/demo.test.cjs'), '// test\n')
  writeFile(path.join(packDir, 'tests/nested/a.test.cjs'), '// nested test\n')
  writeFile(path.join(packDir, 'app/e2e/login.cjs'), '// e2e\n')
  writeFile(path.join(packDir, 'docs-md/README.md'), '# demo\n')
  const roots: CapabilityRoots = {
    builtinCapabilities: path.join(base, 'builtin-capabilities'),
    builtinBases: path.join(base, 'builtin-bases'),
    localCapabilities: path.join(base, 'capabilities'),
    localBases: path.join(base, 'bases')
  }
  return { roots, appDir, packDir }
}

function selection(ids: string[]): CapabilitySelection {
  return { schemaVersion: 1, base: { id: 'eos-app' }, capabilities: ids.map(id => ({ id })) }
}

function readJson<T>(file: string): T {
  return JSON.parse(fs.readFileSync(file, 'utf8')) as T
}

test('安装：目标映射齐全 + 受管清单 + 幂等', () => {
  const fixture = createFixture('full')
  const result = syncAppCapabilities(fixture.appDir, selection(['demo-kit']), fixture.roots)
  assert.deepEqual(result.installed, ['demo-kit'])
  assert.deepEqual(result.warnings, [])
  assert.ok(result.files >= 14, `应复制至少 14 个文件，实际 ${result.files}`)

  for (const relative of [
    '.opencode/skills/demo-skill/SKILL.md',
    '.opencode/skills/demo-skill/references/notes.md',
    '.opencode/skills/demo-skill/assets/extra.md',
    '.opencode/plugins/guard.js',
    '.opencode/plugins/lib/helper.cjs',
    '.opencode/plugins/config/policy.json',
    '.opencode/scripts/tool.cjs',
    '.opencode/scripts/lib/store.cjs',
    '.opencode/docs/usage.md',
    '.opencode/docs/tool-docs/usage.md',
    '.opencode/tests/demo.test.cjs',
    '.opencode/tests/nested/a.test.cjs',
    'code/frontend/e2e/login.cjs',
    'docs/capabilities/demo-kit/README.md',
    'docs/capabilities/demo-kit/_manifest.json'
  ]) {
    assert.ok(fs.existsSync(path.join(fixture.appDir, relative)), `缺少 ${relative}`)
  }

  const manifest = readJson<{
    managed: boolean
    kind: string
    id: string
    version: string
    packHash: string
    files: Array<{ target: string; sha256: string }>
  }>(path.join(fixture.appDir, 'docs/capabilities/demo-kit/_manifest.json'))
  assert.equal(manifest.managed, true)
  assert.equal(manifest.kind, 'capability')
  assert.equal(manifest.id, 'demo-kit')
  assert.equal(manifest.version, '1.0.0')
  assert.match(manifest.packHash, /^[a-f0-9]{64}$/)
  assert.ok(manifest.files.some(file => file.target === '.opencode/skills/demo-skill/SKILL.md'))
  assert.ok(manifest.files.some(file => file.target === '.opencode/plugins/lib/helper.cjs'))
  assert.ok(manifest.files.some(file => file.target === '.opencode/scripts/lib/store.cjs'))
  assert.ok(manifest.files.some(file => file.target === '.opencode/docs/tool-docs/usage.md'))
  assert.ok(manifest.files.every(file => /^[a-f0-9]{64}$/.test(file.sha256)))
  assert.equal(Object.prototype.hasOwnProperty.call(manifest, 'installedAt'), false, '清单不应含时间戳')

  const record = fs.readFileSync(path.join(fixture.appDir, '.opencode/skills/demo-skill/SKILL.md'), 'utf8')
  const manifestBefore = fs.readFileSync(path.join(fixture.appDir, 'docs/capabilities/demo-kit/_manifest.json'), 'utf8')
  const again = syncAppCapabilities(fixture.appDir, selection(['demo-kit']), fixture.roots)
  assert.equal(again.changed, false, '重复同步不应重写')
  assert.equal(again.files, result.files)
  assert.equal(fs.readFileSync(path.join(fixture.appDir, '.opencode/skills/demo-skill/SKILL.md'), 'utf8'), record)
  assert.equal(fs.readFileSync(path.join(fixture.appDir, 'docs/capabilities/demo-kit/_manifest.json'), 'utf8'), manifestBefore)
})

test('未知 provides section → warning，不阻断安装', () => {
  const fixture = createFixture('unknown', {
    provides: {
      skills: ['skills/demo-skill'],
      mcp: [{ id: 'demo-mcp' }]
    }
  })
  const result = syncAppCapabilities(fixture.appDir, selection(['demo-kit']), fixture.roots)
  assert.ok(result.warnings.some(warning => warning.includes('未知 section：mcp')), result.warnings.join('；'))
  assert.ok(fs.existsSync(path.join(fixture.appDir, '.opencode/skills/demo-skill/SKILL.md')))
})

test('取消选择：删除受管副本与清单', () => {
  const fixture = createFixture('cleanup')
  syncAppCapabilities(fixture.appDir, selection(['demo-kit']), fixture.roots)
  const result = syncAppCapabilities(fixture.appDir, selection([]), fixture.roots)
  assert.deepEqual(result.installed, [])
  assert.ok(result.warnings.some(warning => warning.includes('已移除能力：demo-kit')))
  assert.equal(fs.existsSync(path.join(fixture.appDir, '.opencode/skills/demo-skill/SKILL.md')), false)
  assert.equal(fs.existsSync(path.join(fixture.appDir, 'docs/capabilities/demo-kit/_manifest.json')), false)
  assert.equal(fs.existsSync(path.join(fixture.appDir, 'docs/capabilities/demo-kit')), false)
  assert.equal(fs.existsSync(path.join(fixture.appDir, 'code/frontend/e2e/login.cjs')), false)
})

test('用户修改过受管文件：warning 并保留（含清单）', () => {
  const fixture = createFixture('modified')
  syncAppCapabilities(fixture.appDir, selection(['demo-kit']), fixture.roots)
  const target = path.join(fixture.appDir, '.opencode/scripts/tool.cjs')
  fs.writeFileSync(target, '// user modified\n', 'utf8')
  const result = syncAppCapabilities(fixture.appDir, selection([]), fixture.roots)
  assert.ok(result.warnings.some(warning => warning.includes('已被修改，保留')), result.warnings.join('；'))
  assert.equal(fs.existsSync(target), true, '用户修改过的文件应保留')
  assert.equal(fs.existsSync(path.join(fixture.appDir, 'docs/capabilities/demo-kit/_manifest.json')), true, '保留清单以便后续清理')
  assert.equal(fs.existsSync(path.join(fixture.appDir, '.opencode/docs/usage.md')), false, '未修改的受管文件应删除')
})

test('目标已存在且不属于本能力旧 manifest → 冲突 error', () => {
  const fixture = createFixture('conflict')
  const target = path.join(fixture.appDir, '.opencode/skills/demo-skill/SKILL.md')
  writeFile(target, '// user file\n')
  assert.throws(
    () => syncAppCapabilities(fixture.appDir, selection(['demo-kit']), fixture.roots),
    (error: Error & { status?: number }) => error.status === 409 && /目标已存在且不属于/.test(error.message)
  )
  assert.equal(fs.readFileSync(target, 'utf8'), '// user file\n', '冲突时不应覆盖用户文件')
})

test('requires 不匹配 → 400', () => {
  const fixture = createFixture('requires', { requires: { base: ['other-base'], runtime: ['eos-9'] } })
  assert.throws(
    () => syncAppCapabilities(fixture.appDir, selection(['demo-kit']), fixture.roots),
    (error: Error & { status?: number }) => error.status === 400 && /要求基座/.test(error.message)
  )
  assert.equal(fs.existsSync(path.join(fixture.appDir, '.opencode/skills/demo-skill/SKILL.md')), false)
})

test('section 前缀不匹配：manifest 拒绝，安装跳过且不落文件', () => {
  const fixture = createFixture('bad-prefix', { provides: { plugins: ['lib/helper.cjs'] } })
  const manifestResult = readCapabilityManifest(fixture.packDir)
  assert.equal(manifestResult.ok, false)
  assert.ok(
    manifestResult.errors.some(error => error.includes('provides.plugins 条目必须在 plugins/ 下')),
    manifestResult.errors.join('；')
  )
  const result = syncAppCapabilities(fixture.appDir, selection(['demo-kit']), fixture.roots)
  assert.deepEqual(result.installed, [])
  assert.ok(result.warnings.some(warning => warning.includes('能力包不存在')), result.warnings.join('；'))
  assert.equal(fs.existsSync(path.join(fixture.appDir, '.opencode/plugins/helper.cjs')), false)
  assert.equal(fs.existsSync(path.join(fixture.appDir, '.opencode/plugins/lib/helper.cjs')), false)
})

test('能力包不存在：warning 跳过', () => {
  const fixture = createFixture('missing')
  const result = syncAppCapabilities(fixture.appDir, selection(['ghost-kit']), fixture.roots)
  assert.deepEqual(result.installed, [])
  assert.ok(result.warnings.some(warning => warning.includes('能力包不存在')))
})
