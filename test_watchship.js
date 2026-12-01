// T2.2 + T2.3 边界用例测试
const { orchestrate, flakyRunner } = require('./packages/watchship');

const assert = (cond, msg) => {
  console.log(cond ? '  ✅' : '  ❌', msg);
  if (!cond) process.exitCode = 1;
};

// helper：造一轮评测结果
const round = (verdict, findings = []) => ({ verdict, findings });
const blockFinding = (id) => ({ id, layer: 'behavior', severity: 'block', component: 'demo', target: 'demo', evidence: 'boom', remediation: 'fix' });
const infoFinding = (id) => ({ id, layer: 'behavior', severity: 'info', component: 'demo', target: 'demo', evidence: 'ok' });

console.log('\n=== T2.2 边界 1：全 pass ===');
let r = orchestrate({
  rounds: [round('pass', [infoFinding('a1')]), round('pass', [infoFinding('a2')])],
  passK: 1
});
assert(r.verdict === 'pass', `verdict=pass (got ${r.verdict})`);
assert(r.stats.passed === 2 && r.stats.failed === 0, 'stats 2 pass / 0 fail');

console.log('\n=== T2.2 边界 2：一 block → 一票否决，不被稀释 ===');
r = orchestrate({
  rounds: [
    round('pass', [infoFinding('a1')]),
    round('block', [blockFinding('b1')]),
    round('pass', [infoFinding('a3')]),
    round('pass', [infoFinding('a4')])
  ],
  passK: 1
});
assert(r.verdict === 'block', `verdict=block 尽管 3/4 通过（不被百分比稀释）(got ${r.verdict})`);
assert(r.findings.some(f => f.severity === 'block'), 'block finding 保留在输出中');

console.log('\n=== T2.2 边界 3：pass^k 抗抖（k=3，2/3 过 → warn）===');
r = orchestrate({
  rounds: [round('pass'), round('pass'), round('block', [blockFinding('b1')])],
  passK: 3
});
assert(r.verdict !== 'pass', `verdict 不是 pass（2/3 过不可放行）(got ${r.verdict})`);

console.log('\n=== T2.2 边界 4：分数滑落检测 ===');
r = orchestrate({
  rounds: [round('pass'), round('pass'), round('pass'), round('block', [blockFinding('b1')])],
  passK: 1,
  baseline: { passRate: 1.0 }
});
assert(r.findings.some(f => f.id === 'watchship.score-slide'), '检测到滑落 finding（100%→75%）');
assert(r.findings.find(f => f.id === 'watchship.score-slide')?.severity === 'warn', '滑落是 warn 级');

console.log('\n=== T2.3 边界 5：flaky 准失败档位（flakyK=2, 4 轮里 2 失败 → warn）===');
r = orchestrate({
  rounds: [round('pass'), round('block', [blockFinding('b1')]), round('block', [blockFinding('b2')]), round('pass')],
  passK: 4,
  flakyK: 2
});
assert(r.verdict === 'warn', `verdict=warn（flaky 档，非 block）(got ${r.verdict})`);
assert(r.findings.some(f => f.id === 'watchship.flaky-tier'), 'flaky-tier finding 出现');

console.log('\n=== T2.3 边界 6：显式重试 — 偶发失败后重试通过 → pass ===');
(async () => {
  let call = 0;
  const evalFn = async () => {
    call++;
    // 第 1 次失败，第 2 次成功（模拟 flaky）
    return call === 1 ? round('block', [blockFinding('flaky-1')]) : round('pass', [infoFinding('flaky-ok')]);
  };
  const r2 = await flakyRunner(evalFn, { retryK: 2, passK: 1 });
  assert(r2.verdict === 'pass', `重试后 pass (got ${r2.verdict})`);
  assert(call === 2, `evalFn 被调用 2 次（首次失败+重试）(got ${call})`);

  console.log('\n=== T2.3 边界 7：显式重试耗尽仍失败 → block ===');
  let call2 = 0;
  const evalFn2 = async () => {
    call2++;
    return round('block', [blockFinding(`always-fail-${call2}`)]);
  };
  const r3 = await flakyRunner(evalFn2, { retryK: 2, passK: 1 });
  assert(r3.verdict === 'block', `重试 2 次仍失败 → block (got ${r3.verdict})`);
  assert(call2 === 3, `总调用 3 次（1 初始 + 2 重试）(got ${call2})`);

  console.log('\n=== 全部边界用例跑完 ===');
})();