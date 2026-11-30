/**
 * 应用能力（C3b）：GET/PATCH `/api/apps/:id/capabilities`
 *
 * 临时 data/projects + 真实 apps 路由 + 临时端口（不启动 opencode）。
 * 覆盖：默认 kit、取消/恢复（受管副本 + 选择文件 + index + 镜像 + AGENTS 区块）、
 * 未知能力 400、旧应用无选择文件 400（不迁移）、AGENTS 无区块 warning。
 */
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import type { AddressInfo } from 'node:net'
import type { Server } from 'node:http'
import test, { after, before } from 'node:test'

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'workbench-c3b-app-cap-'))
process.env.RG_DATA_DIR = path.join(root, 'data')
process.env.RG_PROJECTS_DIR = path.join(root, 'projects')
process.env.OPENCODE_AUTO_START = 'false'

const projects = process.env.RG_PROJECTS_DIR as string
const kitSkill = '.opencode/skills/eos-development-efficiency/SKILL.md'
const kitSkillDir = '.opencode/skills/eos-development-efficiency'

interface ApiResult {
  status: number
  data: Record<string, unknown> | null
  text: string
}

let server: Server | null = null
let base = ''
let db: typeof import('../db').db | null = null

async function request(apiPath: string): Promise<ApiResult> {
  const response = await fetch(`${base}/api/apps${apiPath}`)
  return parseResponse(response)
}

async function mutate(method: string, apiPath: string, body?: unknown): Promise<ApiResult> {
  const response = await fetch(`${base}/api/apps${apiPath}`, {
    method,
    headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body)
  })
  return parseResponse(response)
}

async function parseResponse(response: Response): Promise<ApiResult> {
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

function insertApp(id: string, name: string): void {
  const now = new Date().toISOString()
  db?.prepare(
    `INSERT INTO apps
       (id, name, description, dir, backend_port, status, requirement_template_id, created_at, updated_at)
     VALUES (?, ?, NULL, ?, 8081, 'requirements', NULL, ?, ?)`
  ).run(id, name, id, now, now)
}

interface AgentsOptions {
  markers?: boolean
  /** 是否写选择文件/受管副本（旧应用 false） */
  selection?: boolean
}

/** 造应用：AGENTS.md + 选择文件/index/镜像 + 受管副本（不复制基座代码） */
async function seedApp(id: string, name: string, capabilityIds: string[], agents: AgentsOptions = {}): Promise<void> {
  const dir = path.join(projects, id)
  fs.mkdirSync(path.join(dir, 'docs'), { recursive: true })
  const block = '未启用额外能力（工作台原生）。'
  writeFile(
    path.join(dir, 'AGENTS.md'),
    agents.markers === false
      ? '# 应用约定\n\n（无受管区块的旧应用）\n'
      : `# 应用约定\n\n<!-- adw:capabilities:begin -->\n${block}\n<!-- adw:capabilities:end -->\n`
  )
  insertApp(id, name)
  if (agents.selection !== false) {
    const { writeAppCapabilities, writeCapabilitiesIndex, writeCapabilitiesMirror } = await import(
      '../capabilities/selection'
    )
    const { syncAppCapabilities } = await import('../capabilities/install')
    const { capabilitiesBlockText, updateCapabilitiesFile } = await import('../capabilities/agents')
    const selection = {
      schemaVersion: 1,
      base: { id: 'eos-app' },
      capabilities: capabilityIds.map(id => ({ id }))
    }
    writeAppCapabilities(dir, selection)
    writeCapabilitiesIndex(dir, selection)
    writeCapabilitiesMirror(id, selection)
    syncAppCapabilities(dir, selection)
    updateCapabilitiesFile(dir, capabilitiesBlockText(selection))
  }
}

function readSelection(id: string): Record<string, unknown> {
  return JSON.parse(fs.readFileSync(path.join(projects, id, 'docs/capabilities.json'), 'utf8')) as Record<
    string,
    unknown
  >
}

function capabilityIdsOf(data: Record<string, unknown> | null): string[] {
  const selection = data?.selection as Record<string, unknown> | null
  const capabilities = (selection?.capabilities ?? []) as Array<{ id: string }>
  return capabilities.map(item => item.id)
}

/** 直接读选择文件的 capabilities id */
function fileCapabilityIds(id: string): string[] {
  const capabilities = (readSelection(id).capabilities ?? []) as Array<{ id: string }>
  return capabilities.map(item => item.id)
}

before(async () => {
  db = (await import('../db')).db
  const express = (await import('express')).default
  const { apps, appsErrorHandler } = await import('./routes')

  const app = express()
  app.use(express.json({ limit: '1mb' }))
  app.use('/api/apps', apps)
  app.use('/api/apps', appsErrorHandler)

  server = app.listen(0)
  await new Promise<void>(resolve => server?.once('listening', () => resolve()))
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`

  await seedApp('cap-app', '能力应用', ['eos-dev-kit'])
  await seedApp('legacy-app', '旧应用', [], { selection: false })
  await seedApp('no-block-app', '无区块应用', ['eos-dev-kit'], { markers: false })
})

after(() => {
  server?.close()
  db?.close()
  fs.rmSync(root, { recursive: true, force: true })
})

test('GET /api/apps/:id/capabilities：默认 kit + 基座 + 可用能力包', async () => {
  const result = await request('/cap-app/capabilities')
  assert.equal(result.status, 200)
  assert.equal(result.data?.appId, 'cap-app')
  const selection = result.data?.selection as Record<string, unknown>
  assert.equal((selection.base as Record<string, unknown>).id, 'eos-app')
  assert.deepEqual(selection.capabilities, [{ id: 'eos-dev-kit' }])

  const baseInfo = result.data?.base as Record<string, unknown>
  assert.equal(baseInfo.id, 'eos-app')
  assert.equal(baseInfo.runtime, 'eos-9')
  assert.equal(baseInfo.source, 'builtin')

  const capabilities = result.data?.capabilities as Array<Record<string, unknown>>
  assert.equal(capabilities.length, 1)
  assert.equal(capabilities[0].id, 'eos-dev-kit')
  assert.equal(capabilities[0].source, 'builtin')
  // cap-app 与 no-block-app 都启用了 kit（镜像引用）
  assert.ok((capabilities[0].referencedApps as string[]).includes('cap-app'))

  const packs = result.data?.packs as Array<Record<string, unknown>>
  assert.ok(packs.some(item => item.id === 'eos-dev-kit'), 'packs 包含 kit')
  const provides = capabilities[0].providesSummary as Record<string, unknown>
  assert.equal(provides.skills, 6)
  assert.ok(Array.isArray(provides.checks))
  assert.deepEqual(result.data?.defaults, ['eos-dev-kit'])
  assert.ok(Array.isArray(result.data?.warnings))
})

test('PATCH：未知能力 400，且不改选择文件', async () => {
  const result = await mutate('PATCH', '/cap-app/capabilities', { capabilities: ['ghost-kit'] })
  assert.equal(result.status, 400)
  assert.match(String(result.data?.error), /能力包不存在/)
  assert.deepEqual(fileCapabilityIds('cap-app'), ['eos-dev-kit'])
})

test('PATCH 取消 kit：清受管副本 + 选择文件/index/镜像 + AGENTS 未启用', async () => {
  const result = await mutate('PATCH', '/cap-app/capabilities', { capabilities: [] })
  assert.equal(result.status, 200)
  assert.deepEqual(result.data?.installed, [])
  assert.deepEqual(capabilityIdsOf(result.data), [])
  const warnings = result.data?.warnings as string[]
  assert.ok(warnings.some(item => item.includes('已移除能力') && item.includes('agent 清理')), warnings.join('；'))

  const selection = readSelection('cap-app')
  assert.deepEqual(selection.capabilities, [])
  assert.equal((selection.base as Record<string, unknown>).id, 'eos-app')
  assert.equal(fs.existsSync(path.join(projects, 'cap-app', kitSkillDir)), false, 'kit skill 受管副本已移除')
  assert.equal(fs.existsSync(path.join(projects, 'cap-app', 'docs/capabilities/eos-dev-kit/_manifest.json')), false)

  const index = fs.readFileSync(path.join(projects, 'cap-app/docs/capabilities/index.md'), 'utf8')
  assert.match(index, /未启用额外能力（工作台原生）/)
  const agents = fs.readFileSync(path.join(projects, 'cap-app/AGENTS.md'), 'utf8')
  assert.match(agents, /未启用额外能力（工作台原生）/)
  assert.doesNotMatch(agents, /已启用能力：eos-dev-kit/)

  const { readCapabilitiesMirror } = await import('../capabilities/selection')
  assert.deepEqual(readCapabilitiesMirror('cap-app')?.capabilities, [])
})

test('PATCH 恢复 kit：重新安装受管副本 + AGENTS 已启用', async () => {
  const result = await mutate('PATCH', '/cap-app/capabilities', { capabilities: ['eos-dev-kit'] })
  assert.equal(result.status, 200)
  assert.deepEqual(result.data?.installed, ['eos-dev-kit'])
  assert.deepEqual(capabilityIdsOf(result.data), ['eos-dev-kit'])
  assert.deepEqual((readSelection('cap-app').capabilities as unknown[]).length, 1)
  assert.ok(fs.existsSync(path.join(projects, 'cap-app', kitSkill)), 'kit skill 受管副本恢复')
  assert.ok(
    fs.existsSync(path.join(projects, 'cap-app/docs/capabilities/eos-dev-kit/_manifest.json')),
    '受管清单恢复'
  )
  const agents = fs.readFileSync(path.join(projects, 'cap-app/AGENTS.md'), 'utf8')
  assert.match(agents, /已启用能力：eos-dev-kit/)
  assert.match(agents, /docs\/capabilities\/index\.md/)
})

test('旧应用无选择文件：GET selection:null；PATCH 400（不自动迁移）', async () => {
  const got = await request('/legacy-app/capabilities')
  assert.equal(got.status, 200)
  assert.equal(got.data?.selection, null)
  assert.equal(got.data?.base, null)
  assert.deepEqual(got.data?.capabilities, [])

  const patched = await mutate('PATCH', '/legacy-app/capabilities', { capabilities: ['eos-dev-kit'] })
  assert.equal(patched.status, 400)
  assert.match(String(patched.data?.error), /旧应用未登记能力选择/)
  assert.equal(fs.existsSync(path.join(projects, 'legacy-app/docs/capabilities.json')), false, '不自动迁移')
})

test('AGENTS 无受管区块：PATCH 仍更新文件/镜像并 warning', async () => {
  const result = await mutate('PATCH', '/no-block-app/capabilities', { capabilities: [] })
  assert.equal(result.status, 200)
  const warnings = result.data?.warnings as string[]
  assert.ok(warnings.some(item => item.includes('未找到 capabilities 受管区块')), warnings.join('；'))
  assert.deepEqual(readSelection('no-block-app').capabilities, [])
  const agents = fs.readFileSync(path.join(projects, 'no-block-app/AGENTS.md'), 'utf8')
  assert.match(agents, /无受管区块的旧应用/, '无区块时 AGENTS 原样保留')
})
