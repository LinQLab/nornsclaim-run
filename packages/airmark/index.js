// airmark — 适航证：把判定报告 + trace + 版本 profile 封成可分享证据包（D-003 五模块之一）
// 契约唯一事实源：docs/INTERFACE.md §7（nornpass-evidence/0.1.0）。常量只引 glossbook（铁律一）。
// v1 护栏（铁律八）：只做「封包 + 校验 + 第一错定位」，不做查询/聚合/可视化/LLM 评分。
//
// 外发纪律（D-005 第 3 条）：TRACE_NOT_REDACTED / TRACE_PAYLOAD_UNREDACTED 一律 fail-closed，
// 未脱敏证据绝不进包——摘要只防篡改、不保密；消费方重算 bundleSha256 自行校验。

'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { execFileSync } = require('child_process');
const G = require('../glossbook');

const AIRMARK_VERSION = '0.1.0';

class AirMarkError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'AirMarkError';
    this.code = code;
  }
}

// canonical JSON：键排序 + 无空白——摘要可跨实现重算（报告/ trace 消费方用任何语言都能验）
function stableClone(value) {
  if (Array.isArray(value)) return value.map(stableClone);
  if (value && typeof value === 'object') {
    const out = {};
    for (const key of Object.keys(value).sort()) out[key] = stableClone(value[key]);
    return out;
  }
  return value;
}

function canonicalString(value) {
  return JSON.stringify(stableClone(value));
}

function sha256(value) {
  return crypto.createHash('sha256').update(canonicalString(value)).digest('hex');
}

function findRootSpan(trace) {
  const spans = (trace && trace.spans) || [];
  return spans.find((s) => s && s.name === G.SPAN_NAMES.RUN) || null;
}

function gitHead(repoRoot) {
  try {
    return execFileSync('git', ['rev-parse', 'HEAD'], {
      cwd: repoRoot, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: 3000
    }).trim() || null;
  } catch {
    return null; // 无 git 不阻塞出包（如 CI 只拿到 source tarball）
  }
}

function runnerVersion(repoRoot) {
  try {
    const pkg = JSON.parse(fs.readFileSync(path.join(repoRoot, 'packages/runner/package.json'), 'utf8'));
    return pkg.version || null;
  } catch {
    return null;
  }
}

function resolveTracePath(tracePath, baseDir) {
  if (!tracePath || typeof tracePath !== 'string') {
    throw new AirMarkError('TRACE_REF_MISSING', 'report.meta.trace.path is empty');
  }
  const resolved = path.isAbsolute(tracePath) ? tracePath : path.resolve(baseDir || process.cwd(), tracePath);
  // 相对路径不许逃出 baseDir（导入外部报告时 baseDir = 用户显式给的目录）
  if (!path.isAbsolute(tracePath) && baseDir) {
    const base = path.resolve(baseDir);
    if (resolved !== base && !resolved.startsWith(base + path.sep)) {
      throw new AirMarkError('TRACE_FILE_INVALID', 'trace path escapes baseDir (refuse traversal)');
    }
  }
  return resolved;
}

/**
 * 给 trace 追加 app.assertion span（M5 D-005 待办落地：质量层断言结果进证据链）。
 * 断言判定属于 runner/nornfire，不属于 driver——所以在 trace 落盘前由 runner 装配。
 * 不改判定，只把已有 finding 映射成 span；返回 trace 浅拷贝，原对象不动。
 */
function attachAssertionSpans(trace, findings) {
  if (!trace || !Array.isArray(trace.spans)) return trace;
  const root = findRootSpan(trace);
  if (!root) return trace;
  const existing = new Set(trace.spans
    .filter((s) => s && s.name === G.SPAN_NAMES.ASSERTION)
    .map((s) => String(s.attributes?.[G.ATTRIBUTES.ASSERTION_ID] || '')));
  const added = [];
  for (const f of findings || []) {
    const id = String(f.id || '');
    if (!id || existing.has(id)) continue;
    const spanId = crypto.createHash('sha1').update(`${trace.traceId}:assertion:${id}`).digest('hex').slice(0, 16);
    added.push({
      name: G.SPAN_NAMES.ASSERTION,
      spanId,
      traceId: trace.traceId,
      parentSpanId: root.spanId,
      kind: 'internal',
      startTime: root.startTime,
      endTime: root.endTime,
      attributes: {
        [G.ATTRIBUTES.ASSERTION_ID]: id,
        [G.ATTRIBUTES.ASSERTION_RESULT]: String(f.severity === 'info' ? 'pass' : (f.severity || 'unknown'))
      },
      events: [],
      status: { code: f.severity === 'block' ? 2 : 0, message: String(f.severity || '') }
    });
    existing.add(id);
  }
  if (added.length === 0) return trace;
  // 保持 recorder 的「根在前」顺序（INTERFACE §5.1）：assertion span 插在根 span 之后
  const rootIndex = trace.spans.findIndex((s) => s && s.name === G.SPAN_NAMES.RUN);
  const insertAt = rootIndex >= 0 ? rootIndex + 1 : 0;
  const merged = trace.spans.slice();
  merged.splice(insertAt, 0, ...added);
  return {
    ...trace,
    spans: merged,
    meta: { ...trace.meta, spanCount: (trace.meta?.spanCount ?? trace.spans.length) + added.length }
  };
}

function firstErrorFrom(report, trace) {
  const findings = (report.findings || []).slice();
  // 第一错 = 第一个 block；没有 block 时取第一个 warn（warn 是软错，仍值得定位）；全 info → null
  const finding = findings.find((f) => f.severity === 'block') || findings.find((f) => f.severity === 'warn');
  if (!finding) return null;

  const spans = (trace && trace.spans) || [];
  const assertionSpan = spans.find((s) => s && s.name === G.SPAN_NAMES.ASSERTION
    && String(s.attributes?.[G.ATTRIBUTES.ASSERTION_ID] || '') === String(finding.id));

  const evidence = String(finding.evidence || '');
  // 只从 evidence 里抽真实出现的绝对路径，不猜、不拼（nornfire §2.1 可定位性约定）
  const artifactPath = (evidence.match(/([A-Za-z]:[\\/][^\s"']+|(?:\/[\w.-]+){2,})/g) || []).pop() || null;
  const exitCodes = (report.meta?.driver?.exitCodes || []);
  return {
    findingId: String(finding.id),
    severity: String(finding.severity),
    target: String(finding.target || ''),
    evidence,
    remediation: String(finding.remediation || ''),
    traceSpanId: assertionSpan ? assertionSpan.spanId : null,
    driverExitCode: exitCodes.length ? exitCodes[exitCodes.length - 1] : null,
    artifactPath
  };
}

/**
 * buildBundle({ report, trace, tracePath?, baseDir?, repoRoot?, now? }) → nornpass-evidence/0.1.0
 * trace 可由调用方直接传（runner in-memory），或从 report.meta.trace.path 读（CLI import）。
 * 失败一律抛 AirMarkError(code, message)——错误语义单一，见 INTERFACE §7.1。
 */
function buildBundle(options = {}) {
  const { report, baseDir, repoRoot } = options;
  if (!report || typeof report !== 'object') {
    throw new AirMarkError('REPORT_SCHEMA_UNSUPPORTED', 'report is not an object');
  }
  if (report.schemaVersion !== G.REPORT_SCHEMA.VERSION
    || !G.ENUMS.VERDICT.includes(report.verdict)) {
    throw new AirMarkError('REPORT_SCHEMA_UNSUPPORTED',
      `expected ${G.REPORT_SCHEMA.ID}/${G.REPORT_SCHEMA.VERSION} with legal verdict`);
  }

  const ref = report.meta && report.meta.trace;
  if (!ref || !ref.id) {
    throw new AirMarkError('TRACE_REF_MISSING', 'report.meta.trace missing — driver produced no trace');
  }
  if (ref.redacted !== true || ref.error) {
    throw new AirMarkError('TRACE_NOT_REDACTED', `trace is not cleared for export: ${ref.error || 'redacted != true'}`);
  }

  let trace = options.trace;
  if (!trace) {
    const file = resolveTracePath(ref.path, baseDir);
    let text;
    try { text = fs.readFileSync(file, 'utf8'); } catch {
      throw new AirMarkError('TRACE_FILE_INVALID', `cannot read trace file: ${file}`);
    }
    try { trace = JSON.parse(text); } catch {
      throw new AirMarkError('TRACE_FILE_INVALID', 'trace file is not valid JSON');
    }
  }
  if (!trace || trace.schema !== `${G.TRACE_SCHEMA.ID}/${G.TRACE_SCHEMA.VERSION}` || !Array.isArray(trace.spans)) {
    throw new AirMarkError('TRACE_FILE_INVALID', 'trace schema mismatch or no spans');
  }
  if (trace.traceId !== ref.id) {
    throw new AirMarkError('TRACE_FILE_INVALID', `trace id mismatch: ${trace.traceId} != ${ref.id}`);
  }
  // 二次校验：文件内容本身也必须声明已脱敏（防文件被替换成 raw）
  if (trace.meta && trace.meta.redacted !== true) {
    throw new AirMarkError('TRACE_PAYLOAD_UNREDACTED', 'trace payload meta.redacted !== true');
  }
  if (trace.meta && trace.meta.error) {
    throw new AirMarkError('TRACE_PAYLOAD_UNREDACTED', `trace payload carries error: ${trace.meta.error}`);
  }

  const root = findRootSpan(trace);
  const rootRepo = repoRoot || options.baseDir || process.cwd();
  const profile = {
    nornsclaimVersion: options.nornsclaimVersion || runnerVersion(rootRepo),
    gitCommit: options.gitCommit !== undefined ? options.gitCommit : gitHead(rootRepo),
    schemaVersions: { ...G.SCHEMA_VERSIONS },
    semconv: (root && root.attributes?.[G.ATTRIBUTES.SEMCONV_COMMIT]) || null,
    driver: {
      name: (report.meta?.driver && report.meta.driver.name) || null,
      kind: (report.meta?.driver && report.meta.driver.kind) || null
    },
    scenario: trace.meta?.scenario || { id: null, domain: null, priority: null }
  };

  const bundle = {
    schema: `${G.EVIDENCE_SCHEMA.ID}/${G.EVIDENCE_SCHEMA.VERSION}`,
    createdAt: options.now || new Date().toISOString(),
    airmarkVersion: AIRMARK_VERSION,
    verdict: report.verdict,
    profile,
    firstError: firstErrorFrom(report, trace),
    report,
    trace,
    integrity: {
      reportSha256: sha256(report),
      traceSha256: sha256(trace)
    }
  };
  bundle.integrity.bundleSha256 = sha256(bundle);
  return bundle;
}

/** 校验证据包：重算摘要 + 复核脱敏声明。返回 {ok, errors[]}，不抛。 */
function verifyBundle(bundle) {
  const errors = [];
  if (!bundle || bundle.schema !== `${G.EVIDENCE_SCHEMA.ID}/${G.EVIDENCE_SCHEMA.VERSION}`) {
    return { ok: false, errors: ['EVIDENCE_SCHEMA_UNSUPPORTED'] };
  }
  const expected = bundle.integrity && bundle.integrity.bundleSha256;
  const clone = { ...bundle, integrity: { ...(bundle.integrity || {}) } };
  delete clone.integrity.bundleSha256;
  if (!expected || sha256(clone) !== expected) errors.push('BUNDLE_SHA256_MISMATCH');
  if (bundle.report && bundle.integrity && sha256(bundle.report) !== bundle.integrity.reportSha256) {
    errors.push('REPORT_SHA256_MISMATCH');
  }
  if (bundle.trace && bundle.integrity && sha256(bundle.trace) !== bundle.integrity.traceSha256) {
    errors.push('TRACE_SHA256_MISMATCH');
  }
  if (bundle.trace?.meta?.redacted !== true) errors.push('TRACE_PAYLOAD_UNREDACTED');
  if (bundle.verdict && bundle.report && bundle.verdict !== bundle.report.verdict) errors.push('VERDICT_MISMATCH');
  return { ok: errors.length === 0, errors };
}

function writeBundle(bundle, filePath) {
  if (path.dirname(filePath)) fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, JSON.stringify(bundle, null, 2));
  return filePath;
}

module.exports = {
  AIRMARK_VERSION,
  AirMarkError,
  attachAssertionSpans,
  buildBundle,
  firstErrorFrom,
  resolveTracePath,
  verifyBundle,
  writeBundle,
  canonicalString,
  sha256
};
