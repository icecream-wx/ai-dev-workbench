/**
 * 能力包（C1b）校验 CLI
 *
 * 用法：
 *   npm run validate:capabilities --prefix backend -- --pack <dir>
 *   npm run validate:capabilities --prefix backend            # 扫描内置/本机根（可不存在）
 *
 * 有 error 退出 1，否则 0；warning 不阻断。只读，不执行包内任何命令。
 */
import fs from 'node:fs'
import path from 'node:path'
import { defaultCapabilityRoots, isDirectory } from '../src/capabilities/paths'
import { listPackDirs, readCapabilityManifest } from '../src/capabilities/manifest'
import { CapabilityError } from '../src/capabilities/types'

interface ValidationSummary {
  checked: number
  errors: number
  warnings: number
}

function printResult(label: string, dir: string, summary: ValidationSummary): void {
  const result = readCapabilityManifest(dir)
  summary.checked += 1
  if (!result.ok) summary.errors += result.errors.length
  summary.warnings += result.warnings.length
  const status = result.ok ? 'OK' : 'ERROR'
  console.log(`[validate:capabilities] ${status} ${label}：${dir}`)
  for (const warning of result.warnings) console.log(`  warning: ${warning}`)
  for (const error of result.errors) console.log(`  error: ${error}`)
}

function main(): void {
  const args = process.argv.slice(2)
  let packDir: string | undefined
  for (let index = 0; index < args.length; index += 1) {
    if (args[index] === '--pack') {
      packDir = args[index + 1]
      index += 1
    } else if (args[index]?.startsWith('--pack=')) {
      packDir = args[index].slice('--pack='.length)
    }
  }

  const summary: ValidationSummary = { checked: 0, errors: 0, warnings: 0 }
  if (packDir) {
    const resolved = path.resolve(packDir)
    if (!isDirectory(resolved)) {
      console.error(`[validate:capabilities] 目录不存在：${resolved}`)
      process.exit(1)
    }
    printResult(path.basename(resolved), resolved, summary)
  } else {
    const roots = defaultCapabilityRoots()
    for (const [label, root] of [
      ['内置能力', roots.builtinCapabilities],
      ['本机能力', roots.localCapabilities],
      ['内置基座', roots.builtinBases],
      ['本机基座', roots.localBases]
    ] as const) {
      if (!isDirectory(root)) {
        console.log(`[validate:capabilities] 跳过（不存在）：${label} ${root}`)
        continue
      }
      for (const dir of listPackDirs(root)) {
        if (!fs.existsSync(path.join(dir, 'pack.json'))) continue
        printResult(`${label}/${path.basename(dir)}`, dir, summary)
      }
    }
  }

  console.log(
    `[validate:capabilities] 完成：检查 ${summary.checked} 个包，error ${summary.errors}，warning ${summary.warnings}`
  )
  if (summary.errors > 0) process.exit(1)
}

try {
  main()
} catch (error) {
  if (error instanceof CapabilityError) {
    console.error(`[validate:capabilities] ${error.message}`)
  } else {
    console.error(`[validate:capabilities] ${error instanceof Error ? error.stack ?? error.message : String(error)}`)
  }
  process.exit(1)
}
