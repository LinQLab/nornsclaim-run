# mistcode driver 示例 — 狗粮专用（驱动 MistCode 真实 agent）

本目录是 driver 契约里 `mistcode` driver 的最小实跑：**spawn 真实的 MistCode agent server
（`server/dewpoint.mjs`），以离线脚本模式跑完一次任务，再由 nornfire 门禁判定。**

与 `examples/cli-driver` 的区别：cli driver 把 agent 当黑盒（只看退出码+产物），
mistcode driver 接进 MistCode 的 AG-UI/SSE 事件流——**tool_start/tool_result/approval_resolved
都是真实证据**（toolCalls 不再是空的）。

## 它为什么可信

离线脚本（`MIST_OFFLINE=1`）只替换「模型流从哪来」——dewpoint 的原设计注释写着：
*下游的 delta 解析 / tool_calls 累积 / 工具循环 / 审批闸口全部复用生产代码路径，
因此离线场景断言的是真实能力而不是 mock 分支*。也就是说：

- `write_file` 走**真实 anvil 落盘**（含路径安全 resolveSafe、checkpoint、还原点）
- 审批走**真实闸口**（`approval: full` 自动批准，`approval_resolved{decision:"auto_approved"}` 留痕）
- 门禁断言的是**工作区里真实生成的文件**

## 跑法（在 nornsgate-engine 仓库根）

```bash
export MISTCODE_ROOT=/c/Users/Myprogram/MistCode   # 或 --mistcode-root="C:\Users\Myprogram\MistCode"

# 正向：真实 agent 写入符合契约 → pass, exit 0
node packages/runner/cli.js examples/mistcode-driver/scenarios/pass.json --driver=mistcode

# 拦截 A：agent 全绿但写错内容 → block, exit 1
node packages/runner/cli.js examples/mistcode-driver/scenarios/block-content.json --driver=mistcode

# 拦截 B：agent 尝试写出工作区，被真实 resolveSafe 拒绝 → artifact 缺失 → block, exit 1
node packages/runner/cli.js examples/mistcode-driver/scenarios/block-escape.json --driver=mistcode
```

## 语义要点

- **场景自包含**：离线脚本内嵌在场景的 `mistcode.offlineScript`（回放一次「改版」的工具序列）；
  也可用 `--mistcode-script=<file.json>` 外部指定。没有脚本 → exit 2（fail-closed，不空跑）。
- **workspace 隔离**：agent 的 `MIST_WORKSPACE` 指向场景声明的 `ws-*`，断言相对它解析；
  run 日志进临时 `MIST_DATA_DIR`，跑完即焚，不碰 MistCode 仓库的 `data/`。
- **证据形态**：`missing: ["spans"]` 如实声明——toolCalls 已有（SSE 工具事件），
  spans 要等 M4 recorder。driver 从不假装有它没有的证据。
- **狗粮定位**：mistcode driver 与其它 driver 平级，不享有特权；开源通用能力
  （契约/注册表/cli/http driver）不为它让路——这是 D-004 的纪律。

## 前置条件

- MistCode 仓库在本机（`MISTCODE_ROOT`），`server/dewpoint.mjs` 可 `node` 直接启动
- 无需模型 API key：离线脚本模式不读 `agent/.env`、不连 MCP、不访问外网