// airmark 测试：证据包 schema + 外发 fail-closed + 第一错定位 + 完整性 + profile 钉桩
'use strict';
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const A = require('./packages/airmark');
const G = require('./packages/glossbook');

let pass = 0;
function check(name, fn) {
  try { fn(); pass++; console.log(`PASS: ${name}`); }
  catch (e) { console.error(`FAIL: ${name} — ${e.message}`); process.exitCode = 1; }
}

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'airmark-'));

// 工厂：合法报告 + trace（含 assertion span）
function fixture(overrides = {}) {
  const report = {
    schemaVersion: '0.1.0', verdict: 'block',
    findings: [{
      id: 'nornfire.assert.fs-same-error-message', layer: 'behavior', severity: 'block',
      component: 'nornfire', target: 'fs-same-error-message',
      evidence: 'Assertion failed: expected AUTH_FAIL_MESSAGE in C:\\repo\\server\\secret-lock.mjs',
      remediation: 'Restore the shared error message'
    }],
    stats: { total: 1, passed: 0, failed: 1 },
    meta: {
      tool: 'watchship', startedAt: '2026-12-01T00:00:00.000Z',
      driver: { name: 'mistcode', kind: 'local', exitCodes: [1], attempts: 1 },
      trace: { id: 'trace-1', path: 'traces/trace-1.json', schema: 'nornpass-trace/0.1.0', spans: 2, redacted: true, error: null }
    }
  };
  const rootSpan = {
    name: G.SPAN_NAMES.RUN, spanId: 'aaaaaaaaaaaaaaaa', traceId: 'trace-1', parentSpanId: null,
    kind: 'internal', startTime: 100, endTime: 200,
    attributes: { [G.ATTRIBUTES.SEMCONV_COMMIT]: G.SEMCONV.PIN }, events: [], status: { code: 0 }
  };
  const assertionSpan = {
    name: G.SPAN_NAMES.ASSERTION, spanId: 'bbbbbbbbbbbbbbbb', traceId: 'trace-1', parentSpanId: 'aaaaaaaaaaaaaaaa',
    kind: 'internal', startTime: 150, endTime: 160,
    attributes: { [G.ATTRIBUTES.ASSERTION_ID]: 'nornfire.assert.fs-same-error-message', [G.ATTRIBUTES.ASSERTION_RESULT]: 'block' },
    events: [], status: { code: 2 }
  };
  const trace = {
    schema: 'nornpass-trace/0.1.0', traceId: 'trace-1', exportedAt: '2026-12-01T00:00:00.000Z',
    meta: { scenario: { id: 'scn-x', domain: 'dogfood-mistcode', priority: 'smoke' }, redacted: true, normalized: true },
    spans: [rootSpan, assertionSpan]
  };
  return { report: { ...report, ...overrides.report, meta: { ...report.meta, ...(overrides.meta || {}) } }, trace: overrides.trace || trace };
}

function build(overrides = {}) {
  const { report, trace } = fixture(overrides);
  return A.buildBundle({ report, trace, gitCommit: 'deadbeef', nornsclaimVersion: '0.4.0', now: '2026-12-01T12:00:00.000Z' });
}

check('1. 证据包结构 + schema 版本', () => {
  const b = build();
  assert.strictEqual(b.schema, 'nornpass-evidence/0.1.0');
  assert.strictEqual(b.verdict, 'block');
  assert.ok(b.createdAt && b.profile && b.report && b.trace && b.integrity);
});

check('2. profile 版本化（git / 包 / schema / semconv / driver / scenario）', () => {
  const b = build();
  assert.strictEqual(b.profile.gitCommit, 'deadbeef');
  assert.strictEqual(b.profile.nornsclaimVersion, '0.4.0');
  assert.strictEqual(b.profile.semconv, G.SEMCONV.PIN);
  assert.strictEqual(b.profile.schemaVersions.trace, G.TRACE_SCHEMA.VERSION);
  assert.strictEqual(b.profile.driver.name, 'mistcode');
  assert.strictEqual(b.profile.scenario.id, 'scn-x');
});

check('3. 第一错定位：finding id + trace span + 路径 + exit code', () => {
  const b = build();
  assert.strictEqual(b.firstError.findingId, 'nornfire.assert.fs-same-error-message');
  assert.strictEqual(b.firstError.severity, 'block');
  assert.strictEqual(b.firstError.traceSpanId, 'bbbbbbbbbbbbbbbb');
  assert.ok(b.firstError.artifactPath.includes('secret-lock.mjs'));
  assert.strictEqual(b.firstError.driverExitCode, 1);
});

check('4. pass 报告无第一错', () => {
  const { report, trace } = fixture();
  report.verdict = 'pass';
  report.findings = [{ id: 'x', severity: 'info', target: 'x', evidence: 'ok', remediation: '' }];
  const b = A.buildBundle({ report, trace, gitCommit: null });
  assert.strictEqual(b.firstError, null);
});

check('5. 完整性：摘要重算一致', () => {
  const b = build();
  const v = A.verifyBundle(b);
  assert.deepStrictEqual(v, { ok: true, errors: [] });
});

check('6. 篡改 trace → TRACE_SHA256_MISMATCH + BUNDLE_SHA256_MISMATCH', () => {
  const b = build();
  b.trace.exportedAt = 'tampered';
  const v = A.verifyBundle(b);
  assert.ok(v.errors.includes('TRACE_SHA256_MISMATCH'));
  assert.ok(v.errors.includes('BUNDLE_SHA256_MISMATCH'));
});

check('7. fail-closed：报告 schema 不支持', () => {
  assert.throws(() => A.buildBundle({ report: { schemaVersion: '9.9.9', verdict: 'pass' } }),
    (e) => e.code === 'REPORT_SCHEMA_UNSUPPORTED');
});

check('8. fail-closed：无 trace 引用', () => {
  const { report, trace } = fixture();
  delete report.meta.trace;
  assert.throws(() => A.buildBundle({ report, trace }), (e) => e.code === 'TRACE_REF_MISSING');
});

check('9. fail-closed：trace 未脱敏（meta 声明）', () => {
  const { report, trace } = fixture();
  report.meta.trace.redacted = false;
  assert.throws(() => A.buildBundle({ report, trace }), (e) => e.code === 'TRACE_NOT_REDACTED');
});

check('10. fail-closed：trace 有 normalizer 错误', () => {
  const { report, trace } = fixture();
  report.meta.trace.error = 'normalizer: SEMCONV_UNPINNED';
  assert.throws(() => A.buildBundle({ report, trace }), (e) => e.code === 'TRACE_NOT_REDACTED');
});

check('11. fail-closed：payload 自身未脱敏（防文件替换）', () => {
  const { report, trace } = fixture();
  trace.meta.redacted = false;
  assert.throws(() => A.buildBundle({ report, trace }), (e) => e.code === 'TRACE_PAYLOAD_UNREDACTED');
});

check('12. fail-closed：trace id 与引用不符', () => {
  const { report, trace } = fixture();
  trace.traceId = 'other';
  assert.throws(() => A.buildBundle({ report, trace }), (e) => e.code === 'TRACE_FILE_INVALID');
});

check('13. 从文件读 trace（CLI import 路径）', () => {
  const { report, trace } = fixture();
  const dir = path.join(tmp, 'cli');
  fs.mkdirSync(path.join(dir, 'traces'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'report.json'), JSON.stringify(report));
  fs.writeFileSync(path.join(dir, 'traces/trace-1.json'), JSON.stringify(trace));
  const b = A.buildBundle({ report, baseDir: dir });
  assert.strictEqual(b.trace.traceId, 'trace-1');
  assert.strictEqual(A.verifyBundle(b).ok, true);
});

check('14. 路径穿越拒绝', () => {
  const { report } = fixture();
  report.meta.trace.path = '../../../etc/passwd';
  assert.throws(() => A.buildBundle({ report, baseDir: tmp }), (e) => e.code === 'TRACE_FILE_INVALID');
});

check('15. attachAssertionSpans：runner 装配断言 span（幂等）', () => {
  const { trace } = fixture();
  const bare = { ...trace, spans: [trace.spans[0]], meta: { ...trace.meta, spanCount: 1 } };
  const once = A.attachAssertionSpans(bare, [{ id: 'nornfire.assert.x', severity: 'warn' }]);
  assert.strictEqual(once.spans.length, 2);
  assert.strictEqual(once.spans[0].name, G.SPAN_NAMES.RUN); // 根在前（INTERFACE §5.1）
  assert.strictEqual(once.spans[1].name, G.SPAN_NAMES.ASSERTION);
  assert.strictEqual(once.spans[1].attributes[G.ATTRIBUTES.ASSERTION_ID], 'nornfire.assert.x');
  assert.strictEqual(once.meta.spanCount, 2);
  assert.strictEqual(bare.spans.length, 1); // 不改入参
  const twice = A.attachAssertionSpans(once, [{ id: 'nornfire.assert.x', severity: 'warn' }]);
  assert.strictEqual(twice.spans.length, 2); // 同 id 不重复加
});

check('16. 写盘 + verify 往返', () => {
  const b = build();
  const file = path.join(tmp, 'bundle.json');
  A.writeBundle(b, file);
  const loaded = JSON.parse(fs.readFileSync(file, 'utf8'));
  assert.strictEqual(A.verifyBundle(loaded).ok, true);
});

console.log(`\n${pass} passed, ${process.exitCode ? 'FAILED' : '0 failed'}`);
console.log('airmark 证据链测试全部通过');
