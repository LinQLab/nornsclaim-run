// glossbook — app.* 术语表 v0.1（铁律一：schema 常量单一事实源）
// 口径：INTERFACE.md 是 schema 契约文档，本模块是契约的**常量实现**——代码只许引用这里，
// 不许在各自模块里另写属性名/枚举/规则 id。新命名先登记进本表，再进代码。
// 模块制：nornfire/watchship/mock-agent 为 CommonJS；本包随大流 CJS（ESM 侧默认导入即可用）。
//
// 语义基线（2026-12-01 M4）：OTel api 1.9.1 + sdk-trace-node 2.12.1 实跑校准；
// semconv 1.45.0 无 GEN_AI 属性键 → gen_ai.* 命名由本表定义并钉 commit（铁律五）。

const GLOSSARY_VERSION = '0.1.0';

// ---- 1. span 名与属性名 ----
const SPAN_NAMES = {
  RUN: 'gen_ai.run',           // 根 span：一次 agent 运行（driver 无关）
  TOOL_CALL: 'app.tool_call',  // 工具调用（真实 runtime 轨迹的最小单元）
  APPROVAL: 'app.approval',    // 审批闸口决议（allow/deny 留痕）
  ASSERTION: 'app.assertion'   // 质量层断言结果（预留：M5 airmark 消费）
};

const ATTRIBUTES = {
  // gen_ai.*（GenAI semconv 最小集；本仓无官方键，自定义命名 + commit 钉桩）
  GEN_AI_SYSTEM: 'gen_ai.system',
  GEN_AI_OPERATION: 'gen_ai.operation.name',
  // app.* — run
  SCENARIO_ID: 'app.scenario.id',
  SCENARIO_DOMAIN: 'app.scenario.domain',
  SCENARIO_PRIORITY: 'app.scenario.priority',
  DRIVER_NAME: 'app.driver.name',
  DRIVER_KIND: 'app.driver.kind',
  RUN_INSTRUCTION: 'app.run.instruction',
  RUN_WORKSPACE: 'app.run.workspace',
  RUN_EXIT_CODE: 'app.run.exit_code',
  RUN_DURATION_MS: 'app.run.duration_ms',
  SEMCONV_COMMIT: 'app.semconv.commit',
  TRACE_SCHEMA: 'app.trace.schema_version',
  // app.* — tool call
  TOOL_SEQ: 'app.tool.seq',
  TOOL_NAME: 'app.tool.name',
  TOOL_STATUS: 'app.tool.status',
  TOOL_DURATION_MS: 'app.tool.duration_ms',
  TOOL_ARGS: 'app.tool.args',
  // app.* — approval
  APPROVAL_CALL_ID: 'app.approval.call_id',
  APPROVAL_DECISION: 'app.approval.decision',
  // app.* — assertion（预留）
  ASSERTION_ID: 'app.assertion.id',
  ASSERTION_RESULT: 'app.assertion.result'
};

// ---- 2. 枚举（与 nornfire/watchship 现行实现一一对应；对不上就是 bug，测试把守）----
const ENUMS = {
  VERDICT: ['pass', 'warn', 'block'],
  SEVERITY: ['block', 'warn', 'info'],
  TOOL_STATUS: ['ok', 'error'],
  // dewpoint.mjs 实测出现过的 decision + 兜底 unknown
  APPROVAL_DECISION: ['auto_approved', 'allow_once', 'denied', 'rejected', 'unknown']
};

// ---- 3. finding 规则 id 命名空间（新规则先登记再进代码）----
const RULE_IDS = {
  PREFIX_NORNFIRE: 'nornfire.assert.',
  PREFIX_WATCHSHIP: 'watchship.',
  PREFIX_DRIVER: 'driver.',
  KNOWN: [
    'nornfire.assert.final-state',
    'nornfire.round-limit',
    'nornfire.disabled-ops-registered',
    'watchship.flaky-tier',
    'watchship.unstable',
    'watchship.score-slide',
    'watchship.retry-passed'
  ]
};

// ---- 4. 脱敏规则（recorder/normalizer 共用同一份；security-and-hardening：secret 不进可外发证据）----
const REDACTION = {
  PLACEHOLDER: '[REDACTED]',
  // key 黑名单：命中（大小写不敏感子串）即整值替换——tool args 是对象时逐键走查
  SENSITIVE_KEYS: [
    'token', 'password', 'passphrase', 'secret', 'apikey', 'api_key',
    'authorization', 'credential', 'private_key', 'session_key', 'cookie'
  ],
  // 值模式：疑似凭证的字符串形态（无论 key 是否命中都查）
  VALUE_PATTERNS: [
    { name: 'bearer', pattern: /bearer\s+[A-Za-z0-9._-]+/i },
    { name: 'key-value-credential', pattern: /\b(?:passphrase|password|api[_-]?key|secret|token)\s*[:=]\s*\S+/i },
    { name: 'openai-style-key', pattern: /\bsk-[A-Za-z0-9]{20,}/ },
    { name: 'jwt', pattern: /\bey[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/ },
    { name: 'long-hex-secret', pattern: /\b[a-f0-9]{40,}\b/i }
  ],
  // 超长值截断（防 trace 体积失控，也缩小信息面；截断记号可被 normalizer 还原识别）
  MAX_VALUE_LEN: 4096,
  TRUNCATE_MARKER: '...[truncated]'
};

// ---- 5. semconv 钉桩（铁律五：改名 = 破坏性变更）----
const SEMCONV = {
  PIN: 'semantic-conventions@1.45.0',
  NOTE: 'GenAI semconv 上游 Development；本仓以 1.45.0 为命名基线，属性改名按破坏性变更处理'
};

// ---- schema 标识（与 INTERFACE.md §1 对齐；M5 补证据包）----
const TRACE_SCHEMA = { ID: 'nornpass-trace', VERSION: '0.1.0' };
const REPORT_SCHEMA = { ID: 'nornpass-report', VERSION: '0.1.0' };
const EVIDENCE_SCHEMA = { ID: 'nornpass-evidence', VERSION: '0.1.0' };
const SCHEMA_VERSIONS = Object.freeze({
  report: REPORT_SCHEMA.VERSION,
  trace: TRACE_SCHEMA.VERSION,
  scenario: '0.1',
  driver: '0.1',
  evidence: EVIDENCE_SCHEMA.VERSION
});
// airmark 错误码（INTERFACE §7.1；fail-closed 不让未脱敏证据外发）
const AIRMARK_ERRORS = Object.freeze([
  'REPORT_SCHEMA_UNSUPPORTED', 'TRACE_REF_MISSING', 'TRACE_NOT_REDACTED',
  'TRACE_FILE_INVALID', 'TRACE_PAYLOAD_UNREDACTED'
]);

function loadGlossary() {
  // 深冻结：术语表是契约，运行时不许被顺手改
  return Object.freeze({
    GLOSSARY_VERSION,
    SPAN_NAMES: Object.freeze({ ...SPAN_NAMES }),
    ATTRIBUTES: Object.freeze({ ...ATTRIBUTES }),
    ENUMS: Object.freeze({
      VERDICT: Object.freeze([...ENUMS.VERDICT]),
      SEVERITY: Object.freeze([...ENUMS.SEVERITY]),
      TOOL_STATUS: Object.freeze([...ENUMS.TOOL_STATUS]),
      APPROVAL_DECISION: Object.freeze([...ENUMS.APPROVAL_DECISION])
    }),
    RULE_IDS: Object.freeze({
      ...RULE_IDS,
      KNOWN: Object.freeze([...RULE_IDS.KNOWN])
    }),
    REDACTION: Object.freeze({
      ...REDACTION,
      SENSITIVE_KEYS: Object.freeze([...REDACTION.SENSITIVE_KEYS]),
      VALUE_PATTERNS: Object.freeze(REDACTION.VALUE_PATTERNS.map((r) => Object.freeze({ ...r })))
    }),
    SEMCONV: Object.freeze({ ...SEMCONV }),
    TRACE_SCHEMA: Object.freeze({ ...TRACE_SCHEMA }),
    REPORT_SCHEMA: Object.freeze({ ...REPORT_SCHEMA }),
    EVIDENCE_SCHEMA: Object.freeze({ ...EVIDENCE_SCHEMA }),
    SCHEMA_VERSIONS: Object.freeze({ ...SCHEMA_VERSIONS }),
    AIRMARK_ERRORS: Object.freeze([...AIRMARK_ERRORS])
  });
}

module.exports = {
  GLOSSARY_VERSION,
  SPAN_NAMES,
  ATTRIBUTES,
  ENUMS,
  RULE_IDS,
  REDACTION,
  SEMCONV,
  TRACE_SCHEMA,
  REPORT_SCHEMA,
  EVIDENCE_SCHEMA,
  SCHEMA_VERSIONS,
  AIRMARK_ERRORS,
  loadGlossary
};