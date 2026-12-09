#!/usr/bin/env node
// eddastone check — 场景/清单校验 CLI（场景作者的门禁前置）
//
// 用法：
//   node packages/eddastone/check.js <scenario.json> [more.json...]
//   node packages/eddastone/check.js --manifest=<path-to-manifest.yaml>
//   node packages/eddastone/check.js <scenario.json> --manifest=scenarios/manifest.yaml
//
// 退出码：0 = 全过（warnings 不拦）；1 = 有 error；2 = 用法错误。
// manifest 的 path 相对 manifest.yaml 所在目录解析（与 runner 的场景路径解析一致）。
'use strict';
const fs = require('fs');
const path = require('path');
const { validateScenario, validateManifest } = require('./index');

const args = process.argv.slice(2);
const files = [];
let manifestPath = null;

for (const a of args) {
  if (a.startsWith('--manifest=')) {
    manifestPath = a.slice('--manifest='.length);
  } else if (a === '--help' || a === '-h') {
    console.log('Usage: node packages/eddastone/check.js <scenario.json...> [--manifest=<manifest.yaml>]');
    process.exit(0);
  } else {
    files.push(a);
  }
}

if (files.length === 0 && !manifestPath) {
  console.error('Usage: node packages/eddastone/check.js <scenario.json...> [--manifest=<manifest.yaml>]');
  process.exit(2);
}

let failed = false;

function printResult(name, r) {
  for (const e of r.errors || []) {
    failed = true;
    console.log(`  [error]   ${name} :: ${e.path} — ${e.message}`);
  }
  for (const w of r.warnings || []) {
    console.log(`  [warning] ${name} :: ${w.path} — ${w.message}`);
  }
}

for (const f of files) {
  const resolved = path.resolve(f);
  let scn;
  try {
    scn = JSON.parse(fs.readFileSync(resolved, 'utf8'));
  } catch (e) {
    failed = true;
    console.log(`  [error]   ${f} — cannot read/parse JSON: ${e.message}`);
    continue;
  }
  printResult(f, validateScenario(scn));
}

if (manifestPath) {
  const resolved = path.resolve(manifestPath);
  try {
    const yaml = require('js-yaml');
    const manifest = yaml.load(fs.readFileSync(resolved, 'utf8'));
    const baseDir = path.dirname(resolved);
    printResult(manifestPath, validateManifest(manifest, baseDir, {
      readScenario: (p) => JSON.parse(fs.readFileSync(path.resolve(baseDir, p), 'utf8'))
    }));
  } catch (e) {
    failed = true;
    console.log(`  [error]   ${manifestPath} — cannot read/parse YAML: ${e.message}`);
  }
}

console.log(failed ? 'eddastone: FAILED' : 'eddastone: all checks passed');
process.exit(failed ? 1 : 0);
