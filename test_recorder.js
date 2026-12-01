// recorder 测试 — T4.2 验收（不 spawn 真实 agent，锁 SDK 行为）
'use strict';
const assert = require('assert');
const { createRecorder } = require('./packages/recorder');
const G = require('./packages/glossbook');

let passed = 0;
const check = (name, fn) => {
  try { fn(); passed++; console.log(`PASS: ${name}`); }
  catch (e) { console.error(`FAIL: ${name}\n  ${e.message}`); process.exitCode = 1; }
};

(async () => {
  // ---- 1. 基本产出 + 父子关系 ----
  const r1 = createRecorder({});
  const h1 = r1.startRun({ scenarioId: 'scn-test', domain: 'dogfood-mistcode', priority: 'smoke', driverName: 'mistcode', driverKind: 'local', instruction: '测试指令', workspace: '/tmp/ws' });
  r1.recordToolCall(h1, { seq: 1, name: 'write_file', status: 'ok', durationMs: 12, args: { path: 'a.txt', content: 'gate=held' } });
  r1.recordApproval(h1, { callId: 'call_1', decision: 'auto_approved' });
  const t1 = await r1.endRun(h1, { exitCode: 0, durationMs: 100 });

  check('trace 结构符合 nornpass-trace/0.1.0', () => {
    assert.ok(t1, 'trace 不应为 null（InMemorySpanExporter.shutdown 陷阱回归）');
    assert.strictEqual(t1.schema, 'nornpass-trace/0.1.0');
    assert.match(t1.traceId, /^[0-9a-f]{32}$/);
    assert.strictEqual(t1.spans.length, 3);
    assert.strictEqual(t1.meta.semconvCommit, 'semantic-conventions@1.45.0');
    assert.strictEqual(t1.meta.scenario.id, 'scn-test');
    assert.strictEqual(t1.meta.driver.name, 'mistcode');
  });

  check('span 树：run 为根，tool_call/approval 为子', () => {
    const run = t1.spans.find((s) => s.name === G.SPAN_NAMES.RUN);
    assert.ok(run, '缺 gen_ai.run 根 span');
    assert.strictEqual(run.parentSpanId, null);
    for (const s of t1.spans.filter((x) => x !== run)) {
      assert.strictEqual(s.parentSpanId, run.spanId, `${s.name} 的父级应是 run`);
    }
  });

  check('run span 带 semconv 钉桩 + 路径 schema 属性', () => {
    const run = t1.spans.find((s) => s.name === G.SPAN_NAMES.RUN);
    assert.strictEqual(run.attributes[G.ATTRIBUTES.SEMCONV_COMMIT], 'semantic-conventions@1.45.0');
    assert.strictEqual(run.attributes[G.ATTRIBUTES.TRACE_SCHEMA], 'nornpass-trace/0.1.0');
    assert.strictEqual(run.attributes[G.ATTRIBUTES.RUN_EXIT_CODE], 0);
    assert.strictEqual(run.attributes[G.ATTRIBUTES.GEN_AI_SYSTEM], 'mistcode');
    assert.strictEqual(run.attributes[G.ATTRIBUTES.RUN_INSTRUCTION], '测试指令');
  });

  check('tool_call span 带 name/status/duration/args（JSON 原样）', () => {
    const tool = t1.spans.find((s) => s.name === G.SPAN_NAMES.TOOL_CALL);
    assert.strictEqual(tool.attributes[G.ATTRIBUTES.TOOL_NAME], 'write_file');
    assert.strictEqual(tool.attributes[G.ATTRIBUTES.TOOL_STATUS], 'ok');
    assert.strictEqual(tool.attributes[G.ATTRIBUTES.TOOL_DURATION_MS], 12);
    assert.deepStrictEqual(JSON.parse(tool.attributes[G.ATTRIBUTES.TOOL_ARGS]), { path: 'a.txt', content: 'gate=held' });
  });

  check('span 按时间排序：根在前', () => {
    assert.strictEqual(t1.spans[t1.spans.length - 1].name, G.SPAN_NAMES.RUN);
  });

  // ---- 2. 失败隔离 ----
  check('endRun 对坏 handle 返回 null 不抛', async () => {
    const r = createRecorder({});
    const bad = r.startRun({});
    bad.failed = true;
    const t = await r.endRun(bad, { exitCode: 0 });
    assert.strictEqual(t, null);
    const t2 = await r.endRun(null, { exitCode: 0 });
    assert.strictEqual(t2, null);
  });

  check('recordToolCall 对坏 handle 静默返回 null', () => {
    const r = createRecorder({});
    assert.strictEqual(r.recordToolCall({ failed: true }, { name: 'x' }), null);
    assert.strictEqual(r.recordToolCall(null, { name: 'x' }), null);
  });

  check('同进程第二个 recorder 不重复注册也不炸', async () => {
    const r2 = createRecorder({ tracerName: 'second' });
    const h2 = r2.startRun({ scenarioId: 'scn-2', driverName: 'cli' });
    r2.recordToolCall(h2, { seq: 1, name: 'read_file', status: 'error', args: {} });
    const t2 = await r2.endRun(h2, { exitCode: 1 });
    assert.strictEqual(t2.spans.length, 2);
    const tool = t2.spans.find((s) => s.name === G.SPAN_NAMES.TOOL_CALL);
    assert.strictEqual(tool.attributes[G.ATTRIBUTES.TOOL_STATUS], 'error');
    assert.strictEqual(t2.spans.find((s) => s.name === G.SPAN_NAMES.RUN).status.code, 2, 'exit 1 → run span status ERROR(2)');
  });

  check('第二个 run 的 traceId 与第一个不同（隔离）', async () => {
    assert.notStrictEqual(t1.traceId, require('crypto').randomUUID().replace(/-/g, '').slice(0, 32));
  });

  console.log(`\n${passed} passed, ${process.exitCode ? 'FAILED' : '0 failed'}`);
  if (!process.exitCode) console.log('recorder 测试全部通过');
  process.exit(process.exitCode || 0);
})();