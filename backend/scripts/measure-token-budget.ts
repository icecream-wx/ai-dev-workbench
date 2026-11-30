/**
 * C4：token 实测（只读；不启动 opencode、不调用模型）
 *
 * 用真实插件 `templates/capabilities/eos-dev-kit/plugins/skill-compaction-policy.js`
 * （stub ctx 捕获并在临时应用目录执行 `context` / `compaction` hook），测量：
 * 1) 每次请求注入的 P0 文本（`context` hook）；
 * 2) 压缩摘要（`compaction` hook，信息性，无预算）；
 * 3) 能力目录文本（复用后端真实构造函数 `catalog-text.ts`）。
 *
 * 估算口径：CJK 约 1 token/字，ASCII 约 1 token/4 字（**估算，不是 tokenizer 实测**）。
 * 在临时目录搭建最小应用结构；不写仓库/真实应用（`--out` 除外）。
 *
 * 运行：npx tsx backend/scripts/measure-token-budget.ts [--out <json 文件>] [--json]
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { createRequire } from 'node:module'

const backendDir = __dirname ? path.resolve(__dirname, '..') : process.cwd()
const repoRoot = path.resolve(backendDir, '..')
const templateRoot = path.join(repoRoot, 'templates')
const runtimeRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'adw-token-budget-'))
const appRoot = path.join(runtimeRoot, 'app')

// 必须在导入后端模块（config/registry）之前把数据目录指向临时目录，避免读写真实 data/
process.env.RG_DATA_DIR = path.join(runtimeRoot, 'data')
process.env.RG_PROJECTS_DIR = path.join(runtimeRoot, 'projects')
process.env.OPENCODE_AUTO_START = 'false'
process.env.NODE_TEST_CONTEXT = '1'

function write(file: string, content: string): void {
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(file, content, 'utf8')
}

function copy(source: string, target: string): void {
  fs.mkdirSync(path.dirname(target), { recursive: true })
  fs.copyFileSync(source, target)
}

function prepareApp(): void {
  const agents = path.join(templateRoot, 'bases', 'eos-app', 'AGENTS.base.md')
  copy(agents, path.join(appRoot, 'AGENTS.md'))
  const skill = path.join(templateRoot, 'capabilities', 'eos-dev-kit', 'skills', 'eos-development-efficiency', 'SKILL.md')
  copy(skill, path.join(appRoot, '.opencode', 'skills', 'eos-development-efficiency', 'SKILL.md'))
  for (const name of ['skill-priority.json', 'skill-compaction-policy.json']) {
    copy(
      path.join(templateRoot, 'capabilities', 'eos-dev-kit', 'plugins', 'config', name),
      path.join(appRoot, '.opencode', 'plugins', 'config', name)
    )
  }
}

interface MeasureArgs {
  out: string
  json: boolean
}

function parseArgs(argv: string[]): MeasureArgs {
  const args: MeasureArgs = { out: '', json: false }
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index]
    if (arg === '--out') {
      const value = argv[index + 1]
      if (!value || value.startsWith('--')) throw new Error('--out 缺少文件参数')
      args.out = value
      index += 1
    } else if (arg.startsWith('--out=')) {
      args.out = arg.slice('--out='.length)
    } else if (arg === '--json') {
      args.json = true
    } else if (arg === '-h' || arg === '--help') {
      console.log('用法：npx tsx backend/scripts/measure-token-budget.ts [--out <json 文件>] [--json]')
      process.exit(0)
    } else {
      throw new Error(`未知参数：${arg}`)
    }
  }
  return args
}

async function main(): Promise<void> {
  const args = parseArgs(process.argv.slice(2))
  prepareApp()

  const tokenBudget = await import('../src/dev/token-budget')
  const catalogText = await import('../src/capabilities/catalog-text')
  const registry = await import('../src/capabilities/registry')

  // 1/2：真实插件（stub ctx 捕获 hook 并执行）
  const require = createRequire(__filename)
  const pluginFile = path.join(templateRoot, 'capabilities', 'eos-dev-kit', 'plugins', 'skill-compaction-policy.js')
  const plugin = require(pluginFile) as {
    id: string
    setup: (ctx: {
      location: { directory: string }
      session: { hook: (name: string, handler: (event: Record<string, unknown>) => Promise<void>) => Promise<void> }
    }) => Promise<void>
  }
  const hooks = new Map<string, (event: Record<string, unknown>) => Promise<void>>()
  await plugin.setup({
    location: { directory: appRoot },
    session: {
      hook: async (name, handler) => {
        hooks.set(name, handler)
      }
    }
  })
  if (!hooks.has('context') || !hooks.has('compaction')) throw new Error('插件未注册 context/compaction hook')

  const contextEvent: { system: Array<{ type: string; text: string }> } = { system: [] }
  await (hooks.get('context') as (event: Record<string, unknown>) => Promise<void>)(contextEvent)
  const contextInjected = contextEvent.system.map(part => part.text).join('\n\n')

  const compactionEvent: { sessionID: string; system: Array<{ type: string; text: string }> } = {
    sessionID: 'c4-token-measure',
    system: []
  }
  await (hooks.get('compaction') as (event: Record<string, unknown>) => Promise<void>)(compactionEvent)
  const compactionSummary = compactionEvent.system.map(part => part.text).join('\n\n')

  // 3：能力目录（真实文本构造函数）
  const pack = registry.getCapabilityPack('eos-dev-kit')
  const catalog = catalogText.truncateCapabilityCatalog(
    catalogText.capabilityCatalogText(
      pack
        ? [{ id: 'eos-dev-kit', name: pack.manifest.name, version: pack.manifest.version }]
        : [{ id: 'eos-dev-kit' }],
      'eos-app'
    )
  )

  const p0 = tokenBudget.p0PerRequestBudget(contextInjected)
  const catalogBudget = tokenBudget.capabilityCatalogBudget(catalog)
  const compactionMeasure = tokenBudget.measureText(compactionSummary)

  const result = {
    generatedAt: new Date().toISOString(),
    mode: 'static-hook-measure',
    note: '估算口径：CJK≈1 token/字，ASCII≈1 token/4 字；不是 tokenizer 实测。未调用模型/opencode。',
    plugin: plugin.id,
    budget: tokenBudget.TOKEN_BUDGET,
    p0PerRequest: {
      hook: 'session.context',
      ...p0,
      sample: contextInjected.slice(0, 120)
    },
    compactionSummary: {
      hook: 'session.compaction',
      ...compactionMeasure
    },
    capabilityCatalog: {
      chars: catalogBudget.chars,
      bytes: catalogBudget.bytes,
      estimatedTokens: catalogBudget.estimatedTokens,
      limit: catalogBudget.limit,
      withinBudget: catalogBudget.withinBudget,
      text: catalog
    }
  }

  const human = [
    '[measure-token-budget] C4 token 实测（静态；未调用模型）',
    `估算口径：CJK≈1 token/字，ASCII≈1 token/4 字（估算，非 tokenizer 实测）`,
    '',
    `P0 每请求注入（${result.p0PerRequest.hook}）：${p0.chars} 字符 / ${p0.bytes} 字节 / 约 ${p0.estimatedTokens} token；预算 ${p0.limit} 字符 → ${p0.withinBudget ? '在预算内' : '超出预算'}`,
    `压缩摘要（${result.compactionSummary.hook}，信息性）：${compactionMeasure.chars} 字符 / ${compactionMeasure.bytes} 字节 / 约 ${compactionMeasure.estimatedTokens} token`,
    `能力目录：${catalogBudget.chars} 字符 / ${catalogBudget.bytes} 字节 / 约 ${catalogBudget.estimatedTokens} token；预算 ${catalogBudget.limit} 字符 → ${catalogBudget.withinBudget ? '在预算内' : '超出预算'}`,
    '',
    '--- JSON ---'
  ].join('\n')

  if (args.json) console.log(JSON.stringify(result, null, 2))
  else console.log(`${human}\n${JSON.stringify(result, null, 2)}`)

  if (args.out) {
    const outFile = path.resolve(args.out)
    fs.mkdirSync(path.dirname(outFile), { recursive: true })
    fs.writeFileSync(outFile, `${JSON.stringify(result, null, 2)}\n`, 'utf8')
    console.log(`[measure-token-budget] 已写入 ${outFile}`)
  }
  console.log(`[measure-token-budget] 临时应用目录：${appRoot}（可删除）`)
}

main().catch(error => {
  console.error(`[measure-token-budget] 失败：${error instanceof Error ? error.message : String(error)}`)
  process.exit(1)
})
