# nornsclaim-run（诺伦之门引擎）

<p align="center">
  <img src="https://raw.githubusercontent.com/LinQLab/nornsclaim-run/main/assets/logo/nornsclaim-lockup-light.svg" alt="nornsclaim-run" width="360">
</p>

<p align="center">
  <img src="https://raw.githubusercontent.com/LinQLab/nornsclaim-run/main/assets/demo/demo-terminal.gif" alt="nornsclaim-run 演示：mock driver 的 pass 与 block 判定" width="760">
</p>

## 拦住 AI coding agent 的“静默回归”

`nornsclaim-run` 把任务写成场景，通过 driver 适配器对**任何** agent 跑一遍，再用硬断言检查证据。产出 `pass` / `warn` / `block` 判定、机器可读报告、OpenTelemetry 风格的 trace，以及需要外部举证时的防篡改证据包。

<p align="center">
  <img src="https://raw.githubusercontent.com/LinQLab/nornsclaim-run/main/assets/demo/architecture.svg" alt="nornsclaim-run 架构：输入、driver 契约、runner、断言、判定车道、产出物" width="860">
</p>

### nornsclaim-run 不是什么

- 不是单元测试框架——代码测试仍归 pytest/vitest。
- 不是可观测性平台。Trace v1 只做最小格式 + 最小 SDK，不做查询、聚合、看板、
  评分后端。
- 不绑定任何 agent。MistCode 只是 driver 之一，用于狗粮验收。

## 适合谁

| 如果你… | 可用来… |
|---|---|
| 在 CI 或本地回路里跑 AI coding agent | 在合并/发布前加一道 E2E 门禁 |
| 需要机器可判定的 agent 行为 | 用场景代替肉眼翻聊天记录 |
| 需要对外举证 | 产出防篡改证据包 |
| 想保持 agent 无关 | 用统一 `run(task, scenario)` driver 契约解耦 |

## 包结构

| 包 | 职责 |
|---|---|
| `packages/runner` | 主执行器：加载场景、分发 driver、落盘报告/trace/证据包。CLI 入口 `nornsclaim` / `nornsclaim-run`（npm bin），场景路径按 cwd 优先、包根回退解析 |
| `packages/nornfire` | 断言引擎：终态断言执行，保留 blocker 语义 |
| `packages/watchship` | 门禁编排：`pass^k` 抗抖、blocker 一票否决、分数滑落检测、flaky 档位 |
| `packages/recorder` | 最小埋点 SDK：`startRun`/`recordToolCall`/`recordApproval`/`endRun` → trace JSON（原生 OTel span） |
| `packages/normalizer` | trace 规范化 + 脱敏流水线。raw trace 永不离开进程，落盘必经此处 |
| `packages/airmark` | 证据包：报告 + 已脱敏 trace + 版本 profile + 第一错定位 + SHA-256 完整性，fail-closed |
| `packages/glossbook` | `app.*` 术语表：span/属性/枚举/规则 id 常量的唯一事实源，深冻结 |
| `packages/mock-agent` | mock driver 运行时：产出终态产物供链路验证 |
| `packages/runner/drivers/*` | driver 注册表 + 内置 driver。[契约 →](packages/runner/drivers/CONTRACT.md) |

## 快速开始

要求 Node.js >= 18。

```bash
git clone https://github.com/LinQLab/nornsclaim-run.git
cd nornsclaim-run
npm install
npm test        # 8 个测试套件全绿
```

用 mock driver 跑最小全链路切片（只验证链路，无 agent 语义）：

```bash
# pass — 产物符合场景 → 判定 pass，退出码 0
node packages/runner/cli.js examples/mock-driver/scenarios/pass.json --driver=mock

# block — 产物违反契约 → 判定 block，退出码 1
node packages/runner/cli.js examples/mock-driver/scenarios/block.json --driver=mock
```

也可以不克隆，直接跑发布包——自带演示在任何目录都能工作（场景路径按 cwd
优先、包根回退解析）：

```bash
npx nornsclaim-run examples/mock-driver/scenarios/pass.json --driver=mock
```

## 在 CI 里用

```yaml
- uses: LinQLab/nornsclaim-run@v1.5.0
  with:
    scenario: examples/mock-driver/scenarios/pass.json
    driver: mock
```

`block` 判定以非零退出码让 job 失败——门禁是合并策略，不是又一颗可以忽略的
绿灯。action 通过 `npx` 跑发布包（无需安装步骤），在任何 GitHub 托管 runner
上可用。输入项：`scenario`、`driver`（默认 `mock`）、`cmd`（cli driver 用）、
`version`、`working-directory`。

OTel 底座实跑（trace 脊椎基线）：

```bash
npm run example:otel-hello
```

## 接你自己的 agent

driver 契约是 runner 与任何 agent runtime 之间的唯一接缝：

```ts
interface Driver {
  readonly name: string;        // 登记名
  readonly kind: 'local' | 'remote';
  run(task: Task, scenario: Scenario): Promise<RunResult>;
}
```

driver 只负责「如实跑一次并交付证据」，不负责判定。`cli` driver 可直接驱动
**任何能在终端里跑的 agent**：

```bash
node packages/runner/cli.js scenarios/foo.json --driver=cli --cmd="node my-agent.js"
```

如果你的 agent 是 HTTP/SSE 服务、SDK 或 REPL，按契约写一个 driver（约百行，
通读契约即可），不需要等上游适配。driver 选择 **fail-closed**：未登记的
driver 名、缺参数，一律退出码 `2`——配置错误绝不伪装成「跑过了」。
完整契约：[`packages/runner/drivers/CONTRACT.md`](packages/runner/drivers/CONTRACT.md)。

## 退出码

| 码 | 含义 |
|---|---|
| `0` | `pass` 或 `warn`——无阻塞项 |
| `1` | `block`——blocker finding 一票否决（不被通过率稀释） |
| `2` | 工具级失败：未登记 driver、参数缺失、fail-closed 拒绝。这一跑**没有发生** |

## 可分享的证据包

`airmark` 把「报告 + 已脱敏 trace + 版本 profile + 第一错定位 + SHA-256 完整性」
封成一个 JSON 单元（`nornsclaim-run-evidence/0.1.0`）。脱敏是硬闸：trace 不是
`meta.redacted: true` 时拒绝出包——raw trace 不可能泄漏进对外证据包。

```bash
node packages/runner/cli.js scenarios/foo.json --bundle-out=evidence/foo.json
```

消费方重算 `bundleSha256` 即可校验证据包未被篡改。完整 schema 见
[INTERFACE.md §7](docs/INTERFACE.md)。

## 版本双轴

- **软件版本**：semver，当前发布版 `v1.5.0`。
- **schema 版本**：report / trace / evidence `0.1.0`，scenario / driver `0.1`，
  v1 冻结——升版会破坏已落盘的证据包与消费端硬编码。schema 变更必须升版本 +
  记 CHANGELOG + 双边回归，铁律见 [AGENTS.md](docs/AGENTS.md)。

## 明确不包含

诚实的范围边界（见 [INTERFACE.md §6](docs/INTERFACE.md)）：

- 默认 CI 只跑 smoke；`full` 档场景自 D-008 起允许新增，仅走显式入口，不进默认 CI——generic-cli 域已入库 6 条，锚定互不重叠的通用失败模式：诚实多步链（pass）、静默跳步、产物内容漂移（说谎的产物）、覆盖既有产物、产物全对但非零退出、调用被禁工具（行为违规）。
- **轨迹采集**（v1.5）：cli driver 读取约定式工具轨迹（`<workspace>/.nornsclaim/trail.jsonl`，每行一个 ToolCall JSON）——agent 声明轨迹后 `missing` 收窄到 `['spans']`；**disabledOps 强制检测**（v1.5）driver 无关地消费轨迹：违规 → `block`、干净 → `info`、无轨迹 → `warn`（如实声明缺口）。
- mistcode driver 声明 `missing: ["spans"]`——SDK 原生 span 转贮未实现，
  缺口如实声明，不假装没有。
- 不做 trace 查询/聚合/可视化/看板。
- 三平台 CI 门禁（ubuntu/windows/macos）已常态化全绿。

## 文档

| 文档 | 内容 |
|---|---|
| [`docs/INTERFACE.md`](docs/INTERFACE.md) | 全部 schema 的唯一事实源（报告、场景、trace、driver 契约、证据包） |
| [`docs/DECISIONS.md`](docs/DECISIONS.md) | 决策日志（D-001 … D-006） |
| [`docs/AGENTS.md`](docs/AGENTS.md) | 本仓库遵循的八条开发铁律 |
| [`docs/命名定稿.md`](docs/命名定稿.md) | 命名定稿依据 |
| [`packages/runner/drivers/CONTRACT.md`](packages/runner/drivers/CONTRACT.md) | driver 契约——写 driver 前必读 |

## 许可证

[MIT](LICENSE) © 2026 LinQ