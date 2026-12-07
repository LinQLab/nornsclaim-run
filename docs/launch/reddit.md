# Reddit 首发帖（讨论型）

> 状态：待发布草稿。建议子版块：r/programming（主）、r/javascript、r/devops。
> Reddit 文化：少用发布腔，多用问题/讨论框，先讲故事再给链接。

**Title:** `AI coding agents exit 0 even when they break the contract — I built an E2E gate for them`

**Body:**

Quick context first: if you let coding agents (Codex, Claude Code, Cursor,
whatever) loose on a repo, you notice they *never* fail. Exit code 0. "Done."
Meanwhile they quietly violate contracts nobody encoded as tests — wrong
values, files they shouldn't have touched, steps they skipped — and your CI
is green because unit tests test code, not agent behavior.

I got tired of eyeballing transcripts, so I built nornsclaim-run. It's an
E2E gate: you describe a task once as a scenario with a final-state contract,
it runs the task against any agent through a single driver interface, and it
asserts on the artifacts the agent leaves behind. Verdicts are
`pass`/`warn`/`block` with exit codes 0/1/2 — a blocker is a one-vote veto,
and `block` fails your CI job. It also emits an OTel-flavored trace and can
seal a tamper-evident evidence bundle (SHA-256) when you need to prove to
someone outside the repo what actually happened.

The demo that made it click for me: same mock agent, two runs, exit code 0 in
both — but the artifacts differ, and the verdicts differ (one pass, one
block). The gate judges artifacts, not exit codes.

- Repo: https://github.com/LinQLab/nornsclaim-run
- npm: `npx nornsclaim-run <scenario> --driver=mock`
- Works as a GitHub Action too

Curious how others handle this: assertions on agent output? replay harnesses?
Or do you just review diffs and hope? Also happy to be told this is a solved
problem with an existing tool — the closest thing I found is rung, and it
checks whether the agent *ran* the checks, not whether the artifacts match a
contract.