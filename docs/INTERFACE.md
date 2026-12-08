# Nornsclaim-run Interface 契约 v1.0

> 铁律一：本文件是所有 schema 的唯一事实源。代码实现以本文件为准；属性名/枚举/规则 id 的
> 常量实现在 `packages/glossbook`（术语表），禁止在模块里另写一套。
>
> 依据：D-002（开源 = 门禁语义 + 证据链 + Trace 格式）、铁律五（schema 版本纪律）。
> v0.2（2026-12-01）：M1 T1.4 声称落档而实际缺失的报告 schema 重建；新增 §5 Trace schema
> 与 §5.4 报告互链字段（M4 出口条件）。
> v0.3（2026-12-01）：M5 T5.1 新增 §7 Evidence Bundle schema（`nornpass-evidence/0.1.0`）
> ——可分享证据包：报告 + trace + profile 版本钉桩 + 第一错定位 + 完整性摘要。
> v1.0（2026-12-01）：M5 T5.3 发布冻结。契约进入稳定版；包版本 `nornsclaim-run@1.0.2`,
> schema 标识保持 `0.1.0` 不变（避免破坏已落盘报告/trace/证据包的消费者，见 §1 版本纪律）。

## 1. 版本与范围

| schema | 标识 | 版本 | 状态 |
|---|---|---|---|
| 判定报告 | `nornpass-report` | `0.1.0` | 稳定（M2 起实跑） |
| 场景剧本 | `eddastone-scenario` | `0.1` | 稳定（M3 实跑） |
| Trace | `nornpass-trace` | `0.1.0` | 新增（M4 实跑） |
| driver 契约 | `driver-contract` | `0.1` | 可选字段 `trace` 追加（向后兼容） |
| 证据包 | `nornpass-evidence` | `0.1.0` | 新增（M5，可分享外发单元） |

版本纪律（铁律五，v1.0 澄清）：**两条独立版本轴**——
① **软件版本**：`package.json` 的 `nornsclaim-run` / `@nornsclaim/runner` 均为 `1.0.2`（semver，随功能/修复递增）；
② **schema 版本**：上表各 schema 标识的 `x.y.z`（随数据格式破坏性变更才升）。
历史上「packageVersion = schemaVersion」无法字面成立（5 个 schema 不可能同时等于一个包版本），
v1.0 明确为「**schema 变更必须升版本 + CHANGELOG + 双边回归；包版本独立 semver**」。
当前映射：`nornsclaim-run@1.0.2` ↔ report 0.1.0 / trace 0.1.0 / scenario 0.1 / driver 0.1 / evidence 0.1.0
（这些 schema 自 M2/M4/M5 实跑起稳定，升版会破坏已落盘证据包与消费端硬编码，故冻结）。

OTel GenAI semconv 是上游 Development：埋点命名基线钉 `app.semconv.commit`
（当前 `semantic-conventions@1.45.0`，见 glossbook.SEMCONV），属性改名按破坏性变更处理。

## 2. 判定报告 schema（`nornpass-report/0.1.0`）

由 watchship orchestrate 产出（runner `cli.js` 单轮即单采样 orchestrate）：

```jsonc
{
  "schemaVersion": "0.1.0",
  "verdict": "pass | warn | block",     // 门禁总判（block = 一票否决，见 §3）
  "findings": [ Finding ],
  "stats": { "total": 1, "passed": 0, "failed": 1 },  // 轮次级统计
  "meta": {
    "tool": "watchship",
    "startedAt": "ISO-8601",
    "driver": DriverEvidence,           // §2.2
    "trace": TraceReference             // §5.4（M4 起；无 trace 的 driver 不出现该字段）
  }
}
```

### 2.1 Finding

```jsonc
{
  "id": "nornfire.assert.fs-same-error-message",  // 规则 id，命名空间登记在 glossbook.RULE_IDS
  "layer": "behavior",        // v0.1 固定 behavior（security/performance 层留 v2）
  "severity": "block | warn | info",              // 失败断言保留 blocker 语义，见 §3
  "component": "nornfire | watchship | driver",
  "target": "fs-same-error-message",              // 断言 id / 聚合目标
  "evidence": "Assertion failed: expected AUTH_FAIL_MESSAGE in <abs path>",
  "remediation": "Adjust assertion expectations or fix agent behavior"
}
```

`evidence` 的可定位性约定：file-content 失败必须区分「Artifact missing（write may not
have landed - check driver evidence）」与「Assertion failed: expected X in path」两种成因
（T3.3 增强）——消费方据此判断查 agent 产物还是查 harness。

### 2.2 DriverEvidence（`meta.driver`）

独立于 findings 累积（watchship 聚合只收 block finding，driver 证据会在一票否决轮被丢弃）：

```jsonc
{
  "name": "mistcode", "kind": "local",
  "attempts": 1, "exitCodes": [0],
  "errors": ["attempt-1: ..."],          // 人读，不进 verdict
  "missing": ["spans"],                  // 证据缺口如实声明，禁止假装没有
  "toolCalls": [ ToolCall ],             // 最后一轮痕迹
  "approvals": ["call_1:auto_approved"],
  "task": { "instruction": "...", "workspace": "..." }
}
```

### 2.3 ScenarioMeta（`meta.scenario`，D-008）

runner 在报告组装时挂载场景元数据（与 `meta.driver`/`meta.trace` 同构，meta 是可扩展区，
`schemaVersion` 不动）——报告消费方（logbook / 人工审阅）据此知道「这是哪个场景」：

```jsonc
"meta": { "scenario": {
  "id": "scn-cli-multistep-full-silent-skip",
  "domain": "generic-cli",
  "priority": "smoke | full",
  "source": "人读的事故/动机一句话"
} }
```

直接消费裸 `report.json` 的工具（无 runner 挂载）会缺此区块——消费方必须空态降级，
不得假设它存在。

## 3. verdict / severity 语义（门禁宪法）

- `severity: block` → watchship 一票否决，整体 `block`，不被百分比稀释；block 轮只收 block finding（最纯净权威信号）。
- `severity: warn` → 只告警不拦（flaky 档/滑落/未声明 blocker 的失败断言）。
- `severity: info` → 通过留痕。
- blocker 归属（nornfire）：断言级 `blocker` 优先，其次场景级；**两级都未声明 → fail-safe 按 blocker**（不静默放宽）。
- exit code：`block → 1`，其余 `→ 0`；driver 选择/参数错误（fail-closed）→ `2`（不是「跑过了」）。

## 4. 场景 schema 要点（`eddastone-scenario/0.1`）

单文件 JSON，字段：`id / domain / subdomain / priority(smoke|full) / runtime / source /
description / instruction / persona / workspace / mistcode.offlineScript / finalState[] /
disabledOps[] / maxRounds`。
规则：`@mistcode-repo/X` = MistCode 仓库只读路径（mistcode driver 解析，只读不写）；
相对路径 = agent 工作区；库级登记在 `scenarios/manifest.yaml`（域 `dogfood-mistcode` = 验收包定位）。
`runtime` 词表（已登记值，其余值一律 fail-closed exit 2，见 §3）：`mistcode-runtime` → 必须
`--driver=mistcode`（真实 agent 离线回放）；`cli-subprocess` → 必须 `--driver=cli`（通用子进程，
`--cmd` 指定被测命令）。未声明 runtime 的场景允许任意已登记 driver。

## 5. Trace schema（`nornpass-trace/0.1.0`，M4）

最小公共格式 + 最小 SDK（铁律八护栏）：**不做**查询/聚合/指标看板/LLM 评分（D-008 窄口径：
仅允许由真实 report/evidence 生成**离线、只读、单文件 HTML** 呈现——无服务器、无数据库、
无账号、无云端）——换了后端（Langfuse）零改埋点，但不为「另一个 observability 套件」铺路。

D-008 窄口径的实现锚：`packages/logbook`（`renderReportHtml(report) → 单文件 HTML`），
CLI 出口 `--html-out=<file>`（与 `--bundle-out` 同构：渲染失败如实打印、不改 verdict）。
硬条款：零外链资源（样式内嵌）、report 内字符串一律 HTML 转义（输入不执行）、
缺失区块（trace/driver/scenario/findings）空态如实声明、只消费现有字段不改 schema。

### 5.1 span 模型

| span 名 | 父级 | 语义 | 关键属性 |
|---|---|---|---|
| `gen_ai.run` | 根 | 一次 agent 运行（driver 无关） | `app.run.instruction`、`app.run.workspace`、`app.run.exit_code`、`app.run.duration_ms`、`app.semconv.commit`、`app.trace.schema_version`、`gen_ai.system`、`app.scenario.*`、`app.driver.*` |
| `app.tool_call` | gen_ai.run | 一次工具调用 | `app.tool.seq/name/status/duration_ms/args`（args = 深脱敏后的 JSON 串） |
| `app.approval` | gen_ai.run | 一次审批决议 | `app.approval.call_id/decision`（auto_approved/allow_once/denied/…） |
| `app.assertion` | 预留 | 质量层断言结果（M5 airmark 消费） | `app.assertion.id/result` |

属性名/枚举/规则 id 单一事实源 = `packages/glossbook`（§铁律一）。span 结构：
`{ name, spanId, traceId, parentSpanId, kind, startTime, endTime, attributes, events, status }`。

### 5.2 脱敏纪律（可外发证据的前置条件）

- 统一出口：落盘 trace 一律过 `packages/normalizer.normalizeTrace`（deep redact）；
  runner 在写 `traces/<traceId>.json` 前调用；`meta.redacted: true` 才可进 airmark 报告包。
- 规则（glossbook.REDACTION）：敏感 key 黑名单整值替换 + 值模式（bearer / key=value 型凭证 /
  sk- / JWT / 长 hex）全局替换 + 超长截断；`app.tool.args` 先 JSON 解析再逐键脱敏——
  agent 写的文件内容全在这里，是 trace 里最大的信息面。
- raw trace 只活在进程内（RunResult.trace），不落盘、不进报告。

### 5.3 normalizer 错误码（fail-closed）

| code | 含义 |
|---|---|
| `TRACE_SCHEMA_UNKNOWN` | schema 不属于 `nornpass-trace/*`——拒绝处理 |
| `TRACE_NO_SPANS` / `TRACE_NO_ROOT` | 空 trace 或缺 `gen_ai.run` 根 span |
| `SEMCONV_UNPINNED` | 根 span 缺 `app.semconv.commit`——野 trace 不可回放（铁律五） |

规范化失败时 runner 不拖垮 verdict：降级写 `traces/raw-<id>.json` 并在
`meta.trace.error` 留码（未脱敏 = 仅本地证据，不可外发）。

### 5.4 报告互链字段（M4 出口条件）

```jsonc
"meta": { "trace": {
  "id": "<traceId>",                 // = trace JSON 的 traceId（= gen_ai.run 的 traceId）
  "path": "traces/<traceId>.json",   // 仓库相对路径
  "schema": "nornpass-trace/0.1.0",
  "spans": 4,
  "redacted": true,                  // false 时不可进 airmark 报告包
  "error": null                      // normalizer 失败时的降级说明
} }
```

消费方（MistCode 质量层 / airmark）凭 `trace.id` 定位 trace、凭 `redacted` 判断可否外发。

## 6. v1 范围护栏（铁律八）

Trace 只做最小格式 + 最小 SDK；`missing` 声明是契约的一部分（driver 不假装有它没有的证据，
当前 mistcode driver 仍声明 `missing: ["spans"]`——trace 有了，SDK 原生 span 转储没有）。
full 档场景：D-008 起允许新增 full priority 场景（supersede「v1 只收 smoke」）；smoke 仍是
默认 CI，full 走显式入口，不得拖慢或改变 smoke 门禁语义。

## 7. 证据包 schema（`nornpass-evidence/0.1.0`，M5 T5.1）

`airmark` 把「判定报告 + trace + 版本 profile」封成**一个可分享、可校验、可外发**的 JSON 单元。
这是 MistCode 质量层 import 与发布流程消费的唯一入口——消费方不直接读 runner 原始输出。

```jsonc
{
  "schema": "nornpass-evidence/0.1.0",
  "createdAt": "ISO-8601",
  "verdict": "pass | warn | block",           // = report.verdict，不重新判定
  "profile": {
    "nornsclaimVersion": "0.4.0",               // runner 包版本（packageVersion）
    "gitCommit": "<sha>",                     // 证据产生时的组合 git HEAD（无 git 则 null）
    "schemaVersions": {                       // 所有参与组件的版本钉桩（铁律五）
      "report": "0.1.0", "trace": "0.1.0", "scenario": "0.1", "driver": "0.1"
    },
    "semconv": "semantic-conventions@1.45.0", // = trace 根 span 的 app.semconv.commit
    "driver": { "name": "mistcode", "kind": "local" },
    "scenario": { "id": "...", "domain": "...", "priority": "..." }
  },
  "firstError": {                             // 第一错定位；pass 时为 null
    "findingId": "nornfire.assert.fs-same-error-message",
    "severity": "block",
    "target": "fs-same-error-message",
    "evidence": "Assertion failed: expected AUTH_FAIL_MESSAGE in <abs path>",
    "remediation": "...",
    "traceSpanId": "<spanId | null>",         // 按 target 关联 app.assertion span（M5 落地）
    "driverExitCode": 1,
    "artifactPath": "<abs path | null>"       // 从 evidence 提取的可定位路径（不猜）
  },
  "report": { /* 完整 nornpass-report/0.1.0 */ },
  "trace": { /* 完整 nornpass-trace/0.1.0（已脱敏） */ },
  "integrity": {
    "reportSha256": "<hex>",                  // canonical JSON 摘要（键排序、无空白）
    "traceSha256": "<hex>",
    "bundleSha256": "<hex>"                   // 除 integrity 自身外的整包摘要
  }
}
```

### 7.1 外发前置条件（fail-closed，D-005 第 3 条）

`buildBundle` 在以下任一情况**拒绝出包**（错误码写进 `AirMarkError.code`，不静默降级）：

| code | 含义 |
|---|---|
| `REPORT_SCHEMA_UNSUPPORTED` | report.schemaVersion ≠ `0.1.0` 或 verdict 非法 |
| `TRACE_REF_MISSING` | `meta.trace` 缺失（无 trace 的 driver 不出证据包） |
| `TRACE_NOT_REDACTED` | `meta.trace.redacted !== true` 或 `meta.trace.error` 非空 |
| `TRACE_FILE_INVALID` | trace 文件读不到 / schema 不符 / 摘要与 `meta.trace` 声明不一致 |
| `TRACE_PAYLOAD_UNREDACTED` | trace 内容 `meta.redacted !== true`（二次校验，防文件被替换） |

摘要只用于**防篡改**，不用于保密：canonical JSON = `JSON.stringify(sortKeysDeep(value))`；
外发前由消费方重算 `bundleSha256` 比对。**不内嵌 raw trace、不写未脱敏原文**。

### 7.2 profile 版本化

`profile.gitCommit` 取组合 git HEAD（用 `git rev-parse HEAD`，失败记 `null` 不阻塞出包）；
`nornsclaimVersion` 取 `@nornsclaim/runner` 的 `package.json`；`semconv` 取 trace 根 span 的
`app.semconv.commit`；schemaVersions 取 INTERFACE §1 表（代码侧常量在 glossbook）。
**同一 server 两条线（E2E 门禁 / 质量层）产出的报告必须同构**——都走本 schema。