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
