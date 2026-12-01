// 測試 nornfire 基本功能
import { checkFileContent, nornfireAssertFinalState } from './packages/nornfire/index.js';

import fs from 'fs';

// 測試 1：checkFileContent - 文件存在且包含预期内容
console.log('=== Test 1: checkFileContent ===');
const testFile = './test_output.txt';
fs.writeFileSync(testFile, 'Build succeeded. Tests passed.');
const result1 = checkFileContent(testFile, 'Tests passed');
console.log('File contains "Tests passed":', result1, '(expected: true)');

// 測試 2：checkFileContent - 文件不存在（直接用不存在路径测试）
console.log('\n=== Test 2: checkFileContent nonexistent ===');
const result2 = checkFileContent('./nonexistent_dir/file.txt', 'anything');
console.log('Nonexistent file check:', result2, '(expected: false)');

// 測試 3：nornfireAssertFinalState - 带 blocker 的情况
console.log('\n=== Test 3: nornfireAssertFinalState ===');
const runtime = { exitCode: 0 };
const scenario = {
  finalState: [
    {
      id: 'demo-success',
      type: 'file-content',
      path: testFile,
      expected: 'Tests passed',
      blocker: true
    }
  ]
};
const assertionResult = nornfireAssertFinalState(scenario, runtime);
console.log('Verdict:', assertionResult.verdict, '(expected: block)');
console.log('Findings count:', assertionResult.findings.length, '(expected: 1)');

// 清理
fs.unlinkSync(testFile);

console.log('\n=== All basic tests completed ===');