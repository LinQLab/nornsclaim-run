# V2EX 首发帖（分享创造）

> 状态：待发布草稿。建议节点：分享创造（主）/ 程序员。V2EX 文化：短、直给、
> 有具体 Demo，不写空话。

**标题：** AI 编程 agent 每次都 exit 0，我做了个 E2E 门禁把静默回归拦在合并前

**正文：**

如题。起因是发现自己陷入一个循环：agent 跑完说"改完了"，退出码 0，diff 扫一眼
也合理，合并。然后过几天某个契约被悄悄改坏了——而单测全绿，因为单测测代码，
不测 agent 行为。

于是做了 nornsclaim-run：把一次任务写成场景（步骤 + 终态契约），对**任何**
agent 跑一遍，只对产物做硬断言，出 pass/warn/block 判定，退出码 0/1/2 直接
传给 CI——block 就是 job 失败，合并策略，不是摆设。

最能说明问题的一次演示：同一个 mock agent 跑两次，退出码都是 0，但产物不同，
一次 pass 一次 block。门禁判断的是产物，不是退出码。

一些设计取舍：

- agent 可替换：runner 只认一个 driver 契约 `run(task, scenario) → RunResult`，
  内置 mock / cli / mistcode 三个 driver，换 agent 不动门禁
- 一票否决：blocker finding 不被通过率稀释
- fail-closed：未登记 driver、参数缺失，退出码 2，绝不伪装成"跑过了"
- 需要对外举证时出防篡改证据包（报告 + 脱敏 trace + SHA-256）

诚实部分：v1.x 只收 smoke 档场景，不做 trace 查询/看板，Windows 上开发验证，
早期项目，求拷打。

- 仓库：https://github.com/LinQLab/nornsclaim-run
- npm：`npx nornsclaim-run <scenario> --driver=mock`
- GitHub Action 也有一行引用的方式

README 首屏有 demo GIF 和架构图。对 driver 契约设计有意见的欢迎来拍。