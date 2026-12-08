# DECISIONS.md — 跨线决策日志

规则：任何影响两条线以上的决策记入本文件；吵架时以本文件为准。

## 2026-11-30 D-001：E2E 门禁 + Trace 脊椎调整为第一优先级

- **来源**：「确认回复OK」对话（经 LinQ 转述）
- **内容**：E2E 门禁 + Trace 脊椎优先于质量层开工；Trace 作为可复用脊椎
- **影响**：质量层降为组合内第二优先；Trace 格式进入 INTERFACE.md §5

## 2026-11-30 D-002：开源底座优先，自研收缩到四件事

- **来源**：LinQ 工作习惯（先拿开源/免费，再自研）
- **内容**：格式/协议/扫描引擎/测试引擎全部采用开源底座；自研只做四件事：门禁判定语义、`app.*` 治理字段、证据链、运行期管控
- **红线**：Arize Phoenix 禁对外托管（ELv2）；Semgrep 官方规则集禁对外服务；Snyk Agent Scan 不做 CI 硬门禁
- **追加（2026-12-01 实测）**：**OpenLLMetry 放弃**——`@traceloop/openllmetry` npm 404，主仓 Python 化，JS 版弃更。recorder 改用原生 `@opentelemetry`

## 2026-12-01 D-003：命名定稿 — nornpass

- **决策人**：LinQ
- **内容**：项目总名 **nornpass**（诺伦关闸），模块命名采用北欧航海混搭方案 A：
  - nornfire（判读/硬断言）、watchship（塔台/门禁编排）、airmark（适航证/证据链）、eddastone（剧本库/场景资产）、glossbook（术语表/app.* 宪法）
  - 桥梁层不配品牌名，用功能包名：`@nornpass/runner`、`@nornpass/recorder`、`@nornpass/normalizer`
- **查重**：npm 全部 FREE，GitHub 仓库 0 结果（2026-12-01）
- **影响**：scope 统一 `@nornpass/*`；E2E+Trace 线正式开工；质量线/舰桥线沿用本命名体系
- **待办**：命名定稿写入 `docs/命名定稿.md`（已完成）

## 2026-12-01 D-004：runner 是 agent 无关的，MistCode 只是 driver 之一

- **决策人**：LinQ（纠错）
- **背景**：M3 曾提议「下一步把 MistCode runtime（dewpoint.mjs spawn）接进 runner」——这是路线错误。开源工具的骨架不能长成 MistCode 形状。
- **内容**：
  1. runner 暴露 **driver 契约**：`run(task, scenario) → { toolCalls/spans, finalState, exitCode }`；nornfire/watchship/eddastone 完全不感知具体 driver
  2. 实现分层：`mock`（已建成）→ `cli`（通用子进程 driver，下一个做）→ `http`（后补）→ `mistcode`（AG-UI/SSE，与其它平级，只做狗粮）
  3. MistCode-derived 场景降级为 `dogfood-mistcode` 域：真事故资产保留，但定位是「验收包」不是架构基座
  4. 开源即门禁语义 + 证据链 + Trace 格式（D-002 口径不变）
- **影响**：M3 后半目标从「接 MistCode」改为「driver 契约 + 通用 CLI driver」；「真实改版被拦」的验收留到 mistcode driver 实现后，但不再阻塞任何通用能力建设
- **待办**：~~driver 契约文档落 `packages/runner/drivers/CONTRACT.md`~~（已完成）；~~manifest 域改名~~（已完成，`dogfood-mistcode` + subdomain）；~~cli driver 实跑三场景~~（已完成，`examples/cli-driver/`）；~~mistcode driver（AG-UI/SSE，T3.5）~~（已完成，`examples/mistcode-driver/` 三场景实跑）；~~dogfood 场景断言语适配真实产物 + 回归回放（T3.3）~~（已完成，2026-12-01：6 条场景 mistcode driver 实跑 5 pass / 1 block，secret-lock-regression-replay 真实改版被拦且 finding 可定位）
## 2026-12-01 D-005：Trace 最小格式 + SDK 单点脱敏

- **决策人**：LinQ（M4 开工授权「继续」）
- **背景**：M4 要还两笔债——M1 T1.4 声称落档而实际缺失的 `docs/INTERFACE.md`（铁律一要求 v0.1 起重建），以及 mistcode driver 证据缺口 `missing: ["spans"]` 的偿还路径。
- **内容**：
  1. trace schema 命名 `nornpass-trace/0.1.0`；span 模型四类（`gen_ai.run` / `app.tool_call` / `app.approval` / `app.assertion` 预留），属性命名基线钉 `semantic-conventions@1.45.0`（该版无 GEN_AI 键，`gen_ai.*` 由 glossbook 自定义并记 `app.semconv.commit`——铁律五）
  2. `packages/recorder` + `packages/normalizer` 是 plan.md M4 既有功能命名（D-003「桥梁层不配品牌名」口径），不新增品牌模块
  3. **脱敏单点出口**：raw trace 只在进程内（`RunResult.trace`）；落盘一律过 `normalizer.normalizeTrace`（deep redact：key 黑名单 + 值模式全局替换 + 截断，`app.tool.args` 先解析再逐键）；`meta.redacted: true` 是进 airmark 报告包的前置条件；normalizer 失败 fail-closed 降级 `raw-*` 并留错误码，不拖垮 verdict
  4. 报告互链 `meta.trace`（id/path/schema/spans/redacted）入 INTERFACE §5.4——M4 出口条件「质量层报告挂载 trace 引用」的落点
- **影响**：MistCode 质量层/airmark 凭 `meta.trace` 消费 trace；换后端（Langfuse）零改埋点（v1 不接 exporter，铁律八护栏）
- **待办**：~~glossbook/recorder/normalizer 三包 + 测试~~（已完成，31 项全绿）；~~INTERFACE.md v0.2~~（已完成）；M5 airmark 消费 trace 引用（`app.assertion` span 落地）

## 2026-12-01 D-006：v1.0 发布冻结 — 软件版本与 schema 版本分轴

- **决策人**：LinQ（M5 开工授权「采用你的方案」）
- **背景**：plan.md T5.3 要求「CHANGELOG 记 v1.0.0，schema 版本对齐」；AGENTS.md 铁律五旧表述
  「packageVersion = schemaVersion」无法字面成立（INTERFACE §1 有 5 个独立 schema）。
- **内容**：
  1. **软件版本** `nornpass` / `@nornpass/runner` → `1.0.0`（semver，随功能/修复递增）；
     **schema 版本**保持 report/trace/evidence `0.1.0`、scenario/driver `0.1`，仅在数据格式破坏性变更时升
  2. 冻结 schema 标识的理由：已落盘证据包、MistCode gate/UI 两处硬编码依赖 `nornpass-evidence/0.1.0`；
     升版 = 破坏消费者（Hyrum's Law），且 §1 已标注 schema 稳定（M2/M4/M5 实跑）
  3. 铁律五修订为可执行纪律：schema 变更必升版本 + CHANGELOG + 双边回归；包版本独立 semver
  4. AgentForge 组合 git init（此前无版本控制），基线 + T5.1/T5.2/T5.3 原子提交
- **影响**：v1 交付冻结；后续 breaking schema 变更需新 D-xxx 决策 + 双边迁移
- **待办**：~~INTERFACE v1.0 版本纪律澄清~~（已完成）；~~CHANGELOG v1.0.0~~（已完成）

## 2026-12-03 D-007：项目重命名 — nornpass → nornsclaim-run

- **决策人**：LinQ
- **内容**：项目总名由 `nornpass` 改为 `nornsclaim-run`（`norns` + `gate` + `-engine`），理由：
  1. `nornpass` 与 `NordPass`（密码管理器大厂产品）读音过近，检索和商标易混淆；
  2. `pass` 后缀在开源生态中过于通用，缺乏辨识度；
  3. `gate` 更精准地表达「E2E 门禁」核心语义，与 `watchship`（塔台）、`airmark`（适航证）同一北欧航海命名语境；
  4. `-engine` 作为技术后缀，突出这是核心执行引擎，而非单一 CLI 工具。
- **影响**：
  - 包名：`nornpass` → `nornsclaim-run`；`@nornpass/runner` → `@nornsclaim/runner`；bin `nornpass` → `nornsclaim`
  - scope：`@nornpass/*` → `@nornsclaim/*`
  - 仓库名：`nornpass` → `nornsclaim-run`
  - schema 标识：`nornpass-report/trace/evidence` → `nornsclaim-run-report/trace/evidence`（破坏性变更，需 v1.1.0 + 双边回归）
  - README/CHANGELOG/命名定稿 同步更新
- **查重**：npm `nornsclaim-run` FREE，GitHub 仓库 0 结果（2026-12-03）
- **待办**：INTERFACE.md schema 标识同步更新；GitHub 私有仓库重建；MistCode 端硬编码同步迁移

## 2026-12-08 D-008：统一功能更新与单次发布边界

- **决策人**：LinQ
- **内容**：
  1. 本轮按「三平台门禁 → full tier 垂直场景 → 离线 HTML 报告 → driver/Action 生态」推进，全部完成后只发布一个正式版本（暂定 `v1.3.0`）；中间不发 npm、不打 Release。
  2. supersede 铁律七与 INTERFACE §6 的「v1 只收 smoke / full 档不收」：允许新增 full priority 场景，但 smoke 仍是默认 CI；full 走显式入口，不能拖慢或改变 smoke 门禁。
  3. 对「不可视化」护栏作窄口径澄清：只允许由真实 report/evidence 生成**离线、只读、单文件 HTML**；不做服务器、数据库、账号、云端查询/聚合/指标看板，也不做桌面或云端平台。
  4. 第一版 HTML 只消费现有 report/evidence 字段，**不变 schema 标识**；后续若确需改契约，仍走铁律五的升版与双边回归。
  5. MistCode 继续只是平级 driver；本轮能力不得做成宿主专属。
- **影响**：`tasks/plan.md` / `tasks/todo.md` 是本轮执行清单；最终发布前必须完成全平台测试、npm pack、异地 npx、HTML 实渲染和文档一致性验收。
