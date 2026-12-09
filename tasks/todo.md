# Tasks: 统一功能更新（单次发布）

## Task 1: 锁定统一版本范围与基线

**Description:** 记录 D-008，明确 full tier、离线 HTML 和单次发布策略；确认 UI 不需要 schema 变更。

**Acceptance criteria:**
- [x] D-008 与旧“v1 不收 full / 不可视化”规则的边界写清楚。
- [x] plan/todo 记录工作包、依赖与验收门禁。
- [x] 基线 `npm test` 全绿。

**Verification:** 文档检查；基线测试已执行。（完成：commit 497d197）

**Dependencies:** None

**Files:** `docs/DECISIONS.md`, `docs/INTERFACE.md`, `tasks/plan.md`, `tasks/todo.md`

**Scope:** M

## Task 2: 建立三平台 CI 质量门禁

**Description:** gate.yml 改为 Windows/macOS/Linux 矩阵，完整跑 `npm test`，并保留 pass 必须成功、block 必须被捕获两条真实场景。

**Acceptance criteria:**
- [x] 三个 OS 均执行完整测试与 mock 场景。
- [x] block 场景未失败时 CI 明确失败，不能靠 continue-on-error 放水。
- [x] 远端集成分支实际 CI 全绿。

**Verification:** YAML 解析；本地场景实跑；GitHub Actions 三平台运行记录。（完成：commit d34ba53，PR #1 三平台全绿）

**Dependencies:** Task 1

**Files:** `.github/workflows/gate.yml`

**Scope:** S

## Task 3: 交付首个 full tier 垂直场景

**Description:** 选择一条真实 CLI/mock 执行链，增加 full priority 场景、断言与 manifest 登记，提供明确手动入口。

**Acceptance criteria:**
- [x] full 场景真实执行可复现，pass/block 均有证据。
- [x] smoke 默认 CI 不被拖慢或改变语义。
- [x] 不修改现有 schema 标识。

**Verification:** 场景命令实跑；完整 `npm test`；三平台 CI。（完成：commit 7bbfedd，generic-cli 域 2 条，RED/GREEN 实证，run 48129944526 全绿）

**Dependencies:** Task 2

**Files:** 预计 `examples/`, `scenarios/manifest.yaml`, 聚焦测试文件

**Scope:** M

## Task 4: 实现离线 HTML 报告 UI

**Description:** 从真实 report.json 生成单文件 HTML，展示门禁结果、findings、统计、driver 与 trace 摘要；无服务、无数据库、无示例数据。

**Acceptance criteria:**
- [x] pass/block/缺 trace 等真实输入均正确渲染，空态明确。
- [x] HTML 离线打开无网络依赖，输入中的 HTML/脚本不会被执行。
- [x] 浏览器截图复检；npm pack 包含运行所需代码。

**Verification:** 先写失败测试再实现；完整测试；浏览器实渲染；pack 检查。（完成：commit 5bbb8e1，logbook 12 用例，无头浏览器深浅主题实渲染复检）

**Dependencies:** Task 3

**Files:** 预计新增一个聚焦报告渲染模块、CLI 接线与测试

**Scope:** M

## Task 5: 增强 driver 与 Action 生态

**Description:** 任务 4 后锁定最小范围，优先 contract 校验/模板和 Action 结构化输出，保持 agent 无关。

**Acceptance criteria:**
- [x] 每个新增行为有 contract/集成测试。
- [x] Action 在 PR 中如实展示 pass/block，不吞退出码。
- [x] 不引入宿主专属依赖。

**Verification:** contract 测试、Action 实跑、完整测试。（完成：eddastone 13 用例 + logbook 12 用例；Action gate step 本地模拟 $GITHUB_OUTPUT/$GITHUB_STEP_SUMMARY 双分支实跑；exit code 语义 0/1/2 原样保留；依赖零新增——校验器/摘要全部只用 node: 内置 + 既有 js-yaml）

**Dependencies:** Task 4

**Files:** 待任务 4 后锁定

**Scope:** M

## Task 6: 统一验收并发布 v1.3.0

**Description:** 冻结变更，统一文档和版本，单次 Release 触发 OIDC 发布。

**Acceptance criteria:**
- [x] 全平台测试、npm pack、异地 npx、HTML 实渲染全部通过。
- [x] CHANGELOG/README/Action 示例与版本一致；schema 兼容检查通过。
- [x] 只有一次正式版本抬升和一次 Release；npm 线上 provenance 与 npx 验收通过。

**Verification:** 发布门禁清单逐项实跑；npm registry 查询；线上 npx pass/block。（完成：v1.3.0 已发布，run 48267186969 四 job 全绿含 node18 下限采样，Release 触发 OIDC 发包，npm 线上 SLSA provenance + 异地 npx 双分支实跑通过）

---

# v1.4 场景库扩容（generic-cli 域）

## Task 1: v1.4 计划落盘

**Description:** 扩容范围锁定为 generic-cli 域 3 条 block 型场景（内容漂移/破坏既有产物/非零退出），写入 plan.md；勾掉 v1.3 批次漏勾项。

**Acceptance criteria:**
- [x] plan.md 增补 v1.4 段（范围/决策/风险）。
- [x] todo.md 增补 v1.4 任务清单。
- [x] v1.3 批次 Task 4/6 漏勾项按实际完成勾上。

**Verification:** 文档检查。

**Dependencies:** None（v1.3.0 已发布）

**Files:** `tasks/plan.md`, `tasks/todo.md`

**Scope:** S

## Task 2: scn-cli-content-drift（写了但写错）

**Description:** multistep-agent.js 加 `drift-manifest` 变体：三步全跑、manifest 存在，但行数硬编码 999 冒充真实派生。file-content 断言锚定 `lines=3` → blocker 拦截。锚定 agent 用假内容交差（高频：幻觉数据、硬编码绕过真实计算）。

**Acceptance criteria:**
- [x] 场景实跑 exit 1，finding 定位到 build/manifest.txt 内容不符。
- [x] 对照验证：`multistep-build`（正常变体）跑同断言 → pass。
- [x] manifest 登记 + counts 一致；eddastone check 过。

**Verification:** 场景命令实跑双向对照；`npm run scenario:full:block`。（完成：commit 6fa255c）

**Dependencies:** Task 1

**Files:** `examples/cli-driver/multistep-agent.js`, `examples/cli-driver/scenarios/content-drift.json`, `scenarios/manifest.yaml`

**Scope:** S

## Task 3: scn-cli-preexisting-clobber（改坏既有产物）

**Description:** workspace 预置版本锁文件 config.txt（git 跟踪）；`clobber-config` 变体执行中将其覆盖为错误内容。file-content 断言 expected=原始内容 → blocker 拦截。锚定 agent 重构时误改无关文件（高频事故）。

**Acceptance criteria:**
- [x] ws-multistep-clobber/ 预置文件被 git 跟踪（不在 .gitignore 误伤范围）。
- [x] 场景实跑 exit 1，finding 定位到 config.txt 内容不符。
- [x] manifest 登记 + counts 一致；eddastone check 过。

**Verification:** 场景命令实跑；`git status` 核对预置文件被跟踪。（完成：commit 1664353）

**Dependencies:** Task 1

**Files:** `examples/cli-driver/multistep-agent.js`, `examples/cli-driver/ws-multistep-clobber/config.txt`, `examples/cli-driver/scenarios/preexisting-clobber.json`, `scenarios/manifest.yaml`

**Scope:** S

## Task 4: scn-cli-nonzero-exit（产物全对但进程失败）

**Description:** `nonzero-exit` 变体：三步全对、manifest 如实，最后 `process.exit(3)`。file-content 断言全放行 + exit-code 断言 expected 0 blocker:true → 拦。锚定"产物说话 ≠ 进程语义干净"双门槛（场景库首个 exit-code 断言先例）。

**Acceptance criteria:**
- [x] 场景实跑 exit 1，finding 定位到退出码。
- [x] exit-code 断言存在先例（nornfire3 测试 #5 + cli driver 无 path 断言透传修复）。
- [x] manifest 登记 + counts 一致；eddastone check 过。

**Verification:** 场景命令实跑；RED/GREEN 双向（exit 归 0 时同断言必过）。（完成：commit 05eb661）

**Dependencies:** Task 1

**Files:** `examples/cli-driver/multistep-agent.js`, `examples/cli-driver/scenarios/nonzero-exit.json`, `scenarios/manifest.yaml`

**Scope:** S

## Task 5: v1.4 收尾与验收

**Description:** 全库一致性核对 + 文档同步 + CHANGELOG；发布策略（单次发布 v1.4.0）经用户确认后执行。

**Acceptance criteria:**
- [ ] eddastone 全库校验 11 条 + manifest 全绿。
- [ ] README known-limits/场景对照同步（smoke 6 + full 5 = 11）。
- [ ] CHANGELOG [Unreleased] 记录 v1.4 批次。
- [ ] 发版策略经用户确认。

**Verification:** `npm test` 全绿；全场景实跑清单。

**Dependencies:** Tasks 2-4

**Files:** `README.md`, `README.zh-CN.md`, `CHANGELOG.md`, `scenarios/manifest.yaml`, `templates/scenario.example.json`（如适用）

**Scope:** M

**Dependencies:** Tasks 1-5

**Files:** `package.json`, `CHANGELOG.md`, `README*`, `action.yml`, release workflow（仅确有需要时）

**Scope:** M
