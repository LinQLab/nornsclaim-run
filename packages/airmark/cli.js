#!/usr/bin/env node
// airmark CLI：从 runner 报告 JSON 出证据包（nornpass-evidence/0.1.0）
// 用法：node packages/airmark/cli.js --report=<report.json> --out=<bundle.json> [--base-dir=<dir>]
// 错误：输入/schema/脱敏问题一律 exit 2（配置/证据错误，不是「跑过了」）
'use strict';

const fs = require('fs');
const path = require('path');
const airmark = require('./index.js');

function parseFlags(argv) {
  const flags = {};
  for (const arg of argv) {
    const m = arg.match(/^--([^=]+)(?:=(.*))?$/);
    if (m) flags[m[1]] = m[2] === undefined ? true : m[2];
  }
  return flags;
}

function main() {
  const flags = parseFlags(process.argv.slice(2));
  if (!flags.report || !flags.out) {
    process.stderr.write('Usage: airmark --report=<report.json> --out=<bundle.json> [--base-dir=<dir>]\n');
    process.exit(2);
  }
  const reportFile = path.resolve(flags.report);
  const baseDir = flags['base-dir'] ? path.resolve(flags['base-dir']) : path.dirname(reportFile);
  let report;
  try { report = JSON.parse(fs.readFileSync(reportFile, 'utf8')); } catch (e) {
    process.stderr.write(`airmark: cannot read report: ${e.message}\n`);
    process.exit(2);
  }
  try {
    const bundle = airmark.buildBundle({ report, baseDir, repoRoot: baseDir });
    airmark.writeBundle(bundle, path.resolve(flags.out));
    process.stdout.write(`airmark: bundle ${bundle.schema} -> ${path.resolve(flags.out)} (verdict=${bundle.verdict}, firstError=${bundle.firstError ? bundle.firstError.findingId : 'none'})\n`);
  } catch (e) {
    process.stderr.write(`airmark: ${e.code || 'BUILD_FAILED'}: ${e.message}\n`);
    process.exit(2);
  }
}

main();
