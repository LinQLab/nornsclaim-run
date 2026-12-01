#!/usr/bin/env node
// examples/cli-driver/fake-agent.js — 假 agent：cli driver 契约演示用的活样本
// 语义：把收到的 instruction 回落到工作区 out.txt；instruction 为 'noop' 时什么都不做
//（模拟「agent 没产出应有 artifact」的被拦场景）。
// 它不是真 agent，只是 driver 契约的最短实现——任何能在终端跑的 agent 都可以替换它。
const fs = require('fs');
const path = require('path');

const instruction = process.argv[2] || '';

if (instruction === 'noop') {
  console.log('[fake-agent] noop: no artifact produced');
  process.exit(0);
}

const out = path.join(process.cwd(), 'out.txt');
fs.writeFileSync(out, `agent-echo=${instruction}\n`);
console.log(`[fake-agent] wrote ${out}: agent-echo=${instruction}`);
process.exit(0);