/** OpenCode V2：有限的执行前禁令拦截；不读取运行介质、不调用模型。 */
const fs = require('node:fs');
const path = require('node:path');
const { RULES, skillPath, commandRule, inspectTool } = require('./lib/prohibition-guard.cjs');
const toolSources = require('./lib/tool-source-guard.cjs');
const ID = 'eos-prohibition-guard';
const ACTION = 'eos.prohibition';

function projectRoot(directory) {
  let current = path.resolve(directory);
  for (;;) {
    if (fs.existsSync(path.join(current, '.opencode/skills'))) return current;
    const parent = path.dirname(current);
    if (parent === current) throw new Error(`${ID}: 未找到项目 .opencode/skills，未启用拦截`);
    current = parent;
  }
}

module.exports = {
  id: ID,
  async setup(ctx) {
    if (!ctx.tool?.hook || !ctx.permission?.hook || !ctx.permission?.assert || !ctx.shell?.hook) {
      throw new Error(`${ID}: 当前 OpenCode 不提供所需 V2 hook，不能声称防护已启用`);
    }
    const root = projectRoot(ctx.location?.directory || process.cwd());
    // 只能由操作者在插件 options 显式开启，不从模型文本推断授权。
    const options = { root, skillMaintenance: ctx.options?.skillMaintenance === true,
      toolMaintenance: ctx.options?.toolMaintenance === true };
    function audit(event, rule, extra = {}) {
      try {
        const file = path.join(root, '.opencode/plugins/logs/prohibition-guard-events.jsonl');
        fs.mkdirSync(path.dirname(file), { recursive: true });
        fs.appendFileSync(file, JSON.stringify({ time: new Date().toISOString(), plugin: ID,
          event, ruleId: rule?.id || null, ...extra }) + '\n');
      } catch { /* 日志故障不能使拒绝变成放行；不记录命令、源码、凭据或业务数据。 */ }
    }
    const registrations = [];
    registrations.push(await ctx.permission.hook('evaluate', event => {
      let rule;
      const resources = Array.isArray(event.resources) ? event.resources : [];
      if (event.action === ACTION && resources.includes(toolSources.RULE.id)) rule = toolSources.RULE;
      if (!options.toolMaintenance && /^(?:read|read_file|readFile)$/.test(event.action) &&
          resources.some(p => toolSources.sourcePath(root, root, p))) rule = toolSources.RULE;
      if (event.action === ACTION && !rule) rule = Object.values(RULES).find(r => resources.includes(r.id));
      if (!options.skillMaintenance && /^(?:edit|write|delete|move)$/.test(event.action) &&
          resources.some(p => skillPath(root, root, p))) rule = RULES.skill;
      if (!rule) return;
      event.effect = 'deny';
      event.message = `[${rule.id}] ${rule.reason}`;
      audit('permission.denied', rule);
    }));
    registrations.push(await ctx.tool.hook('execute.before', async event => {
      const rule = toolSources.inspectTool(event.tool, event.input, options) || inspectTool(event.tool, event.input, options);
      if (!rule) return;
      audit('tool.denial-requested', rule);
      // 使用公开 permission.assert 的拒绝语义，而非假定普通 Hook 抛异常能阻止工具。
      await ctx.permission.assert({ sessionID: event.sessionID, action: ACTION, resources: [rule.id] });
      // 防止其他插件改写自定义权限决策后静默放行。
      throw new Error(`[${rule.id}] ${rule.reason}`);
    }));
    registrations.push(await ctx.shell.hook('create.before', event => {
      const command = event.command || event.cmd || '';
      const cwd = event.cwd || event.workdir || root;
      const rule = toolSources.commandRule(command, { ...options, cwd }) || commandRule(command, { ...options, cwd });
      if (!rule) return;
      // 公共 shell Hook 支持改写命令；不用未公开的取消字段。
      // 原命令不进入 shell；兼容常见 POSIX shell，返回明确失败状态。
      const message = `[${rule.id}] 操作被项目禁令拦截，请使用公开契约。`;
      if (/(?:powershell|pwsh)(?:\.exe)?$/i.test(event.shell || '')) {
        event.command = `Write-Error '${message}'; exit 126`;
      } else if (/(?:^|[\\/])cmd(?:\.exe)?$/i.test(event.shell || '')) {
        event.command = `echo ${message} 1>&2 & exit /b 126`;
      } else {
        event.command = `printf '%s\\n' '${message}' >&2; exit 126`;
      }
      if (Object.hasOwn(event, 'cmd')) event.cmd = event.command;
      audit('shell.command-replaced', rule);
    }));
    audit('plugin.ready', null, { skillMaintenance: options.skillMaintenance, toolMaintenance: options.toolMaintenance,
      toolSourceGuardVersion: toolSources.VERSION, toolSourceRule: toolSources.RULE.id });
    return async () => { for (const r of registrations.reverse()) await r.dispose(); };
  },
};
