# nornsclaim-run

[![npm version](https://img.shields.io/npm/v/nornsclaim-run.svg?style=flat-square)](https://www.npmjs.com/package/nornsclaim-run)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg?style=flat-square)](LICENSE)
[![Node.js >= 18](https://img.shields.io/badge/node-%3E%3D18-green.svg?style=flat-square)](https://nodejs.org)
[![gate](https://github.com/LinQLab/nornsclaim-run/actions/workflows/gate.yml/badge.svg)](https://github.com/LinQLab/nornsclaim-run/actions/workflows/gate.yml)

<p align="center">
  <img src="https://raw.githubusercontent.com/LinQLab/nornsclaim-run/main/assets/logo/nornsclaim-lockup-light.svg" alt="nornsclaim-run" width="360">
</p>

<p align="center">
  <img src="https://raw.githubusercontent.com/LinQLab/nornsclaim-run/main/assets/demo/demo-terminal.gif" alt="nornsclaim-run demo: mock driver pass and block verdicts" width="760">
</p>

## Stop AI coding agents from shipping silent regressions

`nornsclaim-run` turns a task into a scenario, runs it against **any** agent through a driver adapter, and gates the evidence with hard assertions. You get a `pass`, `warn`, or `block` verdict, a machine-readable report, an OpenTelemetry-flavored trace, and—when you need external proof—a tamper-evident evidence bundle.

<p align="center">
  <img src="https://raw.githubusercontent.com/LinQLab/nornsclaim-run/main/assets/demo/architecture.svg" alt="nornsclaim-run architecture: inputs, driver contract, runner, assertions, verdict lanes, emitted artifacts" width="860">
</p>

## Who it is for

| If you… | Then use it to… |
|---|---|
| Run AI coding agents in CI or local loops | Add an E2E gate before merge or release |
| Need machine-checkable agent behavior | Write scenarios instead of eyeballing transcripts |
| Need shareable proof | Emit tamper-evident evidence bundles |
| Want agent portability | Keep runners decoupled by a single `run(task, scenario)` driver contract |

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
| `packages/runner` | The runner. CLI entries `nornsclaim` / `nornsclaim-run` (npm bin); scenario paths resolve from your cwd first, then the package root. |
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
npm test        # 8 test suites, all green
```

Run the smallest end-to-end slice with the mock driver:

```bash
# pass → verdict pass, exit 0
node packages/runner/cli.js examples/mock-driver/scenarios/pass.json --driver=mock

# block → verdict block, exit 1
node packages/runner/cli.js examples/mock-driver/scenarios/block.json --driver=mock

# offline single-file HTML report (D-008: read-only, no network, no script)
node packages/runner/cli.js examples/mock-driver/scenarios/pass.json --driver=mock --html-out=report.html
```

Or run the published package without cloning — the bundled demo works from any
directory (scenario paths resolve from your cwd first, then the package root):

```bash
npx nornsclaim-run examples/mock-driver/scenarios/pass.json --driver=mock
```

## Use it in CI

```yaml
- uses: LinQLab/nornsclaim-run@v1.5.0
  id: gate
  with:
    scenario: examples/mock-driver/scenarios/pass.json
    driver: mock
```

A `block` verdict exits non-zero and fails the job — the gate is the merge policy,
not another green check to ignore. The action runs the published npm package via
`npx` (no install step) and works on any GitHub-hosted runner. Inputs: `scenario`,
`driver` (default `mock`), `cmd` (for the cli driver), `version`, `working-directory`.

Structured outputs (structured output, no swallowed exit codes): `steps.gate.outputs.verdict`
(`pass | warn | block | unknown`) and `steps.gate.outputs.exit-code`. The step also writes a
markdown summary into `$GITHUB_STEP_SUMMARY` (verdict, stats, findings table, evidence gaps)
and emits one `::error::` annotation per block finding. Downstream jobs can branch on the verdict:

```yaml
- uses: LinQLab/nornsclaim-run@v1.5.0
  id: gate
  with:
    scenario: scenarios/my-gate.json
    driver: cli
    cmd: node my-agent.js
- if: always() && steps.gate.outputs.verdict == 'block'
  run: echo "gate blocked the merge — see the step summary"
```

Validate scenarios before running them (same rules the runner enforces, shifted left):

```bash
node packages/eddastone/check.js my-scenario.json --manifest=scenarios/manifest.yaml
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

- **Software version** — semver, latest release `v1.5.0`.
- **Schema versions** — report/trace/evidence `0.1.0`, scenario/driver `0.1`.
  Frozen for v1; changes require a version bump + CHANGELOG + dual-sided regression.

## Known limits

(honest scope)

- Default CI runs the smoke tier; `full`-tier scenarios are allowed since D-008 and run via explicit entry points only — 6 scenarios in the `generic-cli` domain anchor distinct generic failure modes: honest multistep chain (pass), silent step-skip, content drift (lying artifacts), clobbered pre-existing artifacts, clean-artifacts-but-nonzero-exit, and forbidden-tool invocation (behavior violation).
- **Trail capture** (v1.5): the cli driver reads a convention-based tool trail (`<workspace>/.nornsclaim/trail.jsonl`, one ToolCall JSON per line) — `missing` shrinks to `['spans']` when the agent declares a trail; **disabledOps enforcement** (v1.5) consumes it driver-agnostically: violation → `block`, clean → `info`, no trail → `warn` (honest gap).
- MistCode driver declares `missing: ["spans"]` — SDK-native span dump not yet implemented.
- No trace query / aggregation / visualization / dashboards.
- CI gate runs on all three platforms (ubuntu / windows / macos) since the D-008 matrix.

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
