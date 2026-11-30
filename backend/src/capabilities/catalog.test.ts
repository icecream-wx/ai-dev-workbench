/**
 * C4：能力目录文本（纯函数 + 应用级输出逐字兼容）
 *
 * 临时 SQLite/项目目录；不启动 opencode、不调用模型。
 */
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test, { after } from 'node:test'
import {
  CAPABILITY_CATALOG_MAX_CHARS,
  capabilityCatalogText,
  truncateCapabilityCatalog,
  type CapabilityCatalogEntry
} from './catalog-text'

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'wb-cap-catalog-'))
process.env.RG_DATA_DIR = path.join(root, 'data')
process.env.RG_PROJECTS_DIR = path.join(root, 'projects')
process.env.OPENCODE_AUTO_START = 'false'

interface Setup {
  db: typeof import('../db').db
  catalog: typeof import('./catalog')
}

let setupPromise: Promise<Setup> | null = null

function setup(): Promise<Setup> {
  if (setupPromise) return setupPromise
  setupPromise = (async () => {
    const dbModule = await import('../db')
    const catalog = await import('./catalog')
    return { db: dbModule.db, catalog }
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

function write(file: string, content: string): void {
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(file, content, 'utf8')
}

function appWithSelection(name: string, capabilities: string[]): string {
  const appDir = path.join(root, 'projects', name)
  write(
    path.join(appDir, 'docs', 'capabilities.json'),
    `${JSON.stringify({ schemaVersion: 1, base: { id: 'eos-app' }, capabilities: capabilities.map(id => ({ id })) }, null, 2)}\n`
  )
  return appDir
}

test('纯函数：能力目录文本与旧输出逐字一致（含基座）', () => {
  assert.equal(
    capabilityCatalogText([{ id: 'eos-dev-kit', name: 'EOS 开发能力套件', version: '1.1.0' }], 'eos-app'),
    '已启用能力：eos-dev-kit（EOS 开发能力套件 v1.1.0）（基座 eos-app）。入口与路由见 docs/capabilities/index.md；开发前先按能力入口判断范围，再按需加载对应 skill。'
  )
  assert.equal(
    capabilityCatalogText([{ id: 'a', name: 'A', version: '1.0.0' }, { id: 'b', name: 'B', version: '2.0.0' }], 'eos-app'),
    '已启用能力：a（A v1.0.0）、b（B v2.0.0）（基座 eos-app）。入口与路由见 docs/capabilities/index.md；开发前先按能力入口判断范围，再按需加载对应 skill。'
  )
})

test('纯函数：缺失能力包时只写 id；空列表也保持同一句式', () => {
  const entries: CapabilityCatalogEntry[] = [{ id: 'unknown-pack' }]
  assert.match(capabilityCatalogText(entries, 'eos-app'), /^已启用能力：unknown-pack（基座 eos-app）/)
  assert.match(capabilityCatalogText([], 'eos-app'), /^已启用能力：（基座 eos-app）/)
})

test('纯函数：截断到安全上限', () => {
  const long = 'x'.repeat(CAPABILITY_CATALOG_MAX_CHARS + 200)
  assert.equal(truncateCapabilityCatalog(long).length, CAPABILITY_CATALOG_MAX_CHARS)
  assert.equal(truncateCapabilityCatalog('短文本'), '短文本')
  assert.equal(CAPABILITY_CATALOG_MAX_CHARS, 2000)
})

test('应用级：读 docs/capabilities.json，经注册表补名称/版本', async () => {
  const { catalog } = await setup()
  const appDir = appWithSelection('catalog-app', ['eos-dev-kit'])
  const text = catalog.capabilityCatalogForApp('catalog-app', { appDir })
  assert.match(text, /^已启用能力：eos-dev-kit（EOS 开发能力套件 v[0-9.]+）（基座 eos-app）/)
  assert.match(text, /docs\/capabilities\/index\.md/)

  const unknown = appWithSelection('catalog-unknown', ['not-installed'])
  const fallback = catalog.capabilityCatalogForApp('catalog-unknown', { appDir: unknown })
  assert.equal(
    fallback,
    '已启用能力：not-installed（基座 eos-app）。入口与路由见 docs/capabilities/index.md；开发前先按能力入口判断范围，再按需加载对应 skill。'
  )
})

test('应用级：无选择文件/无能力 → 空串（不改变 prompt）', async () => {
  const { catalog } = await setup()
  const appDir = path.join(root, 'projects', 'catalog-empty')
  fs.mkdirSync(appDir, { recursive: true })
  assert.equal(catalog.capabilityCatalogForApp('catalog-empty', { appDir }), '')

  const none = appWithSelection('catalog-none', [])
  assert.equal(catalog.capabilityCatalogForApp('catalog-none', { appDir: none }), '')
})
