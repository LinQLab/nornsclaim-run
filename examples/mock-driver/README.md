# mock driver 示例 — mock 层链路验证

本目录是 driver 契约里 `mock` driver 的最小实跑：`packages/mock-agent` 按 scenario
`steps` 的 action 名生成 `mock-out/` 下的终态产物，nornfire 对产物做 file-content 断言。

**定位**：mock runtime 不执行任何真实代码，只模拟「一次改版后的产物状态」。它验证的是
链路（驱动 → 落盘 → 断言 → verdict → exit code），**不是 agent 能力**——agent 行为的
证据由 `examples/cli-driver`（黑盒）与 `examples/mistcode-driver`（真实 SSE 轨迹）承担。

## 跑法（在 nornsgate-engine 仓库根）

```bash
# 正向：mock 产物符合契约 → pass, exit 0
node packages/runner/cli.js examples/mock-driver/scenarios/pass.json --driver=mock

# 拦截：mock 产物违反契约（height=64 vs 契约 height=48）→ block, exit 1
node packages/runner/cli.js examples/mock-driver/scenarios/block.json --driver=mock
```

## 语义要点

- **断言语 `/mock-out/X`** 是 mock driver 的自有约定：解析为仓库根 `mock-out/X`
  （`resolveAssertions` 钩子，runner 不感知此约定）。dogfood 场景（T3.3 起）声明
  `runtime: "mistcode-runtime"`，用 `--driver=mock` 跑会 **exit 2**（runtime 错配，
  fail-closed）——mock 不认 `@mistcode-repo/` 真实路径，错配不是「跑过了」。
- mock 产物文件（`mock-out/*.txt`）每次 run 重新生成；内容由 `packages/mock-agent`
  的 ACTIONS 表决定。