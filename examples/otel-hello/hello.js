// OTel hello-world（铁律三：封装前先跑通底座）
// 目的：证明本仓库 node_modules 里的 @opentelemetry/{api,sdk-trace-node,sdk-trace-base}
// 能原生产 span（属性 + 事件 + 父子上下文）并导出，然后才允许 recorder 封装它。
// 跑法：node examples/otel-hello/hello.js
const { NodeTracerProvider, InMemorySpanExporter, SimpleSpanProcessor } = require('@opentelemetry/sdk-trace-node');
const api = require('@opentelemetry/api');

const exporter = new InMemorySpanExporter();
// sdk-trace-node 2.x：span processor 走构造函数配置（废弃了实例 addSpanProcessor）
const provider = new NodeTracerProvider({ spanProcessors: [new SimpleSpanProcessor(exporter)] });
provider.register(); // 注册为全局 tracer provider（recorder 依赖同一机制）

const tracer = api.trace.getTracer('nornsclaim-run-otel-hello', '0.1.0');

// 根 span：模拟一次 agent 运行
const runSpan = tracer.startSpan('gen_ai.run');
runSpan.setAttribute('gen_ai.system', 'hello-baseline');
runSpan.setAttribute('app.scenario.id', 'otel-hello');
runSpan.setAttribute('app.semconv.commit', 'semantic-conventions@1.45.0');

// 子 span：嵌套在 run 之下（真实 OTel 上下文传播，recorder 的同款机制）
api.context.with(api.trace.setSpan(api.context.active(), runSpan), () => {
  const child = tracer.startSpan('app.tool_call');
  child.setAttribute('app.tool.name', 'write_file');
  child.setAttribute('app.tool.status', 'ok');
  child.addEvent('app.tool.result', { 'app.tool.duration_ms': 12 });
  child.end();
});
runSpan.end();

provider.forceFlush().then(() => {
  const spans = exporter.getFinishedSpans();
  const dump = spans.map((s) => ({
    name: s.name,
    traceId: s.spanContext().traceId,
    spanId: s.spanContext().spanId,
    parentSpanId: s.parentSpanContext?.spanId || null,
    kind: s.kind,
    attributes: s.attributes,
    events: s.events.map((e) => ({ name: e.name, attributes: e.attributes })),
    status: { code: s.status.code, message: s.status.message }
  }));
  console.log(JSON.stringify(dump, null, 2));
  console.log(`finished spans: ${spans.length}`);
});