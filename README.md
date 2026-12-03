# nornsclaim-run

[![npm version](https://img.shields.io/npm/v/nornsclaim-run.svg?style=flat-square)](https://www.npmjs.com/package/nornsclaim-run)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg?style=flat-square)](LICENSE)
[![Node.js >= 18](https://img.shields.io/badge/node-%3E%3D18-green.svg?style=flat-square)](https://nodejs.org)

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/logo/nornsclaim-lockup-dark.svg">
  <img src="assets/logo/nornsclaim-lockup-light.svg" alt="nornsclaim-run · 闸门门禁 / Trace 脊椎 / 证据链" width="260">
</picture>

**E2E quality gate + trace spine for AI coding agents — agent-agnostic.**

`nornsclaim-run` lets you write *scenarios* (reproducible task descriptions), run them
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

## What it is

- **Scenario-driven**: describe a task once, replay it against any agent.
- **Agent-agnostic**: no lock-in. MistCode is just one driver we dogfood.
- **Hard gates**: `block` is a one-vote veto — not diluted by percentages.
- **Tamper-evident bundles**: SHA-256-sealed evidence you can share externally.
- **Fail-closed drivers**: unknown driver or missing params → exit `2`, never "ran fine".

## What it is not

- Not a unit-test framework (pytest/vitest still own your code tests).
- Not an observability platform — no query, aggregation, dashboards, or scoring backend.
- Not tied to any agent.

## Packages

| Package | Role |
|---|---|
| `packages/runner` | The runner. CLI entry `nornsclaim`. |
| `packages/nornfire` | Assertion engine — final-state assertions, blocker semantics. |
| `packages/watchship` | Gate orchestration — `pass^k`, one-vote veto, regression detection. |
| `packages/recorder` | Instrumentation SDK — OpenTelemetry-flavored trace JSON. |
| `packages/normalizer` | Trace normalization + redaction pipeline. |
| `packages/airmark` | Evidence bundles — report + redacted trace + SHA-256 integrity. |
| `packages/glossbook` | The `app.*` glossary — single source of truth for span/attribute constants. |
| `packages/mock-agent` | Mock driver runtime for pipeline verification. |

## Quick start

Requires Node.js >= 18.

```bash
git clone https://github.com/LinQLab/nornsclaim-run.git
cd nornsclaim-run
npm install
npm test        # 7 test suites, all green
```

Run the smallest end-to-end slice with the mock driver:

```bash
# pass → verdict pass, exit 0
node packages/runner/cli.js examples/mock-driver/scenarios/pass.json --driver=mock

# block → verdict block, exit 1
node packages/runner/cli.js examples/mock-driver/scenarios/block.json --driver=mock
```

## Run your own agent

The driver contract is the only seam between the runner and any agent runtime:

```ts
interface Driver {
  readonly name: string;
  readonly kind: 'local' | 'remote';
  run(task: Task, scenario: Scenario): Promise<RunResult>;
}
```

A driver's job is to run the agent once and deliver evidence honestly — it never judges.
Full contract: [`packages/runner/drivers/CONTRACT.md`](packages/runner/drivers/CONTRACT.md).

## Exit codes

| Code | Meaning |
|---|---|
| `0` | `pass` or `warn` — nothing blocking |
| `1` | `block` — a blocker vetoed the run |
| `2` | Harness failure — the run did not happen |

## Shareable evidence bundles

`airmark` seals a report + redacted trace + version profile + first-error locator +
SHA-256 integrity into one JSON unit. Redaction is a hard gate: a bundle refuses
to build unless `meta.redacted: true`.

Full schema: [`docs/INTERFACE.md §7`](docs/INTERFACE.md).

## Versioning

Two independent axes:

- **Software version** — semver, currently `1.0.0`.
- **Schema versions** — report/trace/evidence `0.1.0`, scenario/driver `0.1`.
  Frozen for v1; changes require a version bump + CHANGELOG + dual-sided regression.

## v1.0.0 known limits (honest scope)

- Smoke-tier scenarios only (`full` tier not yet).
- MistCode driver declares `missing: ["spans"]` — SDK-native span dump not yet implemented.
- No trace query / aggregation / visualization / dashboards.
- Verified on Windows; macOS/Linux not yet exercised.

## Documentation

| Document | Contents |
|---|---|
| `docs/INTERFACE.md` | Schemas: report, scenario, trace, driver contract, evidence bundle. |
| `docs/DECISIONS.md` | Decision log (D-001 … D-006). |
| `docs/AGENTS.md` | The eight development rules this repo follows. |
| `docs/命名定稿.md` | Naming rationale (Chinese). |
| `packages/runner/drivers/CONTRACT.md` | Driver contract — read before writing a driver. |

## License

[MIT](LICENSE) © 2026 LinQ

## Contributing

See [`CONTRIBUTING.md`](CONTRIBUTING.md) and [`CODE_OF_CONDUCT.md`](CODE_OF_CONDUCT.md).

## Security

See [`SECURITY.md`](SECURITY.md) for vulnerability disclosure.
