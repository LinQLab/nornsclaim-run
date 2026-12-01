// 測試 nornfire 斷言失敗 + blocker 邏輯
const { checkFileContent, nornfireAssertFinalState } = require('./packages/nornfire');

// 測試：斷言失敗 + blocker: true → verdict 應該變 block
console.log('=== Test: assertion fails + blocker:true → verdict=block ===');

// 建立一個不包含預期內容的文件
const testFile = './test_wrong.txt';
require('fs').writeFileSync(testFile, 'Build failed. Something went wrong.');

// 斷言期待 'Tests passed'，但文件實則是 'Build failed'
const runtime = { exitCode: 0 };
const scenario = {
  finalState: [
    {
      id: 'demo-failure',
      type: 'file-content',
      path: testFile,
      expected: 'Tests passed',  // 預期錯誤的內容
      blocker: true  // 這是 blocker
    }
  ]
};

const assertionResult = nornfireAssertFinalState(scenario, runtime);
console.log('Verdict:', assertionResult.verdict, '(expected: block)');
console.log('Findings count:', assertionResult.findings.length, '(expected: 1)');
console.log('Finding severity:', assertionResult.findings[0]?.severity, '(expected: block)');
console.log('Finding evidence:', assertionResult.findings[0]?.evidence);

// 清理
require('fs').unlinkSync(testFile);

console.log('\n=== Test completed ===');