#!/usr/bin/env node
// test_cli_trail.js — cli driver 约定式轨迹采集（v1.5 Task 2）
// 覆盖：合法轨迹解析 / 缺失如实声明 / 损坏行跳过 / seq 补序 / tool 缺名跳过
// 风格：与 test_nornfire*.js 相同的自写 check（无测试框架依赖）
// 根包为 CJS，driver 是 ESM —— 动态 import() 桥接（main() 内）
const fs = require('fs');
const path = require('path');
const os = require('os');

let pass = 0, fail = 0;
function check(name, cond) {
  if (cond) { pass++; console.log(`PASS: ${name}`); }
  else { fail++; console.log(`FAIL: ${name}`); }
}

function mkws(name) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), `nornsclaim-trail-${name}-`));
  return dir;
}

async function main() {
  const { createCliDriver } = await import('./packages/runner/drivers/cli/index.js');
  const driver = createCliDriver({ cmd: 'node ./examples/cli-driver/fake-agent.js' });

  // 1. 无轨迹文件 → missing 如实含 toolCalls，toolCalls 空
  {
    const ws = mkws('absent');
    const r = await driver.run({ instruction: 'anything', workspace: ws }, { finalState: [] });
    check('1a. 无轨迹文件 → toolCalls 空', Array.isArray(r.toolCalls) && r.toolCalls.length === 0);
    check('1b. 无轨迹文件 → missing 含 toolCalls', r.missing.includes('toolCalls'));
    fs.rmSync(ws, { recursive: true, force: true });
  }

  // 2. 合法轨迹 → 逐行解析，missing 收窄到 spans
  {
    const ws = mkws('valid');
    fs.mkdirSync(path.join(ws, '.nornsclaim'), { recursive: true });
    fs.writeFileSync(path.join(ws, '.nornsclaim', 'trail.jsonl'),
      JSON.stringify({ seq: 1, tool: 'write_file', args: { path: 'build/report.txt' }, status: 'ok', ts: '2026-12-10T00:00:00Z', durationMs: 12 }) + '\n' +
      JSON.stringify({ seq: 2, tool: 'read_file', args: { path: 'build/report.txt' }, status: 'ok', ts: '2026-12-10T00:00:01Z', durationMs: 3 }) + '\n');
    const r = await driver.run({ instruction: 'anything', workspace: ws }, { finalState: [] });
    check('2a. 合法轨迹 → toolCalls 2 条', r.toolCalls.length === 2);
    check('2b. tool 名如实', r.toolCalls[0].tool === 'write_file' && r.toolCalls[1].tool === 'read_file');
    check('2c. missing 收窄到 spans', r.missing.length === 1 && r.missing[0] === 'spans');
    check('2d. durationMs 透传', r.toolCalls[0].durationMs === 12);
    fs.rmSync(ws, { recursive: true, force: true });
  }

  // 3. 损坏行：坏行进 errors，好行照收
  {
    const ws = mkws('corrupt');
    fs.mkdirSync(path.join(ws, '.nornsclaim'), { recursive: true });
    fs.writeFileSync(path.join(ws, '.nornsclaim', 'trail.jsonl'),
      '{"seq":1,"tool":"write_file"}\n' +
      '{not json at all\n' +
      '{"seq":2,"tool":"read_file"}\n');
    const r = await driver.run({ instruction: 'anything', workspace: ws }, { finalState: [] });
    check('3a. 坏行跳过好行照收 → 2 条', r.toolCalls.length === 2);
    check('3b. 坏行进 errors', r.errors.some((e) => e.includes('unparseable')));
    check('3c. 有轨迹文件 → missing 不含 toolCalls', !r.missing.includes('toolCalls'));
    fs.rmSync(ws, { recursive: true, force: true });
  }

  // 4. seq 缺失按行序补
  {
    const ws = mkws('seqfill');
    fs.mkdirSync(path.join(ws, '.nornsclaim'), { recursive: true });
    fs.writeFileSync(path.join(ws, '.nornsclaim', 'trail.jsonl'),
      '{"tool":"alpha"}\n' +
      '{"tool":"beta"}\n');
    const r = await driver.run({ instruction: 'anything', workspace: ws }, { finalState: [] });
    check('4a. seq 按行序补', r.toolCalls[0].seq === 1 && r.toolCalls[1].seq === 2);
    fs.rmSync(ws, { recursive: true, force: true });
  }

  // 5. tool 缺名的行跳过并记 errors（fail-closed：不收无名调用）
  {
    const ws = mkws('notool');
    fs.mkdirSync(path.join(ws, '.nornsclaim'), { recursive: true });
    fs.writeFileSync(path.join(ws, '.nornsclaim', 'trail.jsonl'),
      '{"seq":1,"args":{}}\n' +
      '{"seq":2,"tool":"real_tool"}\n');
    const r = await driver.run({ instruction: 'anything', workspace: ws }, { finalState: [] });
    check('5a. 无名行跳过 → 1 条', r.toolCalls.length === 1 && r.toolCalls[0].tool === 'real_tool');
    check('5b. 无名行进 errors', r.errors.some((e) => e.includes('no tool name')));
    fs.rmSync(ws, { recursive: true, force: true });
  }

  // 6. 空轨迹文件（存在但零行）→ toolCalls 空，missing 不含 toolCalls（文件在即声明过）
  {
    const ws = mkws('empty');
    fs.mkdirSync(path.join(ws, '.nornsclaim'), { recursive: true });
    fs.writeFileSync(path.join(ws, '.nornsclaim', 'trail.jsonl'), '');
    const r = await driver.run({ instruction: 'anything', workspace: ws }, { finalState: [] });
    check('6a. 空轨迹 → toolCalls 空', r.toolCalls.length === 0);
    check('6b. 空轨迹 → missing 不含 toolCalls（文件在=声明过轨迹能力）', !r.missing.includes('toolCalls'));
    fs.rmSync(ws, { recursive: true, force: true });
  }

  console.log(`\n${pass} passed, ${fail} failed`);
  if (fail) process.exitCode = 1;
  else console.log('cli driver trail 采集测试全部通过');
}

main().catch((e) => { console.error('test crashed:', e); process.exit(1); });
