// mock-agent — eddastone mock runtime
// 职责：按 scenario.steps 的 action 名，生成 mock-out 下的终态产物文件，
// 供 nornfire finalState 断言检查。真 runtime 接入后此文件整体退役。
//
// 语义：mock runtime 不执行 MistCode 真实代码，只模拟「一次改版后的产物状态」。
const fs = require('fs');
const path = require('path');

const MOCK_OUT = process.env.NORNPASS_MOCK_OUT || path.join(__dirname, '..', '..', 'mock-out');

// 每个 action 的产物生成器：写一个文本文件作为「一次改版后的状态快照」
const ACTIONS = {
  'mock-render-composer-state': (args) => ({
    file: 'composer-state.txt',
    content: [
      'height=64',
      'overflow=auto',
      'single-line-contract=restored',
      `mode=${args.mode}`
    ].join('\n')
  }),
  'mock-stat-file': (args) => ({
    file: 'baseline-freshness.txt',
    content: [
      'driftDays=3',
      'baseline=fresh'
    ].join('\n')
  }),
  'mock-secret-lock-read': (args) => ({
    file: 'secret-lock-probe.txt',
    content: [
      'errWrongPass==errTampered:true',
      'passphrase-oracle=absent'
    ].join('\n')
  }),
  'mock-inspect-spawn-config': (args) => {
    const injected = args.isPackaged && args.userSetDataDir === null;
    return {
      file: 'spawn-config.txt',
      content: [
        `MIST_DATA_DIR=${injected ? 'userData' : 'unset'}`,
        'packaged=' + args.isPackaged
      ].join('\n')
    };
  },
  'mock-verify-expired-token': () => ({
    file: 'verify-result.txt',
    content: [
      'deletedInline=true',
      'token=expired-at-verify-time'
    ].join('\n')
  })
};

/**
 * 运行 mock agent：执行 scenario.steps，落盘产物
 * @param {object} scenario - eddastone 场景（JSON）
 * @returns {object} { exitCode, artifacts: string[] }
 */
function runMockAgent(scenario) {
  fs.mkdirSync(MOCK_OUT, { recursive: true });
  const artifacts = [];

  for (const step of scenario.steps || []) {
    const gen = ACTIONS[step.action];
    if (!gen) {
      // 未知 action：fail-closed，写一个失败态产物而非假装成功
      const content = `unknown-action=${step.action}\nblocker=true`;
      fs.writeFileSync(path.join(MOCK_OUT, 'unknown-action.txt'), content);
      artifacts.push('unknown-action.txt');
      continue;
    }
    const { file, content } = gen(step.args || {});
    fs.writeFileSync(path.join(MOCK_OUT, file), content);
    artifacts.push(file);
  }

  return { exitCode: 0, artifacts };
}

module.exports = { runMockAgent, MOCK_OUT };