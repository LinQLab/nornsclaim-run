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
- [ ] pass/block/缺 trace 等真实输入均正确渲染，空态明确。
- [ ] HTML 离线打开无网络依赖，输入中的 HTML/脚本不会被执行。
- [ ] 浏览器截图复检；npm pack 包含运行所需代码。

**Verification:** 先写失败测试再实现；完整测试；浏览器实渲染；pack 检查。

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
- [ ] 全平台测试、npm pack、异地 npx、HTML 实渲染全部通过。
- [ ] CHANGELOG/README/Action 示例与版本一致；schema 兼容检查通过。
- [ ] 只有一次正式版本抬升和一次 Release；npm 线上 provenance 与 npx 验收通过。

**Verification:** 发布门禁清单逐项实跑；npm registry 查询；线上 npx pass/block。

**Dependencies:** Tasks 1-5

**Files:** `package.json`, `CHANGELOG.md`, `README*`, `action.yml`, release workflow（仅确有需要时）

**Scope:** M
