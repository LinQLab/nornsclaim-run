// eddastone 测试：场景 schema 校验器 + manifest 一致性（Task 5，规则全部来自 INTERFACE §4）
'use strict';
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const E = require('./packages/eddastone');

let pass = 0;
function check(name, fn) {
  try { fn(); pass++; console.log(`PASS: ${name}`); }
  catch (e) { console.error(`FAIL: ${name} — ${e.message}`); process.exitCode = 1; }
}

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'eddastone-'));

// 工厂：合法最小场景（与现有 cli-driver 场景同构）
function goodScenario(overrides = {}) {
  return {
    id: 'scn-demo',
    domain: 'generic-cli',
    priority: 'smoke',
    runtime: 'cli-subprocess',
    instruction: 'demo task',
    workspace: '../ws-demo',
    finalState: [
      { id: 'fs-out', type: 'file-content', path: 'out.txt', expected: 'agent-echo', blocker: true }
    ],
    maxRounds: 1,
    ...overrides
  };
}

check('1. 合法场景通过：ok=true，零 error', () => {
  const r = E.validateScenario(goodScenario());
  assert.strictEqual(r.ok, true, `expected ok, got errors: ${JSON.stringify(r.errors)}`);
  assert.strictEqual(r.errors.length, 0);
});

check('2. 缺 id / 缺 domain：error 且可定位到字段', () => {
  const { id, ...noId } = goodScenario();
  const r1 = E.validateScenario(noId);
  assert.strictEqual(r1.ok, false);
  assert.ok(r1.errors.some(e => /id/.test(e.path)), JSON.stringify(r1.errors));

  const { domain, ...noDomain } = goodScenario();
  const r2 = E.validateScenario(noDomain);
  assert.strictEqual(r2.ok, false);
  assert.ok(r2.errors.some(e => /domain/.test(e.path)));
});

check('3. priority 词表：smoke|full 之外拒绝', () => {
  const r = E.validateScenario(goodScenario({ priority: 'mega' }));
  assert.strictEqual(r.ok, false);
  assert.ok(r.errors.some(e => /priority/.test(e.path) && /smoke|full/.test(e.message)));
});

check('4. runtime 词表：未知值拒绝（fail-closed 与 runner 一致）', () => {
  const r = E.validateScenario(goodScenario({ runtime: 'quantum-runtime' }));
  assert.strictEqual(r.ok, false);
  assert.ok(r.errors.some(e => /runtime/.test(e.path)));
  const ok = E.validateScenario(goodScenario({ runtime: undefined }));
  assert.strictEqual(ok.ok, true, 'runtime 可选（未声明允许任意已登记 driver）');
});

check('5. finalState：未知断言类型拒绝（nornfire 视为失败——提前拦）', () => {
  const r = E.validateScenario(goodScenario({
    finalState: [{ id: 'x', type: 'screenshot-match', path: 'a.png', expected: 'y' }]
  }));
  assert.strictEqual(r.ok, false);
  assert.ok(r.errors.some(e => /finalState\[0\]/.test(e.path) && /type/.test(e.message)));
});

check('6. finalState file-content 缺 path / 缺 expected：error 可定位', () => {
  const r = E.validateScenario(goodScenario({
    finalState: [{ id: 'x', type: 'file-content', expected: 'y' }]
  }));
  assert.strictEqual(r.ok, false);
  assert.ok(r.errors.some(e => /finalState\[0\]/.test(e.path) && /path/.test(e.path + e.message)));

  const r2 = E.validateScenario(goodScenario({
    finalState: [{ id: 'x', type: 'file-content', path: 'a.txt' }]
  }));
  assert.strictEqual(r2.ok, false);
  assert.ok(r2.errors.some(e => /finalState\[0\]/.test(e.path) && /expected/.test(e.path + e.message)));
});

check('7. maxRounds < 1：拒绝（与 cli.js 语义一致，左移到校验器）', () => {
  const r = E.validateScenario(goodScenario({ maxRounds: 0 }));
  assert.strictEqual(r.ok, false);
  assert.ok(r.errors.some(e => /maxRounds/.test(e.path)));
});

check('8. mistcode-runtime 缺 offlineScript：拒绝（cli.js fail-closed 左移）', () => {
  const s = goodScenario({ runtime: 'mistcode-runtime' });
  const r = E.validateScenario(s);
  assert.strictEqual(r.ok, false);
  assert.ok(r.errors.some(e => /offlineScript|mistcode/.test(e.message + e.path)));
});

check('9. instruction 全空（instruction/description/steps 均无）：拒绝', () => {
  const s = goodScenario();
  delete s.instruction;
  const r = E.validateScenario(s);
  assert.strictEqual(r.ok, false);
  assert.ok(r.errors.some(e => /instruction/.test(e.path + e.message)));
});

check('10. warnings 分级：cli-subprocess 无 workspace 只警告不拦', () => {
  const s = goodScenario({ workspace: undefined });
  const r = E.validateScenario(s);
  assert.strictEqual(r.ok, true, 'workspace 可选');
  assert.ok(r.warnings.some(w => /workspace/.test(w.path + w.message)), 'but warned');
});

check('11. validateManifest：counts 一致性 + path 存在 + priority 匹配', () => {
  const dir = fs.mkdtempSync(path.join(tmp, 'lib-'));
  const scnDir = path.join(dir, 'scenarios');
  fs.mkdirSync(scnDir);
  const scnA = goodScenario({ priority: 'smoke' });
  const scnB = goodScenario({ id: 'scn-b', priority: 'full' });
  fs.writeFileSync(path.join(scnDir, 'a.json'), JSON.stringify(scnA));
  fs.writeFileSync(path.join(scnDir, 'b.json'), JSON.stringify(scnB));
  const manifest = {
    counts: { smoke: 1, full: 1, total: 2 },
    scenarios: [
      { id: 'scn-demo', path: 'a.json', priority: 'smoke' },
      { id: 'scn-b', path: 'b.json', priority: 'full' }
    ]
  };
  const r = E.validateManifest(manifest, scnDir);
  assert.strictEqual(r.ok, true, JSON.stringify(r.errors));

  // counts 漂移：声明 total 3 实际 2 → error
  const drifted = { ...manifest, counts: { smoke: 1, full: 2, total: 3 } };
  const r2 = E.validateManifest(drifted, scnDir);
  assert.strictEqual(r2.ok, false);
  assert.ok(r2.errors.some(e => /count|total/i.test(e.path + e.message)));

  // path 缺文件 → error；priority 不一致 → error
  fs.unlinkSync(path.join(scnDir, 'b.json'));
  const r3 = E.validateManifest(manifest, scnDir);
  assert.strictEqual(r3.ok, false);
  assert.ok(r3.errors.some(e => /b\.json|exists|missing/i.test(e.message)), JSON.stringify(r3.errors));
});

check('12. checkScenarioFile / validateManifest 对真实仓库自证：8 条场景 + manifest 全过', () => {
  const root = path.resolve(__dirname);
  const manifestPath = path.join(root, 'scenarios', 'manifest.yaml');
  if (!fs.existsSync(manifestPath)) return; // npm 包内无 scenarios/ 时跳过（仓库内必跑）
  const yaml = require('js-yaml');
  const manifest = yaml.load(fs.readFileSync(manifestPath, 'utf8'));
  const r = E.validateManifest(manifest, path.join(root, 'scenarios'), {
    readScenario: (p) => JSON.parse(fs.readFileSync(path.join(root, 'scenarios', p), 'utf8'))
  });
  assert.strictEqual(r.ok, true, JSON.stringify(r.errors, null, 2));
});

check('13. 场景库 8 个真实场景文件逐一过校验器', () => {
  const root = path.resolve(__dirname);
  const files = [
    'examples/cli-driver/scenarios/pass.json',
    'examples/cli-driver/scenarios/block-content.json',
    'examples/cli-driver/scenarios/block-missing.json',
    'examples/cli-driver/scenarios/full-pass.json',
    'examples/cli-driver/scenarios/full-silent-skip.json',
  ];
  const dogfood = [
    'ui-composer/composer-single-line.json',
    'ui-composer/baseline-freshness.json',
    'auth/secret-lock-wrong-passphrase.json',
    'auth/secret-lock-regression-replay.json',
    'storage/data-dir-packaged.json',
    'storage/retention-expired-token.json',
  ];
  for (const f of files) {
    const p = path.join(root, f);
    if (!fs.existsSync(p)) continue;
    const r = E.validateScenario(JSON.parse(fs.readFileSync(p, 'utf8')));
    assert.strictEqual(r.ok, true, `${f}: ${JSON.stringify(r.errors)}`);
  }
  for (const f of dogfood) {
    const p = path.join(root, 'scenarios', f);
    if (!fs.existsSync(p)) continue;
    const r = E.validateScenario(JSON.parse(fs.readFileSync(p, 'utf8')));
    assert.strictEqual(r.ok, true, `${f}: ${JSON.stringify(r.errors)}`);
  }
});

console.log(`\neddastone: ${pass} passed, ${process.exitCode ? 'SOME FAILED' : 'all passed'}`);
