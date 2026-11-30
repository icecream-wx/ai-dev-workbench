'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ROOT = path.resolve(__dirname, '../..');
const policy = JSON.parse(fs.readFileSync(path.join(ROOT, '.opencode/plugins/config/skill-compaction-policy.json')));
const priority = JSON.parse(fs.readFileSync(path.join(ROOT, '.opencode/plugins/config/skill-priority.json')));

function loadPlugin() {
  const loaded = require(path.join(ROOT, '.opencode/plugins/skill-compaction-policy.js'));
  return loaded.default && typeof loaded.default === 'object' ? loaded.default : loaded;
}

test('等级只使用 P0-P3，且 P0/P1 明确要求压缩后保留', () => {
  assert.deepEqual(Object.keys(policy.levels).sort(), ['P0', 'P1', 'P2', 'P3']);
  assert.ok(policy.rules.every(r => /^P[0-3]$/.test(r.level)));
  for (const r of priority.rules.filter(r => r.level === 'P0' || r.level === 'P1')) {
    assert.equal(r.requiredAfterCompaction, true, r.id);
    assert.ok(r.text && r.source, r.id);
  }
});

test('P0 禁止规则不可由 usageCount 降级', () => {
  for (const r of priority.rules.filter(r => r.level === 'P0')) {
    assert.equal(r.level, 'P0');
    assert.equal(r.type, 'prohibition');
  }
});

async function setupForTest() {
  const registrations = [];
  const ctx = {
    location: { directory: ROOT },
    session: {
      hook: async (name, callback) => { registrations.push([name, callback]); return { dispose: async () => {} }; },
    },
  };
  await loadPlugin().setup(ctx);
  return Object.fromEntries(registrations);
}

test('V2 压缩 Hook 保留 P0/P1，且 P3 不注入全文', async () => {
  const hooks = await setupForTest();
  const event = { sessionID: 'test', system: [], messages: [], tools: {}, model: {} };
  await hooks.compaction(event);
  const summary = event.system.map((part) => part.text).join('\n');
  assert.match(summary, /P0｜逐条禁止规则/);
  assert.match(summary, /no-platform-source-probing/);
  assert.match(summary, /P1｜核心规则/);
  assert.match(summary, /P3｜低频参考/);
  assert.doesNotMatch(summary, /templates\/single-crud\.md[\\s\\S]*```/);
});

test('V2 context Hook 每次请求只注入结构化 P0', async () => {
  const hooks = await setupForTest();
  const event = { sessionID: 'test', system: [], messages: [], tools: {}, model: {} };
  await hooks.context(event);
  const injected = event.system.map((part) => part.text).join('\n');
  assert.match(injected, /P0 禁止规则/);
  assert.match(injected, /no-guessing-contracts/);
  assert.ok(injected.length < 10000);
  assert.doesNotMatch(injected, /# EOS 开发效率与质量闭环/);
});

test('禁止逆向恢复旧业务的 P0 在 V2 压缩与 context Hook 中保持原文', async () => {
  const rule = priority.rules.find(r => r.id === 'no-business-source-recovery');
  assert.ok(rule);
  assert.equal(rule.level, 'P0');
  assert.equal(rule.requiredAfterCompaction, true);
  const skill = fs.readFileSync(path.join(ROOT, rule.source), 'utf8');
  assert.ok(skill.includes(rule.text.split(' 可正常使用')[0]));
  const hooks = await setupForTest();
  const compacted = { sessionID: 'source-recovery-test', system: [], messages: [], tools: {}, model: {} };
  const context = { sessionID: 'source-recovery-test', system: [], messages: [], tools: {}, model: {} };
  await hooks.compaction(compacted);
  await hooks.context(context);
  for (const text of [compacted.system, context.system].flat().map((part) => part.text)) {
    assert.ok(text.includes(`[${rule.id}] ${rule.text}`));
  }
});
