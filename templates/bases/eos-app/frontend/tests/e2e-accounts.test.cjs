const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { spawnSync } = require('node:child_process')
const cli = path.resolve(__dirname, '../e2e/account-store.cjs')
function fixture(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'e2e-account-test-'))
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  const file = path.join(dir, 'accounts.json')
  return { file, run(args, extra = {}) { return spawnSync(process.execPath, [cli, ...args], { encoding: 'utf8', env: { ...process.env, E2E_ACCOUNT: '', E2E_ACCOUNTS_FILE: file, ...extra }, input: '' }) } }
}
test('非交互缺账号明确失败，不创建文件、不报告通过', t => {
  const f = fixture(t)
  for (const command of ['ensure', 'add-interactive', 'select']) {
    const r = f.run([command])
    assert.equal(r.status, 1)
    assert.match(r.stderr, /交互终端/)
    assert.equal(fs.existsSync(f.file), false)
  }
})
test('安全保存、读取默认账号、切换和追加账号，不泄漏密码', t => {
  const f = fixture(t)
  assert.equal(f.run(['init']).status, 0)
  assert.equal(f.run(['add', '--alias', 'editor', '--username', 'test', '--password-env', 'TEST_SECRET']).status, 0)
  const result = f.run(['ensure'], { TEST_SECRET: 'fake-secret-for-unit-test' })
  assert.equal(result.status, 0)
  assert.equal(JSON.parse(result.stdout).alias, 'editor')
  assert.ok(!result.stdout.includes('fake-secret-for-unit-test'))
  assert.equal(f.run(['add', '--alias', 'viewer', '--username', 'other', '--password-env', 'TEST_SECRET']).status, 0)
  assert.equal(f.run(['use', '--alias', 'viewer']).status, 0)
  assert.equal(JSON.parse(f.run(['ensure'], { TEST_SECRET: 'test-secret' }).stdout).alias, 'viewer')
  assert.equal(JSON.parse(f.run(['list']).stdout).accounts.length, 2)
  if (process.platform !== 'win32') assert.equal(fs.statSync(f.file).mode & 0o777, 0o600)
})
test('密码缺失和指定未知别名不被当作可用账号', t => {
  const f = fixture(t)
  f.run(['init'])
  f.run(['add', '--alias', 'editor', '--username', 'test', '--password-env', 'MISSING_E2E_TEST_SECRET'])
  assert.equal(f.run(['ensure'], { MISSING_E2E_TEST_SECRET: '' }).status, 1)
  assert.equal(f.run(['ensure'], { E2E_ACCOUNT: 'unknown' }).status, 1)
})
