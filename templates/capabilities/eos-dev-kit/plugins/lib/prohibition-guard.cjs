'use strict';
const path = require('node:path');
const fs = require('node:fs');

const RULES = {
  skill: { id: 'no-unrelated-skill-changes', reason: '普通业务任务不能修改 .opencode/skills；明确的 Skill 维护须由操作者配置 skillMaintenance。' },
  internal: { id: 'no-platform-source-probing', reason: '不执行访问 Vue 内部组件实例的脚本；请使用公开契约与可见 DOM。' },
  recovery: { id: 'no-business-source-recovery', reason: '不执行明确的反编译或源码恢复操作；正常构建、启动不受限制。' },
  credentials: { id: 'no-credential-probing', reason: '不直接读取或转储凭据文件；测试账号请使用已有账号配置/登录入口，缺少账号时请用户配置，不寻找其他身份。' },
  scan: { id: 'no-port-scanning', reason: '不执行端口扫描；可使用已知地址的单端口健康检查。' },
};

function skillPath(root, cwd, target) {
  if (typeof target !== 'string' || !target) return false;
  const resolved = path.resolve(cwd || root, target);
  const skills = path.join(root, '.opencode/skills');
  const inside = p => p === skills || p.startsWith(skills + path.sep);
  if (inside(resolved)) return true;
  // 已存在的别名路径也按其真实路径检查，不遍历目录。
  try { return inside(fs.realpathSync(resolved)); } catch { return false; }
}

function internalScript(code) {
  // 只匹配内部实例访问，不把 props/setupState 等普通业务词作为禁词。
  return /(?:\.|\[\s*['"])(?:__vueParentComponent|__vue__)\b/.test(code);
}

// 只检查 sed 的选项区，不能把文件路径中的 -integration 当成 -i。
// 这是直接命令的窄识别，不尝试解释任意 Shell 包装或动态展开。
function sedInPlace(segment) {
  const words = (segment.match(/"(?:\\.|[^"\\])*"|'[^']*'|[^\s]+/g) || [])
    .map(word => /^['"]/.test(word) ? word.slice(1, -1) : word);
  if (!words.length || path.basename(words[0]) !== 'sed') return false;
  for (let i = 1; i < words.length; i++) {
    const word = words[i];
    if (word === '--') return false;
    if (word === '--in-place' || word.startsWith('--in-place=')) return true;
    // -e/-f 的参数是表达式/脚本文件，不把其中的 i 当作选项。
    if (['--expression', '--file'].includes(word)) { i++; continue; }
    if (word.startsWith('--') || !word.startsWith('-')) continue;
    // 支持 -ni 等组合；e/f 消耗剩余内容或下一个参数，i 消耗备份后缀。
    for (let j = 1; j < word.length; j++) {
      if (word[j] === 'i') return true;
      if (word[j] === 'e' || word[j] === 'f') {
        if (j === word.length - 1) i++;
        break;
      }
    }
  }
  return false;
}

// Only known credential sources, never generic words such as password/token or all .env files.
function credentialSource(target) {
  if (typeof target !== 'string') return false;
  if (/^\$(?:E2E_ACCOUNTS_FILE|\{E2E_ACCOUNTS_FILE\})$/.test(target)) return true;
  const p = path.posix.normalize(target.replace(/\\/g, '/'));
  return /(?:^|\/)\.ssh\/(?:id_(?:rsa|dsa|ecdsa|ed25519)(?:_sk)?|identity)$/.test(p) ||
    /(?:^|\/)\.aws\/credentials$/.test(p) ||
    /(?:^|\/)\.config\/gcloud\/application_default_credentials\.json$/.test(p) ||
    /(?:^|\/)\.config\/eos-e2e\/accounts\.json$/.test(p) ||
    /^\/(?:private\/)?etc\/(?:shadow|gshadow)$/.test(p);
}
function credentialCommand(segment) {
  const words = (segment.match(/"(?:\\.|[^"\\])*"|'[^']*'|[^\s]+/g) || [])
    .map(word => /^["']/.test(word) ? word.slice(1, -1) : word);
  const executable = path.basename(words[0] || '');
  const patternReader = ['rg', 'grep', 'sed', 'awk'].includes(executable);
  if (patternReader || ['cat', 'head', 'tail', 'less', 'more', 'strings', 'base64', 'cp', 'scp'].includes(executable)) {
    let patternSeen = !patternReader;
    for (let i = 1; i < words.length; i++) {
      const word = words[i];
      // Search expressions are not read targets: rg '/etc/shadow' README.md must remain legal.
      if (['-e', '--regexp', '--expression'].includes(word)) { patternSeen = true; i++; continue; }
      if (/^(?:--regexp=|--expression=|-e.)/.test(word)) { patternSeen = true; continue; }
      if (['-f', '--file'].includes(word) && patternReader) {
        patternSeen = true;
        if (credentialSource(words[++i])) return true;
        continue;
      }
      if (['-g', '--glob', '--include', '--exclude', '-A', '-B', '-C', '-m', '--max-count'].includes(word)) { i++; continue; }
      if (executable === 'awk' && ['-F', '-v'].includes(word)) { i++; continue; }
      if (word.startsWith('-')) continue;
      if (!patternSeen) { patternSeen = true; continue; }
      if (credentialSource(word)) return true;
    }
    return false;
  }
  // Only literal file-read calls in common interpreters; do not inspect rg patterns or document bodies.
  if (!/^(?:node|nodejs|python(?:3(?:\.\d+)?)?)$/.test(executable)) return false;
  return [...segment.matchAll(/\b(?:readFileSync|readFile|read_text|read_bytes|open)\s*\(\s*['"]([^'"]+)['"]/g)]
    .some(match => credentialSource(match[1]));
}

function commandRule(command, { root, cwd = root, skillMaintenance = false }) {
  if (typeof command !== 'string') return null;
  // 轻量规则，不是 shell 解析器；只覆盖可直接识别的操作。
  const segments = command.split(/\n|&&|\|\||[;|]/);
  for (const segment of segments) {
    // Discard only a literal stderr sink, not arbitrary output redirects or fd duplication.
    const s = segment.trim().replace(/(?:^|\s)2>\/dev\/null(?=\s|$)/g, ' ').trim();
    if (credentialCommand(s)) return RULES.credentials;
    const readOnly = /^(?:cat|head|tail|less|rg|grep|find|ls|echo|printf)\b/.test(s) && !/(?:^|[^<])>{1,2}/.test(s);
    if (!skillMaintenance && /\.opencode[\\/]skills(?:[\\/\s'"*]|$)/.test(s)) {
      const write = /(?:^|\s)(?:rm|mv|cp|install|mkdir|touch|tee|truncate|chmod|chown)\b/.test(s) ||
        sedInPlace(s) || /(?:^|[^<])>{1,2}/.test(s) ||
        /\b(?:writeFile(?:Sync)?|appendFile(?:Sync)?|unlink(?:Sync)?|rmtree|write_text|write_bytes)\s*\(/.test(s);
      if (write) return RULES.skill;
    }
    if (!readOnly && internalScript(s)) return RULES.internal;
    if (/^(?:echo|printf)\b/.test(s) && readOnly) continue;
    // 不禁止 javap/jar/unzip 一切用法：仅明确反编译器、字节码反汇编、源码恢复目标。
    if (/(?:^|\s|\/)(?:jad|fernflower|procyon|jd-cli)(?:\s|$)/i.test(s) ||
        /\bjava\s+[^\n]*-jar\s+[^\s]*(?:cfr|fernflower|procyon)[^\s]*\.jar\b/i.test(s) ||
        /\bjavap\s+[^\n]*-(?:[A-Za-z]*c|[A-Za-z]*private)\b/.test(s)) return RULES.recovery;
    const recoveryTarget = /(?:recover-[\w-]*|cache-dump|babel-loader|\.cache[\\/](?:babel|webpack))/.test(s);
    if (recoveryTarget && /(?:^|\s)(?:rg|grep|find|cat|unzip|tar|strings)\b/.test(s)) return RULES.recovery;
    if (/(?:^|\s|\/)(?:nmap|masscan|rustscan|zmap)(?:\s|$)/.test(s) ||
        /\bnc\s+[^\n]*-[A-Za-z]*z[A-Za-z]*\s+\S+\s+\d+-\d+\b/.test(s)) return RULES.scan;
  }
  return null;
}

function inspectTool(tool, input, options) {
  if (!input || typeof input !== 'object') return null;
  const name = String(tool || '');
  const cwd = input.workdir || input.cwd || options.root;
  if (/(?:^|[._-])(?:edit|write|apply_patch|patch|delete|move)(?:$|[._-])/.test(name)) {
    const targets = [input.filePath, input.file_path, input.path, input.newPath, input.destination];
    if (!options.skillMaintenance && targets.some(p => skillPath(options.root, cwd, p))) return RULES.skill;
    const patch = input.patchText || input.patch || '';
    if (!options.skillMaintenance && typeof patch === 'string') {
      for (const match of patch.matchAll(/^\*\*\* (?:Add File|Update File|Delete File|Move to): (.+)$/gm)) {
        if (skillPath(options.root, cwd, match[1].trim())) return RULES.skill;
      }
    }
    // 不扫描普通文件正文，以免文档、测试用例包含禁词时被误拦。
    return null;
  }
  if (/(?:^|[._-])(?:read|read_file|read_text_file|read_multiple_files)(?:$|[._-])/.test(name)) {
    const targets = [input.filePath, input.file_path, input.path, ...(Array.isArray(input.paths) ? input.paths : [])];
    if (targets.some(credentialSource)) return RULES.credentials;
  }
  const command = input.command || input.cmd;
  if (typeof command === 'string') return commandRule(command, { ...options, cwd });
  // 浏览器/MCP 只检查显式可执行字段，不检查描述、URL、搜索词。
  if (/(?:browser|playwright|puppeteer|evaluate|execute|javascript)/i.test(name)) {
    for (const key of ['code', 'script', 'function', 'expression']) {
      if (typeof input[key] === 'string' && internalScript(input[key])) return RULES.internal;
    }
  }
  return null;
}

module.exports = { RULES, credentialSource, skillPath, internalScript, commandRule, inspectTool };
