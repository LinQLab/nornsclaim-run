# AI 编程助手每次都说"改完了"——可你的代码正在悄悄变坏

> 状态：待发布草稿（目标：掘金 / 知乎 / 微信公众号）。演示数据来自 nornsclaim-run 仓库真实运行。

## 一个熟悉的下午

Agent 跑完，输出一行"Done"，退出码 0，终端干干净净。你扫了一眼 diff，看起来合理，合并。

三天后，测试在另一个场景挂了；或者更糟——没人挂，但某个你写在文档里的契约被悄悄破坏了，直到用户投诉才浮出水面。

这类事故有个共同点：**agent 从未失败过，失败的是它的产物。**

退出码 0 只说明"进程正常结束"，不说明"改对了"。而现在的工程链路里，我们恰恰把"退出码 0"当成了"改对了"。

## 问题有名字：静默回归

CI 跑单测，绿灯；code review 看 diff，合理；agent 自己报告，成功。三道关卡，三道都在看**代码**，没有一道在看**agent 的行为契约**。

具体一点，下面这些全部"跑过即通过"：

- Agent 按约定应该把高度调成 48，它调成了 64——单测不测这个，契约在文档里，而文档不是代码。
- Agent 应该只改组件 A，顺手重构了组件 B——diff 看起来都挺合理。
- Agent 应该跑完测试再报告，它跳过了测试——报告说"all done"。
- 同样一个任务，这周跑和上周跑行为不一致——没人能重放，因为没人记录。

单测框架（pytest/vitest）测的是代码，不是 agent；聊天记录能看，但不能断言。"用眼睛翻 transcript"不构成质量门禁。

## 换一个判断对象：不判断 agent，判断产物

[nornsclaim-run](https://github.com/LinQLab/nornsclaim-run) 的出发点只有一句话：

> **门禁判断的是产物，不是退出码。**

做法是把「一次任务」写成可重放的场景：任务说明 + 步骤 + 终态契约（`finalState`）。一次运行 = 把场景喂给任意 agent，然后对**它留下的东西**做硬断言。

![架构：一次运行的完整链路](https://raw.githubusercontent.com/LinQLab/nornsclaim-run/main/assets/demo/architecture.svg)

链路的关键在三层：

1. **driver 契约**——runner 与 agent 之间只有一个接口：`run(task, scenario) → RunResult`。mock（脚本化 agent）、cli（黑盒跑任何可执行文件）、mistcode（真实 SSE 轨迹），以及你自己写的 driver，全部平级。agent 可替换，门禁不动。
2. **硬断言**——`finalState` 声明终态契约，断言引擎只回答"命中/未命中"。没有 87% 通过率，blocker 是一票否决。
3. **判定与退出码**——`pass` / `warn` / `block`，退出码 0 / 1 / 2 传播给 CI。`block` 让 job 失败，门禁是合并策略，不是又一颗可以忽略的绿灯。

fail-closed 是铁律：未登记的 driver、参数缺失、runtime 错配，一律退出码 2——配置错误绝不伪装成"跑过了"。

## 看一次真实的拦截

同一个 agent，同样退出码 0，两次运行：

```bash
$ npx nornsclaim-run examples/mock-driver/scenarios/pass.json --driver=mock
▶ Verdict: pass
   [info] round-1.nornfire.assert.fs-height-64 — Assertion passed
exit code 0 → CI stays green

$ npx nornsclaim-run examples/mock-driver/scenarios/block.json --driver=mock
▶ Verdict: block
   [block] round-1.nornfire.assert.fs-height-48 — Assertion failed: expected height=48
exit code 1 → job fails before merge
```

第二次运行里，agent 把高度写成了 64，而契约要求 48。进程退出码依旧是 0——但门禁拦下了这次合并。

这就是全部卖点：**同样的 agent、同样的退出码，产物不一样，判定就不一样。**

## 当需要对外举证时

门禁的输出不止 pass/block。每次运行产出机器可读报告和 OpenTelemetry 风格的 trace；需要外部举证时（客户验收、合规审计、事故复盘），可以封一个防篡改证据包：报告 + 已脱敏 trace + 版本 profile + 第一错定位 + SHA-256 完整性。消费方重算哈希即可验证证据未被篡改。脱敏是硬闸——trace 不满足脱敏要求时拒绝出包，raw trace 不可能泄进对外证据。

## 诚实的边界

v1.x 明确不包含，说清楚比装全能重要：

- 只收 smoke 档场景，`full` 档未实现。
- 不做 trace 查询 / 聚合 / 可视化 / 看板——v1 只保证格式与落盘。
- mistcode driver 的 SDK 原生 span 转贮未实现，缺口如实声明，不假装没有。
- 早期项目，star 数还很小，需要在真实项目里被拷打。

## 入口

- 仓库：https://github.com/LinQLab/nornsclaim-run
- npm：`npx nornsclaim-run <scenario> --driver=mock`
- CI：GitHub Action 一行引用，`block` 即 job 失败
- Demo GIF / 架构图都在 README 首屏

如果你也在被"agent 永远 exit 0"困扰，或者对 driver 契约的设计有不同看法，欢迎来仓库开 issue——尤其想要的是压力测试，不是 star。