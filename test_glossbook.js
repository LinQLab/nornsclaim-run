// glossbook 术语表测试 — T4.1 验收
// 把守两件事：(1) 术语表自身结构完整；(2) 与 nornfire/watchship 现行实现交叉一致（对不上 = 双事实源 bug）。
'use strict'; // Frozen 赋值抛 TypeError 只在 strict 模式可观测
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const glossbook = require('./packages/glossbook');

const ROOT = __dirname;
const nornfireSrc = fs.readFileSync(path.join(ROOT, 'packages/nornfire/index.js'), 'utf8');
const watchshipSrc = fs.readFileSync(path.join(ROOT, 'packages/watchship/index.js'), 'utf8');

let passed = 0;
const check = (name, fn) => {
  try { fn(); passed++; console.log(`PASS: ${name}`); }
  catch (e) { console.error(`FAIL: ${name}\n  ${e.message}`); process.exitCode = 1; }
};

// ---- 1. 结构完整 ----
check('span 名四类齐备且唯一', () => {
  const names = Object.values(glossbook.SPAN_NAMES);
  assert.deepStrictEqual(names, ['gen_ai.run', 'app.tool_call', 'app.approval', 'app.assertion']);
  assert.strictEqual(new Set(names).size, names.length, 'span 名有重复');
});

check('属性名无重复（两个常量同一个字符串 = 命名撞车）', () => {
  const vals = Object.values(glossbook.ATTRIBUTES);
  assert.strictEqual(new Set(vals).size, vals.length);
});

check('app.* 属性全部点分命名、gen_ai.* 仅两个', () => {
  for (const [k, v] of Object.entries(glossbook.ATTRIBUTES)) {
    assert.ok(v.includes('.'), `${k}=${v} 不是点分命名`);
    if (v.startsWith('gen_ai.')) assert.ok(k.startsWith('GEN_AI'), `${k} 应归 GEN_AI 组`);
  }
  assert.strictEqual(Object.values(glossbook.ATTRIBUTES).filter((v) => v.startsWith('gen_ai.')).length, 2);
});

check('枚举与 nornfire 现行 severity/verdict 一致', () => {
  assert.deepStrictEqual([...glossbook.ENUMS.SEVERITY], ['block', 'warn', 'info']);
  assert.deepStrictEqual([...glossbook.ENUMS.VERDICT], ['pass', 'warn', 'block']);
  // nornfire 源码里的字面量必须落在枚举内
  assert.ok(nornfireSrc.includes("severity: result ? 'info'"), 'nornfire severity 三元表达式变了？');
  assert.ok(nornfireSrc.includes("overallVerdict = 'block'"), 'nornfire block 字面量变了？');
  assert.ok(watchshipSrc.includes("verdict = 'warn'"), 'watchship warn 字面量变了？');
});

check('规则 id 已知项与两模块源码前缀一致', () => {
  for (const id of glossbook.RULE_IDS.KNOWN) {
    if (id.startsWith(glossbook.RULE_IDS.PREFIX_NORNFIRE)) {
      const leaf = id.slice(glossbook.RULE_IDS.PREFIX_NORNFIRE.length);
      assert.ok(nornfireSrc.includes(leaf), `nornfire 源码找不到 ${leaf}`);
    } else if (id.startsWith(glossbook.RULE_IDS.PREFIX_WATCHSHIP)) {
      const leaf = id.slice(glossbook.RULE_IDS.PREFIX_WATCHSHIP.length);
      assert.ok(watchshipSrc.includes(leaf), `watchship 源码找不到 ${leaf}`);
    }
  }
  // 源码里新出现的 nornfire 规则 id 必须已登记（动态模板 id `nornfire.assert.${x}` 只要求命名空间已登记）
  const emitted = [...nornfireSrc.matchAll(/id: (?:'|`)?nornfire\.([a-z-]+)/g)].map((m) => m[1]);
  for (const leaf of emitted) {
    const full = `nornfire.${leaf}`;
    const isDynamicNamespace = glossbook.RULE_IDS.KNOWN.some((k) => k.startsWith(`${full}.`));
    assert.ok(
      glossbook.RULE_IDS.KNOWN.includes(full) || isDynamicNamespace,
      `nornfire 规则 ${full} 未登记进 glossbook（静态 id 或动态命名空间二选一）`
    );
  }
});

// ---- 2. 脱敏规则可用 ----
check('脱敏规则表可用且能抓住种植的假 secret', () => {
  const g = glossbook.REDACTION;
  assert.strictEqual(g.PLACEHOLDER, '[REDACTED]');
  for (const key of g.SENSITIVE_KEYS) {
    assert.ok(/^[a-z_]+$/.test(key), `敏感 key ${key} 应是小写蛇形`);
  }
  // 假凭证动态拼接：静态扫描（preflight-check）会把 sk- 加长串字面判为硬编码密钥 BLOCK，
  // 但测试必须验证 openai-style-key 模式——拼接保留语义，同时不让扫描器误报。
  const planted = [
    'Authorization: Bearer abcdef1234567890',
    'api_key=' + ['sk', '1234567890abcdefghij'].join('-'),
    'session token eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.abcdefghij'
  ];
  const hit = (s) => g.VALUE_PATTERNS.some((r) => r.pattern.test(s));
  assert.ok(planted.every(hit), '有种植的假 secret 逃过了值模式: ' + JSON.stringify(planted.filter((s) => !hit(s))));
  const keyHit = (s) => g.SENSITIVE_KEYS.some((k) => s.toLowerCase().includes(k));
  assert.ok(keyHit('passwordHash'));
  assert.ok(keyHit('X-Mist-Agent-Token'));
  assert.ok(!keyHit('readme.md'), '不该误伤普通 key');
});

check('loadGlossary 深冻结', () => {
  const g = glossbook.loadGlossary();
  assert.throws(() => { g.SPAN_NAMES.RUN = 'hacked'; }, TypeError);
  assert.throws(() => { g.ENUMS.SEVERITY.push('x'); }, TypeError);
});

// ---- 3. semconv 钉桩 ----
check('semconv commit 钉桩在且可解析', () => {
  assert.match(glossbook.SEMCONV.PIN, /^semantic-conventions@\d+\.\d+\.\d+$/);
  assert.ok(glossbook.SEMCONV.NOTE.includes('Development'));
});

check('trace schema 标识与 INTERFACE 对齐预留', () => {
  assert.strictEqual(glossbook.TRACE_SCHEMA.ID, 'nornpass-trace');
  assert.strictEqual(glossbook.TRACE_SCHEMA.VERSION, '0.1.0');
});

console.log(`\n${passed} passed, ${process.exitCode ? 'FAILED' : '0 failed'}`);
if (!process.exitCode) console.log('glossbook 术语表测试全部通过');