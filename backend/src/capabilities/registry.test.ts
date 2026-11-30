/**
 * 能力包（C1b）：注册表（内置/本机、读取、基座描述、引用应用）
 */
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test, { after } from 'node:test'

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'wb-cap-registry-'))
process.env.RG_DATA_DIR = path.join(root, 'data')
process.env.RG_PROJECTS_DIR = path.join(root, 'projects')
process.env.OPENCODE_AUTO_START = 'false'

interface Setup {
  db: typeof import('../db').db
  registry: typeof import('./registry')
  selection: typeof import('./selection')
  roots: import('./paths').CapabilityRoots
}

let setupPromise: Promise<Setup> | null = null

function writeFile(file: string, content: string): void {
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(file, content, 'utf8')
}

function writeCapability(rootDir: string, id: string, name: string): void {
  writeFile(
    path.join(rootDir, id, 'pack.json'),
    `${JSON.stringify(
      {
        schemaVersion: 1,
        kind: 'capability',
        id,
        name,
        version: '1.0.0',
        summary: `${name} 摘要`,
        requires: { base: ['eos-app'], runtime: ['eos-9'] },
        provides: { skills: ['skills/demo-skill'] }
      },
      null,
      2
    )}\n`
  )
  writeFile(path.join(rootDir, id, 'skills/demo-skill/SKILL.md'), '---\nname: demo\n---\n')
}

function writeBase(rootDir: string, id: string, name: string, runtime = 'eos-9'): void {
  writeFile(
    path.join(rootDir, id, 'pack.json'),
    `${JSON.stringify(
      {
        schemaVersion: 1,
        kind: 'base',
        id,
        name,
        version: '3.0.0',
        runtime,
        summary: `${name} 摘要`,
        provides: {}
      },
      null,
      2
    )}\n`
  )
}

function setup(): Promise<Setup> {
  if (setupPromise) return setupPromise
  setupPromise = (async () => {
    const dbModule = await import('../db')
    const registry = await import('./registry')
    const selection = await import('./selection')
    const base = path.join(root, 'registry')
    const roots: import('./paths').CapabilityRoots = {
      builtinCapabilities: path.join(base, 'builtin-capabilities'),
      builtinBases: path.join(base, 'builtin-bases'),
      localCapabilities: path.join(base, 'capabilities'),
      localBases: path.join(base, 'bases')
    }
    writeCapability(roots.builtinCapabilities, 'builtin-kit', '内置能力')
    writeCapability(roots.builtinCapabilities, 'shared-kit', '内置同名')
    writeCapability(roots.localCapabilities, 'local-kit', '本机能力')
    writeCapability(roots.localCapabilities, 'shared-kit', '本机覆盖')
    writeBase(roots.builtinBases, 'eos-app', 'EOS 基座包', 'eos-9')
    writeBase(roots.localBases, 'spring-boot-app', 'Spring Boot 基座', 'spring-boot-3')
    return { db: dbModule.db, registry, selection, roots }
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

test('listCapabilityPacks：内置 + 本机；本机同名覆盖并 warning；只列 capability', async () => {
  const { registry, roots } = await setup()
  const result = registry.listCapabilityPacks(roots)
  assert.deepEqual(
    result.packs.map(pack => pack.manifest.id),
    ['builtin-kit', 'local-kit', 'shared-kit']
  )
  assert.ok(result.warnings.some(warning => warning.includes('本机能力包覆盖内置同名包：shared-kit')))
  const shared = result.packs.find(pack => pack.manifest.id === 'shared-kit')
  assert.equal(shared?.source, 'local')
  assert.equal(shared?.manifest.name, '本机覆盖')
})

test('getCapabilityPack：本机优先；不存在/非法返回 null', async () => {
  const { registry, roots } = await setup()
  assert.equal(registry.getCapabilityPack('shared-kit', roots)?.source, 'local')
  assert.equal(registry.getCapabilityPack('builtin-kit', roots)?.source, 'builtin')
  assert.equal(registry.getCapabilityPack('ghost-kit', roots), null)
  assert.equal(registry.getCapabilityPack('Bad Id', roots), null)
})

test('listBaseDescriptors：内置 eos-app + 包覆盖 + 其它基座', async () => {
  const { registry, roots } = await setup()
  const bases = registry.listBaseDescriptors(roots)
  const eos = bases.find(base => base.id === 'eos-app')
  assert.equal(eos?.runtime, 'eos-9')
  assert.equal(eos?.name, 'EOS 基座包', '存在 templates/bases 包时应覆盖内置描述')
  assert.equal(eos?.source, 'builtin')
  const spring = bases.find(base => base.id === 'spring-boot-app')
  assert.equal(spring?.runtime, 'spring-boot-3')
  assert.equal(spring?.source, 'local')
})

test('getBasePack/listBasePacks：读取基座包（本机优先）；缺包返回 null', async () => {
  const { registry, roots } = await setup()
  const eos = registry.getBasePack('eos-app', roots)
  assert.equal(eos?.source, 'builtin')
  assert.equal(eos?.manifest.runtime, 'eos-9')
  assert.equal(eos?.manifest.version, '3.0.0')
  assert.ok(eos?.dir.endsWith(path.join('eos-app')))
  assert.match(eos?.packHash ?? '', /^[a-f0-9]{64}$/)
  const spring = registry.getBasePack('spring-boot-app', roots)
  assert.equal(spring?.source, 'local')
  assert.equal(spring?.manifest.runtime, 'spring-boot-3')
  assert.deepEqual(
    registry.listBasePacks(roots).map(pack => pack.id),
    ['eos-app', 'spring-boot-app']
  )
  assert.equal(registry.getBasePack('ghost-base', roots), null)
  assert.equal(registry.getBasePack('Bad Id', roots), null)
})

test('referencedApps：读 app_settings 镜像；解析失败忽略', async () => {
  const { registry, selection, db } = await setup()
  const value = { schemaVersion: 1, base: { id: 'eos-app' }, capabilities: [{ id: 'builtin-kit' }] }
  selection.writeCapabilitiesMirror('app-a', value)
  selection.writeCapabilitiesMirror('app-b', { ...value, capabilities: [{ id: 'local-kit' }] })
  db.prepare('INSERT OR REPLACE INTO app_settings (key, value, updated_at) VALUES (?, ?, ?)').run(
    'app.broken.capabilities',
    'not-json',
    new Date().toISOString()
  )
  assert.deepEqual(registry.referencedApps('builtin-kit'), ['app-a'])
  assert.deepEqual(registry.referencedApps('local-kit'), ['app-b'])
})
