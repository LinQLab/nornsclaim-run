// 通用 CLI driver — 驱动「能在命令行跑的」任何 agent
// 契约见 drivers/CONTRACT.md §3。
// 模块制：runner 包为 ESM；无外部依赖（只用 node: 内置）。
//
// 语义：在 scenario 声明的 workspace 里起子进程跑 <cmd> <instruction>，
// 采集退出码 + 工作区产物存在性 + 约定式工具轨迹。
// 轨迹约定（v1.5）：agent 把工具调用逐行写入 <workspace>/.nornsclaim/trail.jsonl，
// 每行一个 ToolCall JSON（CONTRACT.md §3 形状：seq/tool/args/status/ts/durationMs）。
// 文件即数据：driver 只如实读取——文件不存在则 missing 如实保留 'toolCalls'，
// 损坏行进 errors 并跳过（能解析多少是多少，不猜不补协议）。spans 仍未采集。

import { spawn } from 'child_process';
import fs from 'fs';
import path from 'path';

export const CLI_DRIVER_NAME = 'cli';

/**
 * 构造 cli driver
 * @param {object} opts
 * @param {string} opts.cmd - agent 可执行文件（如 "node my-agent.js"）
 */
export function createCliDriver({ cmd }) {
  if (!cmd) throw new Error('cli driver requires --cmd=<executable>');

  // 用户在调用处写的相对路径（--cmd="node ./my-agent.js"）按【调用目录】解析，
  // 不按 agent 工作目录——否则 workspace 一换，用户自己写的相对路径就失效。
  // 存在才改写；不存在保持原样，让 spawn 如实报错（进 errors，不猜）。
  function resolveAgainstInvocationDir(p) {
    if (!p || path.isAbsolute(p)) return p;
    const fromCwd = path.resolve(process.cwd(), p);
    return fs.existsSync(fromCwd) ? fromCwd : p;
  }

  return {
    name: CLI_DRIVER_NAME,
    kind: 'local',

    async run(task, scenario) {
      const errors = [];
      const toolCalls = [];
      const workspace = task.workspace || process.cwd();

      // 起子进程：cmd instruction（cmd 各段按调用目录解析，见上）
      const parts = cmd.split(/\s+/).map(resolveAgainstInvocationDir);
      const bin = parts[0];
      const binArgs = [...parts.slice(1), task.instruction];

      const startedAt = new Date().toISOString();
      const t0 = Date.now();

      const exitCode = await new Promise((resolve) => {
        try {
          const child = spawn(bin, binArgs, {
            cwd: workspace,
            shell: false,
            timeout: task.timeoutMs || 120000
          });
          let stderr = '';
          child.stderr?.on('data', (d) => { stderr += d.toString(); });
          child.on('error', (err) => {
            errors.push(`spawn error: ${err.message}`);
            resolve(-1);
          });
          child.on('close', (code) => {
            if (stderr.trim()) errors.push(`agent stderr: ${stderr.trim().slice(0, 500)}`);
            resolve(code === null ? -1 : code);
          });
        } catch (e) {
          errors.push(`spawn threw: ${e.message}`);
          resolve(-1);
        }
      });

      const durationMs = Date.now() - t0;

      // 约定式轨迹采集（v1.5）：读 <workspace>/.nornsclaim/trail.jsonl
      // 逐行 try-parse；tool 非空字符串才收；seq 缺失按行序补；坏行进 errors 跳过
      const trailPath = path.join(workspace, '.nornsclaim', 'trail.jsonl');
      let trailExists = false;
      if (fs.existsSync(trailPath)) {
        trailExists = true;
        const raw = fs.readFileSync(trailPath, 'utf8');
        const lines = raw.split('\n').filter((l) => l.trim() !== '');
        lines.forEach((line, i) => {
          let entry;
          try {
            entry = JSON.parse(line);
          } catch (e) {
            errors.push(`trail line ${i + 1} unparseable: ${e.message.slice(0, 120)}`);
            return;
          }
          if (!entry || typeof entry.tool !== 'string' || !entry.tool.trim()) {
            errors.push(`trail line ${i + 1} has no tool name — skipped`);
            return;
          }
          toolCalls.push({
            seq: typeof entry.seq === 'number' ? entry.seq : i + 1,
            tool: entry.tool,
            args: entry.args ?? {},
            status: entry.status ?? 'ok',
            ts: entry.ts ?? new Date().toISOString(),
            ...(typeof entry.durationMs === 'number' ? { durationMs: entry.durationMs } : {})
          });
        });
      }

      // finalState：finalState 断言目标的存在性快照
      const files = [];
      for (const assertion of scenario.finalState || []) {
        if (assertion.type !== 'file-content' || !assertion.path) continue;
        const abs = path.isAbsolute(assertion.path)
          ? assertion.path
          : path.resolve(workspace, assertion.path);
        files.push({ path: abs, exists: fs.existsSync(abs) });
      }

      // 证据缺口如实声明（fail-closed）：轨迹文件不存在 → 'toolCalls' 保留在 missing；
      // 读到了（哪怕空文件）→ 缺口只剩 spans
      const missing = trailExists ? ['spans'] : ['toolCalls', 'spans'];
      return {
        exitCode,
        toolCalls,
        finalState: { files, exitCode },
        spans: undefined,
        missing,
        errors,
        startedAt,
        durationMs,
        workspace
      };
    },

    // 自有约定：断言语相对路径相对 agent 工作区解析（driver 知道产物落在哪，runner 不感知）
    // exit-code 断言是 runtime 级（无 path 字段），原样透传不做路径解析
    resolveAssertions(scenario, runResult, task) {
      const ws = (runResult && runResult.workspace) || (task && task.workspace) || process.cwd();
      return (scenario.finalState || []).map(a => {
        if (typeof a.path !== 'string') return { ...a };
        return {
          ...a,
          path: path.isAbsolute(a.path) ? a.path : path.resolve(ws, a.path)
        };
      });
    },

    async health() {
      // 只验证可执行文件能否 --version/help 拉起，不跑真任务
      const parts = cmd.split(/\s+/);
      const bin = parts[0];
      const ok = await new Promise((resolve) => {
        try {
          const child = spawn(bin, ['--version'], { shell: false, timeout: 10000 });
          child.on('error', () => resolve(false));
          child.on('close', (code) => resolve(code === 0 || code === null));
        } catch {
          resolve(false);
        }
      });
      return { ok, detail: `${bin} --version` };
    }
  };
}