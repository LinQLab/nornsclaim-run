# Contributing to nornsgate-engine

Thanks for your interest. nornsgate-engine follows a strict development discipline —
read [docs/AGENTS.md](docs/AGENTS.md) (the eight rules) before your first
change. The short version:

## Ground rules

1. **One contract, no forks.** All schemas live in `docs/INTERFACE.md`. Code
   implements the contract; never write a second interpretation in modules.
   Constants (span names, attribute names, enums, rule ids) come from
   `packages/glossbook` only.
2. **Run before you build.** An external dependency (or a new pipeline path)
   gets a hello-world that actually executes before it gets wrapped.
3. **"Runs green" means green.** Every change ships with real execution output,
   not "should work".
4. **Scope discipline.** v1 trace stays minimal schema + minimal SDK. If your
   idea would turn nornsgate-engine into another observability suite, it is out of
   scope. Ask first.
5. **Schema changes are breaking by default.** Bump the schema version in
   `INTERFACE.md` + `CHANGELOG.md` + run dual-sided regression, *then* code.

## Development flow

```bash
git clone https://github.com/LinQLab/nornsgate-engine.git
cd nornsgate-engine
npm install
npm test
```

Trunk-based: `main` is always releasable. Short-lived branches
(`feature/*`, `fix/*`), one logical change per commit, meaning explained in
the message (why, not what).

## Commit messages

```
<type>: <short description>

<optional body: the reason, constraints, evidence>
```

Types: `feat`, `fix`, `refactor`, `test`, `docs`, `chore`.

## Adding a driver

Read [`packages/runner/drivers/CONTRACT.md`](packages/runner/drivers/CONTRACT.md)
first. A driver must:

- return a `RunResult` even on failure (never throw out of `run`);
- declare evidence gaps in `missing` — no silent `[]` pretending nothing
  happened;
- contain no runtime-specific branching of another driver.

Register the driver in `packages/runner/drivers/index.js` and add a row to the
registry table in `CONTRACT.md` §4 with a runnable example under `examples/`.

## Reporting issues

Include: nornsgate-engine version, Node version, OS, the scenario file, and the full
console output. Redaction of secrets is handled at the pipeline level, but
please double-check your scenario files before pasting them.