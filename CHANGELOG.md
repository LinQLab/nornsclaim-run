# Changelog

本文件按版本记录 schema/契约/行为变化（AGENTS.md v1.0 澄清：软件版本走 semver、schema 版本独立递增）。
v0.4.0 之前的行为性里程碑为回填写入（依据 `tasks/plan.md` 与会话记录）。

## [1.0.0] - 2026-12-01 — v1 发布（M5 汇合验收）

- **M5 T5.1 airmark 证据链**：新增 `packages/airmark`（CJS）——`nornpass-evidence/0.1.0` 证据包，
  封报告 + 已脱敏 trace + 版本 profile（git HEAD/包版本/semconv/driver/scenario）+ 第一错定位 +
  SHA-256 完整性；`test_airmark.js` 16 项（fail-closed 5 码 + 篡改 + 路径穿越 + 幂等）。
  runner 加 `--bundle-out`，nornfire finding 装成 `app.assertion` span；normalizer 修根 span 置顶
- **M5 T5.2 MistCode 双消费**：设置页「质量证据」分区只读 import 证据包（本机重算摘要 +
  空态无示例数据）；`scripts/gate-nornpass.mjs` 接 exit code（block/篡改/未脱敏 → exit 1）。
  实渲染核对通过（CDP 截图），MistCode 并行开发改动零污染
- **M5 T5.3 版本纪律**：包 `nornpass`/`@nornpass/runner` → `1.0.0`；INTERFACE v1.0 冻结；
  **schema 标识保持 0.1.0 不升**（5 个 schema 无法与 1 个包版本字面相等；升版会破坏已落盘
  证据包与消费端硬编码——AGENTS.md 铁律五与 INTERFACE §1 同步澄清两条版本轴）
- 全链路实跑：8 套件绿；dogfood 6 场景 mistcode 5 pass/1 block；证据包 block/pass/篡改三路径
  实跑（exit 1/0/1）；MistCode 构建 + tsc + biome + 实渲染通过
- 治理：AgentForge 组合 git init（此前全组合无版本控制，回滚只能手工），基线 + T5.1/T5.2 三个原子提交

## [0.4.0] - 2026-12-01 — M4 Trace 脊椎

- 新增 `packages/glossbook`（app.* 术语表 v0.1）：span 名/属性名/枚举/规则 id/脱敏规则/semconv 钉桩五表，深冻结；测试 `test_glossbook.js` 9 项（含与 nornfire/watchship 源码交叉一致性）
- 新增 `packages/recorder`（最小埋点 SDK，原生 OTel：api 1.9.1 + sdk-trace-node 2.12.1）：startRun/recordToolCall/recordApproval/endRun → `nornpass-trace/0.1.0` JSON；不接外部 exporter（铁律八）；测试 `test_recorder.js` 9 项
- 新增 `packages/normalizer`：normalizeTrace（schema 校验 + DRIFT_MAP 漂移映射 + 钉桩校验）+ deep redact（key 黑名单 + 值模式全局替换 + 截断；`app.tool.args` 先解析再逐键脱敏）；normalizer 失败 fail-closed 降级 raw；测试 `test_normalizer.js` 13 项
- mistcode driver 接入 recorder：SSE 事件直转 `app.tool_call`/`app.approval` span，`RunResult.trace` 回传（CONTRACT.md 已同步）；证据缺口维持 `missing: ["spans"]` 如实声明
- runner `cli.js`：trace 落盘 `traces/<traceId>.json`（normalize 后）+ 报告 `meta.trace` 互链（INTERFACE §5.4），控制台 `▶ Trace:` 行
- 文档：`docs/INTERFACE.md` v0.2 重建（报告 + trace 双 schema，M1 T1.4 债务偿还）；`docs/DECISIONS.md` D-005；本 CHANGELOG 新建
- 已知边界：full 档不收；`spans` 字段仍 missing（M4 产出的是 trace JSON，SDK span 全集转贮未做）；Langfuse 导出 v1 后
- 陷阱备忘（实测）：`InMemorySpanExporter.shutdown()` 会清空 `_finishedSpans`——driver 每 run 一 recorder、不显式 shutdown；不注册全局 ContextManager 时子 span 全丢父级——`createRecorder` 首建时 register（进程级一次）

### 0.4.0 交付前检查补记（2026-12-01 同日）

- 新增根 `package.json`（v0.4.0）：声明 workspace 级共享依赖 `@opentelemetry/api ^1.9.1 / sdk-trace-node ^2.12.1 / semantic-conventions ^1.45.0`——此前 `node_modules` 在盘但无清单，新克隆 `npm install` 会漏装、recorder import 即崩
- `@nornpass/runner` 0.3.0 → 0.4.0：对齐 M4 里程碑（cli.js trace 落盘 + `meta.trace` 互链为附加式行为变更；`driver-contract` 仍 0.1 兼容）
- runtime 词表补登记 `cli-subprocess` → `--driver=cli`（`RUNTIME_REQUIRED_DRIVER`）：examples/cli-driver 三场景此前被自己未登记的 runtime 以 fail-closed 拦死；INTERFACE.md §4 同步词表（已登记值之外的 runtime 一律 exit 2 口径不变）
- 交付前实跑证据：7 套件测试绿 + otel-hello exit 0 + mock-driver 0/1 + cli-driver 0/1/1（错配 exit 2）+ dogfood 6 场景 mistcode 5 pass/1 block（replay 预期拦截）+ 6 份 trace `redacted=true` + 报告 `meta.trace` 互链实跑通过 + MistCode 仓库零污染

## [0.3.0] - 2026-12-01 — M3 场景库 + driver 契约（回填）

- D-004 重构：runner 收敛到 driver 注册表（`run(task, scenario) → RunResult`），MistCode 降级为平级 driver
- cli driver（通用子进程）+ mistcode driver（AG-UI/SSE 接 dewpoint.mjs 离线脚本模式）实跑；fail-closed（未登记/缺参数 exit 2）
- eddastone 6 条 smoke 场景域统一 `dogfood-mistcode`；`secret-lock-regression-replay` 真实改版被拦（exit 1）且 finding 可定位
- nornfire blocker 语义修复（失败断言保留 block/warn 分级）

## [0.2.0] - 2026-12-01 — M2 核心判定（回填）

- nornfire 硬断言（终态 4 类中的 file-content/exit-code）+ watchship 编排（pass^k、blocker 一票否决、flaky 档）+ flakyRunner 显式重试

## [0.1.0] - 2026-12-01 — M1 HelloWorld 切片（回填）

- promptfoo hello-world + OTel SDK hello-world span 导出实跑；最小剧本 → 判定 → 报告 → exit code 全链路
- 已知缺口：INTERFACE.md 声称落档而实际缺失（v0.4.0 已重建偿还）