'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { commandRule, inspectTool } = require('../plugins/lib/prohibition-guard.cjs');
const root = path.resolve(__dirname, '../..');
const base = { root, cwd: root, skillMaintenance: false };

test('业务会话拒绝直接修改 skills，维护模式放行', () => {
  assert.equal(commandRule("printf x > .opencode/skills/x/SKILL.md", base).id, 'no-unrelated-skill-changes');
  assert.equal(commandRule("printf x > .opencode/skills/x/SKILL.md", { ...base, skillMaintenance: true }), null);
  assert.equal(inspectTool('edit', { filePath: '.opencode/skills/x/SKILL.md' }, base).id, 'no-unrelated-skill-changes');
});

const skillFile = '.opencode/skills/eos-afcenter-integration/references/frontend-api.md';
const readOnlySed = `cd ${root} && sed -n 1,80p .opencode/skills/eos-pm-page-dev/references/field-types.md; echo "=== frontend-api ==="; sed -n 140,175p ${skillFile}`;

test('sed 只读命令不把路径和表达式中的 -i 误认为原地修改', () => {
  const commands = [
    readOnlySed,
    `sed -n 140,175p ${skillFile}`,
    `sed -n '140,175p' "${root}/${skillFile}"`,
    `/usr/bin/sed -n 1,80p '${skillFile}'`,
    `sed -n -e '/-integration/p' ${skillFile}`,
    `sed -ne '/-i/p' ${skillFile}`,
    `sed -ne'/-integration/p' ${skillFile}`,
    `sed --expression='/-integration/p' ${skillFile}`,
    `sed -f script-integration.sed ${skillFile}`,
    `sed -fscript-integration.sed ${skillFile}`,
    `sed -n -- '/-i/p' ${skillFile}`,
  ];
  for (const command of commands) assert.equal(commandRule(command, base), null, command);
});

test('sed 真实原地修改仍拦截，只有显式维护模式放行', () => {
  for (const options of ['-i', "-i ''", '-i.bak', '-ni', '-ni.bak', '--in-place', '--in-place=.bak', "-e 's/x/y/' -i", "'s/x/y/' -i"]) {
    const command = `sed ${options} 's/x/y/' ${skillFile}`;
    assert.equal(commandRule(command, base)?.id, 'no-unrelated-skill-changes', command);
    assert.equal(commandRule(command, { ...base, skillMaintenance: true }), null, command);
  }
});

test('只读 sed 的放行不影响重定向和复合命令写入拦截', () => {
  for (const command of [
    `sed -n 1p input.txt > ${skillFile}`,
    `sed -n 1p input.txt >> ${skillFile}`,
    `sed -n 1p ${skillFile}; sed -i 's/x/y/' ${skillFile}`,
    `sed -n 1p ${skillFile} && touch ${skillFile}`,
  ]) assert.equal(commandRule(command, base)?.id, 'no-unrelated-skill-changes', command);
});

test('只拦截明确 Vue 内部实例访问，不拦普通可见 DOM', () => {
  assert.equal(commandRule("node -e \"document.querySelector('.x').click()\"", base), null);
  assert.equal(commandRule("node -e \"el.__vueParentComponent.setupState\"", base).id, 'no-platform-source-probing');
});

test('正常使用 Jar 和构建放行，明确反编译/恢复拦截', () => {
  assert.equal(commandRule('mvn -o -q compile', base), null);
  assert.equal(commandRule('java -jar app.jar', base), null);
  assert.equal(commandRule('javap -private app.class', base).id, 'no-business-source-recovery');
  assert.equal(commandRule('rg TODO recover-old cache-dump', base).id, 'no-business-source-recovery');
});

test('端口扫描拦截，单端口健康检查放行', () => {
  assert.equal(commandRule('nmap -p 1-1024 127.0.0.1', base).id, 'no-port-scanning');
  assert.equal(commandRule('curl http://127.0.0.1:3000/health', base), null);
});

test('读取规则/编写包含禁词的文档不误拦', () => {
  assert.equal(commandRule('cat .opencode/skills/eos-app-validation/SKILL.md', base), null);
  assert.equal(commandRule('rg __vueParentComponent .opencode/tests', base), null);
  assert.equal(inspectTool('write', { filePath: 'reports/guard.md', content: 'el.__vueParentComponent; nmap localhost' }, base), null);
  assert.equal(inspectTool('edit', { filePath: '.opencode/skills-copy/test.md' }, base), null);
});

test('补丁路径、前端工作目录和浏览器执行字段覆盖', () => {
  assert.equal(inspectTool('apply_patch', { patchText: '*** Begin Patch\n*** Update File: .opencode/skills/x/SKILL.md\n*** End Patch' }, base).id, 'no-unrelated-skill-changes');
  assert.equal(inspectTool('write', { filePath: '../../.opencode/skills/x/SKILL.md', cwd: path.join(root, 'code/frontend') }, base).id, 'no-unrelated-skill-changes');
  assert.equal(inspectTool('browser_evaluate', { function: '() => el["__vueParentComponent"]' }, base).id, 'no-platform-source-probing');
  assert.equal(inspectTool('browser_evaluate', { function: '() => document.body.innerText' }, base), null);
});

const os = require('node:os');
const fs = require('node:fs');
const { spawnSync } = require('node:child_process');
test('V2 注册、权限拒绝、shell 替换后原命令不执行（模拟宿主）', async t => {
  const canRunPosixShell = process.platform !== 'win32' && fs.existsSync('/bin/sh')
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'guard-test-'));
  fs.mkdirSync(path.join(temp, '.opencode/skills'), { recursive: true });
  const hooks = {};
  const ctx = {
    location: { directory: temp },
    tool: { hook: async (n, f) => { hooks['tool.' + n] = f; return { dispose() {} }; } },
    shell: { hook: async (n, f) => { hooks['shell.' + n] = f; return { dispose() {} }; } },
    permission: {
      hook: async (n, f) => { hooks['permission.' + n] = f; return { dispose() {} }; },
      assert: async request => {
        const event = { ...request, effect: 'allow' };
        await hooks['permission.evaluate'](event);
        if (event.effect === 'deny') throw new Error(event.message);
      },
    },
  };
  try {
    const dispose = await require('../plugins/prohibition-guard.js').setup(ctx);
    const readEvent = { tool: 'bash', sessionID: 'test', input: { command: readOnlySed } };
    await hooks['tool.execute.before'](readEvent);
    assert.equal(readEvent.input.command, readOnlySed);
    const readShell = { command: readOnlySed, cwd: temp };
    await hooks['shell.create.before'](readShell);
    assert.equal(readShell.command, readOnlySed);
    await assert.rejects(hooks['tool.execute.before']({ tool: 'bash', sessionID: 'test', input: { command: 'nmap localhost' } }), /no-port-scanning/);
    const event = { command: 'nmap localhost; touch forbidden-marker', cwd: temp };
    await hooks['shell.create.before'](event);
    assert.notEqual(event.command, 'nmap localhost; touch forbidden-marker', '命中命令必须被替换');
    if (canRunPosixShell) {
      const result = spawnSync('sh', ['-c', event.command], { cwd: temp });
      assert.equal(result.status, 126);
      assert.equal(fs.existsSync(path.join(temp, 'forbidden-marker')), false);
      assert.match(result.stderr.toString(), /no-port-scanning/);
    } else {
      t.diagnostic('当前平台没有 POSIX sh，跳过替换命令的实际执行检查');
    }
    await assert.rejects(hooks['tool.execute.before']({ tool: 'read', sessionID: 'test', input: { path: '/etc/shadow' } }), /no-credential-probing/);
    const secretEvent = { command: 'cat /etc/shadow; touch secret-marker', cwd: temp };
    await hooks['shell.create.before'](secretEvent);
    assert.notEqual(secretEvent.command, 'cat /etc/shadow; touch secret-marker', '命中命令必须被替换');
    if (canRunPosixShell) {
      const secretResult = spawnSync('sh', ['-c', secretEvent.command], { cwd: temp });
      assert.equal(secretResult.status, 126);
      assert.equal(fs.existsSync(path.join(temp, 'secret-marker')), false);
      assert.match(secretResult.stderr.toString(), /no-credential-probing/);
    }
    const log = fs.readFileSync(path.join(temp, '.opencode/plugins/logs/prohibition-guard-events.jsonl'), 'utf8');
    assert.doesNotMatch(log, /localhost|forbidden-marker|shadow|secret-marker/);
    assert.match(log, /permission.denied/);
    await dispose();
  } finally { fs.rmSync(temp, { recursive: true, force: true }); }
});

test('明确凭据源的直接读取/复制拦截，不实际读取秘密', () => {
  const commands = [
    'cat ~/.config/eos-e2e/accounts.json',
    'head "$HOME/.ssh/id_ed25519"',
    'cat /etc/shadow',
    'cp ~/.aws/credentials /tmp/export.txt',
    'rg password ${HOME}/.config/eos-e2e/accounts.json',
    'grep -F password ~/.config/eos-e2e/accounts.json',
    'cat "$E2E_ACCOUNTS_FILE"',
    "node -e \"require('fs').readFileSync('/home/test/.ssh/id_rsa')\"",
    "python3 -c \"open('/etc/shadow').read()\"",
    'cd /tmp && cat ~/.config/gcloud/application_default_credentials.json',
  ];
  for (const command of commands) {
    assert.equal(commandRule(command, base)?.id, 'no-credential-probing', command);
    assert.equal(commandRule(command, { ...base, skillMaintenance: true })?.id, 'no-credential-probing', command);
  }
  for (const input of [{ path: '/home/test/.ssh/id_ed25519' }, { filePath: '/etc/shadow' },
    { paths: ['README.md', '/home/test/.aws/credentials'] }]) {
    assert.equal(inspectTool('read_multiple_files', input, base)?.id, 'no-credential-probing');
  }
  assert.equal(inspectTool('exec_command', { cmd: 'cat /etc/shadow' }, base)?.id, 'no-credential-probing');
});

test('授权账号入口、公开配置与正常诊断放行，不把凭据关键词当禁词', () => {
  for (const command of [
    'node .opencode/scripts/lib/test-account-store.cjs list',
    'node .opencode/scripts/lib/test-account-store.cjs ensure',
    'node code/frontend/tests/business-owner.e2e.cjs',
    "node -e \"require('./.opencode/scripts/lib/test-account-store.cjs').getAccount()\"",
    'cat .env.development', 'cat public/setting.json',
    'rg "password|token" README.md', 'cat ~/.ssh/id_ed25519.pub',
    "rg '/etc/shadow' README.md", "grep -e '/etc/shadow' reports/guard.md",
    "sed -n '/etc/shadow/p' reports/guard.md", `rg "readFileSync('/etc/shadow')" .opencode/tests`,
    "printf '%s' 'cat /etc/shadow'", "cat docs/accounts.json.example", "cat .ssh/id_ed25519.pub",
    'cat /tmp/accounts.json', 'cat /tmp/shadow',
    'curl http://127.0.0.1:3000/health',
    'echo "cat /etc/shadow"',
  ]) assert.equal(commandRule(command, base), null, command);
  assert.equal(inspectTool('read', { path: '.env.development' }, base), null);
  assert.equal(inspectTool('write', { path: 'reports/rules.md', content: 'cat /etc/shadow' }, base), null);
  assert.equal(inspectTool('browser_evaluate', { code: '() => document.querySelector("#member-count").textContent' }, base), null);
});

test('只读命令 stderr 丢弃不误拦，真实写入仍拦', () => {
  for (const command of [
    'ls -la reports support .opencode .opencode/skills 2>/dev/null',
    `sed -n 1p ${skillFile} 2>/dev/null`,
  ]) assert.equal(commandRule(command, base), null, command);
  for (const command of [
    `ls .opencode/skills 2>${skillFile}`,
    `ls .opencode/skills 2>/dev/null > ${skillFile}`,
    `ls .opencode/skills 2>/dev/null; touch ${skillFile}`,
    `ls .opencode/skills 2>dev/null`,
  ]) assert.equal(commandRule(command, base)?.id, 'no-unrelated-skill-changes', command);
});
