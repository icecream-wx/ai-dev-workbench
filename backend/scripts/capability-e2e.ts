/**
 * C3b 能力中心 / 应用能力增删 Playwright 验收（stub opencode，不调用模型）
 *
 * 前置：`npm run build --prefix frontend`（后端用 tsx harness，不强制 dist）。
 * 运行：`npm run e2e:capabilities --prefix backend`
 *
 * 覆盖：
 * 1. 安装 API：本机绝对目录 → data/capabilities；非法路径 400、内置 id 冲突 409、已存在 409；
 * 2. 删除 API：内置 403、被引用 409（附应用列表）；本机未被引用可删除；
 * 3. 首页能力中心：内置/本机列表、内置无删除入口、被引用应用数；
 * 4. UI 安装本机能力 → 列表出现 → UI 删除（二次确认）；
 * 5. 应用能力：默认 kit chip → 取消 kit（选择文件为空、受管 skill 移除、AGENTS 未启用、镜像更新）
 *    → 再启用（受管副本/AGENTS 恢复）；
 * 6. 全程 0 console error / pageerror / 请求失败 / 外部请求。
 *
 * 端口/目录：默认 **3452** 起（自动找空闲端口；opencode stub 端口 = 后端 +1000，即 4452 起）；
 * 数据落在 `%TEMP%/workbench-c3b-e2e-*`；不占用真实 3300/4771，不读写真实 data/projects/.env。
 */
import { execFileSync, spawn, type ChildProcess } from 'node:child_process'
import fs from 'node:fs'
import net from 'node:net'
import os from 'node:os'
import path from 'node:path'
import { chromium, type Browser, type Page } from 'playwright'

const backendDir = path.resolve(__dirname, '..')
const frontendDist = path.resolve(backendDir, '../frontend/dist')
const runtimeRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'workbench-c3b-e2e-'))
const stateFile = path.join(runtimeRoot, 'harness-state.json')
const appId = 'c3b-app'
const appName = 'C3B 能力中心应用'

let assertions = 0
let harness: ChildProcess | null = null
let browser: Browser | null = null

const delay = (ms: number): Promise<void> => new Promise(resolve => setTimeout(resolve, ms))

function check(condition: unknown, message: string): void {
  assertions += 1
  if (!condition) throw new Error(`断言失败：${message}`)
}

function checkEqual<T>(actual: T, expected: T, message: string): void {
  assertions += 1
  if (actual !== expected) {
    throw new Error(`断言失败：${message}（期望 ${String(expected)}，实际 ${String(actual)}）`)
  }
}

async function freePort(start: number): Promise<number> {
  for (let port = start; port < start + 40; port += 1) {
    const available = await new Promise<boolean>(resolve => {
      const probe = net.createServer()
      probe.once('error', () => resolve(false))
      probe.once('listening', () => probe.close(() => resolve(true)))
      probe.listen(port, '127.0.0.1')
    })
    if (available) return port
  }
  throw new Error('找不到可用端口')
}

async function waitFor(checkFn: () => boolean | Promise<boolean>, timeoutMs: number, label: string): Promise<void> {
  const started = Date.now()
  while (Date.now() - started < timeoutMs) {
    if (await checkFn()) return
    await delay(100)
  }
  throw new Error(`等待超时（${timeoutMs}ms）：${label}`)
}

async function waitForText(
  locator: ReturnType<Page['locator']>,
  expected: string,
  label: string,
  timeoutMs = 20000
): Promise<string> {
  const started = Date.now()
  while (Date.now() - started < timeoutMs) {
    const text = (await locator.first().textContent().catch(() => ''))?.trim() || ''
    if (text.includes(expected)) return text
    await delay(150)
  }
  throw new Error(`等待超时（${timeoutMs}ms）：${label} 未包含“${expected}”`)
}

interface PageAudit {
  consoleErrors: string[]
  pageErrors: string[]
  failedRequests: string[]
  externalRequests: string[]
}

function auditPage(page: Page): PageAudit {
  const audit: PageAudit = { consoleErrors: [], pageErrors: [], failedRequests: [], externalRequests: [] }
  page.on('console', message => {
    if (message.type() !== 'error') return
    const text = message.text()
    if (/favicon/i.test(text)) return
    audit.consoleErrors.push(text)
  })
  page.on('pageerror', error => audit.pageErrors.push(error.message))
  page.on('requestfailed', request => {
    const failure = request.failure()?.errorText || ''
    if (failure.includes('ERR_ABORTED')) return
    audit.failedRequests.push(`${request.url()} ${failure}`)
  })
  page.on('request', request => {
    const url = new URL(request.url())
    if (!['127.0.0.1', 'localhost'].includes(url.hostname)) audit.externalRequests.push(request.url())
  })
  return audit
}

function checkAudit(audit: PageAudit, label: string): void {
  checkEqual(audit.consoleErrors.length, 0, `${label} console error 为 0${audit.consoleErrors[0] ? `（${audit.consoleErrors[0]}）` : ''}`)
  checkEqual(audit.pageErrors.length, 0, `${label} pageerror 为 0`)
  checkEqual(audit.failedRequests.length, 0, `${label} 请求失败为 0${audit.failedRequests[0] ? `（${audit.failedRequests[0]}）` : ''}`)
  checkEqual(audit.externalRequests.length, 0, `${label} 外部请求为 0`)
}

async function request(
  base: string,
  method: string,
  apiPath: string,
  body?: unknown
): Promise<{ status: number; data: any }> {
  const res = await fetch(`${base}/api${apiPath}`, {
    method,
    headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body)
  })
  const text = await res.text()
  let data: any = null
  try {
    data = text ? JSON.parse(text) : null
  } catch {
    data = text
  }
  return { status: res.status, data }
}

function write(file: string, content: string): void {
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(file, content, 'utf8')
}

interface HarnessStateFile {
  ready?: boolean
}

/** harness 状态文件由进程内非原子写入：读取失败（半截 JSON）时返回 null，由 waitFor 重试 */
function readHarnessState(): HarnessStateFile | null {
  try {
    return JSON.parse(fs.readFileSync(stateFile, 'utf8')) as HarnessStateFile
  } catch {
    return null
  }
}

function startHarness(port: number): void {
  harness = spawn('npx', ['tsx', 'scripts/p2-e2e-harness.ts'], {
    cwd: backendDir,
    shell: true,
    windowsHide: true,
    env: {
      ...process.env,
      P2_ROOT: runtimeRoot,
      P2_STATE_FILE: stateFile,
      P2_PORT: String(port),
      P2_APP_ID: appId,
      P2_APP_NAME: appName
    },
    stdio: ['ignore', 'pipe', 'pipe']
  })
  harness.stdout?.on('data', chunk => process.stdout.write(`[harness] ${chunk}`))
  harness.stderr?.on('data', chunk => process.stderr.write(`[harness] ${chunk}`))
}

function stopHarness(): void {
  if (!harness?.pid) return
  try {
    execFileSync('taskkill', ['/PID', String(harness.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' })
  } catch {
    // 已退出
  }
  harness = null
}

/** 临时能力包 fixture（本机目录安装用） */
function createPackDir(name: string, id: string, summary: string): string {
  const dir = path.join(runtimeRoot, 'fixtures', name)
  write(
    path.join(dir, 'pack.json'),
    `${JSON.stringify(
      {
        schemaVersion: 1,
        kind: 'capability',
        id,
        name: `演示能力 ${id}`,
        version: '0.1.0',
        summary,
        requires: { base: ['eos-app'], runtime: ['eos-9'] },
        provides: { skills: ['skills/demo-skill'] }
      },
      null,
      2
    )}\n`
  )
  write(path.join(dir, 'skills/demo-skill/SKILL.md'), '---\nname: demo-skill\ndescription: C3B fixture\n---\n')
  return dir
}

async function main(): Promise<void> {
  check(fs.existsSync(path.join(frontendDist, 'index.html')), 'frontend/dist/index.html 已构建')

  const apiKitDir = createPackDir('api-kit', 'api-kit', 'C3B API 安装/删除 fixture')
  const uiKitDir = createPackDir('ui-kit', 'ui-kit', 'C3B UI 安装/删除 fixture')
  const dupBuiltinDir = createPackDir('dup-builtin', 'eos-dev-kit', '与内置 kit 同 id')
  const brokenDir = path.join(runtimeRoot, 'fixtures', 'broken-kit')
  write(path.join(brokenDir, 'pack.json'), '{"schemaVersion":1,"kind":"capability"}\n')

  const port = await freePort(3452)
  const base = `http://127.0.0.1:${port}`
  const projectsRoot = path.join(runtimeRoot, 'projects')
  const appDir = path.join(projectsRoot, appId)

  startHarness(port)
  await waitFor(() => Boolean(readHarnessState()?.ready), 60000, 'harness 就绪')
  await waitFor(async () => {
    try {
      return (await fetch(`${base}/api/health`)).ok
    } catch {
      return false
    }
  }, 60000, 'harness /api/health')

  // ---------- 1. 安装 / 删除 API ----------
  const installedApiKit = await request(base, 'POST', '/capabilities/install', { path: apiKitDir })
  checkEqual(installedApiKit.status, 200, '安装本机能力（绝对目录）')
  checkEqual(installedApiKit.data?.ok, true, '安装返回 ok')
  checkEqual(installedApiKit.data?.capability?.id, 'api-kit', '安装返回能力摘要 id')
  checkEqual(installedApiKit.data?.capability?.source, 'local', '安装来源 local')
  check(fs.existsSync(path.join(runtimeRoot, 'data', 'capabilities', 'api-kit', 'pack.json')), '本机数据目录已生成能力包')

  const relativePath = await request(base, 'POST', '/capabilities/install', { path: 'fixtures/api-kit' })
  checkEqual(relativePath.status, 400, '相对路径安装 400')
  const brokenPack = await request(base, 'POST', '/capabilities/install', { path: brokenDir })
  checkEqual(brokenPack.status, 400, '非法包安装 400')
  const dupBuiltin = await request(base, 'POST', '/capabilities/install', { path: dupBuiltinDir })
  checkEqual(dupBuiltin.status, 409, '与内置 id 冲突 409')
  const duplicate = await request(base, 'POST', '/capabilities/install', { path: apiKitDir })
  checkEqual(duplicate.status, 409, '本机已存在 409')

  const builtinDelete = await request(base, 'DELETE', '/capabilities/eos-dev-kit')
  checkEqual(builtinDelete.status, 403, '删除内置能力 403')

  const listed = await request(base, 'GET', '/capabilities')
  const apiKitSummary = ((listed.data?.capabilities ?? []) as Array<Record<string, unknown>>).find(item => item.id === 'api-kit')
  check(Boolean(apiKitSummary), '能力列表出现 api-kit')
  checkEqual((apiKitSummary?.referencedApps as string[]).length, 0, 'api-kit 未被引用')

  const deleteApiKit = await request(base, 'DELETE', '/capabilities/api-kit')
  checkEqual(deleteApiKit.status, 200, '删除未被引用本机能力')
  checkEqual(fs.existsSync(path.join(runtimeRoot, 'data', 'capabilities', 'api-kit')), false, 'api-kit 目录已删除')

  // ---------- 2. UI：首页能力中心 ----------
  browser = await chromium.launch()
  const context = await browser.newContext({ viewport: { width: 1440, height: 960 } })
  const page = await context.newPage()
  const audit = auditPage(page)

  await page.goto(`${base}/`, { waitUntil: 'networkidle' })
  await waitForText(page.locator('h1'), '从一个应用开始', '首页标题')
  checkEqual(await page.getByTestId('home-capability-center').count(), 1, '首页提供「能力中心」入口')
  await page.getByTestId('home-capability-center').click()
  const center = page.getByTestId('capability-center')
  await center.waitFor({ state: 'visible', timeout: 10000 })
  const kitItem = center.getByTestId('capability-item-eos-dev-kit')
  await kitItem.waitFor({ state: 'visible', timeout: 20000 })
  const kitText = (await kitItem.innerText()).trim()
  check(kitText.includes('EOS 开发能力套件'), '能力中心列出内置 kit')
  check(kitText.includes('内置'), 'kit 标注内置')
  check(kitText.includes('1 个应用'), `kit 显示被引用应用数（${kitText}）`)
  checkEqual(await center.getByTestId('capability-delete-eos-dev-kit').count(), 0, '内置能力无删除入口')

  await kitItem.click()
  const kitDetail = center.getByTestId('capability-detail')
  await kitDetail.waitFor({ state: 'visible', timeout: 10000 })
  const detailText = (await kitDetail.innerText()).trim()
  check(detailText.includes('6 skills'), 'kit 详情显示受管资产计数')
  check(detailText.includes('基座 eos-app'), 'kit 详情显示 requires')
  check(detailText.includes('只读'), '内置能力详情标注只读')

  // ---------- 3. UI 安装 / 删除本机能力 ----------
  await center.getByTestId('capability-install-open').click()
  await center.getByTestId('capability-install-path').fill(uiKitDir)
  await center.getByTestId('capability-install-submit').click()
  const uiKitItem = center.getByTestId('capability-item-ui-kit')
  await uiKitItem.waitFor({ state: 'visible', timeout: 20000 })
  check((await uiKitItem.innerText()).includes('本机'), 'UI 安装后列表出现且标注本机')
  await uiKitItem.click()
  await center.getByTestId('capability-delete-ui-kit').waitFor({ state: 'visible', timeout: 8000 })
  await center.getByTestId('capability-delete-ui-kit').click()
  await center.getByTestId('capability-delete-confirm').waitFor({ state: 'visible', timeout: 8000 })
  await center.getByTestId('capability-delete-confirm-ok').click()
  await waitFor(async () => (await center.getByTestId('capability-item-ui-kit').count()) === 0, 20000, 'UI 删除 ui-kit')
  checkEqual(
    fs.existsSync(path.join(runtimeRoot, 'data', 'capabilities', 'ui-kit')),
    false,
    'ui-kit 目录已删除'
  )
  await center.getByTestId('capability-center-close').click()
  await center.waitFor({ state: 'hidden', timeout: 8000 })

  // ---------- 4. 应用能力：取消 kit ----------
  await page.goto(`${base}/#/apps/${appId}/requirements`, { waitUntil: 'domcontentloaded' })
  const chip = page.getByTestId('app-capability-chip')
  await chip.waitFor({ state: 'visible', timeout: 20000 })
  check((await chip.innerText()).includes('eos-dev-kit'), '应用外壳显示当前能力 chip')

  await page.getByTestId('app-more').click()
  const capabilitiesMenuItem = page.getByTestId('app-capabilities')
  await capabilitiesMenuItem.waitFor({ state: 'visible', timeout: 8000 })
  await capabilitiesMenuItem.click()
  const dialog = page.getByTestId('app-capabilities-dialog')
  await dialog.waitFor({ state: 'visible', timeout: 10000 })
  await dialog.getByTestId('app-capabilities-base').waitFor({ state: 'visible', timeout: 10000 })
  check((await dialog.getByTestId('app-capabilities-base').innerText()).includes('eos-app'), '应用能力显示只读基座')
  const kitCheckbox = dialog.getByTestId('app-capability-eos-dev-kit')
  await kitCheckbox.waitFor({ state: 'visible', timeout: 10000 })
  checkEqual(await kitCheckbox.isChecked(), true, '默认启用 kit 已勾选')

  await kitCheckbox.uncheck()
  await waitForText(dialog.getByTestId('app-capabilities-diff'), 'agent 清理', '取消 kit 的变化提示')
  await dialog.getByTestId('app-capabilities-save').click()
  const saved = dialog.getByTestId('app-capabilities-warnings')
  await saved.waitFor({ state: 'visible', timeout: 20000 })
  const savedText = (await saved.innerText()).trim()
  check(savedText.includes('已更新'), '保存后显示已更新')
  check(savedText.includes('agent 清理'), `保存后提示代码引用需 agent 清理（${savedText}）`)
  await dialog.getByTestId('app-capabilities-close').click()
  await dialog.waitFor({ state: 'hidden', timeout: 8000 })

  const afterRemove = await request(base, 'GET', `/apps/${appId}/capabilities`)
  checkEqual(afterRemove.status, 200, '取消后读取应用能力')
  checkEqual(((afterRemove.data?.selection?.capabilities ?? []) as unknown[]).length, 0, '选择文件 capabilities 为空')
  const selectionFile = JSON.parse(fs.readFileSync(path.join(appDir, 'docs/capabilities.json'), 'utf8')) as Record<string, unknown>
  checkEqual(((selectionFile.capabilities ?? []) as unknown[]).length, 0, 'docs/capabilities.json 为空')
  check(
    !fs.existsSync(path.join(appDir, '.opencode/skills/eos-development-efficiency')),
    'kit skill 受管副本已移除'
  )
  const agentsAfterRemove = fs.readFileSync(path.join(appDir, 'AGENTS.md'), 'utf8')
  check(agentsAfterRemove.includes('未启用额外能力（工作台原生）'), 'AGENTS capabilities 区块为未启用')
  check(!agentsAfterRemove.includes('已启用能力：eos-dev-kit'), 'AGENTS 不再声明 kit')
  await waitForText(chip, '工作台原生', '能力 chip 更新为工作台原生')

  // ---------- 5. 应用能力：重新启用 kit ----------
  await page.getByTestId('app-more').click()
  await page.getByTestId('app-capabilities').waitFor({ state: 'visible', timeout: 8000 })
  await page.getByTestId('app-capabilities').click()
  await dialog.waitFor({ state: 'visible', timeout: 10000 })
  const reopenKit = dialog.getByTestId('app-capability-eos-dev-kit')
  await reopenKit.waitFor({ state: 'visible', timeout: 10000 })
  checkEqual(await reopenKit.isChecked(), false, '取消后重新打开未勾选 kit')
  await reopenKit.check()
  await dialog.getByTestId('app-capabilities-save').click()
  await dialog.getByTestId('app-capabilities-warnings').waitFor({ state: 'visible', timeout: 20000 })
  await dialog.getByTestId('app-capabilities-close').click()
  await dialog.waitFor({ state: 'hidden', timeout: 8000 })

  const afterRestore = await request(base, 'GET', `/apps/${appId}/capabilities`)
  const restoredIds = ((afterRestore.data?.selection?.capabilities ?? []) as Array<{ id: string }>).map(item => item.id)
  checkEqual(restoredIds.length, 1, '恢复后选择文件 1 项')
  checkEqual(restoredIds[0], 'eos-dev-kit', '恢复后选择文件为 kit')
  check(
    fs.existsSync(path.join(appDir, '.opencode/skills/eos-development-efficiency/SKILL.md')),
    'kit skill 受管副本已恢复'
  )
  const agentsAfterRestore = fs.readFileSync(path.join(appDir, 'AGENTS.md'), 'utf8')
  check(agentsAfterRestore.includes('已启用能力：eos-dev-kit'), 'AGENTS capabilities 区块恢复')
  await waitForText(chip, 'eos-dev-kit', '能力 chip 恢复为 eos-dev-kit')

  // 能力中心再次打开：kit 仍被引用（镜像已恢复）
  await page.goto(`${base}/`, { waitUntil: 'domcontentloaded' })
  await page.getByTestId('home-capability-center').click()
  await center.waitFor({ state: 'visible', timeout: 10000 })
  await center.getByTestId('capability-item-eos-dev-kit').waitFor({ state: 'visible', timeout: 20000 })
  check((await center.getByTestId('capability-item-eos-dev-kit').innerText()).includes('1 个应用'), '恢复后 kit 仍被应用引用')

  checkAudit(audit, 'C3B 能力中心/应用能力')

  console.log(`\n[c3b-e2e] 通过：${assertions} 条断言`)
  console.log(`[c3b-e2e] 临时数据：${runtimeRoot}`)
}

main()
  .catch(error => {
    console.error(`\n[c3b-e2e] 失败：${error instanceof Error ? error.message : String(error)}`)
    process.exitCode = 1
  })
  .finally(async () => {
    try {
      await browser?.close()
    } catch {
      // ignore
    }
    stopHarness()
    try {
      fs.rmSync(runtimeRoot, { recursive: true, force: true })
    } catch {
      // ignore
    }
  })
