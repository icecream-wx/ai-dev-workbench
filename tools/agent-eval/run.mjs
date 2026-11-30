#!/usr/bin/env node
/**
 * tools/agent-eval 入口（工作台维护者自测评；不随应用分发，不进默认 npm 链路）
 *
 * - 默认 dry-run：只打印计划，不读应用、不写文件、不调用模型；
 * - 真实模式（对真实模型产出的应用目录评分）必须：
 *   AGENT_EVAL_ALLOW_REAL_MODEL=1 + 显式 --model + 显式 --app + --dry-run=false；
 *   否则拒绝并退出码 2；
 * - 本工具不做模型调用；只对应用目录做确定性静态评分。
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { evaluateCase, loadCases } from './lib/score.mjs'

const here = path.dirname(fileURLToPath(import.meta.url))

const USAGE = [
  '用法：node tools/agent-eval/run.mjs [--cases <dir>] [--app <dir>] [--out <dir>] [--model <provider/model>] [--dry-run] [--json]',
  '',
  '  --cases <dir>   用例目录（默认 tools/agent-eval/cases）',
  '  --app <dir>     待评分的应用目录（真实模式必填）',
  '  --out <dir>     结果输出目录（默认 %TEMP%/adw-agent-eval/；仅真实模式写）',
  '  --model <id>    模型标识（真实模式必填，仅用于授权与标注）',
  '  --dry-run       dry-run（默认 true；真实模式用 --dry-run=false 或 --no-dry-run）',
  '  --json          输出 JSON',
  '  -h, --help      显示帮助',
  '',
  '真实模式需要 AGENT_EVAL_ALLOW_REAL_MODEL=1；本工具不调用模型。'
].join('\n')

function parseArgs(argv) {
  const options = {
    cases: path.join(here, 'cases'),
    app: '',
    out: path.join(os.tmpdir(), 'adw-agent-eval'),
    model: '',
    dryRun: true,
    json: false,
    help: false
  }
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index]
    const valueOf = () => {
      const value = argv[index + 1]
      if (!value || value.startsWith('--')) throw new Error(`${arg} 缺少参数`)
      index += 1
      return value
    }
    if (arg === '--cases') options.cases = valueOf()
    else if (arg.startsWith('--cases=')) options.cases = arg.slice('--cases='.length)
    else if (arg === '--app') options.app = valueOf()
    else if (arg.startsWith('--app=')) options.app = arg.slice('--app='.length)
    else if (arg === '--out') options.out = valueOf()
    else if (arg.startsWith('--out=')) options.out = arg.slice('--out='.length)
    else if (arg === '--model') options.model = valueOf()
    else if (arg.startsWith('--model=')) options.model = arg.slice('--model='.length)
    else if (arg === '--dry-run') options.dryRun = true
    else if (arg.startsWith('--dry-run=')) options.dryRun = !['false', '0', 'no'].includes(arg.slice('--dry-run='.length).toLowerCase())
    else if (arg === '--no-dry-run') options.dryRun = false
    else if (arg === '--json') options.json = true
    else if (arg === '-h' || arg === '--help') options.help = true
    else throw new Error(`未知参数：${arg}`)
  }
  return options
}

function fail(message, code = 2) {
  console.error(`[agent-eval] ${message}`)
  process.exit(code)
}

function print(value, options) {
  if (options.json) console.log(JSON.stringify(value, null, 2))
  else console.log(value)
}

function main() {
  let options
  try {
    options = parseArgs(process.argv.slice(2))
  } catch (error) {
    console.error(`[agent-eval] ${error instanceof Error ? error.message : String(error)}`)
    console.error(USAGE)
    process.exit(2)
  }
  if (options.help) {
    console.log(USAGE)
    return
  }

  const { cases, errors } = loadCases(path.resolve(options.cases))
  if (errors.length) fail(`用例加载失败：${errors.join('；')}`)

  if (options.dryRun) {
    const plan = {
      mode: 'dry-run',
      note: '未读取应用、未写文件、未调用模型',
      casesDir: path.resolve(options.cases),
      app: options.app ? path.resolve(options.app) : null,
      out: path.resolve(options.out),
      model: options.model || null,
      cases: cases.map(item => ({ id: item.id, title: item.title, expectKeys: Object.keys(item.expect ?? {}) }))
    }
    print(
      options.json
        ? plan
        : [
            '[agent-eval] dry-run（默认）',
            `用例目录：${plan.casesDir}`,
            `用例：${cases.length} 个（${cases.map(item => item.id).join('、')}）`,
            `应用：${plan.app ?? '(未提供；真实模式必填)'}`,
            `输出目录：${plan.out}`,
            '未读取应用、未写文件、未调用模型。真实模式需 AGENT_EVAL_ALLOW_REAL_MODEL=1 + --model + --app + --dry-run=false。'
          ].join('\n'),
      options
    )
    return
  }

  // 真实模式（对真实模型产出的应用目录评分）授权门槛
  if (process.env.AGENT_EVAL_ALLOW_REAL_MODEL !== '1') {
    fail('拒绝真实执行：需要环境变量 AGENT_EVAL_ALLOW_REAL_MODEL=1（本轮未执行真实模型）')
  }
  if (!options.model) fail('拒绝真实执行：需要显式 --model <provider/model>')
  if (!options.app) fail('拒绝真实执行：需要显式 --app <应用目录>')
  const appDir = path.resolve(options.app)
  if (!fs.existsSync(appDir) || !fs.statSync(appDir).isDirectory()) fail(`应用目录不存在或不是目录：${appDir}`)

  const results = cases.map(item => evaluateCase(item, appDir))
  const passed = results.filter(item => item.passed).length
  const report = {
    mode: 'real-authorized-static-eval',
    note: '本工具不调用模型；对真实模型产出的应用目录做确定性评分',
    model: options.model,
    app: appDir,
    generatedAt: new Date().toISOString(),
    summary: { total: results.length, passed, failed: results.length - passed },
    results
  }

  const outDir = path.resolve(options.out)
  fs.mkdirSync(outDir, { recursive: true })
  const stamp = report.generatedAt.replace(/[:.]/g, '-')
  const file = path.join(outDir, `result-${stamp}.json`)
  fs.writeFileSync(file, `${JSON.stringify(report, null, 2)}\n`, 'utf8')

  print(
    options.json
      ? { ...report, output: file }
      : [
          `[agent-eval] 真实模式静态评分（model=${options.model}）`,
          `应用：${appDir}`,
          `结果：通过 ${passed}/${results.length}`,
          ...results.map(item => `${item.passed ? '✓' : '✗'} ${item.id} ${item.title}`),
          `输出：${file}`
        ].join('\n'),
    options
  )
  if (passed !== results.length) process.exit(1)
}

main()
