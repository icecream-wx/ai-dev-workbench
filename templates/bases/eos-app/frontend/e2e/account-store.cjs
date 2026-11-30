#!/usr/bin/env node
/**
 * 本地 E2E 账号目录（基座自带的最小实现）。
 *
 * 账号文件位置（优先级从高到低）：
 * 1. E2E_ACCOUNTS_FILE 指定的路径
 * 2. ~/.config/eos-e2e/accounts.json
 *
 * 文件权限必须是 600（Windows 除外）。list/check 只输出非密信息，任何命令都不打印密码。
 *
 * 约定与工作台 `eos-dev-kit` 能力的账号库相同；启用该能力后，
 * `.opencode/scripts/test-account.cjs` 是对应平台入口，账号文件可直接复用。
 */
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { execSync } = require('node:child_process')
const readline = require('node:readline')

const DEFAULT_FILE = path.join(os.homedir(), '.config', 'eos-e2e', 'accounts.json')
const DEFAULT_BASE_URL = 'http://127.0.0.1:3002/'

function accountsFile() {
  return process.env.E2E_ACCOUNTS_FILE || DEFAULT_FILE
}

function assertSafePermissions(file) {
  if (process.platform === 'win32') return
  const mode = fs.statSync(file).mode & 0o777
  if (mode & 0o077) {
    throw new Error(`账号文件权限过宽：${file} (${mode.toString(8)})。请执行 chmod 600 "${file}" 后重试。`)
  }
}

function loadCatalog() {
  const file = accountsFile()
  if (!fs.existsSync(file)) {
    throw new Error(`未找到账号目录文件：${file}\n请先执行：node e2e/account-store.cjs init`)
  }
  assertSafePermissions(file)
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'))
  } catch {
    throw new Error(`账号目录 JSON 解析失败：${file}`)
  }
}

function saveCatalog(data) {
  const file = accountsFile()
  fs.mkdirSync(path.dirname(file), { recursive: true })
  const tmp = `${file}.tmp`
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2) + '\n', { mode: 0o600 })
  fs.renameSync(tmp, file)
  if (process.platform !== 'win32') fs.chmodSync(file, 0o600)
}

function resolvePassword(account) {
  if (typeof account.password === 'string' && account.password) return account.password
  if (account.passwordEnv) {
    const value = process.env[account.passwordEnv]
    if (!value) throw new Error(`缺少环境变量 ${account.passwordEnv}`)
    return value
  }
  if (account.passwordCmd) {
    try {
      const value = execSync(account.passwordCmd, {
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'ignore'],
        timeout: 10000
      }).trim()
      if (!value) throw new Error('empty')
      return value
    } catch {
      throw new Error('passwordCmd 执行失败或没有输出')
    }
  }
  throw new Error('未配置 password / passwordEnv / passwordCmd')
}

/** 供测试代码使用：按 alias 取账号（含密码），未传 alias 时使用默认账号。不要打印返回值。 */
function getAccount(alias) {
  const catalog = loadCatalog()
  if (!Array.isArray(catalog.accounts) || !catalog.accounts.length) {
    throw new Error('账号目录中没有账号，请先执行 add')
  }
  const key = alias || catalog.defaultAccount
  const account = key ? catalog.accounts.find(item => item.alias === key) : catalog.accounts[0]
  if (!account) {
    throw new Error(`未知账号别名：${key}。可用：${catalog.accounts.map(item => item.alias).join(', ')}`)
  }
  if (!account.username) throw new Error(`账号 ${account.alias} 缺少 username`)
  try {
    return {
      alias: account.alias,
      role: account.role,
      tenant: account.tenant,
      appId: account.appId,
      description: account.description,
      username: account.username,
      password: resolvePassword(account),
      baseUrl: process.env.E2E_BASE_URL || account.baseUrl || catalog.baseUrl || DEFAULT_BASE_URL
    }
  } catch (error) {
    throw new Error(`账号 ${account.alias}：${error.message}`)
  }
}

/** 供 agent / CLI 使用：只返回非密元数据。 */
function listAccounts() {
  const catalog = loadCatalog()
  return {
    file: accountsFile(),
    baseUrl: catalog.baseUrl || '',
    defaultAccount: catalog.defaultAccount || '',
    accounts: (catalog.accounts || []).map(account => ({
      alias: account.alias,
      role: account.role || '',
      tenant: account.tenant || '',
      appId: account.appId || '',
      description: account.description || '',
      selected: account.alias === catalog.defaultAccount
    }))
  }
}

function checkAccounts() {
  const catalog = loadCatalog()
  const issues = []
  if (catalog.defaultAccount && !(catalog.accounts || []).some(item => item.alias === catalog.defaultAccount)) {
    issues.push(`defaultAccount 指向不存在的账号：${catalog.defaultAccount}`)
  }
  for (const account of catalog.accounts || []) {
    if (!account.username) issues.push(`${account.alias}: 缺少 username`)
    try {
      resolvePassword(account)
    } catch (error) {
      issues.push(`${account.alias}: ${error.message}`)
    }
  }
  return { file: accountsFile(), total: (catalog.accounts || []).length, issues }
}

function interactiveCatalog() {
  if (!fs.existsSync(accountsFile())) {
    return { baseUrl: process.env.E2E_BASE_URL || DEFAULT_BASE_URL, accounts: [], defaultAccount: '' }
  }
  return loadCatalog()
}

function createPrompt() {
  if (!process.stdin.isTTY || !process.stdout.isTTY) {
    throw new Error('需要交互终端。请在本机终端运行 npm run e2e:account:add；CI 请预配置账号与 Secret')
  }
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout })
  const lines = []
  let pending
  let closed = false
  rl.on('line', line => {
    if (pending) {
      const resolve = pending
      pending = null
      resolve(line)
    } else {
      lines.push(line)
    }
  })
  rl.on('close', () => {
    closed = true
    if (pending) {
      pending(null)
      pending = null
    }
  })
  return {
    async ask(question) {
      process.stdout.write(question)
      const value = lines.length ? lines.shift() : closed ? null : await new Promise(resolve => (pending = resolve))
      if (value === null) throw new Error('用户取消账号配置')
      return value.trim()
    },
    close() {
      rl.close()
    }
  }
}

function askSecret(question) {
  // 密码禁止降级为会回显的 stdin/readline 输入。
  if (!process.stdin.isTTY || !process.stdout.isTTY) throw new Error('密码输入需要安全交互终端')
  return new Promise((resolve, reject) => {
    const stdin = process.stdin
    const wasRaw = stdin.isRaw
    let value = ''
    stdin.setEncoding('utf8')
    stdin.setRawMode(true)
    const cleanup = () => {
      stdin.removeListener('data', onData)
      stdin.removeListener('end', onEnd)
      stdin.setRawMode(!!wasRaw)
      stdin.pause()
      process.stdout.write('\n')
    }
    const onEnd = () => {
      cleanup()
      reject(new Error('用户取消账号配置'))
    }
    const onData = chunk => {
      for (const key of chunk) {
        if (key === '\u0003' || key === '\u0004') {
          onEnd()
          return
        }
        if (key === '\r' || key === '\n') {
          cleanup()
          resolve(value)
          return
        }
        if (key === '\u007f' || key === '\b') value = Array.from(value).slice(0, -1).join('')
        else if (key >= ' ') value += key
      }
    }
    stdin.on('data', onData)
    stdin.on('end', onEnd)
    stdin.resume()
    process.stdout.write(question)
  })
}

async function promptCreateAccount(catalog) {
  const prompt = createPrompt()
  let account
  try {
    process.stdout.write('\n请提供已授权的开发测试账号（不会创建平台用户）。密码仅保存到本机 600 权限文件，非加密存储；不进入仓库或报告。\n')
    const username = await prompt.ask('登录用户名: ')
    if (!username) throw new Error('登录用户名不能为空')
    const role = await prompt.ask('角色（可选）: ')
    const existing = (catalog.accounts || []).find(item => item.username === username)
    let alias = existing ? existing.alias : username
    for (let suffix = 2; !existing && (catalog.accounts || []).some(item => item.alias === alias); suffix++) {
      alias = `${username}-${suffix}`
    }
    account = { ...existing, alias, username, role }
    delete account.passwordEnv
    delete account.passwordCmd
  } finally {
    prompt.close()
  }
  await new Promise(resolve => setImmediate(resolve))
  const password = await askSecret('登录密码（输入不可见）: ')
  if (!password) throw new Error('登录密码不能为空')
  account.password = password
  catalog.accounts = (catalog.accounts || []).filter(item => item.alias !== account.alias).concat(account)
  catalog.defaultAccount = account.alias
  saveCatalog(catalog)
  return { alias: account.alias, file: accountsFile(), saved: true }
}

async function cmdEnsureInteractive({ select = false } = {}) {
  const catalog = interactiveCatalog()
  const requested = process.env.E2E_ACCOUNT
  if (!select) {
    try {
      const account = getAccount(requested || undefined)
      return { alias: account.alias, existing: true }
    } catch {
      // 仅在用户交互后配置或选择，不查找其他身份。
    }
  }
  if (!(catalog.accounts || []).length) return promptCreateAccount(catalog)
  const prompt = createPrompt()
  let selected
  try {
    process.stdout.write('\n请选择已获授权的测试账号（这里只检查本地配置，不代表登录或权限已验证）：\n')
    for (const account of catalog.accounts || []) process.stdout.write(`- ${account.alias} (${account.role || '未标角色'})\n`)
    const answer = await prompt.ask('输入账号别名，或输入 + 添加账号: ')
    if (answer !== '+') {
      if (!answer) throw new Error('请选择账号或输入 + 添加')
      selected = getAccount(answer)
    }
  } finally {
    prompt.close()
  }
  if (!selected) return promptCreateAccount(catalog)
  catalog.defaultAccount = selected.alias
  saveCatalog(catalog)
  return { alias: selected.alias, existing: true }
}

async function cmdAddInteractive() {
  return promptCreateAccount(interactiveCatalog())
}

function parseArgs(argv) {
  const args = { _: [] }
  for (let index = 0; index < argv.length; index++) {
    const item = argv[index]
    if (item.startsWith('--')) {
      const key = item.slice(2)
      const next = argv[index + 1]
      if (next !== undefined && !next.startsWith('--')) {
        args[key] = next
        index++
      } else {
        args[key] = true
      }
    } else {
      args._.push(item)
    }
  }
  return args
}

function readPasswordSource(args) {
  if (args['password-stdin']) {
    const value = fs.readFileSync(0, 'utf8').trim()
    if (!value) throw new Error('stdin 没有读取到密码')
    return { password: value }
  }
  if (args['password-env']) return { passwordEnv: String(args['password-env']) }
  if (args['password-cmd']) return { passwordCmd: String(args['password-cmd']) }
  return null
}

function applyCommonFields(target, args) {
  for (const [arg, field] of [
    ['username', 'username'],
    ['role', 'role'],
    ['tenant', 'tenant'],
    ['app-id', 'appId'],
    ['description', 'description']
  ]) {
    if (args[arg] !== undefined) target[field] = args[arg] === true ? '' : String(args[arg])
  }
}

function cmdInit(args) {
  const file = accountsFile()
  if (fs.existsSync(file) && !args.force) {
    throw new Error(`账号文件已存在：${file}（如需覆盖请加 --force）`)
  }
  saveCatalog({ baseUrl: process.env.E2E_BASE_URL || DEFAULT_BASE_URL, accounts: [], defaultAccount: '' })
  return { file, created: true }
}

function cmdAdd(args) {
  const alias = args.alias
  const username = args.username
  if (!alias || alias === true) throw new Error('add 需要 --alias')
  if (!username || username === true) throw new Error('add 需要 --username')
  const catalog = loadCatalog()
  catalog.accounts = catalog.accounts || []
  if (catalog.accounts.some(account => account.alias === alias)) {
    throw new Error(`账号别名已存在：${alias}`)
  }
  const passwordSource = readPasswordSource(args)
  if (!passwordSource) {
    throw new Error('add 需要密码来源：--password-stdin | --password-env <ENV> | --password-cmd <CMD>')
  }
  const account = { alias, username, ...passwordSource }
  applyCommonFields(account, args)
  catalog.accounts.push(account)
  if (!catalog.defaultAccount) catalog.defaultAccount = alias
  saveCatalog(catalog)
  return { file: accountsFile(), added: alias }
}

function cmdUpdate(args) {
  const alias = args.alias
  if (!alias || alias === true) throw new Error('update 需要 --alias')
  const catalog = loadCatalog()
  const account = (catalog.accounts || []).find(item => item.alias === alias)
  if (!account) throw new Error(`未找到账号：${alias}`)
  applyCommonFields(account, args)
  if (args['clear-password']) {
    delete account.password
    delete account.passwordEnv
    delete account.passwordCmd
  }
  const passwordSource = readPasswordSource(args)
  if (passwordSource) {
    delete account.password
    delete account.passwordEnv
    delete account.passwordCmd
    Object.assign(account, passwordSource)
  }
  saveCatalog(catalog)
  return { file: accountsFile(), updated: alias }
}

function cmdRemove(args) {
  const alias = args.alias
  if (!alias || alias === true) throw new Error('remove 需要 --alias')
  const catalog = loadCatalog()
  const before = (catalog.accounts || []).length
  catalog.accounts = (catalog.accounts || []).filter(item => item.alias !== alias)
  if (catalog.accounts.length === before) throw new Error(`未找到账号：${alias}`)
  if (catalog.defaultAccount === alias) catalog.defaultAccount = catalog.accounts[0] ? catalog.accounts[0].alias : ''
  saveCatalog(catalog)
  return { file: accountsFile(), removed: alias }
}

function cmdUse(args) {
  const alias = args.alias
  if (!alias || alias === true) throw new Error('use 需要 --alias')
  const catalog = loadCatalog()
  if (!(catalog.accounts || []).some(item => item.alias === alias)) throw new Error(`未找到账号：${alias}`)
  catalog.defaultAccount = alias
  saveCatalog(catalog)
  return { file: accountsFile(), defaultAccount: alias }
}

function usage() {
  return [
    '用法：node e2e/account-store.cjs <command> [options]',
    '',
    '  init [--force]                     创建账号目录文件',
    '  list                              列出账号（不含密码）',
    '  check                             检查账号与密码来源',
    '  add --alias <a> --username <u>     新增账号',
    '      [--role r] [--tenant t] [--app-id id] [--description d]',
    '      [--password-stdin | --password-env ENV | --password-cmd CMD]',
    '  update --alias <a> [字段...]        修改账号；密码来源同上，或用 --clear-password',
    '  remove --alias <a>                 删除账号',
    '  use --alias <a>                    设为默认账号',
    '  ensure                            无可用账号时交互式配置并保存账号',
    '  add-interactive                   交互式新增一个账号',
    '  select                            交互式选择账号或新增账号'
  ].join('\n')
}

async function main() {
  const [cmd, ...rest] = process.argv.slice(2)
  const args = parseArgs(rest)
  let result
  switch (cmd) {
    case 'init':
      result = cmdInit(args)
      break
    case 'list':
      result = listAccounts()
      break
    case 'check':
      result = checkAccounts()
      if (result.issues.length) process.exitCode = 1
      break
    case 'add':
      result = cmdAdd(args)
      break
    case 'update':
      result = cmdUpdate(args)
      break
    case 'remove':
      result = cmdRemove(args)
      break
    case 'use':
      result = cmdUse(args)
      break
    case 'ensure':
      result = await cmdEnsureInteractive()
      break
    case 'select':
      result = await cmdEnsureInteractive({ select: true })
      break
    case 'add-interactive':
      result = await cmdAddInteractive()
      break
    default:
      process.stdout.write(usage() + '\n')
      process.exitCode = cmd ? 2 : 0
      return
  }
  process.stdout.write(JSON.stringify(result, null, 2) + '\n')
}

if (require.main === module) {
  main().catch(error => {
    console.error(`[e2e-accounts] ${error.message}`)
    process.exitCode = 1
  })
}

module.exports = {
  accountsFile,
  loadCatalog,
  listAccounts,
  checkAccounts,
  getAccount,
  cmdEnsureInteractive,
  cmdAddInteractive,
  main
}
