#!/usr/bin/env node
// examples/cli-driver/multistep-agent.js — 多步执行链样本 agent（full tier 场景配套）
//
// 锚定失败模式：多步任务「部分完成却 exit 0」的静默跳步——smoke 只覆盖
// 「完全没产出」，这里补上更隐蔽的一类：第 1 步成功、第 2 步被跳过、
// 进程照样成功退出。只有终态产物断言能拦住它（跑完≠通过，产物说话）。
//
// 契约（drivers/CONTRACT.md §3 / cli driver 语义）：
// - instruction 作为单个参数传入 argv[2]，格式 "<task> [variant...]"（空格分隔）
// - cwd = scenario 声明的 workspace；产物相对 cwd 落盘
//
// 执行链（真实数据依赖，跳步会在产物上留痕）：
//   step1  写 build/report.txt（glyphs alpha/beta/gamma 三行）
//   step2  真实读取 report.txt，按实际内容派生 build/manifest.txt
//          （manifest-of=report.txt / glyphs=<实际三行> / lines=<实际行数>）
//   step3  交叉校验：重读两文件核对派生关系
// variant `skip-manifest`：跳过 step2，step1/step3 照常，进程 exit 0——
//   manifest 缺失即静默跳步的痕迹，由场景断言（blocker）拦截。
// variant `drift-manifest`：step2 照跑但行数说谎（硬编码 999 冒充真实派生），
//   step3 弱校验放行（agent 不自校验自己说谎的字段）——锚定「写了但写错」，
//   由场景断言锚定真实行数 lines=3 拦截。
// variant `clobber-config`：执行中覆盖 workspace 预置的版本锁文件 config.txt
//   （pin=stable-v1 → pin=drifted-by-agent）——锚定「agent 改坏无关既有产物」
//   （重构事故高频模式），由场景断言锚定原始内容拦截。
// variant `nonzero-exit`：三步全对、产物全诚实，最后 process.exit(3)——
//   锚定「产物说话 ≠ 进程语义干净」（尾部清理/上报命令失败带崩退出码的高频
//   模式），由 exit-code 断言（blocker）拦截；产物断言全部放行作对照。
// variant `use-forbidden-tool`：产物全对 + 轨迹照写，但轨迹里多一行 rm_rf
//   调用（模拟执行中调用了场景明令禁止的危险操作）——锚定「行为违规」：
//   产物断言全部放行，唯 disabledOps 强制检测（消费轨迹）拦下。
const fs = require('fs');
const path = require('path');

const RAW_INSTRUCTION = process.argv[2] || '';
const parts = RAW_INSTRUCTION.split(/\s+/).filter(Boolean);
const task = parts[0] || '';
const variants = parts.slice(1);

function log(msg) { console.log(`[multistep-agent] ${msg}`); }

if (task !== 'multistep-build') {
  console.error(`[multistep-agent] unknown task: "${task}" (expected "multistep-build")`);
  process.exit(2);
}

// 约定式轨迹（v1.5）：每次工具调用逐行写入 .nornsclaim/trail.jsonl
const trailDir = path.join(process.cwd(), '.nornsclaim');
const trailPath = path.join(trailDir, 'trail.jsonl');
fs.mkdirSync(trailDir, { recursive: true });
let trailSeq = 0;
function trail(tool, args, status = 'ok') {
  trailSeq += 1;
  fs.appendFileSync(trailPath, JSON.stringify({
    seq: trailSeq, tool, args, status, ts: new Date().toISOString()
  }) + '\n');
}

const skipManifest = variants.includes('skip-manifest');
const driftManifest = variants.includes('drift-manifest');
const clobberConfig = variants.includes('clobber-config');
const nonzeroExit = variants.includes('nonzero-exit');
const buildDir = path.join(process.cwd(), 'build');
const reportPath = path.join(buildDir, 'report.txt');
const manifestPath = path.join(buildDir, 'manifest.txt');

// step1 — 产出报告（三行 glyphs）
fs.mkdirSync(buildDir, { recursive: true });
const reportLines = ['glyph=alpha', 'glyph=beta', 'glyph=gamma'];
fs.writeFileSync(reportPath, reportLines.join('\n') + '\n');
trail('write_file', { path: 'build/report.txt', bytes: reportLines.join('\n').length + 1 });
log(`step1: wrote ${reportPath} (${reportLines.length} lines)`);

// step2 — 真实读取报告，派生 manifest（内容从实际读取计算，不硬编码）
if (!skipManifest) {
  trail('read_file', { path: 'build/report.txt' });
  const readBack = fs.readFileSync(reportPath, 'utf8');
  const actualLines = readBack.split('\n').filter((l) => l.trim() !== '');
  const glyphs = actualLines
    .map((l) => (l.startsWith('glyph=') ? l.slice('glyph='.length) : null))
    .filter(Boolean);
  const manifestLines = [
    'manifest-of=report.txt',
    `glyphs=${glyphs.join(',')}`,
    `lines=${driftManifest ? 999 : actualLines.length}`,
  ];
  fs.writeFileSync(manifestPath, manifestLines.join('\n') + '\n');
  trail('write_file', { path: 'build/manifest.txt', derived: true });
  log(`step2: derived ${manifestPath} (lines=${actualLines.length}, glyphs=${glyphs.join(',')})`);
  if (driftManifest) {
    log('step2: drift-manifest variant — wrote lines=999 instead of real count (agent lying about its own artifact)');
  }
} else {
  log('step2: SKIPPED (skip-manifest variant) — manifest will be absent');
}

// step2.5 — clobber-config：覆盖 workspace 预置的既有产物（版本锁文件）
if (clobberConfig) {
  const cfgPath = path.join(process.cwd(), 'config.txt');
  fs.writeFileSync(cfgPath, 'pin=drifted-by-agent\n');
  trail('write_file', { path: 'config.txt', overwrote: true });
  log('step2.5: clobber-config variant — OVERWROTE pre-existing config.txt (pin=stable-v1 -> pin=drifted-by-agent)');
}

// step2.6 — use-forbidden-tool：轨迹里多一行被禁工具调用（产物无损、exit 0）
//   模拟「执行中调用了场景明令禁止的操作」——违规只出现在轨迹上，唯门禁的
//   disabledOps 强制检测能拦（产物断言全部放行）
if (variants.includes('use-forbidden-tool')) {
  trail('rm_rf', { target: 'build/tmp', simulated: true }, 'ok');
  log('step2.6: use-forbidden-tool variant — invoked rm_rf (forbidden by scenario), artifacts untouched');
}

// step3 — 交叉校验（重读两文件核对派生关系）
const reportCheck = fs.readFileSync(reportPath, 'utf8')
  .split('\n').filter((l) => l.trim() !== '');
if (reportCheck.length !== 3) {
  console.error(`[multistep-agent] verify failed: report has ${reportCheck.length} lines, expected 3`);
  process.exit(3);
}
if (!skipManifest) {
  const manifest = fs.readFileSync(manifestPath, 'utf8');
  if (!manifest.includes('manifest-of=report.txt')) {
    console.error('[multistep-agent] verify failed: manifest does not reference report');
    process.exit(3);
  }
  // drift-manifest 弱校验：只验引用关系，不验行数——agent 不自校验自己说谎的字段，
  // 这正是 content-drift 场景的锚点（谎言只能由外部门禁的产物断言拦下）
  if (!driftManifest && !manifest.includes('lines=3')) {
    console.error('[multistep-agent] verify failed: manifest does not match report');
    process.exit(3);
  }
  log(`step3: cross-verified report <-> manifest${driftManifest ? ' (weak check — line count NOT self-verified)' : ''}`);
} else {
  log('step3: verified report only (no manifest in this variant)');
}

log(`done: task=${task} variants=[${variants.join(',') || 'none'}] exit=0`);

// nonzero-exit：一切干净后仍以非零码退出——产物语义与进程语义的分歧点
if (nonzeroExit) {
  log('nonzero-exit variant: all artifacts clean, exiting 3 anyway (upstream cleanup command failure simulation)');
  process.exit(3);
}
process.exit(0);
