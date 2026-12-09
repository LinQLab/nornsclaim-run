# Changelog

本文件按版本记录 schema/契约/行为变化（AGENTS.md v1.0 澄清：软件版本走 semver、schema 版本独立递增）。
v0.4.0 之前的行为性里程碑为回填写入（依据 `tasks/plan.md` 与会话记录）。

## [Unreleased] — v1.5 轨迹采集 + disabledOps 强制检测（与 v1.4 批次攒着统一发版）

- **feat(driver)**：cli driver 约定式轨迹采集（v1.5 Task 2）——agent 把工具调用逐行写入 `<workspace>/.nornsclaim/trail.jsonl`（每行一个 ToolCall JSON，文件即数据、零协议零依赖）；driver 子进程退出后如实读取：`tool` 非空才收、`seq` 缺按行序补、损坏行进 errors 跳过；文件不存在 → `missing` 如实保留 `'toolCalls'`，存在（哪怕空）→ 收窄到 `['spans']`。14 用例聚焦套件（`test_cli_trail.js`）。CONTRACT.md 落约定
- **feat(runner)**：disabledOps 强制检测（v1.5 Task 3，`packages/runner/disabled-ops.js` 纯函数，driver 无关）——直接消费 `runResult.toolCalls`：违规 → **block**（evidence 定位 `tool#seq`）、干净 → info（enforced）、无轨迹 → warn（enforcement impossible，如实声明缺口，不炸存量场景）。替换旧的无条件 info 登记。9 用例套件（`test_disabled_ops.js`）。cli（轨迹）与 mistcode（SSE）同享同一条检测路径
- **feat(scenarios)**：`scn-cli-disabled-op-violation` 行为违规锚定场景（v1.5 Task 4，场景库 11 → 12）——agent 产物全对、轨迹如实，但轨迹里多一行被禁 `rm_rf` 调用；产物断言全部放行作对照，唯 disabledOps 检测拦（finding 定位 `rm_rf#seq4`）。锚定「产物说话 ≠ 行为合规」：危险操作不破坏产物时产物断言永远看不见
- **fix(test)**：`test_eddastone.js`（13 用例）自 1.3.0 起漏出 npm test 链——文件在盘但 CI 从未跑过场景校验器；v1.5 范围盘点时发现并补进（45ee68e）
- **fix(gitignore)**：`ws-*/.nornsclaim/` 轨迹是逐次运行证据，非跟踪夹具（首次跑违规场景时误提交，已 untrack）
- **验证**：RED/GREEN 双向（违规场景 block 定位 rm_rf#seq4；诚实链 exit 0 + toolCalls captured + 零 enforcement finding）；存量 5 条 full 场景 verdict 全部不变（轨迹采集是证据增强不是行为变更）；eddastone 全库 12 条 + manifest 一致；`npm test` 12 套件全绿

## [Unreleased] — v1.4 场景库扩容：generic-cli 域 3 条 block 型场景

- **feat(scenarios)**：场景库 8 → 11 条（smoke 6 + full 5），generic-cli 域新增 3 条互不重叠的通用失败模式锚点，全部 cli driver / full 档 / 显式入口（`scenario:full:drift` / `:clobber` / `:nzexit`）：
  - `scn-cli-content-drift`：**写了但写错**——manifest 存在但行数说谎（硬编码 999 冒充真实派生），agent 自己的弱校验放行，唯外部门禁的产物断言拦（与 silent-skip 的"文件缺失"互补）
  - `scn-cli-preexisting-clobber`：**改坏既有产物**——workspace 预置版本锁文件（git 跟踪），任务全对但 step2.5 覆盖它；锚定重构时误改无关文件的高频事故
  - `scn-cli-nonzero-exit`：**产物全对但进程失败**——三步全对、产物诚实，最后 exit 3；场景库首个 exit-code 断言先例（产物断言放行对照）
- **fix(driver)**：cli driver `resolveAssertions` 假设所有断言都有 path——exit-code 断言是 runtime 级（无 path），`path.isAbsolute(undefined)` 直接崩；该 bug 由 nonzero-exit 场景首次实跑抓到（exit-code 无先例的代价），已修：无 path 断言原样透传
- **验证**：Checkpoint A 全绿——mock 2 条（pass 0 / block 1）+ full 5 条（诚实链 0 / 其余 4 条全 1 fail-closed）实跑，finding 全部精确定位；eddastone 全库 11 条 + manifest 一致；smoke 6 条为 mistcode-runtime 狗粮场景（本地无 MistCode 环境，fail-closed exit 2 如实拒绝，schema 由 eddastone 静态校验覆盖）

## [1.3.0] - 2026-12-09 — D-008 统一更新：三平台门禁 + full tier 落地（单次发布）

- **docs(scope)**：D-008 决策落盘——统一功能更新边界：`full` 档场景自本决策起允许新增（supersede "v1 只收 smoke"）；可视化收窄为离线只读单文件 HTML（无服务、无数据库、无示例数据）；本批更新完成后**单次发布**（1.3.0，无 schema breaking），开发期只做原子提交与 CI 验证、不发版
- **ci(gate)**：`gate.yml` 从单平台改为三平台矩阵（ubuntu/windows/macos，fail-fast: false）——完整 `npm test`（8 套件）+ mock pass 场景必须绿 + mock block 场景必须被拦（断言显式 POSIX shell，block 没被拦时 CI 明确红，不靠 continue-on-error 放水）
- **feat(scenarios)**：首个 full tier 垂直场景落地（`generic-cli` 新域，锚定开源通用 agent 失败模式）——`multistep-agent.js` 三步真实数据依赖执行链（写 report → 真实读取派生 manifest → 交叉校验）；`skip-manifest` 变体跳步仍 exit 0，锚定「多步任务部分完成却进程成功」的静默跳步失败模式（smoke 只覆盖完全没产出）。两条场景：full-pass（3 blocker 断言，pass exit 0）/ full-silent-skip（report 断言有意放行、唯 manifest 缺失被 blocker 拦下，block exit 1，finding 定位到产物路径）
- **feat(entries)**：`npm run scenario:full` / `scenario:full:block` 显式入口（不进默认 CI，符合 D-008）；npm 包 `files` 纳入 `examples/cli-driver`（npx 用户可跑全部 cli 演示场景）
- **feat(logbook)**：离线单文件 HTML 报告（D-008 窄口径落地，`packages/logbook`）——`--html-out=<file>` 出口与 `--bundle-out` 同构（渲染失败如实打印、不改 verdict）；只消费现有 report 字段（新增 `meta.scenario` 挂载，与 driver/trace 同构，schemaVersion 不动）；硬条款全落实：零外链资源、report 字符串一律 HTML 转义（XSS 用例覆盖）、缺失区块空态如实声明、深浅色自适应（品牌色板）；真实 pass/block 场景产物经无头浏览器实渲染复检（深浅两主题）
- **feat(eddastone)**：场景 schema 校验器（`packages/eddastone`，规则全部左移自现有 fail-closed 语义：priority/runtime 词表、mistcode 必带 offlineScript、maxRounds≥1、断言类型词表）——`validateScenario` / `validateManifest`（counts 一致性 + path 可读 + id/priority 与文件一致）+ `check.js` CLI（errors 拦 / warnings 提示）；`templates/scenario.example.json` 场景模板（自证过校验）。**抓到真实漂移并修复**：`baseline-freshness.json` priority 用了词表外的 `planned`（占位语义应由 finalState:[] 与 description 承载，manifest 登记为 smoke）——归位 smoke，manifest/counts 重新一致
- **feat(action)**：Action 结构化输出（Task 5）——runner 加 `--report-out=<file>`（JSON 落盘）与 `--summary-out=<file>`（logbook `summarizeMarkdown`，HTML 报告的姊妹渲染）；`action.yml` 重写：`outputs.verdict` / `outputs.exit-code`（下游 job 可按 verdict 分支）、markdown 摘要写 `$GITHUB_STEP_SUMMARY`（PR 页面可见）、block finding 逐条 `::error::` annotation；退出码原样保留不吞（0 pass/warn、1 block、2 配置错误）。pass/block 双分支本地模拟 `$GITHUB_OUTPUT`/`$GITHUB_STEP_SUMMARY` 实跑验证；Action default version 1.2.0（npx 可用版），结构化出口随 v1.3.0 发布对 npm 包生效
- **chore(repo)**：`.gitignore` 从空补齐（node_modules、mock-out、cli-driver ws 生成物；.gitkeep 占位保留跟踪）；README 双语 known-limits 同步（full tier 口径 + 三平台 CI 实况）；场景库登记 8 条（smoke 6 + full 2）
- **fix(runner)**：`import.meta.dirname`（Node ≥ 20.11 才有）在 engines 声明的 18 下限上是 `undefined`，drivers/index.js 模块加载期 `path.resolve(undefined, …)` 直接崩——**终验的 node18 下限采样 CI 抓到**（node 18.20.8 复现、node 22 正常，此前 CI 只测 22 测不出）。改为 `path.dirname(fileURLToPath(import.meta.url))` 全版本同语义；node 18.20.8 实测 mock pass exit 0 / block exit 1（fail-closed 有牙）
- **验证**：两模式手跑 + RED/GREEN 实证（block 场景 agent exit 0 仍被拦，finding 精确定位）；8 套件全绿（node 22）+ node 18.20.8 全链实测；preflight 0 BLOCK；终验 CI 四 job 全绿（3 OS × node22 + ubuntu × node18 下限采样，run 48252660298，commit 4533225）；npm pack 内容核对（47 文件，无生成物混包）+ 异地 npx tgz 实装 pass/block 双分支 + 三结构化出口验证，HTML 报告无头浏览器实渲染复检（深浅两主题）

## [1.2.0] - 2026-12-08 — 发布链路切至 GitHub Actions OIDC 可信发布

- **feat(ci)**：`npm publish` 从「本机令牌 + 人工 OTP」切换为 Trusted Publishing——GitHub Actions OIDC 换 npm 临时凭据，零令牌、零验证码；provenance 签名保留（npm 包页可见来源徽章）
- **chore(release)**：版本抬位 1.1.1 → 1.2.0（npm 首发验证通过后的第一个自动化发布版本；语义：新增 CI 发布能力，无行为变更）
- **背景**：npm 账户 2FA 已启用 Windows Hello 安全密钥；验证器 App（TOTP）注册通道已官方关闭，写操作只剩安全密钥或 OIDC 两条路——OIDC 是唯一无人值守通道
- **验证**：Actions 工作流全绿（装依赖 → 31 测试 → provenance → publish）；npm 线上版本 1.2.0；npx 异地实跑 pass→0 / block→1

## [1.1.1] - 2026-12-07 — 修正 logo 旧名（nornsgate-engine → nornsclaim-run）+ npm 首发落地

- **fix(assets)**：`nornsclaim-lockup-dark/light.svg` 字标拼的是重命名中间态旧名 `nornsgate-engine`（字母已转曲成路径，文本检索不到，只有渲染才现形）——README 首屏 logo 因此显示错误项目名。已重写字标为 `nornsclaim-run`，闸门图形组件原样保留；字标从转曲路径改为 `<text>`（Arial Bold，与 social preview 一致）。如需恢复零字体依赖，应拿官方字库重新转曲——或直接采用用户的官方 logo 资产
- **fix(docs)**：README（双语）logo 从 `lockup-dark`（浅色字）切到 `lockup-light`（深青字）——GitHub 默认浅色底下 dark 变体几乎不可见
- **chore(assets)**：`assets/logo/README.md` 文件表移除不存在的条目（symbol-* / favicon-16 / lockup-block / preview-*.png），只列真实文件；更新用法说明
- **原因**：第 1 批把 logo 放上 README 前只看了路径没渲染内容。已立规：所有图片资产进 README 前必须实渲染复检
- **验证**：两个 lockup 渲染 PNG 复检（字名/对齐/无裁切）；`npm pack --dry-run` 31 文件不变；`npm test` 16 用例 + airmark 全绿
- **npm 首发实况**：1.1.1 为实际首个线上发布版本（1.1.0 做了全部发布准备但未曾发布）；2026-12-07 20:30 由 Windows Hello 安全密钥经 CLI 浏览器授权流发布，31 文件 / 74.1 kB / MIT / `bin: nornsclaim-run`；异地空目录 `npx nornsclaim-run@1.1.1` 实跑 pass rc=0 / block rc=1 验证通过
- **后续（可信发布）**：`.github/workflows/publish.yml`（GitHub Actions OIDC，零令牌零验证码，release 触发）已就位；待 npm 包设置绑定 Trusted Publisher（GitHub / LinQLab/nornsclaim-run / publish.yml）后，以后发版仅需打 release tag

## [1.1.0] - 2026-12-07 — npm 首发 + GitHub Action + 演示资产

- **feat(发布)**：包以 `nornsclaim-run@1.1.0` 首发 npm（unscoped，registry.npmjs.org）；`files` 白名单收窄到 31 个文件（74.5 KB，`npm pack --dry-run` 实测）：`packages/`、`examples/mock-driver`、`examples/otel-hello`、logo、`action.yml`、README/CHANGELOG/LICENSE；根 `package.json` 新增 `bin: nornsclaim-run` → `packages/runner/cli.js`（cli.js 补 shebang），`npx nornsclaim-run <scenario> --driver=mock` 一条命令可用
- **fix(cli)**：场景路径解析从「仅包根」改为「cwd 优先、包根回退」——外部用户在自己项目里跑自己的 `scenarios/foo.json` 按直觉工作，npx 自带 examples 与仓库狗粮场景行为不变；裸包解压 + `npm install` + 异地 cwd 实跑三方验证（自有场景 pass rc=0 / 包内示例 block rc=1）
- **feat(CI)**：新增 `action.yml`（marketplace composite action，npx 执行、block 以非零 exit 让 job 失败）+ `.github/workflows/gate.yml` 自举门禁：push/PR 时 pass 场景必须绿、regression-replay job 断言 block 场景仍被拦（门禁失灵即 CI 红）
- **assets**：README 嵌入真实 CLI 输出动画 `assets/demo/demo-terminal.gif`（71 帧 / 6.4s / 1.0 MB，Canvas+gifenc 逐帧生成，关键帧复检无裁切）与架构图 `assets/demo/architecture.svg`（正交连线技术绘图风，实渲染核对通过）；移除被 GIF 取代的静态 demo-terminal.svg；logo/演示图改绝对 URL（npm 页面相对路径不渲染）
- **验证**：fresh 删除 `mock-out/` 后实跑 pass rc=0 / block rc=1；`npm test` 16 用例 + airmark 全绿

## [1.0.2] - 2026-12-03 — 项目重命名：nornpass → nornsclaim-run

- **chore（重命名）**：项目总名 `nornpass` → `nornsclaim-run`（`norns` + `gate` + `-engine`），包名 `nornpass` → `nornsclaim-run`，`@nornpass/runner` → `@nornsclaim/runner`，bin `nornpass` → `nornsclaim`，scope `@nornpass/*` → `@nornsclaim/*`
- **原因**：`nornpass` 与 `NordPass` 读音过近，检索/商标易混淆；`pass` 后缀过于通用缺乏辨识度；`gate` 更精准表达「E2E 门禁」核心语义，与 `watchship`/`airmark` 同一北欧航海命名语境
- **schema 标识**：保留 `nornpass-report/trace/evidence`（v1.0 冻结，不在本版改动）；计划在 v1.1.0 与包名同步改为 `nornsclaim-run-report/trace/evidence`（破坏性变更，需双边回归，见 docs/DECISIONS.md D-007）
- **资产**：新增 `assets/logo/`（lockup-dark/light、favicon-32，SVG 矢量），品牌色板 TEAL #0E4A5C / STEEL #1F4E6B / GREEN #2FBF71 / RED #E5484D
- **验证**：fresh `npm install` + 全量测试连续三跑 rc=0；README 承诺命令实跑 mock pass/block rc=0/1、otel-hello rc=0

## [1.0.1] - 2026-12-03 — 排序确定性修复 + 开源就绪（独立仓库化）

- **fix(recorder)**：`endRun` 的 span 排序比较器 tie-break 恒返回 `-1`（不一致比较器）——
  `gen_ai.run` 与 `app.tool_call` 落在同一毫秒时排序结果未定义，fresh install 首跑实测
  抓到 flaky（`test_recorder.js`「根在末位」FAIL，原树连跑三次稳定绿暴露时间依赖）。
  改为一致比较器（tie 保序，exporter 按结束顺序 push，倒序后根 span 恒在末位）；
  注释同步纠正（原注释「根在前」有误——INTERFACE §5.1「根在前」由 normalizer
  统一出口置顶保证，不是 recorder 职责）
- **chore（开源就绪）**：从 AgentForge 组合 `git subtree split` 拆出独立仓库，保留
  M0–M5 全部提交历史；`docs/` 收编 INTERFACE/DECISIONS/AGENTS/命名定稿（此前在组合级目录，
  拆分即缺失）；新增 `LICENSE`(MIT)、`README.md`(EN)、`README.zh-CN.md`、`CONTRIBUTING.md`、
  `CODE_OF_CONDUCT.md`、`.gitignore`；移除 `private:true`，补发布元数据
  （repository/homepage/bugs/keywords/license/engines）
- **chore（依赖修正）**：`js-yaml` 补入根 manifest——此前只在 runner 声明，fresh clone
  的 `npm install` 漏装会导致 runner 起不来（runner 目录 node_modules 不入库）；
  runner 清理无人引用的 `open` 依赖、删除与元数据不同步的遗留 `package-lock.json`
- **chore（测试）**：`npm test` 链补入 `test_airmark.js`（16 项）——此前 airmark 测试
  不在 test 链内；untrack 两个 examples 运行时产物 `ws-*/out.txt`
- 验证：fresh `npm install`（10 包）+ 全量测试连续三跑 rc=0；README 承诺命令实跑
  mock pass/block rc=0/1、otel-hello rc=0
- schema 标识不动（report/trace/evidence `0.1.0`、scenario/driver `0.1`，v1.0 冻结不变）
- 范围说明：其余 6 个内部包暂不建独立 `package.json`——当前包间以相对路径互引、根 manifest
  统一装依赖，源码使用不受影响；正式发布到 npm 前再逐个补齐清单与 `dependencies`

## [1.0.0] - 2026-12-01 — v1 发布（M5 汇合验收）

- **M5 T5.1 airmark 证据链**：新增 `packages/airmark`（CJS）——`nornpass-evidence/0.1.0` 证据包，
  封报告 + 已脱敏 trace + 版本 profile（git HEAD/包版本/semconv/driver/scenario）+ 第一错定位 +
  SHA-256 完整性；`test_airmark.js` 16 项（fail-closed 5 码 + 篡改 + 路径穿越 + 幂等）。
  runner 加 `--bundle-out`，nornfire finding 装成 `app.assertion` span；normalizer 修根 span 置顶
- **M5 T5.2 MistCode 双消费**：设置页「质量证据」分区只读 import 证据包（本机重算摘要 +
  空态无示例数据）；`scripts/gate-nornpass.mjs` 接 exit code（block/篡改/未脱敏 → exit 1）。
  实渲染核对通过（CDP 截图），MistCode 并行开发改动零污染
- **M5 T5.3 版本纪律**：包 `nornpass`/`@nornpass/runner` → `1.0.0`；INTERFACE v1.0 冻结；
  **schema 标识保持 0.1.0 不升**（5 个 schema 无法与 1 个包版本字面相等；升版会破坏已落盘
  证据包与消费端硬编码——AGENTS.md 铁律五与 INTERFACE §1 同步澄清两条版本轴）
- 全链路实跑：8 套件绿；dogfood 6 场景 mistcode 5 pass/1 block；证据包 block/pass/篡改三路径
  实跑（exit 1/0/1）；MistCode 构建 + tsc + biome + 实渲染通过
- 治理：AgentForge 组合 git init（此前全组合无版本控制，回滚只能手工），基线 + T5.1/T5.2 三个原子提交

## [0.4.0] - 2026-12-01 — M4 Trace 脊椎

- 新增 `packages/glossbook`（app.* 术语表 v0.1）：span 名/属性名/枚举/规则 id/脱敏规则/semconv 钉桩五表，深冻结；测试 `test_glossbook.js` 9 项（含与 nornfire/watchship 源码交叉一致性）
- 新增 `packages/recorder`（最小埋点 SDK，原生 OTel：api 1.9.1 + sdk-trace-node 2.12.1）：startRun/recordToolCall/recordApproval/endRun → `nornpass-trace/0.1.0` JSON；不接外部 exporter（铁律八）；测试 `test_recorder.js` 9 项
- 新增 `packages/normalizer`：normalizeTrace（schema 校验 + DRIFT_MAP 漂移映射 + 钉桩校验）+ deep redact（key 黑名单 + 值模式全局替换 + 截断；`app.tool.args` 先解析再逐键脱敏）；normalizer 失败 fail-closed 降级 raw；测试 `test_normalizer.js` 13 项
- mistcode driver 接入 recorder：SSE 事件直转 `app.tool_call`/`app.approval` span，`RunResult.trace` 回传（CONTRACT.md 已同步）；证据缺口维持 `missing: ["spans"]` 如实声明
- runner `cli.js`：trace 落盘 `traces/<traceId>.json`（normalize 后）+ 报告 `meta.trace` 互链（INTERFACE §5.4），控制台 `▶ Trace:` 行
- 文档：`docs/INTERFACE.md` v0.2 重建（报告 + trace 双 schema，M1 T1.4 债务偿还）；`docs/DECISIONS.md` D-005；本 CHANGELOG 新建
- 已知边界：full 档不收；`spans` 字段仍 missing（M4 产出的是 trace JSON，SDK span 全集转贮未做）；Langfuse 导出 v1 后
- 陷阱备忘（实测）：`InMemorySpanExporter.shutdown()` 会清空 `_finishedSpans`——driver 每 run 一 recorder、不显式 shutdown；不注册全局 ContextManager 时子 span 全丢父级——`createRecorder` 首建时 register（进程级一次）

### 0.4.0 交付前检查补记（2026-12-01 同日）

- 新增根 `package.json`（v0.4.0）：声明 workspace 级共享依赖 `@opentelemetry/api ^1.9.1 / sdk-trace-node ^2.12.1 / semantic-conventions ^1.45.0`——此前 `node_modules` 在盘但无清单，新克隆 `npm install` 会漏装、recorder import 即崩
- `@nornpass/runner` 0.3.0 → 0.4.0：对齐 M4 里程碑（cli.js trace 落盘 + `meta.trace` 互链为附加式行为变更；`driver-contract` 仍 0.1 兼容）
- runtime 词表补登记 `cli-subprocess` → `--driver=cli`（`RUNTIME_REQUIRED_DRIVER`）：examples/cli-driver 三场景此前被自己未登记的 runtime 以 fail-closed 拦死；INTERFACE.md §4 同步词表（已登记值之外的 runtime 一律 exit 2 口径不变）
- 交付前实跑证据：7 套件测试绿 + otel-hello exit 0 + mock-driver 0/1 + cli-driver 0/1/1（错配 exit 2）+ dogfood 6 场景 mistcode 5 pass/1 block（replay 预期拦截）+ 6 份 trace `redacted=true` + 报告 `meta.trace` 互链实跑通过 + MistCode 仓库零污染

## [0.3.0] - 2026-12-01 — M3 场景库 + driver 契约（回填）

- D-004 重构：runner 收敛到 driver 注册表（`run(task, scenario) → RunResult`），MistCode 降级为平级 driver
- cli driver（通用子进程）+ mistcode driver（AG-UI/SSE 接 dewpoint.mjs 离线脚本模式）实跑；fail-closed（未登记/缺参数 exit 2）
- eddastone 6 条 smoke 场景域统一 `dogfood-mistcode`；`secret-lock-regression-replay` 真实改版被拦（exit 1）且 finding 可定位
- nornfire blocker 语义修复（失败断言保留 block/warn 分级）

## [0.2.0] - 2026-12-01 — M2 核心判定（回填）

- nornfire 硬断言（终态 4 类中的 file-content/exit-code）+ watchship 编排（pass^k、blocker 一票否决、flaky 档）+ flakyRunner 显式重试

## [0.1.0] - 2026-12-01 — M1 HelloWorld 切片（回填）

- promptfoo hello-world + OTel SDK hello-world span 导出实跑；最小剧本 → 判定 → 报告 → exit code 全链路
- 已知缺口：INTERFACE.md 声称落档而实际缺失（v0.4.0 已重建偿还）