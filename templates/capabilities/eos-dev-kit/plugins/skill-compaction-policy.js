/**
 * OpenCode V2 plugin: 分级 Skill 自定义摘要。
 *
 * 设计目标：
 * - P0：禁止规则原文保留，并在每次模型请求重新注入。
 * - P1：核心规则保留结构化摘要和 source。
 * - P2：高频参考保留可重新定位的索引。
 * - P3：低频参考不进入摘要，按需从磁盘读取。
 *
 * 注意：这是 OpenCode V2 API。V1 的 experimental.session.compacting 不应混用。
 */
const fs = require("node:fs");
const path = require("node:path");

function readJson(file, fallback) {
  try { return JSON.parse(fs.readFileSync(file, "utf8")); } catch { return fallback; }
}

function walk(dir, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const file = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(file, out);
    else out.push(file);
  }
  return out;
}

function globToRegExp(pattern) {
  const source = pattern.split("*").map(part => part.replace(/[.+^${}()|[\\]\\]/g, "\\$&")).join(".*");
  return new RegExp("^" + source + "$");
}

function relativePosix(root, file) {
  return path.relative(root, file).split(path.sep).join("/");
}

function levelFor(rel, policy) {
  for (const rule of policy.rules || []) {
    if (globToRegExp(rule.match).test(rel)) return rule.level;
  }
  return policy.fallbackLevel ?? "P3";
}

function titleAndOutline(text) {
  const title = (text.match(/^# .+$/m) || [""])[0].replace(/^# /, "").trim();
  const headings = [...text.matchAll(/^#{2,3} .+$/gm)].map((m) => m[0]);
  return { title, headings };
}

function clip(text, max) {
  if (text.length <= max) return text;
  return text.slice(0, max) + "\n...[P1 内容已截断，按 source 重新读取]";
}

function buildPolicy(root) {
  const policyPath = path.join(root, ".opencode/plugins/config/skill-compaction-policy.json");
  const policy = readJson(policyPath, { rules: [], fallbackLevel: 3 });
  const files = [path.join(root, "AGENTS.md"), ...walk(path.join(root, ".opencode/skills"))]
    .filter((file) => fs.existsSync(file) && /\.(md|json|txt)$/i.test(file));
  const records = files.map((file) => {
    const source = relativePosix(root, file);
    const text = fs.readFileSync(file, "utf8");
    return { source, level: levelFor(source, policy), text };
  });
  return { policy, records };
}

function buildSummary(root, sessionId) {
  const { policy, records } = buildPolicy(root);
  const priorityPath = path.join(root, ".opencode/plugins/config/skill-priority.json");
  const priority = readJson(priorityPath, { rules: [] });
  const protectedFiles = records.filter((r) => r.level === "P0");
  const importantFiles = records.filter((r) => r.level === "P1");
  const referenceFiles = records.filter((r) => r.level === "P2").slice(0, policy.maxP2Items || 80);
  const omittedFiles = records.filter((r) => r.level === "P3");
  const lines = [
    "# OpenCode 自定义压缩摘要",
    `- policy: ${policy.version || 1}`,
    `- session: ${sessionId || "unknown"}`,
    "- 规则优先级：P0 > P1 > P2 > P3；P0/P1 不得因压缩丢失。",
    "",
    "## P0 来源：规则原文在 priority 清单中逐条保留",
  ];
  for (const item of protectedFiles) lines.push(`- ${item.source}`);
  lines.push("", "## P0｜逐条禁止规则：原文与 ID 保留");
  for (const rule of (priority.rules || []).filter((r) => r.level === "P0")) {
    lines.push(`- [${rule.id}] ${rule.text}`);
  }
  lines.push("", "## P1｜核心规则：保留动作、条件和 source");
  for (const rule of (priority.rules || []).filter((r) => r.level === "P1")) {
    lines.push(`- [${rule.id}] ${rule.text} (source: ${rule.source})`);
  }
  lines.push("", "## P1 Skill 文件：保留章节提纲");
  for (const item of importantFiles) {
    const outline = titleAndOutline(clip(item.text, policy.maxP1Chars || 6000));
    lines.push(`- ${item.source}${outline.title ? ` — ${outline.title}` : ""}`);
    for (const heading of outline.headings) lines.push(`  - ${heading}`);
  }
  lines.push("", "## P2｜高频参考：保留可重新读取的索引");
  for (const item of referenceFiles) lines.push(`- ${item.source}`);
  lines.push("", "## P3｜低频参考：不进入摘要，按需重新读取");
  for (const item of omittedFiles) lines.push(`- ${item.source}`);
  lines.push("", "## 压缩后执行规则");
  lines.push("- P0 规则优先于会话中较早的普通讨论，违反 P0 即停止并报告。", "- 继续工作前先读取当前任务状态和相关 source；不要因摘要缺失而重复已完成动作。", "- P2/P3 只按需读取，不把低优先级全文塞回上下文。", "");
  return lines.join("\n");
}

function buildProtectedContext(root) {
  const { records } = buildPolicy(root);
  const priority = readJson(path.join(root, ".opencode/plugins/config/skill-priority.json"), { rules: [] });
  const rules = (priority.rules || []).filter((r) => r.level === "P0").map((r) => `- [${r.id}] ${r.text}`).join("\n");
  const sources = records.filter((r) => r.level === "P0").map((r) => `- ${r.source}`).join("\n");
  return `## P0 禁止规则（逐条保留）\n${rules}\n\nP0 来源（需要上下文时按需读取）：\n${sources}`;
}

const PLUGIN_ID = "eos-skill-compaction-policy";
const POLICY_VERSION = 2;

/**
 * 只写小型、可核验的本地证据；绝不记录上下文正文、凭据或业务数据。
 * Hook 失败不能阻断 OpenCode 主流程，因此证据写入采用 best effort。
 */
function recordEvidence(root, event, input = {}, extra = {}) {
  try {
    const file = path.join(root, ".opencode/plugins/logs/skill-compaction-events.jsonl");
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.appendFileSync(file, JSON.stringify({
      time: new Date().toISOString(),
      plugin: PLUGIN_ID,
      event,
      sessionId: input.sessionID || input.sessionId || null,
      policyVersion: POLICY_VERSION,
      ...extra,
    }) + "\n", "utf8");
  } catch {
    // 诊断证据不可用时不影响业务 Hook。
  }
}

function p0Rules(root) {
  return readJson(path.join(root, ".opencode/plugins/config/skill-priority.json"), { rules: [] })
    .rules.filter((rule) => rule.level === "P0");
}

function p1Rules(root) {
  return readJson(path.join(root, ".opencode/plugins/config/skill-priority.json"), { rules: [] })
    .rules.filter((rule) => rule.level === "P1");
}

/**
 * OpenCode V2 插件接口：默认导出 { id, setup }，在 setup 中通过
 * ctx.session.hook 注册 session hooks。旧版直接导出函数工厂不会被 V2 执行。
 */
module.exports = {
  id: PLUGIN_ID,
  setup: async (ctx) => {
    const root = ctx?.location?.directory || ctx?.directory || process.cwd();
    recordEvidence(root, "plugin.loaded", {}, { source: "setup" });

    await ctx.session.hook("compaction", async (event) => {
      const summary = buildSummary(root, event.sessionID);
      // 保留默认任务摘要流程，不能用规则清单覆盖会话任务、进度与未完成项。
      event.system.push({ type: "text", text: summary + "\n摘要必须保留当前任务、已完成项、未完成项，并逐条原文保留上述 P0/P1 规则及 ID/source。" });
      recordEvidence(root, "hook.executed", event, {
        hook: "session.compaction",
        p0Count: p0Rules(root).length,
        p1Count: p1Rules(root).length,
        injectedChars: summary.length,
      });
    });

    await ctx.session.hook("context", async (event) => {
      const protectedContext = buildProtectedContext(root);
      // V2 system parts 使用 { type: "text", text }，不能再写入 V1 的 string[]。
      event.system.push({
        type: "text",
        text: [
          "以下是本项目不可丢失的 P0 Skill 规则。必须遵守；不要因会话压缩而忽略：",
          protectedContext,
        ].join("\n\n"),
      });
      recordEvidence(root, "hook.executed", event, {
        hook: "session.context",
        p0Ids: p0Rules(root).map((rule) => rule.id),
        injectedChars: protectedContext.length,
      });
    });
  },
};
