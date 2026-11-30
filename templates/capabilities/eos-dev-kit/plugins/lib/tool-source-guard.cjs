'use strict';
const path = require('node:path');
const fs = require('node:fs');
const RULE = Object.freeze({
  id: 'no-platform-tool-source-reading',
  reason: '业务开发/自测不能读取或搜索平台工具 JS 源码及测试实现。请读 .opencode/docs/tool-usage.md；契约不足时报告工具名、缺项和失败证据。平台维护须由操作者配置 toolMaintenance。',
});
const VERSION = '1';
function canonical(p) {
  // Resolve existing ancestor too: catches directory aliases even for a missing child.
  try { return fs.realpathSync(p); } catch {
    const parent = path.dirname(p);
    return parent === p ? p : path.join(canonical(parent), path.basename(p));
  }
}
function platformArea(root, cwd, target, directory = false, includeAncestors = true) {
  if (typeof target !== 'string' || !target || target.startsWith('-')) return false;
  const area = canonical(path.join(root, '.opencode'));
  const p = canonical(path.resolve(cwd || root, target));
  const inside = p === area || p.startsWith(area + path.sep);
  if (inside && /(?:^|[/\\])(?:node_modules|\.git)(?:[/\\]|$)/.test(path.relative(area, p))) return false;
  if (!directory) return inside && (/\.(?:[cm]?js)$/i.test(p) ||
    (/[*?\[]/.test(p) && !/\.(?:md|mdx|json|ya?ml|txt)$/.test(p)));
  // Search scopes may contain the entire platform directory; never traverse it here.
  if (inside) return (() => { try { return fs.statSync(p).isDirectory(); } catch { return false; } })() || !path.extname(p) || /\.(?:[cm]?js)$/i.test(p) || /[*?\[]/.test(p);
  return includeAncestors && area.startsWith(p + path.sep);
}
function sourcePath(root, cwd, target) { return platformArea(root, cwd, target); }
function targets(input) {
  return [input.filePath, input.file_path, input.path, input.directory, input.target,
    ...(Array.isArray(input.paths) ? input.paths : []),
    ...(Array.isArray(input.files) ? input.files : [])].filter(p => typeof p === 'string');
}
function docsOnly(filters) {
  // Only positive, explicitly non-JS file filters narrow a content search safely.
  return filters.length > 0 && filters.every(f => typeof f === 'string' && !f.startsWith('!') && /\.(?:md|mdx|json|ya?ml|txt)$/.test(f));
}
function readCode(code, options) {
  if (typeof code !== 'string') return false;
  return [...code.matchAll(/\b(?:readFileSync|readFile|read_text|read_bytes|open|createReadStream)\s*\(\s*['"]([^'"]+)['"]/g)]
    .some(m => sourcePath(options.root, options.cwd, m[1]));
}
// Tokenize literal shell words; preserve quoted script/pattern as one argument.
// This is deliberately not an interpreter for substitutions, variables or external scripts.
function tokens(command) {
  const words = []; let word = '', quote = '', started = false;
  const flush = () => { if (started) words.push(word); word = ''; started = false; };
  for (let i = 0; i < command.length; i++) {
    const c = command[i];
    if (quote) {
      if (c === quote) quote = '';
      else if (c === '\\' && quote === '"' && /["\\$`]/.test(command[i + 1] || '')) word += command[++i];
      else word += c;
      continue;
    }
    if (c === '"' || c === "'") { quote = c; started = true; }
    else if (c === '\\' && i + 1 < command.length) { word += command[++i]; started = true; }
    else if (/[\n;|&()]/.test(c)) { flush(); words.push('\n'); }
    else if (/\s/.test(c)) flush();
    else { word += c; started = true; }
  }
  flush(); return words;
}
function contentTargets(exe, args) {
  const search = ['rg', 'grep', 'sed', 'awk'].includes(exe);
  let patternSeen = !search;
  const paths = [], filters = [];
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (['-e', '--regexp', '--expression'].includes(a)) { patternSeen = true; i++; continue; }
    if (/^(?:--regexp=|--expression=|-e.)/.test(a)) { patternSeen = true; continue; }
    if (['-g', '--glob', '--iglob', '--include'].includes(a)) { filters.push(args[++i]); continue; }
    if (/^(?:--glob|--iglob|--include)=/.test(a)) { filters.push(a.slice(a.indexOf('=') + 1)); continue; }
    if (/^-g./.test(a)) { filters.push(a.slice(2)); continue; }
    if (exe === 'rg' && /^(?:--type=|-t.)/.test(a)) {
      filters.push('*.' + (a.startsWith('--') ? a.slice(7) : a.slice(2))); continue;
    }
    if (['-f', '--file'].includes(a)) { paths.push(args[++i]); patternSeen = true; continue; }
    if (['-A', '-B', '-C', '-m', '-n', '--max-count', '--encoding', '--exclude', '--exclude-dir', '-t', '--type', '-T', '--type-not'].includes(a)) {
      // head/tail -n is a count; grep/rg -n is a flag.
      if (a !== '-n' || ['head', 'tail'].includes(exe)) {
        const value = args[++i];
        if (a === '-t' || a === '--type') filters.push('*.' + value);
      }
      continue;
    }
    if (exe === 'awk' && ['-F', '-v'].includes(a)) { i++; continue; }
    if (a.startsWith('-') || /^\d*>{1,2}/.test(a)) continue;
    if (!patternSeen) { patternSeen = true; continue; }
    paths.push(a);
  }
  return { paths, filters, search };
}
function commandRule(command, options) {
  if (options.toolMaintenance || typeof command !== 'string') return null;
  let cwd = options.cwd || options.root;
  const groups = [[]];
  for (const token of tokens(command)) {
    if (token === '\n') groups.push([]); else groups[groups.length - 1].push(token);
  }
  for (let words of groups) {
    if (words[0] === 'env') words = words.slice(1);
    while (/^[A-Za-z_]\w*=/.test(words[0] || '')) words = words.slice(1);
    const exe = path.basename(words[0] || ''), args = words.slice(1);
    if (exe === 'cd' && args[0] && !/[$`*?]/.test(args[0])) { cwd = path.resolve(cwd, args[0]); continue; }
    if (/^(?:node|nodejs|python(?:3(?:\.\d+)?)?)$/.test(exe) && readCode(args.join(' '), { ...options, cwd })) return RULE;
    if (!['cat', 'head', 'tail', 'less', 'more', 'rg', 'grep', 'sed', 'awk', 'strings', 'base64', 'bat'].includes(exe)) continue;
    if (exe === 'rg' && args.includes('--files')) continue;
    const { paths, filters, search } = contentTargets(exe, args);
    if (paths.some(p => sourcePath(options.root, cwd, p))) return RULE;
    if (docsOnly(filters)) continue;
    const scopes = paths.length ? paths : exe === 'rg' || (exe === 'grep' && args.some(a => /^-[A-Za-z]*[rR]/.test(a) || a === '--recursive')) ? ['.'] : [];
    // rg skips hidden directories by default: a normal project-wide search does not read .opencode.
    const includesHidden = exe !== 'rg' || args.some(a => a === '--hidden' || /^-u{2,}$/.test(a));
    if (scopes.some(p => platformArea(options.root, cwd, p, search, includesHidden))) return RULE;
  }
  return null;
}
function inspectTool(tool, input, options) {
  if (options.toolMaintenance || !input || typeof input !== 'object') return null;
  const name = String(tool || '').replace(/([a-z])([A-Z])/g, '$1_$2').toLowerCase();
  const cwd = input.cwd || input.workdir || options.root;
  const paths = targets(input);
  if (/(?:^|[._-])(?:read|read_file|read_text_file|read_multiple_files|read_source)(?:$|[._-])/.test(name) &&
      paths.some(p => sourcePath(options.root, cwd, p))) return RULE;
  if (/(?:^|[._-])(?:grep|search|search_files|search_content|text_search)(?:$|[._-])/.test(name) &&
      input.searchType !== 'filename') {
    const filters = [input.include, input.glob, input.filePattern].filter(Boolean);
    if (paths.some(p => sourcePath(options.root, cwd, p))) return RULE;
    if (!docsOnly(filters) && (paths.length ? paths : ['.']).some(p => platformArea(options.root, cwd, p, true))) return RULE;
  }
  const command = input.command || input.cmd;
  if (typeof command === 'string') return commandRule(command, { ...options, cwd });
  if (/(?:execute|evaluate|javascript|python|node|repl)/.test(name) &&
      ['code', 'script', 'expression'].some(k => readCode(input[k], { ...options, cwd }))) return RULE;
  return null;
}
module.exports = { RULE, VERSION, sourcePath, commandRule, inspectTool };
