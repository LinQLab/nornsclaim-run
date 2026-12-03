// mistcode driver — 狗粮专用：驱动 MistCode 真实 agent runtime（dewpoint.mjs）
// 契约见 drivers/CONTRACT.md §3/§4。与其它 driver 平级，不享有特权。
// 模块制：runner 包为 ESM。
//
// 语义（2026-12-01 实现，依据 MistCode server/dewpoint.mjs v3 实测）：
//   1. spawn `node <mistRoot>/server/dewpoint.mjs`，离线脚本模式（MIST_OFFLINE=1，
//      MIST_OFFLINE_SCRIPT）：模型流由脚本回放，但**工具循环/审批闸口/落盘全是生产代码路径**
//      （dewpoint 离线上游设计的原话：断言的是真实能力而不是 mock 分支）。
//   2. 轮询 GET /health 就绪（匿名即返 {ok:true}）。
//   3. POST /v1/chat { messages, mode:'agent', approval:'full' } 收 SSE 事件流：
//      tool_start/tool_result（工具级轨迹，本 driver 相对 mock/cli 的独有证据）、
//      approval_resolved（full 档自动批准的留痕）、error、done。
//   4. RunResult.exitCode：0=done 正常收流；1=run 级 error 事件；-1=进程/协议失败。
//      注意：agent「跑完了但改错了」不是这里的事——判定永远归 nornfire/watchship。
//
// 证据缺口（missing）如实声明：OTel span 导出走 recorder（M4 T4.2，trace JSON 已产出）；
// driver 内部 spans 字段留给 SDK 原生 span 集合的完整转储（v0.1 未做，missing 保持 ['spans']）。

import { spawn } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { createRecorder } from '../../../recorder/index.js'; // M4：埋点 SDK（CJS，ESM 命名导入写全路径）

export const MISTCODE_DRIVER_NAME = 'mistcode';

const HEALTH_TIMEOUT_MS = 30_000;
const HEALTH_POLL_MS = 250;

/** 选一个可用端口：先 listen 0 拿到系统分配的，再关掉给 dewpoint 用。 */
async function pickPort() {
  const { createServer } = await import('node:http');
  const srv = createServer();
  await new Promise((resolve, reject) => {
    srv.once('error', reject);
    srv.listen(0, '127.0.0.1', resolve);
  });
  const port = srv.address().port;
  await new Promise((resolve) => srv.close(resolve));
  return port;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * 构造 mistcode driver
 * @param {object} opts
 * @param {string} opts.mistRoot - MistCode 仓库根（含 server/dewpoint.mjs）
 * @param {string|object} [opts.script] - 离线脚本：JSON 文件路径，或内联 { rounds:[...] } 对象（写临时文件）
 * @param {string} [opts.token] - agent token（离线默认无 token；显式传入则随请求带 x-mist-token）
 */
export function createMistcodeDriver({ mistRoot, script, token = '' }) {
  if (!mistRoot) throw new Error('mistcode driver requires --mistcode-root=<MistCode repo root>');
  const serverEntry = path.join(mistRoot, 'server', 'dewpoint.mjs');
  if (!fs.existsSync(serverEntry)) {
    throw new Error(`mistcode driver: dewpoint.mjs not found at ${serverEntry}`);
  }

  /** 断言语/快照路径解析：@mistcode-repo/X → mistRoot/X；相对 → workspace；绝对 → 原样 */
  function resolvePath(p, workspace) {
    if (typeof p !== 'string') return p;
    if (p.startsWith('@mistcode-repo/')) return path.join(mistRoot, p.slice('@mistcode-repo/'.length));
    return path.isAbsolute(p) ? p : path.resolve(workspace, p);
  }

  /** 离线脚本落成临时文件（对象内联时）；返回 { scriptPath, tmpDir } */
  function materializeScript() {
    if (!script) throw new Error('mistcode driver requires an offline script (scenario.mistcode.offlineScript or --mistcode-script=<file>)');
    if (typeof script === 'string') {
      if (!fs.existsSync(script)) throw new Error(`mistcode driver: script file not found: ${script}`);
      return { scriptPath: path.resolve(script), tmpDir: null };
    }
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'nornsgate-engine-mistcode-'));
    const scriptPath = path.join(tmpDir, 'offline-script.json');
    fs.writeFileSync(scriptPath, JSON.stringify(script));
    return { scriptPath, tmpDir };
  }

  return {
    name: MISTCODE_DRIVER_NAME,
    kind: 'local',

    async run(task, scenario) {
      const errors = [];
      const toolCalls = [];
      const approvals = [];
      const workspace = task.workspace || process.cwd();
      const startedAt = new Date().toISOString();
      const t0 = Date.now();
      let port = null;
      let child = null;
      let tmpDir = null;

      // ---- 0. 埋点：recorder 实例 + 运行根 span（M4 T4.2；失败不阻断主流程）----
      const recorder = createRecorder({ serviceName: 'nornsgate-engine', tracerName: 'mistcode-driver' });
      const runHandle = recorder.startRun({
        scenarioId: scenario && scenario.id,
        domain: scenario && scenario.domain,
        priority: scenario && scenario.priority,
        driverName: MISTCODE_DRIVER_NAME,
        driverKind: 'local',
        instruction: task.instruction,
        workspace
      });
      // 统一出口：结束 span → 导出 trace → 组装 RunResult（trace 未脱敏，normalizer 的活）
      const finalize = async (o) => {
        let trace = null;
        try {
          trace = await recorder.endRun(runHandle, {
            exitCode: o.exitCode,
            durationMs: Date.now() - t0,
            status: o.exitCode === 1 ? 'error' : undefined
          });
        } catch { /* 埋点失败不冒充运行失败 */ }
        return this.result({ ...o, trace, t0 });
      };

      try {
        // ---- 1. 离线脚本 + 隔离 DATA_DIR + workspace ----
        const { scriptPath, tmpDir: td } = materializeScript();
        tmpDir = td;
        const dataDir = path.join(tmpDir || fs.mkdtempSync(path.join(os.tmpdir(), 'nornsgate-engine-mistcode-')), 'data');
        fs.mkdirSync(dataDir, { recursive: true });

        // ---- 2. spawn dewpoint.mjs（离线受控 driver，零外部依赖）----
        port = await pickPort();
        child = spawn(process.execPath, [serverEntry], {
          cwd: mistRoot,
          stdio: ['ignore', 'ignore', 'pipe'],
          env: {
            ...process.env,
            MIST_OFFLINE: '1',               // 脚本化模型流，不读 agent/.env、不连 MCP
            MIST_MCP_AUTOPROBE: '0',
            MIST_PORT: String(port),
            MIST_DATA_DIR: dataDir,          // run 日志隔离，不污染仓库 data/
            MIST_WORKSPACE: workspace,       // agent 的文件落点 = 场景声明的 workspace
            MIST_OFFLINE_SCRIPT: scriptPath,
            // 显式清空继承来的 token：离线无 token 才是受控 driver 的默认形态；
            // 用户显式传了 token 才启用鉴权（随请求带 x-mist-token）。
            MIST_AGENT_TOKEN: token || ''
          }
        });
        let stderrTail = '';
        child.stderr?.on('data', (d) => { stderrTail = (stderrTail + d.toString()).slice(-2000); });

        // ---- 3. /health 就绪 ----
        const base = `http://127.0.0.1:${port}`;
        const healthDeadline = Date.now() + HEALTH_TIMEOUT_MS;
        let healthy = false;
        while (Date.now() < healthDeadline) {
          if (child.exitCode !== null) break; // 进程已退出，等也没用
          try {
            const r = await fetch(`${base}/health`, { signal: AbortSignal.timeout(2000) });
            if (r.ok) { healthy = true; break; }
          } catch { /* 未就绪，继续等 */ }
          await sleep(HEALTH_POLL_MS);
        }
        if (!healthy) {
          errors.push(`mistcode server not healthy within ${HEALTH_TIMEOUT_MS}ms (exitCode=${child.exitCode ?? 'running'}, stderr tail: ${stderrTail.slice(-300) || 'n/a'})`);
          return finalize({ exitCode: -1, errors, toolCalls, approvals, startedAt, workspace, scenario });
        }

        // ---- 4. POST /v1/chat，消费 SSE 事件流 ----
        const chatRes = await fetch(`${base}/v1/chat`, {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            ...(token ? { 'x-mist-token': token } : {})
          },
          body: JSON.stringify({
            messages: [{ role: 'user', content: task.instruction }],
            mode: 'agent',
            approval: 'full', // 无头运行：危险调用自动批准（approval_resolved 留痕，不默默放行）
            // threadId 会进 x-mist-thread-id 响应头：必须是 header 安全字符。
            // base64url 保 ASCII、保可读性（中文指令也不会炸）。
            threadId: `nornsgate-engine-${Buffer.from(String(task.instruction ?? 'run')).toString('base64url').slice(0, 32)}`
          }),
          signal: AbortSignal.timeout(task.timeoutMs || 300000)
        });
        if (!chatRes.ok) {
          errors.push(`POST /v1/chat -> HTTP ${chatRes.status}: ${(await chatRes.text()).slice(0, 300)}`);
          return finalize({ exitCode: -1, errors, toolCalls, approvals, startedAt, workspace, scenario });
        }

        const decoder = new TextDecoder();
        const reader = chatRes.body.getReader();
        let buffer = '';
        let doneReceived = false;
        let runError = false;
        const byCallId = new Map();

        for (;;) {
          const { done: streamDone, value } = await reader.read();
          if (streamDone) break;
          buffer += decoder.decode(value, { stream: true });
          // SSE 帧：id: <seq>\ndata: <json>\n\n；流尾 data: [DONE]
          let idx;
          while ((idx = buffer.indexOf('\n\n')) >= 0) {
            const frame = buffer.slice(0, idx);
            buffer = buffer.slice(idx + 2);
            const dataLine = frame.split('\n').find((l) => l.startsWith('data:'));
            if (!dataLine) continue;
            const payload = dataLine.slice(5).trim();
            if (payload === '[DONE]') { doneReceived = true; continue; }
            let ev;
            try { ev = JSON.parse(payload); } catch { continue; } // 半帧跳过
            if (!ev || typeof ev.type !== 'string') continue;

            switch (ev.type) {
              case 'tool_start': {
                const call = {
                  seq: toolCalls.length + 1,
                  tool: String(ev.name ?? 'unknown'),
                  args: ev.args ?? {},
                  status: 'ok', //  provisional：tool_result 到达才定型
                  ts: new Date().toISOString()
                };
                toolCalls.push(call);
                byCallId.set(String(ev.callId), call);
                break;
              }
              case 'tool_result': {
                const call = byCallId.get(String(ev.callId));
                if (call) {
                  call.status = ev.ok ? 'ok' : 'error';
                  call.durationMs = ev.durationMs;
                  recorder.recordToolCall(runHandle, {
                    seq: call.seq, name: call.tool, status: call.status,
                    durationMs: call.durationMs, args: call.args
                  });
                } else {
                  toolCalls.push({
                    seq: toolCalls.length + 1,
                    tool: `orphan-result(${ev.callId})`,
                    args: {},
                    status: ev.ok ? 'ok' : 'error',
                    ts: new Date().toISOString(),
                    durationMs: ev.durationMs
                  });
                  recorder.recordToolCall(runHandle, {
                    seq: toolCalls.length, name: `orphan-result(${ev.callId})`,
                    status: ev.ok ? 'ok' : 'error', durationMs: ev.durationMs, args: {}
                  });
                }
                break;
              }
              case 'approval_resolved':
                approvals.push(`${ev.callId}:${ev.decision ?? 'unknown'}`);
                recorder.recordApproval(runHandle, { callId: String(ev.callId), decision: ev.decision ?? 'unknown' });
                break;
              case 'error':
                runError = true;
                errors.push(`run error: ${String(ev.message ?? ev).slice(0, 500)}`);
                break;
              case 'done':
                doneReceived = true;
                break;
              default:
                // text_delta/usage/diff/checkpoint 等：本版不进 toolCalls，
                // 文本与用量留 airmark/M4 证据链（现在不缺记为「没有」）。
                break;
            }
          }
          if (doneReceived) break;
        }

        // 悬挂调用判定：tool_start 之后始终没等到 tool_result（run 异常中断或审批悬挂），
        // 如实记 error——不把「不知道结果」装成「成功」。
        for (const call of toolCalls) {
          const isStartOnly = call.ts && call.durationMs === undefined && !String(call.tool).startsWith('orphan-result');
          if (isStartOnly) {
            call.status = 'error';
            errors.push(`tool_call ${call.tool} settled without tool_result (run ended mid-call)`);
            recorder.recordToolCall(runHandle, { seq: call.seq, name: call.tool, status: 'error', args: call.args });
          }
        }

        const exitCode = runError ? 1 : doneReceived ? 0 : -1;
        if (!doneReceived && !runError) errors.push('SSE stream ended without done event (outcome unknown)');
        return finalize({ exitCode, errors, toolCalls, approvals, startedAt, workspace, scenario });
      } catch (e) {
        errors.push(`mistcode driver fatal: ${String(e?.message ?? e).slice(0, 500)}`);
        return finalize({ exitCode: -1, errors, toolCalls, approvals, startedAt, workspace, scenario });
      } finally {
        if (child && child.exitCode === null) {
          child.kill('SIGTERM');
          // 给 2s 优雅退出，再强杀
          setTimeout(() => { if (child.exitCode === null) child.kill('SIGKILL'); }, 2000).unref();
        }
        if (tmpDir) fs.rmSync(tmpDir, { recursive: true, force: true });
        // 不在此处 recorder.shutdown()：InMemorySpanExporter.shutdown() 会清空 _finishedSpans，
        // 而 finally 早于 finalize 内 await endRun 读 spans 之前执行（return <promise> 语义）——
        // 那会让 trace 静默变 null。recorder 是纯内存、进程域、无外部资源，不需要显式关闭。
      }
    },

    // RunResult 组装（driver 内部统一出口，保证 errors 不逃逸成异常）
    result({ exitCode, errors, toolCalls, approvals, startedAt, t0, workspace, scenario, trace = null }) {
      // finalState：断言目标存在性快照（driver 只如实记录存在性，内容判定归 nornfire）
      const files = [];
      for (const assertion of scenario?.finalState || []) {
        if (assertion.type !== 'file-content' || !assertion.path) continue;
        const abs = resolvePath(assertion.path, workspace);
        files.push({ path: abs, exists: fs.existsSync(abs) });
      }
      return {
        exitCode,
        toolCalls,
        finalState: { files, exitCode },
        spans: undefined,
        missing: ['spans'], // toolCalls 有（SSE 工具事件），spans 未接（M4 recorder）；trace 有（recorder 产出）
        trace,              // nornpass-trace/0.1.0 JSON（未脱敏；normalizer 边界统一脱敏后落盘）
        errors,
        approvals,
        startedAt,
        durationMs: Date.now() - t0,
        workspace
      };
    },

    // 自有约定：断言语路径解析（driver 知道产物落在哪，runner 不感知），见 createMistcodeDriver 内 resolvePath
    resolveAssertions(scenario, runResult, task) {
      const ws = (runResult && runResult.workspace) || (task && task.workspace) || process.cwd();
      return (scenario.finalState || []).map(a => ({ ...a, path: resolvePath(a.path, ws) }));
    },

    async health() {
      // 便宜的自检：入口文件在不在、node 在不在。不 spawn 整个 server。
      const ok = fs.existsSync(serverEntry);
      return { ok, detail: ok ? `${serverEntry} present` : `missing ${serverEntry}` };
    }
  };
}