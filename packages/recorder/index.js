// recorder — 最小埋点 SDK（M4 T4.2）
// 定位（铁律八护栏）：只做「最小公共格式 + 最小 SDK」——span 捕获 + trace JSON 序列化。
// 不接外部 exporter（Langfuse/OTLP 导出 v1 后议）；查询/聚合/可视化/评分不是 v1。
// 模块制：CJS（与 nornfire/watchship 同构）；ESM driver 默认导入即可用。
// 底座：@opentelemetry/api 1.9.1 + sdk-trace-node 2.12.1（examples/otel-hello 实跑校准）：
//   - span processor 走构造函数 spanProcessors（2.x 移除实例 addSpanProcessor）
//   - 上下文传播用 api.trace.setSpan(ctx, span)（api.setSpan 不存在）
//   - 子 span 经 api.context.with 自动继承父级（SDK 读 ACTIVE_CONTEXT）
//
// 纪律：recorder 任何方法都不许把异常抛进 driver 主流程（埋点失败 ≠ 运行失败）。
// 进程级全局注册标记（见 createRecorder 内的 register 说明）
let globalRegistered = false;
const { NodeTracerProvider, InMemorySpanExporter, SimpleSpanProcessor } = require('@opentelemetry/sdk-trace-node');
const api = require('@opentelemetry/api');
const G = require('../glossbook');

/**
 * 创建 recorder 实例
 * @param {object} [opts]
 * @param {string} [opts.serviceName] - 服务名（trace meta）
 * @param {string} [opts.tracerName] - tracer 名
 * @param {string} [opts.tracerVersion]
 */
function createRecorder({ serviceName = 'nornsclaim-run', tracerName = 'nornsclaim-run-recorder', tracerVersion = G.GLOSSARY_VERSION } = {}) {
  const exporter = new InMemorySpanExporter();
  const provider = new NodeTracerProvider({ spanProcessors: [new SimpleSpanProcessor(exporter)] });
  // 必须注册全局（ContextManager + provider）：否则 api.context.with/setSpan 是 no-op，
  // 子 span 全部丢父级（实测：parentSpanId 全 ROOT）。每进程只注册一次——同进程第二个
  // recorder 共享同一个全局 context manager，自身 tracer 照常产出 span。
  if (!globalRegistered) {
    try { provider.register(); globalRegistered = true; } catch { /* 已被别的 provider 注册过 */ }
  }
  const tracer = provider.getTracer(tracerName, tracerVersion);

  const HR_TO_ISO = (hrtime) => new Date(hrtime[0] * 1000 + hrtime[1] / 1e6).toISOString();

  /** span 导出成纯 JSON（只保留契约字段；不泄露 SDK 内部对象） */
  function dumpSpan(s) {
    return {
      name: s.name,
      spanId: s.spanContext().spanId,
      traceId: s.spanContext().traceId,
      parentSpanId: s.parentSpanContext ? s.parentSpanContext.spanId : null,
      kind: s.kind, // 0 = INTERNAL（v1 只用 internal）
      startTime: HR_TO_ISO(s.startTime),
      endTime: s.endTime ? HR_TO_ISO(s.endTime) : null,
      attributes: s.attributes,
      events: s.events.map((e) => ({ name: e.name, time: HR_TO_ISO(e.time), attributes: e.attributes })),
      status: { code: s.status.code, message: s.status.message }
    };
  }

  return {
    name: 'recorder',
    provider,

    /**
     * 开一次运行的根 span（gen_ai.run）
     * @returns {object} runHandle（不透明，driver 只许透传给本 recorder 的其它方法）
     */
    startRun(meta = {}) {
      try {
        const span = tracer.startSpan(G.SPAN_NAMES.RUN);
        if (meta.instruction !== undefined) span.setAttribute(G.ATTRIBUTES.RUN_INSTRUCTION, String(meta.instruction));
        span.setAttribute(G.ATTRIBUTES.SEMCONV_COMMIT, G.SEMCONV.PIN);
        span.setAttribute(G.ATTRIBUTES.TRACE_SCHEMA, `${G.TRACE_SCHEMA.ID}/${G.TRACE_SCHEMA.VERSION}`);
        for (const [k, v] of Object.entries({
          [G.ATTRIBUTES.SCENARIO_ID]: meta.scenarioId,
          [G.ATTRIBUTES.SCENARIO_DOMAIN]: meta.domain,
          [G.ATTRIBUTES.SCENARIO_PRIORITY]: meta.priority,
          [G.ATTRIBUTES.DRIVER_NAME]: meta.driverName,
          [G.ATTRIBUTES.DRIVER_KIND]: meta.driverKind,
          [G.ATTRIBUTES.RUN_WORKSPACE]: meta.workspace,
          [G.ATTRIBUTES.GEN_AI_SYSTEM]: meta.driverName
        })) {
          if (v !== undefined && v !== null) span.setAttribute(k, String(v));
        }
        return { span, meta, ended: false };
      } catch (e) {
        return { span: null, meta, ended: false, failed: String(e && e.message) };
      }
    },

    /**
     * 记录一个工具调用 span（app.tool_call，run 的子 span）
     */
    recordToolCall(runHandle, call = {}) {
      if (!runHandle || runHandle.failed || !runHandle.span) return null;
      try {
        let child = null;
        api.context.with(api.trace.setSpan(api.context.active(), runHandle.span), () => {
          child = tracer.startSpan(G.SPAN_NAMES.TOOL_CALL);
          if (call.seq !== undefined) child.setAttribute(G.ATTRIBUTES.TOOL_SEQ, Number(call.seq));
          if (call.name !== undefined) child.setAttribute(G.ATTRIBUTES.TOOL_NAME, String(call.name));
          if (call.status !== undefined) child.setAttribute(G.ATTRIBUTES.TOOL_STATUS, String(call.status));
          if (call.durationMs !== undefined) child.setAttribute(G.ATTRIBUTES.TOOL_DURATION_MS, Number(call.durationMs));
          if (call.args !== undefined) {
            // args 原样 JSON 化（可能含 agent 写的文件内容）——脱敏在 normalizer 边界统一执行；
            // 纯内存对象，不落盘前不过 redact（raw 证据只活在进程内，见 CONTRACT/INTERFACE §5）。
            let argsStr;
            try { argsStr = JSON.stringify(call.args); } catch { argsStr = String(call.args); }
            child.setAttribute(G.ATTRIBUTES.TOOL_ARGS, argsStr.length > G.REDACTION.MAX_VALUE_LEN
              ? argsStr.slice(0, G.REDACTION.MAX_VALUE_LEN) + G.REDACTION.TRUNCATE_MARKER
              : argsStr);
          }
          child.end();
        });
        return child;
      } catch (e) {
        return null;
      }
    },

    /**
     * 记录一个审批决议 span（app.approval，run 的子 span）
     */
    recordApproval(runHandle, approval = {}) {
      if (!runHandle || runHandle.failed || !runHandle.span) return null;
      try {
        let child = null;
        api.context.with(api.trace.setSpan(api.context.active(), runHandle.span), () => {
          child = tracer.startSpan(G.SPAN_NAMES.APPROVAL);
          if (approval.callId !== undefined) child.setAttribute(G.ATTRIBUTES.APPROVAL_CALL_ID, String(approval.callId));
          if (approval.decision !== undefined) child.setAttribute(G.ATTRIBUTES.APPROVAL_DECISION, String(approval.decision));
          child.end();
        });
        return child;
      } catch (e) {
        return null;
      }
    },

    /**
     * 结束运行并导出 trace JSON（async：等 span processor flush）
     * @returns {Promise<object>} trace（nornpass-trace/0.1.0 结构；recorder 侧未脱敏——normalizer 的活）
     */
    async endRun(runHandle, outcome = {}) {
      try {
        if (!runHandle || runHandle.failed || !runHandle.span) {
          process.stderr.write('[recorder] endRun: no usable run handle (startRun failed earlier?)\n');
          return null;
        }
        if (!runHandle.ended) {
          if (outcome.exitCode !== undefined) runHandle.span.setAttribute(G.ATTRIBUTES.RUN_EXIT_CODE, Number(outcome.exitCode));
          if (outcome.durationMs !== undefined) runHandle.span.setAttribute(G.ATTRIBUTES.RUN_DURATION_MS, Number(outcome.durationMs));
          if (outcome.status === 'error') runHandle.span.setStatus({ code: 2, message: 'run error' });
          runHandle.span.end();
          runHandle.ended = true;
        }
        await provider.forceFlush();
        const spans = exporter.getFinishedSpans().map(dumpSpan);
        if (spans.length === 0) {
          process.stderr.write('[recorder] endRun: 0 finished spans (span not ended or processor not attached)\n');
          return null;
        }
        const traceId = spans[0].traceId;
        return {
          schema: `${G.TRACE_SCHEMA.ID}/${G.TRACE_SCHEMA.VERSION}`,
          traceId,
          exportedAt: new Date().toISOString(),
          service: { name: serviceName },
          meta: {
            semconvCommit: G.SEMCONV.PIN,
            scenario: {
              id: runHandle.meta.scenarioId,
              domain: runHandle.meta.domain,
              priority: runHandle.meta.priority
            },
            driver: { name: runHandle.meta.driverName, kind: runHandle.meta.driverKind },
            spanCount: spans.length
          },
          spans: spans.slice().sort((a, b) => (a.startTime > b.startTime ? -1 : a.startTime < b.startTime ? 1 : 0)) // startTime 倒序，根 span 收尾在末位；tie 保序（比较器必须一致——恒 -1 则同一毫秒未定义，实测抓到 flaky）
        };
      } catch (e) {
        // 埋点失败不许冒充运行失败；但留痕——否则「trace 静默消失」不可排查
        process.stderr.write(`[recorder] endRun failed: ${String(e && e.message).slice(0, 300)}\n`);
        return null;
      }
    },

    async shutdown() {
      // 底座陷阱（实测 @opentelemetry/sdk-trace 2.12.1）：
      // InMemorySpanExporter.shutdown() 会清空 _finishedSpans——只能在「不再读取 spans」之后调用。
      // driver 每 run 一个 recorder、进程结束即回收，不调用本方法。
      try { await provider.shutdown(); } catch { /* 关闭失败不影响主流程 */ }
    }
  };
}

module.exports = { createRecorder };