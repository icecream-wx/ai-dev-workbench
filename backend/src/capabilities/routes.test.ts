/**
 * 能力包（C3a）：只读注册表 API
 *
 * 覆盖 `GET /api/bases`、`/api/bases/:id`、`GET /api/capabilities`（defaults/referencedApps）、
 * `/:id`、404 与「不返回包内绝对路径」。使用临时 data/projects 与临时端口，不启动 opencode。
 */
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import type { AddressInfo } from 'node:net'
import type { Server } from 'node:http'
import test, { after, before } from 'node:test'

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'workbench-c3a-routes-'))
process.env.RG_DATA_DIR = path.join(root, 'data')
process.env.RG_PROJECTS_DIR = path.join(root, 'projects')
process.env.OPENCODE_AUTO_START = 'false'

const repoRoot = path.resolve(__dirname, '../../..')

interface ApiResult {
  status: number
  data: Record<string, unknown> | null
  text: string
}

let server: Server | null = null
let base = ''
let db: typeof import('../db').db | null = null

async function request(apiPath: string): Promise<ApiResult> {
  const response = await fetch(`${base}/api${apiPath}`)
  const text = await response.text()
  let data: Record<string, unknown> | null = null
  try {
    data = text ? (JSON.parse(text) as Record<string, unknown>) : null
  } catch {
    data = null
  }
  return { status: response.status, data, text }
}

async function mutate(method: string, apiPath: string, body?: unknown): Promise<ApiResult> {
  const response = await fetch(`${base}/api${apiPath}`, {
    method,
    headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body)
  })
  const text = await response.text()
  let data: Record<string, unknown> | null = null
  try {
    data = text ? (JSON.parse(text) as Record<string, unknown>) : null
  } catch {
    data = null
  }
  return { status: response.status, data, text }
}

function writeFile(file: string, content: string): void {
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(file, content, 'utf8')
}

/** 临时能力包 fixture（本机安装用；不依赖真实 templates/data） */
function createPackDir(name: string, id: string): string {
  const dir = path.join(root, 'fixtures', name)
  writeFile(
    path.join(dir, 'pack.json'),
    `${JSON.stringify(
      {
        schemaVersion: 1,
        kind: 'capability',
        id,
        name: `演示能力 ${id}`,
        version: '1.0.0',
        summary: '安装测试用能力包',
        requires: { base: ['eos-app'], runtime: ['eos-9'] },
        provides: { skills: ['skills/demo-skill'] }
      },
      null,
      2
    )}\n`
  )
  writeFile(path.join(dir, 'skills/demo-skill/SKILL.md'), '---\nname: demo\n---\n')
  return dir
}

/** 响应中不得出现仓库/数据目录绝对路径或盘符 */
function assertNoAbsolutePath(text: string): void {
  const banned = [repoRoot, root, repoRoot.replace(/\\/g, '/'), root.replace(/\\/g, '/')]
  for (const item of banned) {
    assert.equal(text.includes(item), false, `响应不应包含绝对路径：${item}`)
    assert.equal(text.includes(JSON.stringify(item).slice(1, -1)), false, `响应不应包含转义后的绝对路径：${item}`)
  }
  assert.doesNotMatch(text, /[A-Za-z]:\\\\/, '响应不应包含 Windows 盘符路径')
}

before(async () => {
  db = (await import('../db')).db
  const express = (await import('express')).default
  const { capabilityRoutes, capabilitiesErrorHandler } = await import('./routes')

  const app = express()
  app.use(express.json({ limit: '1mb' }))
  app.use('/api', capabilityRoutes)
  app.use('/api', capabilitiesErrorHandler)

  server = app.listen(0)
  await new Promise<void>(resolve => server?.once('listening', () => resolve()))
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
})

after(() => {
  server?.close()
  db?.close()
  fs.rmSync(root, { recursive: true, force: true })
})

test('GET /api/bases：返回内置 eos-app（含分组/类型 configSchema 与 secrets），不含绝对路径', async () => {
  const result = await request('/bases')
  assert.equal(result.status, 200)
  const bases = result.data?.bases as Array<Record<string, unknown>>
  assert.ok(Array.isArray(bases) && bases.length >= 1)
  const eos = bases.find(item => item.id === 'eos-app')
  assert.ok(eos, '应包含内置 eos-app')
  assert.equal(eos?.name, 'EOS 9 应用基座')
  assert.equal(eos?.version, '2.0.0')
  assert.equal(eos?.runtime, 'eos-9')
  assert.equal(eos?.source, 'builtin')
  assert.equal(typeof eos?.summary, 'string')

  const schema = eos?.configSchema as Array<Record<string, unknown>>
  assert.ok(Array.isArray(schema) && schema.length >= 18, `configSchema 应包含全部配置项：${schema?.length}`)
  const keys = schema.map(item => item.key)
  for (const key of ['AFCENTER_GATEWAY', 'AFCENTER_CLIENT_PORT', 'WEBPACK_DEV_PORT', 'EOS_SYS_KEY', 'DB_HOST', 'DB_PORT', 'DB_NAME', 'DB_USER', 'DB_PASSWORD', 'MAIL_HOST', 'MAIL_USERNAME', 'MAIL_PASSWORD']) {
    assert.ok(keys.includes(key), `configSchema 缺少 ${key}`)
  }
  const groups = new Set(schema.map(item => item.group))
  for (const group of ['platform', 'dev', 'backend', 'mail']) {
    assert.ok(groups.has(group), `configSchema 缺少分组 ${group}`)
  }
  assert.equal(schema.find(item => item.key === 'AFCENTER_CLIENT_PORT')?.type, 'number')
  assert.equal(schema.find(item => item.key === 'WEBPACK_DEV_PORT')?.type, 'number')
  assert.equal(schema.find(item => item.key === 'EOS_SYS_KEY')?.type, 'secret')
  assert.equal(schema.find(item => item.key === 'AFCENTER_GATEWAY')?.default, 'http://127.0.0.1:28077')

  const secrets = eos?.secrets as string[]
  assert.deepEqual(
    secrets.slice().sort(),
    ['AFCENTER_SOURCESYSKEY', 'DB_PASSWORD', 'EOS_SYS_KEY', 'MAIL_PASSWORD'].sort()
  )
  assertNoAbsolutePath(result.text)
})

test('GET /api/bases/:id：manifest + source；不存在 404（不返回堆栈）', async () => {
  const result = await request('/bases/eos-app')
  assert.equal(result.status, 200)
  const manifest = result.data?.base as Record<string, unknown>
  assert.equal(manifest.id, 'eos-app')
  assert.equal(manifest.kind, 'base')
  assert.equal(result.data?.source, 'builtin')
  assert.ok(manifest.provides && typeof manifest.provides === 'object')
  assert.equal(manifest.dir, undefined, '不应返回包内目录')
  assertNoAbsolutePath(result.text)

  const missing = await request('/bases/ghost-base')
  assert.equal(missing.status, 404)
  assert.match(String(missing.data?.error), /基座不存在/)
  assert.doesNotMatch(missing.text, /\n\s+at /, '错误响应不应包含堆栈')
})

test('GET /api/capabilities：defaults + 能力摘要 + referencedApps；无绝对路径', async () => {
  // 镜像（app_settings）用于 referencedApps；文件仍是权威
  db?.prepare('INSERT OR REPLACE INTO app_settings (key, value, updated_at) VALUES (?, ?, ?)').run(
    'app.c3a-app.capabilities',
    JSON.stringify({ schemaVersion: 1, base: { id: 'eos-app' }, capabilities: [{ id: 'eos-dev-kit' }] }),
    new Date().toISOString()
  )

  const result = await request('/capabilities')
  assert.equal(result.status, 200)
  assert.deepEqual(result.data?.defaults, ['eos-dev-kit'])
  const capabilities = result.data?.capabilities as Array<Record<string, unknown>>
  const kit = capabilities.find(item => item.id === 'eos-dev-kit')
  assert.ok(kit, '应包含内置 eos-dev-kit')
  assert.equal(kit?.kind, 'capability')
  assert.equal(kit?.source, 'builtin')
  assert.deepEqual(kit?.requires, { base: ['eos-app'], runtime: ['eos-9'] })
  const provides = kit?.providesSummary as Record<string, unknown>
  assert.equal(provides.skills, 6)
  assert.ok(Number(provides.plugins) >= 2)
  assert.ok(Array.isArray(provides.checks) && (provides.checks as string[]).includes('plugin-regression'))
  assert.deepEqual(kit?.referencedApps, ['c3a-app'])
  assertNoAbsolutePath(result.text)
})

test('GET /api/capabilities/:id：manifest + providesSummary + referencedApps；404', async () => {
  const result = await request('/capabilities/eos-dev-kit')
  assert.equal(result.status, 200)
  const capability = result.data?.capability as Record<string, unknown>
  assert.equal(capability.id, 'eos-dev-kit')
  assert.equal(capability.kind, 'capability')
  assert.equal(capability.source, 'builtin')
  assert.equal(capability.dir, undefined, '不应返回包内目录')
  assert.deepEqual(capability.referencedApps, ['c3a-app'])
  const provides = capability.providesSummary as Record<string, unknown>
  assert.equal(provides.skills, 6)
  assert.equal((provides.checks as string[]).length, 3)
  assertNoAbsolutePath(result.text)

  const missing = await request('/capabilities/ghost-kit')
  assert.equal(missing.status, 404)
  assert.match(String(missing.data?.error), /能力包不存在/)
  assert.doesNotMatch(missing.text, /\n\s+at /, '错误响应不应包含堆栈')

  const invalid = await request('/capabilities/Bad%20Id')
  assert.equal(invalid.status, 404)
})

test('summarizeProvides：未知 section 忽略，checks 只取 id', async () => {
  const { summarizeProvides } = await import('./routes')
  const summary = summarizeProvides({
    schemaVersion: 1,
    kind: 'capability',
    id: 'demo',
    name: '演示',
    version: '1.0.0',
    summary: '演示',
    provides: {
      skills: ['skills/a', 'skills/b'],
      plugins: ['plugins/a.js'],
      checks: [{ id: 'one' }, { id: '' }],
      unknownSection: ['x']
    }
  })
  assert.equal(summary.skills, 2)
  assert.equal(summary.plugins, 1)
  assert.deepEqual(summary.checks, ['one'])
  assert.equal(summary.docs, 0)
})

test('POST /api/capabilities/install：合法本机目录安装到 data/capabilities；不返回绝对路径', async () => {
  const source = createPackDir('lab-kit', 'lab-kit')
  const result = await mutate('POST', '/capabilities/install', { path: source })
  assert.equal(result.status, 200)
  assert.equal(result.data?.ok, true)
  const capability = result.data?.capability as Record<string, unknown>
  assert.equal(capability.id, 'lab-kit')
  assert.equal(capability.source, 'local')
  assert.equal(capability.kind, 'capability')
  assert.equal(capability.dir, undefined, '不应返回包内目录')
  assertNoAbsolutePath(result.text)

  assert.ok(fs.existsSync(path.join(root, 'data', 'capabilities', 'lab-kit', 'pack.json')), '本机能力目录已生成')
  const listed = await request('/capabilities')
  const ids = (listed.data?.capabilities as Array<Record<string, unknown>>).map(item => item.id)
  assert.ok(ids.includes('lab-kit'), '列表包含新安装能力')
  assert.ok(fs.existsSync(path.join(root, 'fixtures', 'lab-kit', 'pack.json')), '安装不移动/删除源目录')
})

test('POST /api/capabilities/install：非法路径/非法包/内置 id 冲突/已存在（400/409）', async () => {
  const relative = await mutate('POST', '/capabilities/install', { path: 'fixtures/lab-kit' })
  assert.equal(relative.status, 400)
  assert.match(String(relative.data?.error), /绝对目录/)

  const missing = await mutate('POST', '/capabilities/install', { path: path.join(root, 'fixtures', 'nope') })
  assert.equal(missing.status, 400)

  const empty = await mutate('POST', '/capabilities/install', { path: '' })
  assert.equal(empty.status, 400)

  const brokenDir = path.join(root, 'fixtures', 'broken-kit')
  writeFile(path.join(brokenDir, 'pack.json'), '{"schemaVersion":1}\n')
  const broken = await mutate('POST', '/capabilities/install', { path: brokenDir })
  assert.equal(broken.status, 400)
  assert.match(String(broken.data?.error), /校验失败/)

  const builtinId = createPackDir('dup-builtin', 'eos-dev-kit')
  const conflict = await mutate('POST', '/capabilities/install', { path: builtinId })
  assert.equal(conflict.status, 409)
  assert.match(String(conflict.data?.error), /内置能力冲突/)

  const again = await mutate('POST', '/capabilities/install', { path: path.join(root, 'fixtures', 'lab-kit') })
  assert.equal(again.status, 409)
  assert.match(String(again.data?.error), /已存在/)
})

test('DELETE /api/capabilities/:id：内置 403、不存在 404、被引用 409（附应用）、本机删除成功', async () => {
  const builtin = await mutate('DELETE', '/capabilities/eos-dev-kit')
  assert.equal(builtin.status, 403)
  assert.match(String(builtin.data?.error), /内置能力不可删除/)

  const missing = await mutate('DELETE', '/capabilities/ghost-kit')
  assert.equal(missing.status, 404)

  db?.prepare('INSERT OR REPLACE INTO apps (id, name, description, dir, backend_port, status, requirement_template_id, created_at, updated_at) VALUES (?, ?, NULL, ?, 8081, ?, NULL, ?, ?)').run(
    'c3b-referrer',
    '引用应用',
    'c3b-referrer',
    'requirements',
    new Date().toISOString(),
    new Date().toISOString()
  )
  db?.prepare('INSERT OR REPLACE INTO app_settings (key, value, updated_at) VALUES (?, ?, ?)').run(
    'app.c3b-referrer.capabilities',
    JSON.stringify({ schemaVersion: 1, base: { id: 'eos-app' }, capabilities: [{ id: 'lab-kit' }] }),
    new Date().toISOString()
  )
  const referenced = await mutate('DELETE', '/capabilities/lab-kit')
  assert.equal(referenced.status, 409)
  assert.equal(referenced.data?.code, 'capability-referenced')
  const apps = referenced.data?.apps as Array<Record<string, unknown>>
  assert.deepEqual(apps, [{ id: 'c3b-referrer', name: '引用应用' }])
  assert.match(String(referenced.data?.error), /仍被 1 个应用引用/)

  db?.prepare('DELETE FROM app_settings WHERE key = ?').run('app.c3b-referrer.capabilities')
  const removed = await mutate('DELETE', '/capabilities/lab-kit')
  assert.equal(removed.status, 200)
  assert.equal(removed.data?.ok, true)
  assert.equal(fs.existsSync(path.join(root, 'data', 'capabilities', 'lab-kit')), false, '本机能力目录已删除')
  const listed = await request('/capabilities')
  const ids = (listed.data?.capabilities as Array<Record<string, unknown>>).map(item => item.id)
  assert.equal(ids.includes('lab-kit'), false, '删除后不再列出')

  const invalid = await mutate('DELETE', '/capabilities/Bad%20Id')
  assert.equal(invalid.status, 404)
})
