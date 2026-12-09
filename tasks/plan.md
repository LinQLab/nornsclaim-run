# Implementation Plan: nornsclaim-run 统一功能更新

来源：2026-12-08 LinQ 确认的方向与发布策略。目标版本暂定 `v1.3.0`，全部工作完成后只发布一次；中间不发 npm、不打 GitHub Release。

## Overview

在保持 agent 无关、文件即数据、CI 门禁语义不变的前提下，依次补齐三平台质量门禁、首个 full tier 垂直场景、离线 HTML 报告，以及受控的 driver/Action 生态增强。最终统一验收并从 `1.2.0` 升至 `1.3.0`（若出现契约 breaking，再重新定版本）。

## Architecture Decisions

- **先地基后 UI**：三平台 CI 与真实场景先行；UI 在报告输入经 full tier 验证后实现，避免返工。
- **schema 不变**：现有 report 的 `verdict/findings/stats/meta.driver/meta.trace` 与 evidence 的 `firstError/profile/integrity` 已足够第一版 HTML；不为展示层新增字段。
- **full tier 是新增能力**：旧规则“v1 不收 full”由 D-008 明确 supersede；smoke 仍是默认 CI，full 有独立入口。
- **UI 只读、离线、单文件**：由真实 JSON 渲染，不内置示例数据，不起服务，不引入数据库/账号/云端聚合。
- **独立产品**：MistCode 仍只是平级 driver；不做宿主专属架构。
- **统一发布**：集成分支 `integration/v1.3.0`；每个垂直切片独立原子提交和实跑验收，最后单次 Release 走 OIDC。

## Baseline

- 2026-12-08：`npm test` 8 套件全绿。
- 本地与远端 main 无内容分叉（CHANGELOG 仅换行符差异）。
- 现有 CI 只在 Ubuntu 跑 mock pass/block，未运行完整 `npm test`，未覆盖 Windows/macOS。

## Task List

详细验收见 `tasks/todo.md`。

1. [ ] 锁定统一版本范围与基线（D-008 + 本文档）
2. [ ] 建立 Windows/macOS/Linux CI 质量门禁
3. [ ] 交付首个 full tier 垂直场景
4. [ ] 实现离线 HTML 报告 UI
5. [ ] 增强 driver 与 Action 生态（开始前锁定最小范围）
6. [ ] 统一验收并发布 v1.3.0

## Checkpoints

- **Checkpoint A（任务 1-2）**：规则冲突已决策；三平台完整测试和 pass/block 门禁全绿。
- **Checkpoint B（任务 3-4）**：full tier 可复现拦截；HTML 对 pass/block/缺 trace 实数据渲染并完成浏览器复检。
- **Checkpoint C（任务 5-6）**：生态增强实测通过；统一发布门禁全绿后才允许抬版本和打 Release。

## Risks and Mitigations

| Risk | Impact | Mitigation |
|---|---|---|
| 跨平台路径或进程行为差异 | 后续功能在不支持的平台上失效 | 矩阵 CI 提前暴露；只修真实失败，不预设问题 |
| full tier 与旧 v1 护栏冲突 | 规则/实现漂移 | D-008 明确范围；smoke/full 入口分离，schema 不变 |
| UI 变成平台化 | 架构与定位偏移 | 单文件、只读、离线；禁止服务器、数据库、账号和聚合 |
| 单次集成变更面大 | 最终验收困难 | 小步原子提交，每个切片独立验收；任何一步失败不进入下一步 |
| 网络导致 git push 不稳 | 中断或重复操作 | 本地提交为 save point；远端操作用 gh API；不盲目重复有副作用命令 |

## Open Questions

- 任务 5 的最小生态范围在任务 4 验收后锁定，避免一次性铺得过大。

---

# Implementation Plan: v1.4 场景库扩容（generic-cli 域）

来源：2026-12-09 LinQ 指令「开，三步路线图 v1.4 先做」。v1.3.0 已发布（D-008 闭环）；
本批次在其上继续，收尾时统一验收、版本抬升与发布策略另行确认。

## Overview

场景库 8 条（smoke 6 + full 2）→ 扩容至 11 条：generic-cli 域新增 3 条 block 型场景，
锚定三个开源通用 agent 失败模式，与既有 silent-skip（跳步）互补、互不重叠：

| 新场景 | 失败模式 | 一句话锚点 |
|---|---|---|
| scn-cli-content-drift | 写了但写错 | manifest 存在但行数说谎（硬编码 999 冒充真实派生） |
| scn-cli-preexisting-clobber | 改坏既有产物 | agent 执行中覆盖 workspace 预置的版本锁文件 |
| scn-cli-nonzero-exit | 产物全对但进程失败 | 三步全过、manifest 如实，最后 exit 3 |

## Architecture Decisions

- **schema 不变**：三条只用现有 file-content / exit-code 断言语义（exit-code 是场景库
  首个先例，nornfire 早已实现，eddastone 词表已含）。
- **全走 cli driver + full 档**：沿 D-008 generic-cli 定位；不进默认 CI，显式入口运行。
- **agent 变体全部落在 multistep-agent.js**：单文件演进，变体间共享三步链骨架；
  每条场景的 block 锚点在产物/退出码上可定位。
- **RED/GREEN 实证铁律**：每条场景交付时 agent 正常跑（exit 1 被拦）+ 断言锚点单独
  验证（正常变体跑同断言 → pass），不收"只会红"的场景。

## Task List

- [ ] Task 1: v1.4 计划落盘（本文件 + todo.md + 勾掉 v1.3 批次漏勾项）
- [ ] Task 2: scn-cli-content-drift（drift-manifest 变体 + 场景 + 登记 + 实证）
- [ ] Task 3: scn-cli-preexisting-clobber（clobber-config 变体 + 预置 pin 文件 + 场景 + 登记 + 实证）
- [ ] Task 4: scn-cli-nonzero-exit（nonzero-exit 变体 + exit-code 断言先例 + 场景 + 登记 + 实证）
- [ ] Task 5: 收尾——eddastone 全库校验、README known-limits、CHANGELOG、验收与发布策略确认

## Checkpoints

- **Checkpoint A（Task 2-4 后）**：3 条场景实跑全 block（exit 1）且 finding 定位准确；
  manifest counts 一致（smoke 6 + full 5 = 11）；eddastone check 全绿；npm test 全绿。
- **Checkpoint B（Task 5）**：文档一致 + 发版策略经用户确认。

## Risks and Mitigations

| Risk | Impact | Mitigation |
|---|---|---|
| exit-code 断言无先例，场景语义理解偏 | 断言永不触发（假绿） | RED/GREEN 双向实证：变体触发 + 退出码改回 0 时同断言必过 |
| clobber 场景预置文件被 .gitignore 误伤 | 断言目标缺失（假 block） | ws-* 目录只忽略 build/ 与 out.txt；提交前 git status 核对 |
| 三条场景同质化（都是 block） | 覆盖面错觉 | manifest source 字段写清各自锚点差异；与 silent-skip/full-pass 对照表入 README |


---

# Implementation Plan: v1.5 轨迹采集与 disabledOps 强制检测（driver 生态）

来源：2026-12-10 LinQ 指令「开，路线图 v1.5 先做」。与 v1.4 批次攒着统一发版
（用户 2026-12-09 确认）；发版时版本号届时与用户确认。

## Overview

兑现 notCoveredYet 登记的两个真实缺口（生态增强批次）：
1. **cli driver 轨迹采集**——toolCalls 恒空 + missing 声明 → 约定式轨迹
   （agent 写 `.nornsclaim/trail.jsonl`，driver 读取解析；文件即数据，driver 不假装）
2. **disabledOps 强制检测**——现仅 info 登记 → runner 层 driver 无关的三态检测：
   有轨迹+违规 → block（定位 tool+seq）；有轨迹+无违规 → info（enforced）；
   无轨迹+已声明 → warn（cannot enforce，如实声明能力缺口，不炸存量场景）

另修 v1.3 遗留：test_eddastone.js 漏出 npm test 链（已修，commit 45ee68e）。

## Architecture Decisions

- **轨迹是约定不是协议**：`.nornsclaim/trail.jsonl` 每行一个 ToolCall JSON
  （CONTRACT.md §3 形状）；agent 写什么 driver 读什么——不引入协议/依赖。
- **fail-closed 边界不变**：轨迹文件不存在 → missing 如实保留 'toolCalls'；
  损坏行进 errors，能解析多少是多少，不猜不补。
- **disabledOps 检测 driver 无关**：在 runner 层消费 runResult.toolCalls——
  cli（轨迹文件）/ mistcode（SSE 事件流）自动同享；mock 恒空 → warn 如实。
- **场景库 +1**：disabled-op-violation 锚定场景（agent 轨迹出现禁用工具 →
  block），门禁有牙验证；RED/GREEN 双向实证。
- **schema 不变**：report/trace/evidence 标识与版本不动；toolCalls 是既有字段。

## Task List

- [x] Task 0: test_eddastone.js 补进 test 链（45ee68e）
- [x] Task 1: v1.5 计划落盘（本段）
- [ ] Task 2: cli driver 轨迹采集（trail.jsonl 约定 + CONTRACT.md §cli 章节更新）
- [ ] Task 3: disabledOps 强制检测（runner 层三态 + watchship/nornfire 不改动）
- [ ] Task 4: multistep-agent 写轨迹 + disabled-op-violation 锚定场景（RED/GREEN + 登记）
- [ ] Task 5: 收尾——文档、CHANGELOG、验收、CI、发版策略确认

## Checkpoints

- **Checkpoint A（Task 2-4 后）**：带轨迹的 cli 场景实跑 toolCalls 非空且 missing 收窄；
  违规场景 block 定位到 tool；存量 5 条 full 场景 verdict 全部不变；npm test 全绿。
- **Checkpoint B（Task 5）**：文档一致 + 发版策略经用户确认。

## Risks and Mitigations

| Risk | Impact | Mitigation |
|---|---|---|
| 轨迹行损坏/半截写入 | 假证据或 crash | 逐行 try-parse；坏行进 errors 跳过；tool 非空字符串才收 |
| 三态检测改坏存量场景 verdict | 现有场景全炸 | 检测只加 finding 不改既有断言链；Checkpoint A 全量对照 verdict |
| mock 场景 disabledOps 语义回归 | smoke 行为漂移 | mock 恒无轨迹 → warn 明确 "cannot enforce"；info 登记保留 |
