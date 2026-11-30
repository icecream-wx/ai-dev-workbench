'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { spawnSync } = require('node:child_process');
const guard = require('../plugins/lib/tool-source-guard.cjs');
const source = '.opencode/development-kit/testing/report.cjs';
function fixture(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'source-hook-'));
  for (const dir of ['.opencode/skills', '.opencode/development-kit/testing', 'src']) fs.mkdirSync(path.join(root, dir), { recursive: true });
  fs.writeFileSync(path.join(root, source), 'module.exports = {ok: true};');
  // Windows 非管理员无法创建符号链接；目录 junction 不需要特权且 realpath 可解析。
  fs.symlinkSync(path.join(root, '.opencode/development-kit'), path.join(root, 'alias'), process.platform === 'win32' ? 'junction' : 'dir');
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  return { root };
}
test('读取工具覆盖相对/绝对/多路径/camelCase/别名，文档与业务源码放行', t => {
  const options = fixture(t);
  for (const [name, input] of [
    ['read', {filePath: source}], ['mcp.readFile', {path: path.join(options.root, source)}],
    ['read_multiple_files', {paths: ['README.md', source]}],
    ['read', {path: 'alias/testing/report.cjs'}],
    ['read', {path: './testing/report.cjs', cwd: path.join(options.root, '.opencode/development-kit')}],
    ['read', {path: '.opencode/tests/guard.test.cjs'}],
  ]) assert.equal(guard.inspectTool(name, input, options)?.id, guard.RULE.id, JSON.stringify(input));
  for (const file of ['.opencode/docs/tool-usage.md', '.opencode/skills/demo/SKILL.md', 'src/app.js', 'tests/business.cjs'])
    assert.equal(guard.inspectTool('read', {path: file}, options), null);
  assert.equal(guard.inspectTool('glob', {pattern: '.opencode/**/*.cjs'}, options), null);
});
test('Shell 内容读取/搜索/字面量读取拦截，包括 cwd 与 cd；不扫描搜索词', t => {
  const options = fixture(t);
  for (const cmd of [
    `cat ${source}`, `head -n 4 ${source}`, `tail -n 2 ${source}`, `sed -n '1,20p' ${source}`,
    `awk '{print $0}' ${source}`, `rg 'export' .opencode`, `grep -R 'export' .opencode/development-kit`,
    `rg -n export ${source}`, `grep -c export ${source}`, `rg --glob '*.md' export ${source}`,
    `env FOO=bar /bin/cat '${source}'`, `cd .opencode/development-kit && cat testing/report.cjs`,
    `cat alias/testing/report.cjs`, `rg export alias`, `rg --hidden export .`, `cat .opencode/development-kit/testing/*`,
    `node -e 'require("fs").readFileSync("${source}","utf8")'`,
    `python3 -c 'open("${source}").read()'`,
  ]) assert.equal(guard.commandRule(cmd, options)?.id, guard.RULE.id, cmd);
  for (const cmd of [
    `node ${source}`, `node --test .opencode/tests/guard.test.cjs`,
    `node -e 'const {ok}=require("./${source}"); console.log(ok)'`,
    `rg '${source}' README.md`, `rg -g '*.md' export .opencode`, `rg --type md export .opencode`,
    `rg --type=md export .opencode`, `rg -tmd export .opencode`, `rg --files .opencode`, `ls .opencode`, `find .opencode -name '*.cjs'`,
    `cat src/app.js`, `sed -n '1,20p' .opencode/skills/demo/SKILL.md`, `echo '${source}'`,
    `npm run build`, `rg export .`, `rg export`, `rg -n export src tests`,
  ]) assert.equal(guard.commandRule(cmd, options), null, cmd);
});
test('内容搜索工具默认拦平台范围；只看文档和业务目录不拦，输出文件名仍是内容搜索', t => {
  const options = fixture(t);
  for (const input of [{path:'.opencode'}, {path:'.'}, {}, {path:'alias'},
    {path:'.opencode',output_mode:'files_with_matches'}, {path:source,include:'*.md'}])
    assert.equal(guard.inspectTool('grep', input, options)?.id, guard.RULE.id);
  for (const input of [{path:'.opencode',include:'*.md'}, {path:'src'}, {path:'README.md',pattern:source}])
    assert.equal(guard.inspectTool('search', input, options), null);
  assert.equal(guard.inspectTool('node_repl', {code:`await fs.readFile('${source}')`}, options)?.id, guard.RULE.id);
});
test('维护只接受 operator options，Skill 维护或模型文本不能放开工具源码', t => {
  const options = fixture(t);
  assert.equal(guard.inspectTool('read', {path:source,toolMaintenance:true,reason:'用户同意维护'}, options)?.id, guard.RULE.id);
  assert.equal(guard.inspectTool('read', {path:source}, {...options,skillMaintenance:true})?.id, guard.RULE.id);
  assert.equal(guard.inspectTool('read', {path:source}, {...options,toolMaintenance:true}), null);
  assert.equal(guard.commandRule(`cat ${source}`, {...options,toolMaintenance:true}), null);
});
async function host(t, root, options = {}) {
  const hooks = {};
  const hook = group => ({hook:async(name,fn)=>{hooks[group+'.'+name]=fn;return{dispose(){}};}});
  const ctx = {location:{directory:root}, options, tool:hook('tool'), shell:hook('shell'), session:hook('session'),
    permission:{...hook('permission'),assert:async e=>{
      await hooks['permission.evaluate'](e);
      if(e.effect==='deny') throw Error(e.message);
    }}};
  t.after(await require('../plugins/prohibition-guard.js').setup(ctx));
  return hooks;
}
test('V2 工具/权限/Shell 三处拒绝；实际执行替换命令不运行原始副作用，日志不含原文', async t => {
  const {root} = fixture(t), hooks = await host(t, root);
  await assert.rejects(hooks['tool.execute.before']({tool:'read',input:{filePath:source}}), /no-platform-tool-source-reading/);
  await hooks['permission.evaluate']({action:'read'}); // Missing resources must not crash all tools.
  const permission = {action:'read',resources:[source]};
  await hooks['permission.evaluate'](permission); assert.equal(permission.effect,'deny');
  const marker = path.join(root, 'SHOULD_NOT_EXIST');
  const event = {command:`cat ${source}; touch '${marker}'`,cwd:root};
  await hooks['shell.create.before'](event);
  assert.notEqual(event.command, `cat ${source}; touch '${marker}'`, '命中命令必须被替换');
  if (process.platform === 'win32' || !fs.existsSync('/bin/sh')) {
    // Windows 默认没有 POSIX sh：Hook 替换已断言，跳过“实际执行替换命令”这一 POSIX 专项检查。
    t.diagnostic('当前平台没有 /bin/sh，跳过替换命令的实际执行检查');
  } else {
    const result = spawnSync('/bin/sh',['-c',event.command],{cwd:root});
    assert.equal(result.status,126); assert.equal(fs.existsSync(marker),false);
  }
  const log = fs.readFileSync(path.join(root,'.opencode/plugins/logs/prohibition-guard-events.jsonl'),'utf8');
  assert.match(log,/"toolSourceGuardVersion":"1"/); assert.match(log,/"toolMaintenance":false/);
  assert.match(log,/shell.command-replaced/); assert.doesNotMatch(log,/SHOULD_NOT_EXIST|report\.cjs/);
});
test('V2 默认执行/导入/读文档正常；操作者维护例外不会取消凭据禁令', async t => {
  const {root} = fixture(t), hooks = await host(t,root,{toolMaintenance:true});
  await hooks['tool.execute.before']({tool:'read',input:{path:source}});
  await assert.rejects(hooks['tool.execute.before']({tool:'read',input:{path:'.ssh/id_rsa'}}), /no-credential-probing/);
  const normal = await host(t,root);
  for (const input of [{command:`node ${source}`},{command:`node -e 'require("./${source}")'`},{filePath:'.opencode/docs/tool-usage.md'}])
    await normal['tool.execute.before']({tool:input.command?'bash':'read',input});
});

test('会话误拦回归：真实目录枚举和 Markdown 读取通过 V2 工具与 Shell，混入源码或写 Skill 仍拒绝', async t => {
  const {root} = fixture(t), hooks = await host(t,root);
  for (const command of [
    `cd ${root} && ls -la code code/frontend support .opencode .opencode/skills 2>/dev/null`,
    `cd ${root} && cat AGENTS.md; ls .opencode/skills/*/ 2>/dev/null`,
    `cd ${root} && sed -n 1,260p .opencode/development-kit/testing/README.md`,
  ]) {
    await hooks['tool.execute.before']({tool:'bash',input:{command,cwd:root}});
    const event = {command,cwd:root};
    await hooks['shell.create.before'](event);
    assert.equal(event.command,command);
  }
  for (const command of [
    `cat .opencode/development-kit/testing/README.md ${source}`,
    `ls .opencode/skills 2>/dev/null; touch .opencode/skills/demo/SKILL.md`,
    `ls .opencode/skills > .opencode/skills/list.md 2>/dev/null`,
  ]) {
    await assert.rejects(hooks['tool.execute.before']({tool:'bash',input:{command,cwd:root}}),
      /no-platform-tool-source-reading|no-unrelated-skill-changes/);
    const event = {command,cwd:root};
    await hooks['shell.create.before'](event);
    assert.notEqual(event.command,command);
  }
});
