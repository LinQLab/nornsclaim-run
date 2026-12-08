# cli driver 示例 — 「任何能在终端跑的 agent 立即可用」

本目录证明 driver 契约（`packages/runner/drivers/CONTRACT.md`）的核心承诺：
**nornsclaim-run 不关心 agent 是什么，只要它能在命令行跑起来。**

`fake-agent.js` 是个 20 行的假 agent——它不代表任何真实产品，
只是 cli driver 的最短活样本。换成你自己的 agent，只需改 `--cmd`。

## 跑法（在 nornsclaim-run 仓库根）

```bash
# 正向：agent 产出符合断言 → verdict pass, exit 0
node packages/runner/cli.js examples/cli-driver/scenarios/pass.json \
  --driver=cli --cmd="node examples/cli-driver/fake-agent.js"

# 拦截 A：agent exit 0 但产物内容不符 → verdict block, exit 1
node packages/runner/cli.js examples/cli-driver/scenarios/block-content.json \
  --driver=cli --cmd="node examples/cli-driver/fake-agent.js"

# 拦截 B：agent exit 0 但应有 artifact 缺失 → verdict block, exit 1
node packages/runner/cli.js examples/cli-driver/scenarios/block-missing.json \
  --driver=cli --cmd="node examples/cli-driver/fake-agent.js"
```

## full tier 场景 — 多步执行链（D-008 起新增）

`multistep-agent.js` 是一个真实多步 agent：写报告 → **读取**报告派生 manifest
→ 交叉校验，步间有真实数据依赖。配套两条 full 档场景（不进默认 CI，显式跑）：

```bash
# 正向：三步全走，manifest 从实际读取派生 → verdict pass, exit 0
npm run scenario:full

# 静默跳步：agent 跳过 manifest 派生但 report 照常产出、进程照样 exit 0
# → 唯 manifest 缺失被 blocker 断言拦下 → verdict block, exit 1
npm run scenario:full:block
```

smoke 三条覆盖的是「完全没产出」；这条 full 场景锚定更隐蔽的失败模式——
**多步任务部分完成却 exit 0**。agent 干了大部分活（report 断言会过），
只有终态产物断言能拦住它：跑完≠通过，产物说话。

## 语义要点

- **workspace 隔离**：三个场景各自跑在独立工作区（`ws-*`），断言路径相对
  workspace 解析——由 cli driver 的 `resolveAssertions` 负责，runner 不感知此约定。
- **`--cmd` 相对路径按调用目录解析**：driver spawn 子进程的 cwd 是 agent 工作区，
  但 `--cmd` 里写的相对路径相对你调用 nornsclaim-run 的目录解析——否则 workspace 一换，
  你自己写的路径就失效（不存在时不改写，让 spawn 如实报错进 errors）。
- **退出码 ≠ 通过**：三个场景里 agent 进程都正常退出（exit 0），拦截完全由
  nornfire 终态断言决定——这正是「driver 只负责跑和如实记录，判定在门禁」的契约 §2.1。
- **`ws-*/out.txt` 是生成物**：每次运行由 agent 写入，不是仓库资产。