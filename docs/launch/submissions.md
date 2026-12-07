# 渠道投递稿 — newsletter / 目录站

> 每篇都是可直接粘贴的成品。按顺序发，节奏见文末。

---

## 1. Console（console.dev）

独立开发者工具 newsletter，人工逐个试用后才收录，读者质量高。

**投稿入口**：https://console.dev/submit/ （填表单）

**What does it do? / Pitch（粘贴用）**：

> nornsclaim-run is an E2E gate for coding agents. A "scenario" declares a task plus artifact-level assertions; the runner drives the task through any agent (mock / CLI / MistCode driver contract) and returns pass / warn / block verdicts on the produced artifacts — traces, reports, evidence bundles. The premise: your coding agent exits 0 even when the work is wrong, so CI that only checks exit codes goes green anyway. This gate judges artifacts, not exit codes, and fails closed — a block verdict exits 1 with a SHA256-chained evidence bundle. MIT, single npm package, no service, no keys.

**Why Console will care**：和 newsletter 读者（自建工具的人）完全同频；三秒懂的 demo GIF 已在 README 首屏。

---

## 2. Node Weekly（Cooper Press）

Node/JS 生态周报，十万级订阅，纯文本投稿。

**投稿入口**：https://cooperpress.com/contact/ 或回复任一期 newsletter 的 submission 链接（表单）。

**Pitch（粘贴用）**：

> **nornsclaim-run** — E2E gate for coding agents (Node CLI). Run a task through your agent, then assert the artifacts it produced: traces, reports, evidence bundles. pass / warn / block verdicts with fail-closed behavior (block → exit 1 + SHA256-chained evidence bundle). Works with any agent via a small driver contract; mock, CLI, and MistCode drivers included. Install: `npx nornsclaim-run@1.1.1 scenarios/example.json --driver=mock`. MIT, 74 kB, zero dependencies to run. Also available as a GitHub Action for CI gates.

---

## 3. LibHunt — node.libhunt.com

Node 生态库目录，按"替代/同类"组织流量，长尾稳定。

**投稿入口**：https://github.com/JSdbPack/LibHunt/issues （Open a library issue，按模板填）

**Fields（粘贴用）**：

- Library name: `nornsclaim-run`
- Short description: `E2E gate for coding agents — judges artifacts, not exit codes`
- Alternatives / related: `jest`（通用断言框架，非 agent 场景）、`playwright`（浏览器 E2E，非 agent gate）
- License: MIT

**为什么值得**：LibHunt 的"The hottest ⭐ projects"周榜和同类对比页是开发者搜 "X alternative" 时的落点。

---

## 4. DevHunt（devhunt.org）

只收开发者工具的发布平台（PH 的 dev 版），有当日榜单，发布日带量。

**投稿入口**：注册后 https://devhunt.org/launch （New launch）

**Launch copy（粘贴用）**：

- Name: nornsclaim-run
- Tagline: E2E gate for coding agents — judges artifacts, not exit codes
- Description: Your agent exits 0 even when the work is wrong; CI goes green anyway. Declare a scenario (task + artifact-level assertions), run it through any agent via the driver contract, and get pass/warn/block verdicts with tamper-evident evidence bundles. Fail-closed: block → exit 1. npx one-liner, GitHub Action for CI, MIT.
- Maker comment: 见 show-hn.md 首段（同一叙事，删去 HN 特有的技术参数段）
- Assets: README 里的 demo GIF 和架构图直接复用

**择时**：周二或周三发射（PH/DevHunt 惯例）。

---

## 5. daily.dev

开发者聚合器，squads 机制，投图文自动抓元数据。

**入口**：注册账号后 https://app.daily.dev/posts/new （粘贴 URL）

**Note**：填 nornsclaim-run 仓库 URL 即可，标题和描述自动从 GitHub 元数据抓取；确保仓库 About 和 topics 已更新（已完成：12 个 topics，ci / testing / e2e-testing / developer-tools / ai-coding-assistant 等）。

---

## 节奏建议（一句话）

目录站（LibHunt、Uneed、daily.dev）随时可发；newsletter（Console、Node Weekly）随缘等收录；**DevHunt 选一个周二/三发射，48 小时内接 Show HN → Reddit → V2EX**，把发布日流量串成一条线。