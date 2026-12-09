#!/usr/bin/env node
// Nornsclaim-run E2E Gate Runner v0.4 — driver 注册表 + Trace 脊椎 + 证据包（D-004/D-005/M5）
// 用法: node cli.js <scenario.json> [--driver=mock|cli] [--cmd="<exe> [args]"] [--workspace=DIR]
//                        [--flakyK=N] [--retryK=N] [--passK=N] [--html-out=<file>]
//
// 链路: eddastone 场景 → driver 执行（mock / cli / 未来 http、mistcode）→
//       nornfire 硬断言（driver.resolveAssertions 解析断言语路径）→
//       watchship 门禁编排(flaky/retry) → Report JSON + exit code
//
// 铁律：runner 不 import 任何具体 driver，只走 drivers/ 注册表（见 drivers/CONTRACT.md）。
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// CJS 互引：nornfire/watchship/drivers 均为 CommonJS（见各包 package 说明）
const { createRequire } = await import('module');
const require = createRequire(import.meta.url);
const nornfire = require('../nornfire');
const { orchestrate, flakyRunner } = require('../watchship');
const { getDriver, ensureCliDriver, ensureMistcodeDriver } = await import('./drivers/index.js');
// M4：normalizer（CJS，createRequire 引入）——trace 落盘前的统一脱敏/规范化出口
const normalizer = require('../normalizer');
// M5：airmark（CJS）——证据包出口；断言 span 装配 + 可分享包（INTERFACE §7）
const airmark = require('../airmark');
// D-008：logbook（CJS）——离线单文件 HTML 报告（只读，只消费现有 report 字段）
const logbook = require('../logbook');

const ROOT = path.resolve(__dirname, '..', '..');

// ---- CLI args（字符串标志原样保留，数值标志才转 Number）----
const args = process.argv.slice(2);
const flags = {};
let scenarioPath = null;
for (const a of args) {
  if (a.startsWith('--')) {
    const [k, v] = a.slice(2).split('=');
    flags[k] = v === undefined
      ? true
      : (v !== '' && !isNaN(Number(v)) ? Number(v) : v);
  } else if (!scenarioPath) {
    scenarioPath = a;
  }
}

if (!scenarioPath) {
  console.error('Usage: node cli.js <scenario.json> [--driver=mock|cli] [--cmd="<exe> [args]"] [--workspace=DIR] [--flakyK=N] [--retryK=N] [--passK=N] [--html-out=<file>] [--report-out=<file>] [--summary-out=<file>]');
  process.exit(2);
}

// ---- 场景路径解析：cwd 优先，包根回退 ----
// cwd 优先：外部用户在自己项目里跑自己的 scenarios/foo.json 按直觉工作；
// 包根回退：仓库内狗粮场景与 npx 场景（examples/mock-driver/...）随包分发仍可直接跑。
function resolveScenarioPath(p) {
  const cwdAbs = path.resolve(process.cwd(), p);
  if (fs.existsSync(cwdAbs)) return cwdAbs;
  return path.resolve(ROOT, p);
}

const resolved = resolveScenarioPath(scenarioPath);
if (!fs.existsSync(resolved)) {
  console.error(`Scenario not found: ${resolved}`);
  process.exit(2);
}

// ---- 1. 读场景 ----
let scenario;
try {
  scenario = JSON.parse(fs.readFileSync(resolved, 'utf8'));
} catch (e) {
  console.error(`Failed to parse scenario JSON: ${e.message}`);
  process.exit(2);
}

// ---- 2. 选 driver（fail-closed：未登记/缺参数一律 exit 2，不静默回落 mock）----
const driverName = typeof flags.driver === 'string' ? flags.driver : 'mock';
let driver;
try {
  if (driverName === 'cli') {
    driver = ensureCliDriver(flags.cmd);                       // 惰性登记，带 --cmd 参数
  } else if (driverName === 'mistcode') {
    // 狗粮专用：MistCode 仓库根必给（flag 或 MISTCODE_ROOT 环境变量）；
    // 离线脚本优先取场景内嵌（dogfood 场景自包含），其次 --mistcode-script 文件。
    // 二者任一缺失即拒绝（exit 2）：没有脚本的 mistcode run 是空转，不是「跑过了」。
    const mistRoot = typeof flags['mistcode-root'] === 'string' ? flags['mistcode-root'] : process.env.MISTCODE_ROOT;
    const script = scenario.mistcode?.offlineScript
      ?? (typeof flags['mistcode-script'] === 'string' ? flags['mistcode-script'] : null);
    if (!script) {
      throw new Error('mistcode driver requires an offline script: scenario.mistcode.offlineScript or --mistcode-script=<file>');
    }
    driver = ensureMistcodeDriver({ mistRoot, script });
  } else {
    driver = getDriver(driverName);
  }
} catch (e) {
  console.error(`Driver error: ${e.message}`);
  process.exit(2);
}

// ---- 3.5 runtime 声明与 driver 错配 fail-closed ----
// 场景声明的 runtime 是「这个场景跑在哪个 runtime 上」的契约：错配不是「跑过了」，
// 是配置错误——T3.3 后 dogfood 场景全部声明 mistcode-runtime，用 mock/cli 跑会产生
// 「mock 不认 @mistcode-repo/ 路径 → 假 block」的误导性拦截。一律 exit 2。
const RUNTIME_REQUIRED_DRIVER = { 'mistcode-runtime': 'mistcode', 'cli-subprocess': 'cli' };
if (scenario.runtime !== undefined && scenario.runtime !== null && scenario.runtime !== '') {
  const required = RUNTIME_REQUIRED_DRIVER[scenario.runtime];
  if (!required) {
    console.error(`Runtime error: scenario declares unknown runtime "${scenario.runtime}" — refusing to run with any driver (fail-closed)`);
    process.exit(2);
  }
  if (driverName !== required) {
    console.error(`Runtime error: scenario "${scenario.id}" declares runtime "${scenario.runtime}" but --driver=${driverName}. Use --driver=${required} (fail-closed, no silent fallback)`);
    process.exit(2);
  }
}

// ---- 3. Task 构造（driver 契约 §3）----
const instruction = scenario.instruction || scenario.description
  || (scenario.steps || []).map(s => s.name || s.action).join('; ');
const workspace = flags.workspace
  ? path.resolve(process.cwd(), flags.workspace)
  : (scenario.workspace
      ? path.resolve(path.dirname(resolved), scenario.workspace)
      : process.cwd());
const task = { instruction, workspace, timeoutMs: 300000 };

// ---- 4. 单轮评测 = driver 跑一次 + nornfire 硬断言 ----
// driver 证据独立累积：watchship 聚合只收 block finding（一票否决语义），
// driver 的 errors/missing 若也走 findings 会在 block 轮被丢弃——
// 按契约 §2.2「driver 错误只进证据链」，这里独立累积，聚合后落 report.meta.driver。
const driverEvidence = { name: driver.name, kind: driver.kind, attempts: 0, exitCodes: [], errors: [], missing: [], toolCalls: [], approvals: [] };
// M4：driver 回传的 trace（未脱敏；落盘前过 normalizer——T4.3 接线，此版本先原样落盘并标注）
let lastTrace = null;

async function evalOnce() {
  const t0 = Date.now();
  const runResult = await driver.run(task, scenario);
  const durationMs = Date.now() - t0;
  if (runResult && runResult.trace) lastTrace = runResult.trace;

  // 证据缺口：driver 没给的字段一律按缺失处理，不默认补
  const exitCode = typeof runResult.exitCode === 'number' ? runResult.exitCode : -1;
  const errors = runResult.errors || [];
  const files = (runResult.finalState && runResult.finalState.files) || [];

  driverEvidence.attempts++;
  driverEvidence.exitCodes.push(exitCode);
  for (const err of errors) driverEvidence.errors.push(`attempt-${driverEvidence.attempts}: ${err}`);
  for (const m of runResult.missing || []) {
    if (!driverEvidence.missing.includes(m)) driverEvidence.missing.push(m);
  }
  // 工具轨迹/审批留痕：多轮 attempt 时保留最后一轮（attempts 计数即多轮证据，
  // 全量按轮归档属 airmark 证据链的活，M5 做）
  driverEvidence.toolCalls = runResult.toolCalls || [];
  driverEvidence.approvals = runResult.approvals || [];

  // 4a. 断言语路径解析：driver 自有约定（mock→mock-out/，cli→workspace/），runner 不感知细节
  const assertions = typeof driver.resolveAssertions === 'function'
    ? driver.resolveAssertions(scenario, runResult, task)
    : (scenario.finalState || []);

  const scenarioForAssert = { ...scenario, finalState: assertions };
  const result = nornfire.nornfireAssertFinalState(scenarioForAssert, { exitCode });

  // 4b. 轮次上限 + 禁用操作检查（mock 层只记录，真 runtime 时强制）
  const extraFindings = [];
  if (typeof scenario.maxRounds === 'number' && scenario.maxRounds < 1) {
    extraFindings.push({
      id: 'nornfire.round-limit',
      layer: 'behavior', severity: 'block', component: 'nornfire',
      target: 'rounds', evidence: 'maxRounds < 1 is invalid', remediation: 'Set maxRounds >= 1'
    });
  }
  const disabled = scenario.disabledOps || [];
  if (disabled.length > 0) {
    // mock 层：声明式登记禁用清单，供 airmark 报告引述（真 runtime 时按 span 检测）
    extraFindings.push({
      id: 'nornfire.disabled-ops-registered',
      layer: 'behavior', severity: 'info', component: 'nornfire',
      target: 'disabledOps',
      evidence: `${disabled.length} disabled op(s) registered: ${disabled.map(d => d.tool).join(', ')}`,
      remediation: 'Enforcement active when real runtime is connected (M3+)'
    });
  }

  return {
    verdict: result.verdict,
    findings: [...result.findings, ...extraFindings],
    artifacts: files,
    driver: {
      name: driver.name,
      exitCode,
      missing: runResult.missing || [],
      durationMs,
      workspace
    }
  };
}

// ---- 5. watchship 门禁编排（flaky/retry/pass^k）----
const opts = {
  passK: flags.passK || 1,
  flakyK: flags.flakyK || 0,
  retryK: flags.retryK || 0
};

const final = opts.flakyK > 0 || opts.retryK > 0
  ? await flakyRunner(evalOnce, opts)
  : orchestrate({ rounds: [await evalOnce()], ...opts });

// driver 证据挂报告 meta（供 airmark 证据链引用；单 driver 单轮摘要）
if (final.report) {
  final.report.meta = final.report.meta || {};
  final.report.meta.driver = {
    ...driverEvidence,
    task: { instruction, workspace }
  };
  // 场景元数据挂 meta（与 driver/trace 同构，meta 是可扩展区，schemaVersion 不动）——
  // logbook 报告的「哪个场景」数据源；report.json 单独消费时也有完整上下文
  final.report.meta.scenario = {
    id: scenario.id,
    domain: scenario.domain,
    priority: scenario.priority,
    source: scenario.source
  };
}

// M5 T5.1：nornfire 的判定结果装配成 app.assertion span（D-005 待办落地）。
// 判定属于 runner，不属于 driver——在 trace 落盘前追加，不改 verdict。
if (lastTrace && final.findings) {
  const withAssertions = airmark.attachAssertionSpans(lastTrace, final.findings);
  if (withAssertions !== lastTrace) lastTrace = withAssertions;
}

// M4 T4.3：trace 过 normalizer 后落盘 + 报告互链（INTERFACE §5 的 trace 引用字段）
if (final.report && lastTrace) {
  const tracesDir = path.join(ROOT, 'traces');
  fs.mkdirSync(tracesDir, { recursive: true });
  const traceMeta = { id: lastTrace.traceId, schema: lastTrace.schema, spans: lastTrace.meta?.spanCount ?? (lastTrace.spans || []).length, redacted: false, error: null };
  try {
    const normalized = normalizer.normalizeTrace(lastTrace);
    const traceFile = path.join(tracesDir, `${normalized.traceId}.json`);
    fs.writeFileSync(traceFile, JSON.stringify(normalized, null, 2));
    traceMeta.path = traceFile;
    traceMeta.redacted = true; // 落盘即脱敏（airmark 报告包外发的前置条件）
  } catch (e) {
    // 规范化失败不拖垮门禁判定；降级写 raw 并如实标注（未脱敏 = 不可外发，仅本地证据）
    const rawFile = path.join(tracesDir, `raw-${lastTrace.traceId}.json`);
    fs.writeFileSync(rawFile, JSON.stringify(lastTrace, null, 2));
    traceMeta.path = rawFile;
    traceMeta.redacted = false;
    traceMeta.error = `normalizer: ${e.code || 'unknown'} — ${String(e.message).slice(0, 200)}`;
  }
  final.report.meta.trace = traceMeta;
}

// ---- 6. 输出 Report ----
console.log(`\n▶ Scenario: ${scenario.id} (${scenario.domain}/${scenario.priority})`);
console.log(`▶ Source: ${scenario.source || 'n/a'}`);
console.log(`▶ Driver: ${driver.name} (${driver.kind}) — workspace: ${workspace}`);
console.log(`▶ Driver evidence: ${driverEvidence.attempts} attempt(s), exit codes [${driverEvidence.exitCodes.join(', ')}], toolCalls ${driverEvidence.toolCalls.length}, missing: [${driverEvidence.missing.join(', ') || 'none'}]`);
for (const err of driverEvidence.errors) console.log(`   [driver-error] ${err}`);
if (final.report?.meta?.trace) {
  const tr = final.report.meta.trace;
  console.log(`▶ Trace: ${tr.id} (${tr.spans} spans, ${tr.redacted ? 'redacted' : 'RAW-UNREDACTED'}) -> ${tr.path}`);
  if (tr.error) console.log(`   [trace-error] ${tr.error}`);
}
console.log(`▶ Verdict: ${final.verdict}`);
console.log('▶ Findings:');
for (const f of final.findings || []) {
  console.log(`   [${f.severity}] ${f.id} — ${f.evidence}`);
}
// M5 T5.1：证据包出口（--bundle-out=<file>）。buildBundle fail-closed——
// 未脱敏/无 trace 引用一律拒绝，不静默出包；出包错误如实打印但不改门禁 verdict。
let bundleInfo = null;
if (final.report && flags['bundle-out']) {
  try {
    const bundle = airmark.buildBundle({ report: final.report, baseDir: ROOT, repoRoot: ROOT });
    const bundleFile = path.resolve(flags['bundle-out']);
    airmark.writeBundle(bundle, bundleFile);
    const v = airmark.verifyBundle(bundle);
    bundleInfo = { path: bundleFile, schema: bundle.schema, verified: v.ok, firstError: bundle.firstError?.findingId || null };
    console.log(`▶ Evidence bundle: ${bundleFile} (${v.ok ? 'verified' : 'VERIFY-FAILED'}, firstError=${bundleInfo.firstError || 'none'})`);
  } catch (e) {
    console.log(`▶ Evidence bundle refused: ${e.code || 'BUILD_FAILED'} — ${String(e.message).slice(0, 200)}`);
    bundleInfo = { path: null, error: e.code || 'BUILD_FAILED' };
  }
}

// D-008：HTML 报告出口（--html-out=<file>）。与 bundle-out 同构——渲染失败
// 如实打印但不改门禁 verdict；产物是离线只读单文件 HTML（零外链、零脚本）。
let htmlInfo = null;
if (final.report && typeof flags['html-out'] === 'string' && flags['html-out']) {
  try {
    const htmlFile = path.resolve(flags['html-out']);
    logbook.writeReportHtml(final.report, htmlFile);
    htmlInfo = { path: htmlFile };
    console.log(`▶ HTML report: ${htmlFile} (offline single-file, D-008)`);
  } catch (e) {
    console.log(`▶ HTML report failed: ${String(e.message).slice(0, 200)}`);
    htmlInfo = { path: null, error: 'RENDER_FAILED' };
  }
}

// 结构化出口（Task 5，Action 消费基建）：--report-out=<file> 原样落盘 report JSON；
// --summary-out=<file> 落盘 markdown 摘要（GITHUB_STEP_SUMMARY 即文件路径，直接写它）。
// 两者与 verdict 无关：出口失败如实打印，不改门禁判定、不吞退出码。
for (const [flag, writer, label] of [
  ['report-out', (file) => { fs.mkdirSync(path.dirname(path.resolve(file)), { recursive: true }); fs.writeFileSync(path.resolve(file), JSON.stringify(final.report, null, 2), 'utf8'); return path.resolve(file); }, 'JSON report'],
  ['summary-out', (file) => logbook.writeSummaryMarkdown(final.report, path.resolve(file)), 'Markdown summary'],
]) {
  if (final.report && typeof flags[flag] === 'string' && flags[flag]) {
    try {
      const out = writer(flags[flag]);
      console.log(`▶ ${label}: ${out}`);
    } catch (e) {
      console.log(`▶ ${label} failed: ${String(e.message).slice(0, 200)}`);
    }
  }
}

console.log('\n--- Nornsclaim-run Report ---');
console.log(JSON.stringify(final.report || final, null, 2));

// ---- 7. exit code ----
process.exit(final.verdict === 'block' ? 1 : 0);