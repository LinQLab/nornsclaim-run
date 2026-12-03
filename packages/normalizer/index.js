// normalizer — trace 规范化（M4 T4.3）
// 职责三件事（都为了「换后端零改埋点」）：
//   1. 钉桩校验：semconvCommit 必填（铁律五）；schema 不识别的 trace 拒绝处理（fail-closed）
//   2. 漂移映射：DRIFT_MAP 把上游/历史属性名映射到 glossbook 现行命名（v0.1 无历史债，机制先行）
//   3. 脱敏：deep redact——key 黑名单 + 值模式 + 截断（与 recorder 共用 glossbook 规则，
//      这里是统一出口：落盘的 trace 一律过这里，redact 幂等）
// 模块制：CJS。错误语义：抛 NormalizerError（code 字段），调用方按码处理。
const G = require('../glossbook');

const NORMALIZER_VERSION = '0.1.0';

class NormalizerError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'NormalizerError';
    this.code = code;
  }
}

// ---- 漂移映射（旧名 → 现行 glossbook 命名）----
// v0.1：nornsclaim-run 自建 trace 格式首日上线，无历史债；此表留给上游 semconv 改名与
// 未来版本迁移。新增条目必须同时进 glossbook.ATTRIBUTES（单一事实源）。
const DRIFT_MAP = {
  // 示例条目（v0.1 无实际债务，测试用）：
  // 'app.tool.argsJson': G.ATTRIBUTES.TOOL_ARGS
};

// ---- 脱敏引擎（glossbook 规则的执行体；recorder/normalizer 共用规则）----
function keyIsSensitive(key) {
  const lower = String(key).toLowerCase();
  return G.REDACTION.SENSITIVE_KEYS.some((k) => lower.includes(k));
}

/** 值模式查杀：命中即整串替换占位符（宁可错杀不可漏杀——这是可外发证据）。
 *  注意必须全局替换：同一种子形态（如 passphrase: x）可能在一段内容里出现多次，
 *  单次 replace 只杀第一处（实测漏过第二处 passphrase）。 */
function redactStringValue(value) {
  let out = value;
  for (const rule of G.REDACTION.VALUE_PATTERNS) {
    const globalPattern = new RegExp(rule.pattern.source, rule.pattern.flags.includes('g') ? rule.pattern.flags : `${rule.pattern.flags}g`);
    out = out.replace(globalPattern, G.REDACTION.PLACEHOLDER);
  }
  if (out.length > G.REDACTION.MAX_VALUE_LEN) {
    out = out.slice(0, G.REDACTION.MAX_VALUE_LEN) + G.REDACTION.TRUNCATE_MARKER;
  }
  return out;
}

/** 深递归脱敏：对象逐键、数组逐项、字符串走值模式 */
function redactValue(value, keyHint) {
  if (value === null || value === undefined) return value;
  if (keyHint !== undefined && keyIsSensitive(keyHint)) return G.REDACTION.PLACEHOLDER;
  if (typeof value === 'string') return redactStringValue(value);
  if (Array.isArray(value)) return value.map((v) => redactValue(v));
  if (typeof value === 'object') {
    const out = {};
    for (const [k, v] of Object.entries(value)) out[k] = redactValue(v, k);
    return out;
  }
  return value; // number/boolean 原样
}

/**
 * 属性深脱敏。特殊处理 app.tool.args：它是 JSON 字符串，解析后逐键脱敏再序列化
 * ——agent 写的文件内容全在这里，是 trace 里最大的信息面。
 */
function redactAttributes(attributes) {
  const out = {};
  for (const [k, v] of Object.entries(attributes || {})) {
    if (k === G.ATTRIBUTES.TOOL_ARGS && typeof v === 'string') {
      let parsed = null;
      try { parsed = JSON.parse(v); } catch { /* 非 JSON 按普通字符串处理 */ }
      out[k] = parsed !== null && typeof parsed === 'object'
        ? JSON.stringify(redactValue(parsed))
        : redactStringValue(v);
      continue;
    }
    out[k] = keyIsSensitive(k) ? G.REDACTION.PLACEHOLDER : redactValue(v);
  }
  return out;
}

function redactSpan(span) {
  return {
    ...span,
    attributes: redactAttributes(span.attributes),
    events: (span.events || []).map((e) => ({ ...e, attributes: redactAttributes(e.attributes) }))
  };
}

// ---- trace 规范化 ----
const KNOWN_ATTR_NAMES = new Set(Object.values(G.ATTRIBUTES));

/**
 * 规范化一条 trace（脱敏 + 漂移映射 + 钉桩校验）
 * @param {object} trace - recorder 产出的 nornpass-trace JSON
 * @param {object} [opts]
 * @param {boolean} [opts.redact=true] - 脱敏开关（仅测试/调试可关；落盘路径永为 true）
 * @returns {object} 规范化后的 trace（新对象，不改入残）
 */
function normalizeTrace(trace, { redact = true } = {}) {
  if (!trace || typeof trace !== 'object') throw new NormalizerError('TRACE_INVALID', 'trace must be an object');
  if (typeof trace.schema !== 'string' || !trace.schema.startsWith(`${G.TRACE_SCHEMA.ID}/`)) {
    throw new NormalizerError('TRACE_SCHEMA_UNKNOWN', `unsupported trace schema: ${trace.schema}`);
  }
  if (!Array.isArray(trace.spans) || trace.spans.length === 0) {
    throw new NormalizerError('TRACE_NO_SPANS', 'trace has no spans');
  }

  const driftApplied = [];
  const unknownAttributes = new Set();

  const spans = trace.spans.map((span) => {
    // 1. 漂移映射 + 词汇登记
    const attributes = {};
    for (const [k, v] of Object.entries(span.attributes || {})) {
      let name = k;
      if (DRIFT_MAP[k] && DRIFT_MAP[k] !== k) {
        driftApplied.push(`${k} -> ${DRIFT_MAP[k]}`);
        name = DRIFT_MAP[k];
      }
      attributes[name] = v;
      if (!KNOWN_ATTR_NAMES.has(name)) unknownAttributes.add(name);
    }
    // 2. 脱敏（统一出口）
    const redacted = redact ? redactSpan({ ...span, attributes }) : { ...span, attributes };
    return redacted;
  });

  // 3. 钉桩校验（run span 必带 semconvCommit；缺 = 不可回放的野 trace）
  const runSpan = spans.find((s) => s.name === G.SPAN_NAMES.RUN);
  if (!runSpan) throw new NormalizerError('TRACE_NO_ROOT', 'trace missing gen_ai.run root span');
  if (redact && runSpan.attributes[G.ATTRIBUTES.SEMCONV_COMMIT] === undefined) {
    throw new NormalizerError('SEMCONV_UNPINNED', 'run span missing app.semconv.commit — refuse to normalize (铁律五)');
  }

  // 根在前（INTERFACE §5.1）：recorder 按结束时间倒序导出，子 span 会排在根之前；
  // normalizer 是统一落盘出口，在这里把根置顶，下游 airmark/质量层可假设 spans[0] = 根。
  const orderedSpans = [runSpan, ...spans.filter((s) => s !== runSpan)];

  return {
    ...trace,
    spans: orderedSpans,
    meta: {
      ...trace.meta,
      normalized: true,
      normalizerVersion: NORMALIZER_VERSION,
      redacted: !!redact,
      driftApplied,
      unknownAttributes: [...unknownAttributes]
    }
  };
}

module.exports = {
  NormalizerError,
  NORMALIZER_VERSION,
  DRIFT_MAP,
  redactValue,
  redactStringValue,
  redactAttributes,
  redactSpan,
  normalizeTrace
};