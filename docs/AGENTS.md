# Nornsclaim-run 开发规则（AGENTS.md）

> 本规则只约束 E2E 门禁 + Trace 脊椎线（nornsclaim-run）。质量层/舰桥线开工前先读本文件。
> 立规日期：2026-12-01。教训来源：MistCode 走弯路的四个具体原因。

## 铁律一：一门一出（单一事实源）

- **接口契约只有一份**：所有 schema 定义在 `docs/INTERFACE.md`（v0.1 起重建），代码实现以契约为准，禁止在代码里另写一套解释。
- **一个解析器、一个执行器**：不自建第二套。底座（promptfoo/OTel）的升级只跟不魔改；魔改 = 分叉 = 技术债。
- MISTCODE 教训：line A/line B 两套前端并行，最后整条线废弃。nornsclaim-run 没有「第二条线」，只有一条主线。

## 铁律二：垂直切片，先通后铺

- **M1 之前不铺模块**：先让一条 hello-world 剧本端到端跑通（剧本 → 驱动 → 断言 → verdict → 报告），再按模块拆分拼装。
- 反面教材：把六个模块全建好再联调 = 集成地狱。M1 是硬门槛，跑不通不做 M2。

## 铁律三：底座先实跑，后封装

- 每个引入的开源底座（promptfoo、OTel SDK、Langfuse）**先跑通 hello-world 脚本再封装**，禁止「读完文档就开建」。
- 封装层（runner/recorder/normalizer）只做适配，不塞业务逻辑。业务在 nornfire/watchship/airmark。

## 铁律四：跑通才算完成（实机器验证）

- 每个任务验收 = 真实执行 + 可复现输出。「应该能跑」不算跑过。
- 交付前自检：命令跑一遍、输出贴进 CHANGELOG/commit message。
- MISTCODE 教训：代码生成即交付 = 一次返工三倍成本。

## 铁律五：schema 版本纪律

- 改 INTERFACE.md = 升 schemaVersion + 记 CHANGELOG + 双边跑回归，然后才动代码。
- OTel GenAI semconv 是上游 Development 状态：埋点依据的 commit 记进 `app.semconvCommit`，属性改名按破坏性变更处理。

## 铁律六：命名已定，不再折腾

- scope `@nornsclaim/*`、五模块名已定（nornfire/watchship/airmark/eddastone/glossbook），**不再改**。
- 新模块命名走双查重（npm + GitHub），过查重才能进 CONTRACT。
- 桥梁层不配品牌名，写死在命名定稿里——禁止后续会话「顺手改名」。

## 铁律七：狗粮纪律（场景库只收真需求）

- eddastone 场景库只收**真实 MistCode 回归需求**，不虚构、不凑数。
- 每条场景必须能回答：「它拦的是 MistCode 的哪个已发生或高概率改版？」
- 剧本分级：smoke（进 CI）/ full（手动），v1 只收 smoke。

## 铁律八：拒绝范围蔓延

- Trace 只做「最小公共格式 + 最小 SDK」。查询、聚合、可视化、指标看板、LLM 评分**不是 v1**，写进 INTERFACE §5 当护栏。
- 一句话检验：要做的东西如果能让 nornsclaim-run 变成「另一个 observability 套件」，就不做。

## 每日节奏（单人线）

- 每天开工先读：`docs/DECISIONS.md`（最新决策）+ `tasks/plan.md`（当前任务）
- 每个任务完成 → 更新 plan.md 勾选 + CHANGELOG 一行
- 卡壳 > 半天 → 停手，把问题写进 plan.md 的 Blocked，不硬磕

## 版本发布

- 两条独立版本轴（v1.0 澄清）：**软件版本** = `package.json`（`nornsclaim-run`/`@nornsclaim/runner` 当前 `1.0.2`，semver 随功能/修复递增）；**schema 版本** = INTERFACE §1 表内各标识（report/trace/evidence `0.1.0`、scenario/driver `0.1`，仅在数据格式破坏性变更时升）
- 旧表述「packageVersion = schemaVersion」不可字面成立（5 个 schema 对 1 个包版本）；实际纪律 = **schema 变更必升版本 + CHANGELOG 一行 + 双边回归，包版本独立 semver**。v1.0 冻结 schema 标识，避免破坏已落盘证据包与消费端（MistCode gate/UI）硬编码
- CHANGELOG.md 每版一行，说明 breaking 与消费者影响