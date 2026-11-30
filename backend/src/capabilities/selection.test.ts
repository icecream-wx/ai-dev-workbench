/**
 * 应用能力选择（C1b）：文件读写 / 镜像 / resolve / index 幂等 / 旧应用 null
 *
 * 临时 SQLite + 临时 roots；不启动 opencode。
 */
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test, { after } from 'node:test'

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'wb-cap-selection-'))
process.env.RG_DATA_DIR = path.join(root, 'data')
process.env.RG_PROJECTS_DIR = path.join(root, 'projects')
process.env.OPENCODE_AUTO_START = 'false'

interface Setup {
  db: typeof import('../db').db
  selection: typeof import('./selection')
  registry: typeof import('./registry')
  roots: import('./paths').CapabilityRoots
}

let setupPromise: Promise<Setup> | null = null

function writeFile(file: string, content: string): void {
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(file, content, 'utf8')
}

function createPack(
  capabilitiesRoot: string,
  id: string,
  overrides: Record<string, unknown> = {}
): string {
  const dir = path.join(capabilitiesRoot, id)
  writeFile(
    path.join(dir, 'pack.json'),
    `${JSON.stringify(
      {
        schemaVersion: 1,
        kind: 'capability',
        id,
        name: `能力 ${id}`,
        version: '1.0.0',
        summary: `${id} 摘要`,
        requires: { base: ['eos-app'], runtime: ['eos-9'] },
        provides: { skills: ['skills/demo-skill'] },
        ...overrides
      },
      null,
      2
    )}\n`
  )
  writeFile(path.join(dir, 'skills/demo-skill/SKILL.md'), '---\nname: demo\n---\n')
  return dir
}

function setup(): Promise<Setup> {
  if (setupPromise) return setupPromise
  setupPromise = (async () => {
    const dbModule = await import('../db')
    const selection = await import('./selection')
    const registry = await import('./registry')
    const base = path.join(root, 'registry')
    const roots: import('./paths').CapabilityRoots = {
      builtinCapabilities: path.join(base, 'builtin-capabilities'),
      builtinBases: path.join(base, 'builtin-bases'),
      localCapabilities: path.join(base, 'capabilities'),
      localBases: path.join(base, 'bases')
    }
    createPack(roots.localCapabilities, 'demo-kit')
    createPack(roots.localCapabilities, 'other-kit', { requires: { base: ['other-base'], runtime: ['eos-9'] } })
    createPack(roots.localCapabilities, 'spring-kit', { requires: { base: ['eos-app'], runtime: ['spring-boot-3'] } })
    return { db: dbModule.db, selection, registry, roots }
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

test('无选择文件（旧应用）→ null', async () => {
  const { selection } = await setup()
  const appDir = path.join(root, 'apps', 'legacy')
  fs.mkdirSync(appDir, { recursive: true })
  assert.equal(selection.readAppCapabilities(appDir), null)
})

test('文件权威：写入/读取/幂等', async () => {
  const { selection } = await setup()
  const appDir = path.join(root, 'apps', 'file-app')
  fs.mkdirSync(appDir, { recursive: true })
  const value = { schemaVersion: 1, base: { id: 'eos-app' }, capabilities: [{ id: 'demo-kit' }] }
  assert.equal(selection.writeAppCapabilities(appDir, value), true)
  assert.equal(selection.writeAppCapabilities(appDir, value), false, '相同内容不应重写')
  assert.deepEqual(selection.readAppCapabilities(appDir), value)

  const text = fs.readFileSync(path.join(appDir, 'docs/capabilities.json'), 'utf8')
  assert.match(text, /"schemaVersion": 1/)
  assert.equal(text.includes('timestamp'), false)
})

test('app_settings 镜像：写入/读取 + referencedApps', async () => {
  const { selection, registry } = await setup()
  const value = { schemaVersion: 1, base: { id: 'eos-app' }, capabilities: [{ id: 'demo-kit' }] }
  assert.equal(selection.writeCapabilitiesMirror('mirror-app', value), true)
  assert.equal(selection.writeCapabilitiesMirror('mirror-app', value), false, '镜像相同不应写库')
  assert.deepEqual(selection.readCapabilitiesMirror('mirror-app'), value)
  assert.deepEqual(registry.referencedApps('demo-kit'), ['mirror-app'])
  assert.deepEqual(registry.referencedApps('ghost-kit'), [])
})

test('resolve：默认 / 未知能力 / base 不匹配 / runtime 不匹配 / 去重', async () => {
  const { selection, roots } = await setup()
  assert.deepEqual(selection.resolveAppCapabilitySelection({}, roots), {
    schemaVersion: 1,
    base: { id: 'eos-app' },
    capabilities: []
  })
  assert.deepEqual(selection.resolveAppCapabilitySelection({ capabilities: ['demo-kit', 'demo-kit'] }, roots), {
    schemaVersion: 1,
    base: { id: 'eos-app' },
    capabilities: [{ id: 'demo-kit' }]
  })
  assert.throws(
    () => selection.resolveAppCapabilitySelection({ capabilities: ['ghost-kit'] }, roots),
    (error: Error & { status?: number }) => error.status === 400 && /能力包不存在/.test(error.message)
  )
  assert.throws(
    () => selection.resolveAppCapabilitySelection({ capabilities: ['other-kit'] }, roots),
    (error: Error & { status?: number }) => error.status === 400 && /要求基座/.test(error.message)
  )
  assert.throws(
    () => selection.resolveAppCapabilitySelection({ capabilities: ['spring-kit'] }, roots),
    (error: Error & { status?: number }) => error.status === 400 && /要求 runtime/.test(error.message)
  )
  assert.throws(
    () => selection.resolveAppCapabilitySelection({ base: 'ghost-base' }, roots),
    (error: Error & { status?: number }) => error.status === 400 && /基座不存在/.test(error.message)
  )
  assert.throws(
    () => selection.resolveAppCapabilitySelection({ capabilities: [''] }, roots),
    (error: Error & { status?: number }) => error.status === 400
  )
})

test('默认能力：存在则默认启用；显式 [] 不启用；缺失/不兼容静默跳过', async () => {
  const { selection } = await setup()
  const registry = (suffix: string): import('./paths').CapabilityRoots => {
    const base = path.join(root, `default-registry-${suffix}`)
    return {
      builtinCapabilities: path.join(base, 'builtin-capabilities'),
      builtinBases: path.join(base, 'builtin-bases'),
      localCapabilities: path.join(base, 'capabilities'),
      localBases: path.join(base, 'bases')
    }
  }

  // 能力包缺失（C1b 空注册表）：默认不启用，不报错
  const missing = registry('missing')
  assert.deepEqual(selection.resolveAppCapabilitySelection({}, missing), {
    schemaVersion: 1,
    base: { id: 'eos-app' },
    capabilities: []
  })

  // 默认能力包存在：未传 capabilities 时默认启用
  const present = registry('present')
  createPack(present.localCapabilities, 'eos-dev-kit')
  assert.deepEqual(selection.resolveAppCapabilitySelection({}, present), {
    schemaVersion: 1,
    base: { id: 'eos-app' },
    capabilities: [{ id: 'eos-dev-kit' }]
  })
  // 显式空数组：不启用
  assert.deepEqual(selection.resolveAppCapabilitySelection({ capabilities: [] }, present), {
    schemaVersion: 1,
    base: { id: 'eos-app' },
    capabilities: []
  })
  // 显式未知 id：仍 400
  assert.throws(
    () => selection.resolveAppCapabilitySelection({ capabilities: ['ghost-kit'] }, present),
    (error: Error & { status?: number }) => error.status === 400 && /能力包不存在/.test(error.message)
  )

  // 默认能力包存在但与基座 runtime 不兼容：静默跳过，不阻断创建
  const incompatible = registry('incompatible')
  createPack(incompatible.localCapabilities, 'eos-dev-kit', {
    requires: { base: ['eos-app'], runtime: ['spring-boot-3'] }
  })
  assert.deepEqual(selection.resolveAppCapabilitySelection({}, incompatible).capabilities, [])
})

test('index.md：包含基座/能力摘要，无时间戳，幂等', async () => {
  const { selection, roots } = await setup()
  const appDir = path.join(root, 'apps', 'index-app')
  fs.mkdirSync(appDir, { recursive: true })
  const value = { schemaVersion: 1, base: { id: 'eos-app' }, capabilities: [{ id: 'demo-kit' }] }
  assert.equal(selection.writeCapabilitiesIndex(appDir, value, roots), true)
  const file = path.join(appDir, 'docs/capabilities/index.md')
  const first = fs.readFileSync(file, 'utf8')
  assert.match(first, /# 应用能力/)
  assert.match(first, /eos-app/)
  assert.match(first, /demo-kit/)
  assert.match(first, /demo-kit 摘要/)
  assert.equal(/\d{4}-\d{2}-\d{2}T/.test(first), false, 'index 不应含时间戳')
  assert.equal(selection.writeCapabilitiesIndex(appDir, value, roots), false, '重复生成应幂等')
  assert.equal(fs.readFileSync(file, 'utf8'), first)

  const empty = { schemaVersion: 1, base: { id: 'eos-app' }, capabilities: [] }
  selection.writeCapabilitiesIndex(appDir, empty, roots)
  assert.match(fs.readFileSync(file, 'utf8'), /未启用额外能力/)
})
