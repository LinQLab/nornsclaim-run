// 測試 nornfire blocker 語義修復（T3.3 發現）
// 背景：早先任何失敗斷言都記 severity:'block'，blocker:false 形同虛設——
// watchship 一票否決會把非 blocker 失敗照樣攔下，warnThreshold 場景被誤攔。
// 本測試鎖死：blocker 失敗 → block；blocker:false 失敗 → warn（verdict 仍 pass）；
// 未聲明 blocker → fail-safe 按 block。
const { nornfireAssertFinalState } = require('./packages/nornfire');

let pass = 0;
let fail = 0;
function check(name, cond) {
  console.log((cond ? 'PASS' : 'FAIL') + ': ' + name);
  if (cond) pass++;
  else fail++;
}

// 1. blocker:false 失敗 → warn finding，verdict 保持 pass
const r1 = nornfireAssertFinalState({
  finalState: [{ id: 'soft', type: 'file-content', path: '/nope/soft.txt', expected: 'x', blocker: false }]
}, { exitCode: 0 });
check('blocker:false 失败 → finding severity=warn', r1.findings[0].severity === 'warn');
check('blocker:false 失败 → verdict 仍 pass（不被 watchship 一票否决误拦）', r1.verdict === 'pass');

// 2. blocker:true 失敗 → block（一票否決語義不回退）
const r2 = nornfireAssertFinalState({
  finalState: [{ id: 'hard', type: 'file-content', path: '/nope/hard.txt', expected: 'x', blocker: true }]
}, { exitCode: 0 });
check('blocker:true 失败 → finding severity=block', r2.findings[0].severity === 'block');
check('blocker:true 失败 → verdict=block', r2.verdict === 'block');

// 3. 未聲明 blocker → fail-safe 按 block（不靜默放寬）
const r3 = nornfireAssertFinalState({
  finalState: [{ id: 'implicit', type: 'file-content', path: '/nope/x.txt', expected: 'x' }]
}, { exitCode: 0 });
check('未声明 blocker 失败 → severity=block（fail-safe）', r3.findings[0].severity === 'block');
check('未声明 blocker 失败 → verdict=block', r3.verdict === 'block');

// 4. 混合：一個 blocker 失敗 + 一個非 blocker 失敗 → block + 兩條 finding 都在
const r4 = nornfireAssertFinalState({
  finalState: [
    { id: 'hard', type: 'file-content', path: '/nope/h.txt', expected: 'x', blocker: true },
    { id: 'soft', type: 'file-content', path: '/nope/s.txt', expected: 'y', blocker: false }
  ]
}, { exitCode: 0 });
check('混合場景 verdict=block', r4.verdict === 'block');
check('混合場景兩條 finding  severity 分別為 block/warn',
  r4.findings[0].severity === 'block' && r4.findings[1].severity === 'warn');

// 5. 全部通過 → 全 info
const r5 = nornfireAssertFinalState({
  finalState: [{ id: 'ok', type: 'exit-code', expected: 0 }]
}, { exitCode: 0 });
check('通过断言 → severity=info, verdict=pass', r5.findings[0].severity === 'info' && r5.verdict === 'pass');

console.log(`\n${pass} passed, ${fail} failed`);
if (fail) process.exitCode = 1;
else console.log('nornfire blocker 语义测试全部通过');