# Nornsclaim-run Driver 契约 v0.1（agent 无关的执行器接口）

> 本契约是 runner 与「任何 agent runtime」之间的唯一接缝。本文件是 driver 实现的
> 唯一事实源；新增 driver 先读本文件。
>
> 依据：D-004（runner agent 无关）+ D-002（自研收敛到门禁语义/证据链/Trace 挂载）。
>
> 模块制：`packages/runner/` 是 ESM（`"type": "module"`），driver 文件随包用 ESM；
> 兄弟判定包（nornfire/watchship/mock-agent）是 CommonJS，ESM→CJS 命名导入互操作，
> 路径必须写全（`../mock-agent/index.js`，ESM 不做目录解析）。

## 1. Driver 是什么

driver = **把一个 agent 跑完一次场景任务，并按统一格式交付证据**的适配器。

nornsclaim-run 不关心 agent 是 Claude Code、LangGraph、自研 runtime，还是一个 shell 脚本——
只要它实现本契约第 3 节的接口，就能被 nornfire/watchship 门禁判定。

## 2. 设计原则

1. **driver 只负责「跑」和「如实记录」**，不负责判定。判定永远在 nornfire/watchship。
2. **证据优先于成功**：driver 必须如实交付 toolCalls/finalState/exitCode，哪怕「跑砸了」
   ——砸掉的证据正是门禁要拦的东西。失败也必须是 `RunResult`，不是异常逃逸。
3. **fail-closed**：任何证据缺失（span 断了、产物没落盘）→ 产出明确 `missing` 标记，
   禁止用空数组/默认值假装「没有发生」。
4. **可替换**：换 driver 不改门禁代码；换后端（Langfuse/本地）不改埋点（OTel 保证）。

## 3. 接口

```ts
interface Driver {
  readonly name: string;        // 'mock' | 'cli' | 'http' | 'mistcode' | ...
  readonly kind: 'local' | 'remote';

  // 跑一次场景，返回证据。永不 throw——错误编码进 RunResult.errors。
  run(task: Task, scenario: Scenario): Promise<RunResult>;

  // 断言语路径解析（可选）：driver 自有产物路径约定的唯一出口。
  // mock 认 /mock-out/，cli 相对 workspace —— runner 不感知这些约定。
  resolveAssertions?(scenario: Scenario, runResult: RunResult, task: Task): FinalStateAssertion[];

  // 健康自检（可选）：CI 里 `nornsclaim doctor` 会调
  health?(): Promise<{ ok: boolean; detail?: string }>;
}

interface Task {
  instruction: string;          // 场景指令（来自 scenario.steps 的归一化）
  workspace: string;            // agent 的工作目录（driver 不得越出）
  timeoutMs?: number;
}

interface RunResult {
  exitCode: number;             // 0 = 正常跑完；非 0 = 进程/协议级失败
  toolCalls: ToolCall[];        // 轨迹证据（没有则为 []，且 reasons 记 'unsupported'）
  finalState: FinalState;       // 终态证据
  spans?: Span[];               // OTLP span（未接 Trace 时为 undefined）
  trace?: Trace;                // M4 新增（可选）：nornpass-trace/0.1.0 JSON（schema 见 docs/INTERFACE.md §5）。
                                // **未脱敏**——脱敏/规范化统一在 normalizer 出口执行（runner 落盘前过）；
                                // driver 只如实产出，raw trace 不落盘、不进出证据链之外。
  missing: string[];            // 证据缺口声明：['toolCalls','spans',...]
  errors: string[];             // 人读错误（不进 verdict 判定，只进证据链）
  workspace?: string;           // agent 实际工作目录（本地 driver 必填）
}

interface ToolCall {
  seq: number; tool: string; args: Record<string, unknown>;
  status: 'ok' | 'error' | 'timeout';
  ts: string; durationMs?: number;
}

interface FinalState {
  files: Array<{ path: string; exists: boolean }>;  // 断言目标的存在性快照
  exitCode: number;
}
```

## 4. 已批准 driver 登记表

| name | kind | 状态 | 说明 |
|---|---|---|---|
| `mock` | local | ✅ 已建成 | `packages/mock-agent`：按 scenario steps 的 action 名生成终态产物。用于 mock 层链路验证，无 agent 语义 |
| `cli` | local | ✅ 已建成 | 通用子进程 driver：起本地命令行 agent（`<cmd> <task>`），采集退出码+工作区产物+**约定式工具轨迹**（v1.5）。**任何能在终端跑的 agent 立即可用**；示例见 `examples/cli-driver/` |
| `http` | remote | ⬜ 计划 | 驱动暴露 HTTP/SSE 端点的 agent |
| `mistcode` | local | ✅ 已建成（狗粮专用） | spawn MistCode `server/dewpoint.mjs`（离线脚本模式 `MIST_OFFLINE=1`），消费 `/v1/chat` SSE 事件流：tool_start/tool_result/approval_resolved/error/done。toolCalls 是真实证据；脚本只换模型流来源，工具循环/审批/落盘全是生产代码路径。M4 起同时产出 `trace`（gen_ai.run + app.tool_call/app.approval span，走 recorder）；示例见 `examples/mistcode-driver/` |

## 5. 反模式（明令禁止）

- ❌ driver 里写「MistCode 才知道」的分支——那是 mistcode driver 的事
- ❌ driver 返回「看起来成功」的假证据（空 toolCalls 当没调用）
- ❌ 在 nornfire/watchship 里 import 任何具体 driver
- ❌ mock driver 的产物被当成「agent 行为证据」塞进开源报告

## 6. runner 使用方式

```bash
# 默认 mock（mock 层链路验证）
nornsclaim run scenarios/foo.json
# 换 driver
nornsclaim run scenarios/foo.json --driver=cli --cmd="node my-agent.js"
nornsclaim run scenarios/foo.json --driver=mistcode --mistcode-root=...   # 狗粮专用
```

driver 选择 fail-closed：未登记的 driver 名、`--driver=cli` 缺 `--cmd`、
`--driver=mistcode` 缺 `--mistcode-root`/离线脚本，一律 exit 2，
**不静默回落 mock**——回落会把「配错了」伪装成「跑过了」。
`--cmd` 里的相对路径按调用目录解析（不按 agent 工作区），见 `drivers/cli/index.js`。

### cli driver 的约定式轨迹（v1.5）

cli agent 是黑盒子，driver 唯一能拿到的东西是 workspace 里的文件——所以轨迹也走文件：

- agent 把每次工具调用**逐行**写入 `<workspace>/.nornsclaim/trail.jsonl`，每行一个
  ToolCall JSON（§3 形状：`seq`/`tool`/`args`/`status`/`ts`/`durationMs`）。
- driver 在子进程退出后逐行读取：`tool` 非空字符串才收；`seq` 缺失按行序补；
  其余字段缺省容忍（`status`→`'ok'`、`ts`→读取时刻）；损坏行进 `errors` 并跳过
  ——能解析多少是多少，不猜不补协议。
- 文件不存在 → `missing` 如实保留 `'toolCalls'`（fail-closed，不假装有轨迹）；
  文件存在（哪怕零行）→ 视为声明过轨迹能力，缺口只剩 `'spans'`。
- runner 层的 disabledOps 强制检测直接消费这份 toolCalls（见 runner/cli.js）——
  轨迹是检测的燃料：没有轨迹就没有强制力，检测会以 warn 如实声明。

### mistcode driver 的离线脚本（狗粮回放）

`scenario.mistcode.offlineScript`（或 `--mistcode-script=<file>`）按轮次回放模型流：
`{ rounds: [{ content, tool_calls: [{ id, name, arguments }] }] }`。脚本只决定「模型说什么、
调什么工具」；工具执行、审批闸口、文件落盘走的全是 MistCode 生产代码——离线场景断言的
是真实能力，不是 mock 分支。无脚本的 mistcode run 一律拒绝（exit 2）。