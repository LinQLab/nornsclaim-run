// Nornsgate-engine E2E Gate Runner — 最小原型
// ⚠️ M1 HelloWorld 切片存档（2026-12-01）：保留作里程碑证据，不是当前入口。
// 当前入口是 cli.js（v0.3 driver 注册表版）；本文件不再被 package.json 引用。
// 负责：读取 YAML 剧本 → 调用底座（promptfoo + OTel）→ nornfire 硬断言 →
// 输出 JSON Report + exit code (0 pass / 1 block)
//
// M1 演练阶段：不实现真实 LLM/agent 调度，只验证链路能跑通。
// 后续 M2/M3 接入真实 nornfire/watchship 判定逻辑。

import fs from 'fs';
import path from 'path';
import yaml from 'js-yaml';

// ---- CLI entry ----
const args = process.argv.slice(2);
const scenarioPath = args[0];

if (!scenarioPath) {
  console.error('Usage: nornsgate run <scenario.yaml>');
  process.exit(1);
}

// ---- 1. Read YAML scenario ----
let scenario;
try {
  const raw = fs.readFileSync(path.resolve(scenarioPath), 'utf8');
  scenario = yaml.load(raw);
} catch (e) {
  console.error(`Failed to read scenario: ${e.message}`);
  process.exit(1);
}

// ---- 2. Minimal stub: promptfoo eval placeholder ----
// In M1 we don't have LLM keys; we stub the exit code + report shape.
// Later (M3) this will call real promptfoo and nornfire verdict.
async function runPromptfoo(scenario) {
  // 模拟：剧本中是否有 'blocker'/'block' 关键字决定 pass/fail
  // 同时检查 prompts 与 tests，因为真实场景两者都可能有断言/blocker
  const promptsText = JSON.stringify(scenario.prompts || []);
  const testsText = JSON.stringify(scenario.tests || []);
  const hasBlocker = /blocker|block/i.test(promptsText + testsText);
  const verdict = hasBlocker ? 'block' : 'pass';
  const exitCode = verdict === 'block' ? 1 : 0;

  // 产出一个符合 INTERFACE.md Finding/Report schema 的最小 report
  const report = {
    schemaVersion: '0.1.0',
    component: { kind: 'mcp-server', source: { type: 'local', ref: scenarioPath }, tools: [] },
    findings: [
      {
        id: 'scenario.run',
        layer: 'behavior',
        severity: verdict,
        component: 'demo',
        target: 'scenario-root',
        evidence: 'M1 stub: blocker keyword detected' + (hasBlocker ? ' — blocker found' : ' — no blocker found'),
        remediation: 'Remove blocker or adjust test expectations'
      }
    ],
    verdict,                       // 'pass' | 'block'
    meta: { tool: 'nornsgate-engine', startedAt: new Date().toISOString(), durationMs: 0, runnerVersion: '0.1.0' }
  };

  return { exitCode, report };
}

// ---- 3. OTel minimal span (console exporter) ----
function traceRun(spanName, tags = {}) {
  // OTel SDK 已验证：NodeTracerProvider + ConsoleSpanExporter 能跑
  // 这里只做最轻量的 console 辅助，不抛出错误
  try {
    const { NodeTracerProvider } = require('@opentelemetry/sdk-trace-node');
    const { BatchSpanProcessor, ConsoleSpanExporter } = require('@opentelemetry/sdk-trace-node');
    const provider = new NodeTracerProvider();
    provider.register();
    provider.addSpanProcessor(new BatchSpanProcessor(new ConsoleSpanExporter()));
    const tracer = provider.getTracer(spanName, '0.1.0');
    const span = tracer.startSpan(spanName);
    // 把 tags 作为属性挂上
    Object.entries(tags).forEach(([k, v]) => { span.setAttribute(k, String(v)); });
    span.end();
    console.log(`[OTel] span=${spanName} tags=${JSON.stringify(tags)}`);
  } catch (e) {
    // OTel 失败不致命，只打日志
    console.warn('[OTel] init warning:', e.message);
  }
}

// ---- 4. Main ----
async function main() {
  traceRun('nornsgate-run', { scenario: path.basename(scenarioPath) });

  let exitCode, report;
  try {
    const { exitCode: eCode, report: r } = await runPromptfoo(scenario);
    exitCode = eCode;
    report = r;
  } catch (e) {
    console.error('Runner fatal:', e.message);
    exitCode = 1;
    report = {
      schemaVersion: '0.1.0',
      findings: [{ id: 'runner.fatal', severity: 'block', evidence: e.message }],
      verdict: 'block'
    };
  }

  // ---- 5. Output JSON Report ----
  console.log('\n--- Nornsgate-engine Report ---');
  console.log(JSON.stringify(report, null, 2));

  // ---- 6. Exit code ----
  process.exit(exitCode);
}

main().catch(e => {
  console.error('Unhandled:', e);
  process.exit(1);
});