// logbook — 离线单文件 HTML 报告（D-008 窄口径）
// 定位：跑完一个航次（scenario run）记录成册——与 watchship（塔台）/airmark（适航证）
// /glossbook（航海口志）同一北欧航海命名语境。
//
// 契约（D-008 第 3/4 条）：
// - 只消费现有 report 字段（schema 0.1.0 不动）；不做服务器/数据库/账号/云端看板
// - 离线、只读、单文件：零外链资源、样式内嵌、无脚本依赖
// - 输入转义：report 里的任何字符串（finding 证据、错误消息、路径）不得以 HTML 执行
// - 缺失区块（trace/driver/scenario/findings）空态如实声明，不假装有数据
//
// 纯函数渲染：renderReportHtml(report) 不读文件系统，输入即数据——可测、可嵌入。
'use strict';
const fs = require('fs');
const path = require('path');

// ---- 转义：HTML 正文与属性双安全（& < > " '）----
function escapeHtml(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

// ---- 片段助手 ----
function esc(v) { return escapeHtml(v); }

function emptyState(text) {
  return `<div class="empty">${esc(text)}</div>`;
}

function kv(label, value) {
  return `<div class="kv"><span class="k">${esc(label)}</span><span class="v">${value}</span></div>`;
}

// 数组 → 列表（空数组 → 空态）
function listOrEmpty(items, emptyText, render) {
  if (!items || items.length === 0) return emptyState(emptyText);
  return `<ul class="plain-list">${items.map((x) => `<li>${render(x)}</li>`).join('')}</ul>`;
}

// ---- CSS：内嵌、无外链、深浅色自适应（品牌色板：TEAL/STEEL/GREEN/RED）----
const CSS = `
:root {
  --bg: #f6f8f9; --panel: #ffffff; --ink: #17242b; --muted: #5c6b73;
  --line: #dde4e8; --teal: #0e4a5c; --steel: #1f4e6b;
  --pass: #2fbf71; --pass-bg: #e8f8f0;
  --warn: #b7791f; --warn-bg: #fdf4e3;
  --block: #e5484d; --block-bg: #fdecec;
  --code-bg: #eef2f4;
}
@media (prefers-color-scheme: dark) {
  :root {
    --bg: #10181d; --panel: #17222a; --ink: #e3ebef; --muted: #8fa3ad;
    --line: #26333c; --teal: #7ec8dd; --steel: #9dbdd3;
    --pass: #4cd689; --pass-bg: #12301f;
    --warn: #e0a63d; --warn-bg: #33260f;
    --block: #ff6b6f; --block-bg: #3a1416;
    --code-bg: #1e2b33;
  }
}
* { box-sizing: border-box; }
body { margin: 0; background: var(--bg); color: var(--ink);
  font: 15px/1.55 "Segoe UI", "PingFang SC", "Microsoft YaHei", system-ui, sans-serif; }
.wrap { max-width: 960px; margin: 0 auto; padding: 24px 20px 48px; }
header { display: flex; align-items: center; justify-content: space-between;
  gap: 16px; flex-wrap: wrap; margin-bottom: 18px; }
.brand { font-weight: 700; color: var(--teal); letter-spacing: .2px; }
.brand small { color: var(--muted); font-weight: 400; }
.badge { font-size: 22px; font-weight: 800; padding: 6px 22px; border-radius: 8px; letter-spacing: 1px; }
.badge.pass { color: var(--pass); background: var(--pass-bg); border: 1px solid var(--pass); }
.badge.warn { color: var(--warn); background: var(--warn-bg); border: 1px solid var(--warn); }
.badge.block { color: var(--block); background: var(--block-bg); border: 1px solid var(--block); }
section { background: var(--panel); border: 1px solid var(--line); border-radius: 10px;
  padding: 16px 18px; margin-bottom: 14px; }
h2 { margin: 0 0 12px; font-size: 13px; font-weight: 700; color: var(--muted);
  text-transform: uppercase; letter-spacing: .8px; }
.grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(210px, 1fr)); gap: 10px 18px; }
.kv { display: flex; flex-direction: column; min-width: 0; }
.k { font-size: 11px; color: var(--muted); text-transform: uppercase; letter-spacing: .6px; }
.v { font-size: 14px; overflow-wrap: break-word; }
.v.mono, .mono { font-family: Consolas, "Cascadia Mono", Menlo, monospace; font-size: 13px; }
.stat-row { display: flex; gap: 24px; flex-wrap: wrap; }
.stat { text-align: left; }
.stat .n { font-size: 26px; font-weight: 800; }
.stat .l { font-size: 11px; color: var(--muted); text-transform: uppercase; letter-spacing: .6px; }
.empty { color: var(--muted); font-style: italic; padding: 6px 0; }
.plain-list { margin: 6px 0 0; padding-left: 18px; }
.plain-list li { overflow-wrap: break-word; }
.chip { display: inline-block; padding: 1px 8px; border-radius: 99px; font-size: 11px;
  font-weight: 700; border: 1px solid var(--line); }
.chip.sev-info { color: var(--steel); }
.chip.sev-warn { color: var(--warn); background: var(--warn-bg); border-color: var(--warn); }
.chip.sev-block { color: var(--block); background: var(--block-bg); border-color: var(--block); }
.chip.ok { color: var(--pass); }
.chip.raw { color: var(--block); background: var(--block-bg); border-color: var(--block); }
table { width: 100%; border-collapse: collapse; }
th, td { text-align: left; vertical-align: top; padding: 8px 10px;
  border-bottom: 1px solid var(--line); font-size: 13.5px; overflow-wrap: break-word; }
th { font-size: 11px; color: var(--muted); text-transform: uppercase; letter-spacing: .6px; }
code { background: var(--code-bg); border-radius: 4px; padding: 1px 5px;
  font-family: Consolas, "Cascadia Mono", Menlo, monospace; font-size: 12.5px; }
footer { color: var(--muted); font-size: 12px; text-align: center; margin-top: 22px; }
`;

// ---- 区块渲染 ----

function renderVerdictBadge(verdict) {
  const v = ['pass', 'warn', 'block'].includes(verdict) ? verdict : 'unknown';
  return `<span class="badge ${esc(v)}">${esc(String(verdict ?? 'unknown').toUpperCase())}</span>`;
}

function renderStats(stats) {
  if (!stats || typeof stats !== 'object') return emptyState('no stats recorded');
  return `<div class="stat-row">
    <div class="stat"><div class="n">${esc(stats.total ?? 0)}</div><div class="l">rounds</div></div>
    <div class="stat"><div class="n">${esc(stats.passed ?? 0)}</div><div class="l">passed</div></div>
    <div class="stat"><div class="n">${esc(stats.failed ?? 0)}</div><div class="l">failed</div></div>
  </div>`;
}

function renderDriver(driver) {
  if (!driver || typeof driver !== 'object') {
    return emptyState('no driver evidence recorded (bare report.json)');
  }
  const exitCodes = Array.isArray(driver.exitCodes) ? driver.exitCodes.join(', ') : 'n/a';
  const missing = Array.isArray(driver.missing) ? driver.missing : [];
  const errors = Array.isArray(driver.errors) ? driver.errors : [];
  const task = driver.task || {};
  const parts = [];
  parts.push(`<div class="grid">`);
  parts.push(kv('driver', `${esc(driver.name ?? 'n/a')} <span class="chip">${esc(driver.kind ?? '?')}</span>`));
  parts.push(kv('attempts', esc(driver.attempts ?? 'n/a')));
  parts.push(kv('exit codes', `<span class="mono">${esc(exitCodes)}</span>`));
  parts.push(kv('tool calls', esc(Array.isArray(driver.toolCalls) ? driver.toolCalls.length : 0)));
  parts.push(kv('instruction', `<span class="mono">${esc(task.instruction ?? 'n/a')}</span>`));
  parts.push(kv('workspace', `<span class="mono">${esc(task.workspace ?? 'n/a')}</span>`));
  parts.push(`</div>`);
  parts.push(`<h2 style="margin-top:14px">Evidence gaps (declared, not hidden)</h2>`);
  parts.push(listOrEmpty(missing, 'none — full evidence chain', (m) => `<code>${esc(m)}</code>`));
  if (errors.length > 0) {
    parts.push(`<h2 style="margin-top:14px">Driver errors</h2>`);
    parts.push(listOrEmpty(errors, '', (e) => `<span class="mono">${esc(e)}</span>`));
  }
  return parts.join('');
}

function renderTrace(trace) {
  if (!trace || typeof trace !== 'object') {
    return emptyState('no trace recorded for this run (mock/cli drivers declare missing: spans)');
  }
  const redacted = trace.redacted === true
    ? '<span class="chip ok">redacted</span>'
    : (trace.redacted === false ? '<span class="chip raw">RAW — not safe to share</span>' : '');
  const parts = [];
  parts.push(`<div class="grid">`);
  parts.push(kv('trace id', `<span class="mono">${esc(trace.id ?? 'n/a')}</span>`));
  parts.push(kv('spans', esc(trace.spans ?? 'n/a')));
  parts.push(kv('schema', `<span class="mono">${esc(trace.schema ?? 'n/a')}</span>`));
  parts.push(kv('redaction', redacted || 'n/a'));
  parts.push(kv('file', `<span class="mono">${esc(trace.path ?? 'n/a')}</span>`));
  parts.push(`</div>`);
  if (trace.error) parts.push(kv('normalize error', `<span class="mono">${esc(trace.error)}</span>`).replace('<div class="kv">', '<div class="kv" style="margin-top:10px">'));
  return parts.join('');
}

const SEV_ORDER = { block: 0, warn: 1, info: 2 };

function renderFindings(findings) {
  if (!Array.isArray(findings)) return emptyState('findings not recorded');
  if (findings.length === 0) return emptyState('clean — no findings for this run');
  const sorted = [...findings].sort((a, b) =>
    (SEV_ORDER[a?.severity] ?? 9) - (SEV_ORDER[b?.severity] ?? 9));
  const rows = sorted.map((f) => `
    <tr>
      <td><span class="chip sev-${esc(f.severity ?? 'info')}">${esc(f.severity ?? 'info')}</span></td>
      <td class="mono">${esc(f.id ?? 'n/a')}</td>
      <td>${esc(f.component ?? 'n/a')} / ${esc(f.target ?? 'n/a')}</td>
      <td>${esc(f.evidence ?? '')}${f.remediation ? `<br><span style="color:var(--muted)">→ ${esc(f.remediation)}</span>` : ''}</td>
    </tr>`).join('');
  return `<table>
    <thead><tr><th>Severity</th><th>Finding</th><th>Component / Target</th><th>Evidence</th></tr></thead>
    <tbody>${rows}</tbody>
  </table>`;
}

// ---- 主渲染：report → 单文件 HTML ----
function renderReportHtml(report) {
  if (!report || typeof report !== 'object') {
    throw new Error('logbook: renderReportHtml requires a report object');
  }
  const meta = report.meta || {};
  const scenario = meta.scenario || {};
  const title = scenario.id || 'gate run';
  const dur = typeof meta.durationMs === 'number' ? `${meta.durationMs} ms` : 'n/a';

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>nornsclaim-run — ${esc(title)} — ${esc(String(report.verdict ?? 'unknown').toUpperCase())}</title>
<style>${CSS}</style>
</head>
<body>
<div class="wrap">
  <header>
    <div class="brand">nornsclaim-run <small>· logbook · offline report</small></div>
    ${renderVerdictBadge(report.verdict)}
  </header>

  <section>
    <h2>Scenario</h2>
    <div class="grid">
      ${kv('scenario id', `<span class="mono">${esc(scenario.id ?? 'not recorded')}</span>`)}
      ${kv('domain', esc(scenario.domain ?? 'not recorded'))}
      ${kv('priority', esc(scenario.priority ?? 'not recorded'))}
      ${kv('source', esc(scenario.source ?? 'not recorded'))}
    </div>
  </section>

  <section>
    <h2>Gate result</h2>
    ${renderStats(report.stats)}
    <div class="grid" style="margin-top:14px">
      ${kv('schema', `<span class="mono">${esc(report.schemaVersion ?? 'n/a')}</span>`)}
      ${kv('tool', esc(meta.tool ?? 'n/a'))}
      ${kv('runner version', esc(meta.runnerVersion ?? 'n/a'))}
      ${kv('started at', `<span class="mono">${esc(meta.startedAt ?? 'n/a')}</span>`)}
      ${kv('duration', esc(dur))}
    </div>
  </section>

  <section>
    <h2>Driver evidence</h2>
    ${renderDriver(meta.driver)}
  </section>

  <section>
    <h2>Trace</h2>
    ${renderTrace(meta.trace)}
  </section>

  <section>
    <h2>Findings</h2>
    ${renderFindings(report.findings)}
  </section>

  <footer>generated by nornsclaim-run logbook · single-file offline HTML · read-only · no network · no script</footer>
</div>
</body>
</html>`;
}

// ---- 落盘 ----
function writeReportHtml(report, file) {
  const html = renderReportHtml(report);
  const dir = path.dirname(file);
  if (dir) fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(file, html, 'utf8');
  return file;
}

// ---- Markdown summary（--summary-out，GitHub Step Summary 用）----
// HTML 报告的姊妹渲染：同一份数据、零依赖、表格友好的纯 markdown。
// 单元转义：| 会破坏表格 → \|；换行折空格。
function escMd(s) {
  return String(s ?? '')
    .replace(/\|/g, '\\|')
    .replace(/\r?\n/g, ' ');
}

function summarizeMarkdown(report) {
  if (!report || typeof report !== 'object') {
    throw new Error('logbook: summarizeMarkdown requires a report object');
  }
  const meta = report.meta || {};
  const scenario = meta.scenario || {};
  const driver = meta.driver;
  const trace = meta.trace;
  const stats = report.stats || {};
  const icon = report.verdict === 'block' ? ':x:' : (report.verdict === 'warn' ? ':warning:' : ':white_check_mark:');

  const lines = [];
  lines.push(`## nornsclaim-run gate — ${escMd(String(report.verdict ?? 'unknown').toUpperCase())} ${icon}`);
  lines.push('');
  lines.push(`**Scenario:** ${escMd(scenario.id || 'not recorded')} · ${escMd(scenario.domain ?? '')}/${escMd(scenario.priority ?? '')}`);
  if (scenario.source) lines.push(`**Source:** ${escMd(scenario.source)}`);
  lines.push(`**Stats:** ${escMd(stats.total ?? 0)} round(s), ${escMd(stats.passed ?? 0)} passed, ${escMd(stats.failed ?? 0)} failed`);
  lines.push('');

  if (driver) {
    lines.push(`**Driver:** ${escMd(driver.name ?? 'n/a')} (${escMd(driver.kind ?? '?')}) · attempts ${escMd(driver.attempts ?? 'n/a')} · exit codes [${escMd((driver.exitCodes || []).join(', '))}] · toolCalls ${escMd(Array.isArray(driver.toolCalls) ? driver.toolCalls.length : 0)}`);
    const missing = Array.isArray(driver.missing) ? driver.missing : [];
    if (missing.length > 0) lines.push(`**Evidence gaps (declared):** ${missing.map((m) => `\`${escMd(m)}\``).join(', ')}`);
  } else {
    lines.push('**Driver:** _no driver evidence recorded (bare report.json)_');
  }
  lines.push('');

  if (trace) {
    const redaction = trace.redacted === true ? 'redacted' : (trace.redacted === false ? '**RAW — not safe to share**' : 'unknown');
    lines.push(`**Trace:** \`${escMd(trace.id ?? 'n/a')}\` · ${escMd(trace.spans ?? 'n/a')} spans · ${redaction}${trace.error ? ` · error: ${escMd(trace.error)}` : ''}`);
  } else {
    lines.push('**Trace:** _no trace recorded for this run (mock/cli drivers declare missing: spans)_');
  }
  lines.push('');

  const findings = Array.isArray(report.findings) ? report.findings : null;
  if (!findings || findings.length === 0) {
    lines.push('**Findings:** _clean — no findings for this run_');
  } else {
    lines.push('| Severity | Finding | Evidence |');
    lines.push('|---|---|---|');
    for (const f of findings) {
      lines.push(`| ${escMd(f.severity ?? 'info')} | \`${escMd(f.id ?? 'n/a')}\` | ${escMd(f.evidence ?? '')} |`);
    }
  }
  lines.push('');
  lines.push(`<sub>nornsclaim-run logbook · generated from report.json · schema ${escMd(report.schemaVersion ?? 'n/a')}</sub>`);
  lines.push('');
  return lines.join('\n');
}

function writeSummaryMarkdown(report, file) {
  const md = summarizeMarkdown(report);
  const dir = path.dirname(file);
  if (dir) fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(file, md, 'utf8');
  return file;
}

module.exports = {
  renderReportHtml,
  writeReportHtml,
  summarizeMarkdown,
  writeSummaryMarkdown,
  escapeHtml,
};
