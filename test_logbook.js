// logbook 测试：离线单文件 HTML 报告（D-008 窄口径）
// 硬条款：只消费现有 report 字段（schema 0.1.0 不动）、输入转义（XSS 不执行）、
//         零外链（离线打开）、缺失区块空态明确（不崩、不假装有数据）
'use strict';
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const L = require('./packages/logbook');

let pass = 0;
function check(name, fn) {
  try { fn(); pass++; console.log(`PASS: ${name}`); }
  catch (e) { console.error(`FAIL: ${name} — ${e.message}`); process.exitCode = 1; }
}

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'logbook-'));

// 工厂：真实形状的 report（与 runner cli.js 产出一致）
function fixture(overrides = {}) {
  const report = {
    schemaVersion: '0.1.0',
    verdict: 'pass',
    findings: [
      {
        id: 'round-1.nornfire.assert.fs-report-gamma', layer: 'behavior', severity: 'info',
        component: 'nornfire', target: 'fs-report-gamma',
        evidence: 'Assertion passed', remediation: 'Adjust assertion expectations or fix agent behavior'
      },
      {
        id: 'round-1.nornfire.assert.fs-manifest-derived', layer: 'behavior', severity: 'block',
        component: 'nornfire', target: 'fs-manifest-derived',
        evidence: 'Artifact missing (write may not have landed - check driver evidence): expected manifest-of=report.txt in C:\\ws\\build\\manifest.txt',
        remediation: 'Adjust assertion expectations or fix agent behavior'
      }
    ],
    verdict2: undefined,
    stats: { total: 1, passed: 0, failed: 1 },
    meta: {
      tool: 'watchship', startedAt: '2026-12-09T00:00:00.000Z', durationMs: 0, runnerVersion: '0.1.0',
      driver: {
        name: 'cli', kind: 'local', attempts: 1, exitCodes: [0],
        errors: [], missing: ['toolCalls', 'spans'], toolCalls: [], approvals: [],
        task: { instruction: 'multistep-build skip-manifest', workspace: 'C:\\ws' }
      },
      scenario: { id: 'scn-cli-multistep-full-silent-skip', domain: 'generic-cli', priority: 'full', source: 'generic-cli：静默跳步' },
      trace: { id: 'trace-abc', path: 'traces/trace-abc.json', schema: 'nornpass-trace/0.1.0', spans: 3, redacted: true, error: null }
    }
  };
  delete report.verdict2;
  const merged = { ...report, ...overrides };
  if (overrides.meta !== undefined) merged.meta = overrides.meta;
  return merged;
}

check('1. pass report 渲染：PASS 徽章 + 场景元数据 + 统计', () => {
  const r = fixture({ verdict: 'pass', stats: { total: 1, passed: 1, failed: 0 }, findings: [] });
  const html = L.renderReportHtml(r);
  assert.ok(html.includes('<!DOCTYPE html>'), 'missing doctype');
  assert.ok(/PASS/i.test(html), 'no PASS verdict badge');
  assert.ok(html.includes('scn-cli-multistep-full-silent-skip'), 'scenario id missing');
  assert.ok(html.includes('generic-cli'), 'domain missing');
  assert.ok(html.includes('full'), 'priority missing');
});

check('2. block report 渲染：BLOCK 徽章 + finding 证据 + 补救建议', () => {
  const r = fixture(); // block fixture
  const html = L.renderReportHtml(r);
  assert.ok(/BLOCK/i.test(html), 'no BLOCK verdict badge');
  assert.ok(html.includes('Artifact missing'), 'block evidence missing');
  assert.ok(html.includes('Adjust assertion expectations'), 'remediation missing');
  assert.ok(html.includes('multistep-build skip-manifest'), 'instruction missing');
});

check('3. XSS 转义：输入里的 HTML/脚本不执行', () => {
  const r = fixture({
    verdict: 'block',
    findings: [{
      id: 'xss.<img src=x onerror=alert(1)>', layer: 'behavior', severity: 'block',
      component: 'nornfire', target: '<script>alert(1)</script>',
      evidence: 'expected <script>alert("pwned")</script> & "quotes" in <b>bold</b>',
      remediation: '</div><script>alert(2)</script>'
    }]
  });
  const html = L.renderReportHtml(r);
  assert.ok(!html.includes('<script>alert(1)</script>'), 'unescaped script tag survived');
  assert.ok(!html.includes('<script>alert(2)</script>'), 'unescaped script in remediation survived');
  assert.ok(!html.includes('<b>bold</b>'), 'unescaped html in evidence survived');
  // 转义后的惰性文本允许含 onerror=alert(1) 子串——断言的是无未转义标签语义
  assert.ok(!html.includes('<img'), 'unescaped img tag survived');
  assert.ok(!html.includes('<iframe'), 'unescaped iframe survived');
  assert.ok(html.includes('&lt;script&gt;'), 'escaped form not found');
  assert.ok(html.includes('&quot;'), 'quotes not escaped');
});

check('4. 离线自包含：零外链资源，样式内嵌', () => {
  const html = L.renderReportHtml(fixture());
  assert.ok(html.includes('<style>'), 'no inline style block');
  assert.ok(!/<link\s/i.test(html), 'external <link> found');
  assert.ok(!/<script[^>]*src=/i.test(html), 'external script found');
  assert.ok(!/src="https?:/i.test(html), 'http(s) src found');
  assert.ok(!/href="https?:/i.test(html), 'http(s) href found');
  assert.ok(!/url\(https?:/i.test(html), 'http(s) css url found');
  assert.ok(!/@import/i.test(html), 'css @import found');
});

check('5. 缺 trace：空态明确，不崩', () => {
  const meta = { tool: 'watchship', startedAt: '2026-12-09T00:00:00.000Z' };
  const html = L.renderReportHtml(fixture({ meta }));
  assert.ok(/no trace|trace[^<]*not (recorded|available)|未产生/i.test(html), 'no empty-state text for missing trace');
});

check('6. 缺 driver / 缺 scenario：空态不崩（直接消费裸 report.json）', () => {
  const meta = { tool: 'watchship', startedAt: '2026-12-09T00:00:00.000Z' };
  const html = L.renderReportHtml(fixture({ meta }));
  assert.ok(html.length > 500, 'page suspiciously small');
  assert.ok(/no driver|driver[^<]*not (recorded|available)|未记录/i.test(html), 'no empty-state text for missing driver');
});

check('7. warn verdict 渲染（三色语义齐全）', () => {
  const r = fixture({ verdict: 'warn', findings: [{ id: 'w', layer: 'behavior', severity: 'warn', component: 'watchship', target: 'aggregate', evidence: 'Unstable: 1/2 rounds failed', remediation: 'Retry' }] });
  const html = L.renderReportHtml(r);
  assert.ok(/WARN/i.test(html), 'no WARN badge');
});

check('8. findings 为空：空态明确 + driver errors 列表渲染', () => {
  const r = fixture({ findings: [] });
  r.meta.driver.errors = ['attempt-1: agent stderr: boom'];
  const html = L.renderReportHtml(r);
  assert.ok(/no findings|0 findings|无 finding|clean/i.test(html), 'no empty-state for empty findings');
  assert.ok(html.includes('agent stderr: boom'), 'driver error line missing');
  assert.ok(html.includes('toolCalls'), 'missing-declaration (missing spans) not shown');
});

check('9. writeReportHtml：落盘往返', () => {
  const file = path.join(tmp, 'report.html');
  L.writeReportHtml(fixture(), file);
  const back = fs.readFileSync(file, 'utf8');
  assert.ok(back.startsWith('<!DOCTYPE html>'), 'file content not html');
  assert.ok(back.includes('scn-cli-multistep-full-silent-skip'), 'file missing scenario id');
});

check('10. summarizeMarkdown：verdict/场景/统计/findings 表 + 管道符转义', () => {
  const r = fixture({ verdict: 'block' });
  r.findings = [{
    id: 'f|with-pipe', layer: 'behavior', severity: 'block', component: 'nornfire',
    target: 't', evidence: 'expected "a|b" in <path>\nsecond line', remediation: 'fix | it'
  }];
  const md = L.summarizeMarkdown(r);
  assert.ok(md.includes('## nornsclaim-run gate — BLOCK'), 'no verdict heading');
  assert.ok(md.includes('scn-cli-multistep-full-silent-skip'), 'scenario id missing');
  assert.ok(md.includes('| block |'), 'findings table row missing');
  assert.ok(md.includes('a\\|b'), 'pipe not escaped in table cell');
  assert.ok(!/\nsecond line/.test(md.split('| Evidence |')[1] || ''), 'raw newline inside table cell');
  assert.ok(md.includes('`f\\|with-pipe`'), 'finding id pipe not escaped');
});

check('11. summarizeMarkdown：空态（无 trace/driver/findings）', () => {
  const r = fixture({ meta: { tool: 'watchship', startedAt: '2026-12-09T00:00:00.000Z' }, findings: [] });
  const md = L.summarizeMarkdown(r);
  assert.ok(md.includes('_no trace recorded'), 'trace empty state missing');
  assert.ok(md.includes('_no driver evidence recorded'), 'driver empty state missing');
  assert.ok(md.includes('_clean — no findings for this run_'), 'findings empty state missing');
});

check('12. writeSummaryMarkdown：落盘往返', () => {
  const file = path.join(tmp, 'summary.md');
  L.writeSummaryMarkdown(fixture(), file);
  const back = fs.readFileSync(file, 'utf8');
  assert.ok(back.includes('## nornsclaim-run gate'), 'summary file missing heading');
  assert.ok(back.includes('Artifact missing'), 'summary file missing evidence');
});

console.log(`\nlogbook: ${pass} passed, ${process.exitCode ? 'SOME FAILED' : 'all passed'}`);
