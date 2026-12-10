# Show HN: nornsclaim-run — E2E gate that blocks AI-agent regressions

> 状态：待发布草稿（目标：Hacker News, Show HN）。标题 ≤ 80 字符。

**Title:** `Show HN: nornsclaim-run — E2E gate that blocks AI-agent regressions`

**Body:**

AI coding agents almost always exit 0. "Done" is not "correct" — the agent
breaks a contract, exits cleanly, and the regression only surfaces days later.
Unit tests test code, not agent behavior; transcripts can be read but not
asserted. I built a gate that closes that hole.

nornsclaim-run turns a task into a scenario (steps + a final-state contract),
runs it against *any* agent through one driver interface
(`run(task, scenario) → RunResult`), and gates the artifacts with hard
assertions. Outputs: a `pass`/`warn`/`block` verdict with exit codes 0/1/2
propagated to CI, a machine-readable report, an OpenTelemetry-flavored trace,
and — when you need external proof — a tamper-evident evidence bundle
(SHA-256 sealed, redaction is a hard gate).

The demo is two runs of the same mock agent: it exits 0 both times, the
artifacts differ, and the verdicts differ. The gate evaluates artifacts,
not exit codes.

- Repo: https://github.com/LinQLab/nornsclaim-run
- npm: `npx nornsclaim-run <scenario> --driver=mock`
- GitHub Action: a `block` verdict fails the job

Design decisions I'd most like challenged:

1. **Assertions on final state, not process** — we judge the artifacts the
   agent leaves behind, never its own report. Fail-closed on unknown drivers
   (exit 2, never "ran fine").
2. **One driver contract, agents stay swappable** — mock (scripted), cli
   (black-box any executable), mistcode (real SSE trace) are peers; your agent
   is a ~100-line driver.
3. **One-vote veto** — a blocker finding is not diluted by pass rate.

Honest limits: early-stage (v1.5.0), no trace query/dashboards, developed
and verified on Windows (CI now gates 3 OS x node 22 + node 18 floor).

Happy to answer anything about the schema, the driver contract, or the
evidence bundle format.