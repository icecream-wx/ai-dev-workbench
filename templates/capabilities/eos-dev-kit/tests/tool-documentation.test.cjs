'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const kit = path.join(root, 'docs');
/**
 * 能力包移植说明（工作台）：安装后的 `.opencode` 还包含工作台方法 skill/command。
 * 本回归只覆盖能力包自己拥有的工具目录（plugins/scripts/tests），不要求工作台资产登记。
 */
const KIT_DIRS = ['plugins', 'scripts', 'tests'];
function scripts(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
    if (['node_modules', '.git'].includes(entry.name) || entry.isSymbolicLink()) return [];
    const file = path.join(dir, entry.name);
    return entry.isDirectory() ? scripts(file) : /\.(?:js|cjs|mjs)$/.test(entry.name) ? [file] : [];
  });
}
test('所有平台 JS 都有使用说明映射；新增工具遗漏文档即失败（不读取源码）', () => {
  const index = fs.readFileSync(path.join(kit, 'tool-usage.md'), 'utf8');
  const rows = [...index.matchAll(/^\| `([^`]+\.(?:js|cjs|mjs))` \| (.+) \| (.+) \| \[说明\]\(([^)]+)\) \|$/gm)];
  const files = KIT_DIRS.flatMap(name => scripts(path.join(root, name)))
    .map(file => path.relative(root, file).split(path.sep).join('/'))
    .sort();
  assert.deepEqual(rows.map(row => row[1]).sort(), files, '每个工具（含内部库与回归）须恰好登记一次');
  for (const row of rows) assert.ok(fs.existsSync(path.resolve(kit, row[4])), `缺说明：${row[1]}`);
});
test('公开说明链接有效；主 Skill 不再允许缺契约时补读实现', () => {
  const docs = ['tool-usage.md', 'tool-docs/testing-api.md', 'tool-docs/commands.md'];
  for (const name of docs) {
    const file = path.join(kit, name), text = fs.readFileSync(file, 'utf8');
    for (const match of text.matchAll(/\]\(([^)#]+)(?:#[^)]*)?\)/g)) {
      if (!/^[a-z]+:/i.test(match[1])) assert.ok(fs.existsSync(path.resolve(path.dirname(file), match[1])), `无效链接：${name} -> ${match[1]}`);
    }
  }
  for (const skill of ['eos-development-efficiency', 'eos-app-validation', 'eos-pm-page-dev']) {
    const text = fs.readFileSync(path.join(root, 'skills', skill, 'SKILL.md'), 'utf8');
    assert.match(text, /平台工具使用边界/);
    assert.match(text, /禁止读取\/搜索工具及测试源码/);
    assert.doesNotMatch(text, /只有现有公开用法不能回答问题时才补读相关实现/);
  }
});
