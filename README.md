# nornsgate-engine

**E2E gate + trace spine for AI coding agents — agent-agnostic.**

nornsgate-engine lets you write *scenarios* (reproducible task descriptions), run them
against **any** agent through a driver adapter, then apply hard gate assertions
to the evidence. You get a verdict (`pass` / `warn` / `block`), a machine-readable
report, an OpenTelemetry-flavored trace, and — when you need to share proof with
someone else — a tamper-evident *evidence bundle*.

```
scenario ──▶ driver (mock | cli | mistcode | yours) ──▶ RunResult evidence
                                                        │
                       nornfire assertions ◀────────────┘
                            │
                       watchship gate ──▶ verdict ──▶ report + trace + bundle
                                                │
                                          exit code 0 / 1 / 2
```

### What nornsgate-engine is not

- Not a unit-test framework (pytest/vitest still own your code tests).
- Not an observability platform. Trace v1 is a minimal schema + minimal SDK —
  no query, aggregation, dashboards, or scoring backend.
- Not tied to any agent. MistCode is just one driver, used for dogfooding.

## Packages

| Package | Role |
|---|---|
| `packages/runner` | The runner. Loads scenarios, dispatches drivers, writes reports/traces/bundles. CLI entry `nornsgate`. |
| `packages/nornfire` | Assertion engine — executes final-state assertions, keeps blocker semantics. |
| `packages/watchship` | Gate orchestration — `pass^k`, one-vote veto for blockers, regression detection, flaky tiers. |
| `packages/recorder` | Minimal instrumentation SDK. `startRun` / `recordToolCall` / `recordApproval` / `endRun` → trace JSON (native OpenTelemetry spans). |
| `packages/normalizer` | Trace normalization + redaction pipeline. Raw traces never leave the process; everything persisted passes through here. |
| `packages/airmark` | Evidence bundles — report + redacted trace + version profile + first-error locator + SHA-256 integrity. Fail-closed. |
| `packages/glossbook` | The `app.*` glossary. Single source of truth for span/attribute/enum/rule-id constants, deep-frozen. |
| `packages/mock-agent` | Mock driver runtime — produces final-state artifacts for pipeline verification. |
| `packages/runner/drivers/*` | Driver registry + built-in drivers. [Driver contract →](packages/runner/drivers/CONTRACT.md) |

## Quick start

Requires Node.js >= 18.

```bash
git clone https://github.com/LinQLab/nornsgate-engine.git
cd nornsgate-engine
npm install
npm test        # 7 test suites, all green
```

Run the smallest end-to-end slice with the mock driver (pipeline verification,
no agent semantics):

```bash
# pass — artifact satisfies the scenario → verdict pass, exit 0
node packages/runner/cli.js examples/mock-driver/scenarios/pass.json --driver=mock

# block — artifact violates the contract → verdict block, exit 1
node packages/runner/cli.js examples/mock-driver/scenarios/block.json --driver=mock
```

### The OTel hello-world (trace spine baseline)

```bash
npm run example:otel-hello
```

## Run your own agent

The driver contract is the only seam between the runner and any agent runtime:

```ts
interface Driver {
  readonly name: string;        // registered name
  readonly kind: 'local' | 'remote';
  run(task: Task, scenario: Scenario): Promise<RunResult>;
}
```

A driver's job is to *run the agent once and deliver evidence honestly* — it never
judges. The `cli` driver works with **any agent that runs in a terminal**:

```bash
node packages/runner/cli.js scenarios/foo.json --driver=cli --cmd="node my-agent.js"
```

If your agent is an HTTP/SSE service, an SDK, or a REPL, you write a driver
(~100 lines reading the contract) instead of waiting for upstream support.
Driver selection is **fail-closed**: an unregistered driver name or a missing
parameter exits `2` — configuration errors are never disguised as "ran fine".
Full contract: [`packages/runner/drivers/CONTRACT.md`](packages/runner/drivers/CONTRACT.md).

## Exit codes

| Code | Meaning |
|---|---|
| `0` | `pass` or `warn` — nothing blocking |
| `1` | `block` — a blocker finding vetoed the run (not diluted by percentages) |
| `2` | Harness-level failure: unknown driver, missing parameters, fail-closed refusal. The run *did not happen*. |

## Shareable evidence bundles

`airmark` seals a report + redacted trace + version profile + first-error
locator + SHA-256 integrity into one JSON unit (`nornsgate-engine-evidence/0.1.0`).
Redaction is a hard gate: a bundle refuses to build if the trace is not
`meta.redacted: true` — you cannot leak a raw trace into a shared bundle.

```bash
node packages/runner/cli.js scenarios/foo.json --bundle-out=evidence/foo.json
```

Consumers re-compute `bundleSha256` to verify the bundle was not tampered with.
Full schema: [INTERFACE.md §7](docs/INTERFACE.md).

## Versioning

Two independent axes:

- **Software version** — semver, currently `1.0.0`.
- **Schema versions** — report / trace / evidence `0.1.0`, scenario / driver
  `0.1`. Frozen for v1: bumping them would break already-persisted evidence
  bundles and consumer pins. Any schema change requires a version bump +
  CHANGELOG entry + dual-sided regression, per
  [AGENTS.md](docs/AGENTS.md).

## What v1.0.0 does not include

Honest scope boundaries (see [INTERFACE.md §6](docs/INTERFACE.md)):

- No `full`-tier scenarios — smoke only in v1.
- MistCode driver declares `missing: ["spans"]` — SDK-native span dump is not
  implemented yet (the evidence gap is declared, not hidden).
- No trace query / aggregation / visualization / dashboards.
- Developed and verified on Windows so far; macOS/Linux are not yet exercised.

## Documentation

| Document | Contents |
|---|---|
| [`docs/INTERFACE.md`](docs/INTERFACE.md) | The single source of truth for all schemas (report, scenario, trace, driver contract, evidence bundle). |
| [`docs/DECISIONS.md`](docs/DECISIONS.md) | Decision log (D-001 … D-006). |
| [`docs/AGENTS.md`](docs/AGENTS.md) | The eight development rules this repo follows. |
| [`docs/命名定稿.md`](docs/命名定稿.md) | Naming rationale (Chinese). |
| [`packages/runner/drivers/CONTRACT.md`](packages/runner/drivers/CONTRACT.md) | Driver contract — read this before writing a driver. |

## License

[MIT](LICENSE) © 2026 LinQ