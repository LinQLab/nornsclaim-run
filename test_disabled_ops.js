#!/usr/bin/env node
// test_disabled_ops.js — disabledOps 强制检测三态（v1.5 Task 3）
// 纯函数（packages/runner/disabled-ops.js）：block（违规）/ info（enforced）/ warn（unenforceable）
// 根包为 CJS，被测模块是 ESM —— 动态 import() 桥接
const fs = require('fs');

let pass = 0, fail = 0;
function check(name, cond) {
  if (cond) { pass++; console.log(`PASS: ${name}`); }
  else { fail++; console.log(`FAIL: ${name}`); }
}

async function main() {
  const { detectDisabledOpsViolations } = await import('./packages/runner/disabled-ops.js');

const scenario = { disabledOps: [{ tool: 'rm_rf' }, { tool: 'sudo' }] };

  // 1. 有轨迹 + 违规 → block，定位 tool+seq
  {
    const r = detectDisabledOpsViolations(scenario, {
      toolCalls: [
        { seq: 1, tool: 'write_file' },
        { seq: 2, tool: 'rm_rf', status: 'ok' },
        { seq: 3, tool: 'read_file' }
      ],
      missing: ['spans']
    });
    check('1a. 违规 → 单条 block finding', r.length === 1 && r[0].severity === 'block');
    check('1b. finding id', r[0].id === 'nornfire.disabled-ops-violation');
    check('1c. 定位 tool+seq', r[0].evidence.includes('rm_rf#seq2'));
  }

  // 2. 有轨迹 + 无违规 → info（enforced）
  {
    const r = detectDisabledOpsViolations(scenario, {
      toolCalls: [{ seq: 1, tool: 'write_file' }, { seq: 2, tool: 'read_file' }],
      missing: ['spans']
    });
    check('2. 无违规 → info enforced（0 violations）', r.length === 1 && r[0].severity === 'info' && r[0].id === 'nornfire.disabled-ops-enforced' && r[0].evidence.includes('0 violations'));
  }

  // 3. 无轨迹（toolCalls 空数组）+ 已声明 → warn
  {
    const r = detectDisabledOpsViolations(scenario, { toolCalls: [], missing: ['toolCalls', 'spans'] });
    check('3a. 无轨迹 → warn', r.length === 1 && r[0].severity === 'warn');
    check('3b. finding id + missing 透传', r[0].id === 'nornfire.disabled-ops-unenforceable' && r[0].evidence.includes('toolCalls, spans'));
  }

  // 4. runResult 缺 toolCalls 字段 → 同 warn（防御）
  {
    const r = detectDisabledOpsViolations(scenario, { missing: ['toolCalls'] });
    check('4. 无 toolCalls 字段 → warn', r.length === 1 && r[0].severity === 'warn');
  }

  // 5. 未声明 disabledOps → 零 finding
  {
    const r1 = detectDisabledOpsViolations({}, { toolCalls: [{ seq: 1, tool: 'rm_rf' }] });
    const r2 = detectDisabledOpsViolations({ disabledOps: [] }, { toolCalls: [] });
    check('5. 未声明/空声明 → 零 finding', r1.length === 0 && r2.length === 0);
  }

  // 6. disabledOps 声明里混入无 tool 项 → 不炸，按剩余项检测
  {
    const r = detectDisabledOpsViolations({ disabledOps: [{ tool: 'rm_rf' }, { note: 'no tool key' }] }, {
      toolCalls: [{ seq: 1, tool: 'rm_rf' }]
    });
    check('6. 声明项缺 tool 不炸，违规仍拦截', r.length === 1 && r[0].severity === 'block' && r[0].evidence.includes('rm_rf#seq1'));
  }

  console.log(`\n${pass} passed, ${fail} failed`);
  if (fail) process.exitCode = 1;
  else console.log('disabledOps 强制检测三态测试全部通过');
}

main().catch((e) => { console.error('test crashed:', e); process.exit(1); });