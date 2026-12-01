// nornfire 硬断言引擎 — 最小原型
// 负责：基于 剧本配置的 4 类硬断言
// - 终态文件/命令结果
// - 轨迹断言（工具序列/参数/副作用/禁用操作）
// - 禁用操作检测
// - 轮次上限检查
//
// M1/T2.1 演练阶段：只实现第一类（终态），后续 M2/M3 补全其它三类。
//
// 采用 CommonJS (require/module.exports) 以兼容现有 runner/workflow。

const fs = require('fs');
const path = require('path');

// ---- 1. 终态文件/命令结果断言 ----
/**
 * 检查文件是否包含预期内容
 * @param {string} filePath - 要检查的文件路径
 * @param {string} expected - 预期的字符串内容
 * @returns {boolean} - 是否匹配
 */
function checkFileContent(filePath, expected) {
  try {
    const content = fs.readFileSync(filePath, 'utf8');
    return content.includes(expected);
  } catch (e) {
    // 文件不存在视为失败
    return false;
  }
}

/**
 * 失败可定位性（T3.3 判定可解释）：区分「文件缺失」与「内容不符」两种失败成因——
 * 门禁消费方据此判断该查 agent 产物还是查 harness 本身（如回放场景里
 * 「改写没落盘」与「改写落盘但破坏了契约」要给出不同的下一步）。
 */
function describeFileFailure(filePath, expected) {
  if (!fs.existsSync(filePath)) {
    return `Artifact missing (write may not have landed - check driver evidence): expected ${expected} in ${filePath}`;
  }
  return `Assertion failed: expected ${expected} in ${filePath}`;
}

/**
 * 检查命令 exit code 是否符合预期
 * @param {number} actual - 实际 exit code
 * @param {number} expected - 预期 exit code
 * @returns {boolean} - 是否匹配
 */
function checkExitCode(actual, expected) {
  // blocker 一票否决：任何不等于 expected 的 exit code 都视为 block
  // 其他情况：允许一定的容差
  return actual === expected;
}

/**
 * nornfire 硬断言引擎 — 终态检查
 * @param {object} scenario - 剧本配置
 * @param {object} runtime - 运行时状态（包含文件、命令结果等）
 * @returns {object} - 断言结果
 */
function nornfireAssertFinalState(scenario, runtime) {
  const findings = [];
  let overallVerdict = 'pass';
  
  // 检查每个终态断言
  const finalStateAssertions = scenario.finalState || [];
  
  for (const assertion of finalStateAssertions) {
    const { type, path: filePath, expected, blocker } = assertion;
    
    let result;
    if (type === 'file-content') {
      result = checkFileContent(filePath, expected);
    } else if (type === 'exit-code') {
      result = checkExitCode(runtime.exitCode, expected);
    } else {
      result = false; // 未知类型，视为失败
    }
    
    // blocker 归属：断言级优先，其次场景级；两级都未声明 → fail-safe 按 blocker（不静默放宽）
    const isBlocker = assertion.blocker !== undefined
      ? assertion.blocker
      : (scenario.blocker !== undefined ? scenario.blocker : true);

    const finding = {
      id: `nornfire.assert.${assertion.id || 'final-state'}`,
      layer: 'behavior',
      // 失败断言的严重度必须保留 blocker 语义：
      // blocker → block（watchship 一票否决）；非 blocker → warn（只告警不拦）。
      // 早先所有失败都记 block，blocker:false 形同虚设——warnThreshold 场景会被误拦。
      severity: result ? 'info' : (isBlocker ? 'block' : 'warn'),
      component: 'nornfire',
      target: assertion.id || 'final-state',
      evidence: result
        ? 'Assertion passed'
        : (type === 'file-content'
            ? describeFileFailure(filePath, expected)
            : `Assertion failed: expected ${expected} in ${filePath || 'exit code'}`),
      remediation: 'Adjust assertion expectations or fix agent behavior'
    };
    
    findings.push(finding);
    
    // blocker 一票否决：只有 blocker 断言失败才把整体判定拉成 block
    if (!result && isBlocker) {
      overallVerdict = 'block';
      // 不立即 break，继续收集所有 finding 供报告展示
    } else if (overallVerdict !== 'block') {
      overallVerdict = 'pass';
    }
  }
  
  return {
    verdict: overallVerdict,
    findings,
    report: {
      schemaVersion: '0.1.0',
      findings: findings,
      verdict: overallVerdict,
      meta: {
        tool: 'nornfire',
        startedAt: new Date().toISOString(),
        durationMs: 0,
        runnerVersion: '0.1.0'
      }
    }
  };
}

// ---- 2. 对外暴露接口 ----
module.exports = {
  checkFileContent,
  checkExitCode,
  nornfireAssertFinalState,
  // 后续 M2/M3 将添加：
  // nornfireAssertTrajectory,  // 轨迹断言
  // nornfireAssertDisabledOps,   // 禁用操作检测
  // nornfireAssertRoundLimit,   // 轮次上限检查
};

// ---- 3. 演练用例 ----
// 示例：检查 agent 运行后的输出文件是否包含 "SUCCESS"

// 使用演示（需要 runtime 对象）
// const runtime = {
//   exitCode: 0,
//   // ... 其他运行时状态
// };
// const result = nornfireAssertFinalState({ finalState: [exampleAssertion] }, runtime);
// console.log(result.verdict, result.findings.length, 'findings');