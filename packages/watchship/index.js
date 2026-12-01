// watchship 门禁编排 — T2.2
// 聚合多轮/多场景评测结果，产出唯一 verdict：
// - pass^k 抗抖：k 次采样全部通过才算通过（默认 k=1）
// - blocker 一票否决：任一 block 级 finding → 整体 block，不被百分比稀释
// - 分数滑落检测：与历史基线比对，低于阈值记 finding
//
// 配合 flaky-strategy（T2.3）实现准失败档位与显式重试。

/**
 * watchship 门禁编排主入口
 * @param {object} input
 * @param {Array} input.rounds - 评测轮次数组，每轮为 { findings: Finding[], verdict: 'pass'|'block' }
 * @param {number} input.passK - pass^k 阈值，默认 1；k 必须全部采样通过
 * @param {number} input.flakyK - 准失败档位：≥ flakyK 轮失败记为 flaky（warn），非 block
 * @param {number} input.retryK - 显式重试次数（flaky 场景）
 * @param {object} input.baseline - 历史基线 { passRate: number }，用于滑落检测
 * @returns {object} { verdict, findings, stats }
 */
function orchestrate({ rounds, passK = 1, flakyK = 0, retryK = 0, baseline = null }) {
  const findings = [];
  const stats = { total: rounds.length, passed: 0, failed: 0 };

  // 1. 统计 + 收集所有 block 级 finding（一票否决）
  for (let i = 0; i < rounds.length; i++) {
    const round = rounds[i];
    const roundFindings = round.findings || [];

    // 本轮的 blocker finding（severity === 'block'）
    const blockers = roundFindings.filter(f => f.severity === 'block');

    if (blockers.length > 0) {
      stats.failed++;
      // 一票否决：blocker finding 直接进总 findings，最纯净的权威信号
      for (const b of blockers) {
        findings.push({ ...b, id: `round-${i + 1}.${b.id}` });
      }
    } else {
      stats.passed++;
      // 收集 info/warn finding 备查
      for (const f of roundFindings) {
        if (f.severity !== 'block') {
          findings.push({ ...f, id: `round-${i + 1}.${f.id}` });
        }
      }
    }
  }

  // 2. pass^k 判定（抗抖）
  // k 次采样必须全部通过。失败 R 轮时：
  //   R = 0                       → pass
  //   R >= flakyK (flakyK > R)   → flaky（准失败档位，warn 级）
  //   R >= passK 的容忍域        → block
  const failed = stats.failed;
  const total = stats.total;
  let verdict = 'pass';

  if (failed > 0) {
    if (flakyK > 0 && failed >= flakyK && failed < Math.min(total, passK)) {
      // 准失败档位：多轮出现失败但未达 block 阈值 → warn 级
      verdict = 'warn';
      findings.push({
        id: 'watchship.flaky-tier',
        layer: 'behavior',
        severity: 'warn',
        component: 'watchship',
        target: 'aggregate',
        evidence: `Flaky detected: ${failed}/${total} rounds failed, threshold flakyK=${flakyK}, passK=${passK}`,
        remediation: 'Re-run scenario or investigate intermittent failure; do NOT silently ignore'
      });
    } else if (failed >= passK) {
      // block：失败数达/超 pass^k 容忍
      verdict = 'block';
    } else {
      // 少量失败未达 flakyK 阈值：保守处理为 warn，由重试策略裁决
      verdict = 'warn';
      findings.push({
        id: 'watchship.unstable',
        layer: 'behavior',
        severity: 'warn',
        component: 'watchship',
        target: 'aggregate',
        evidence: `Unstable: ${failed}/${total} rounds failed but below flaky threshold`,
        remediation: 'Retry or promote to block with flakyK tuning'
      });
    }
  } else if (flakyK === 0 && passK > 1) {
    // pass^k 未显式配置 flakyK：k 全过则 pass，否则 warn 提示未达 k
    if (stats.failed > 0) verdict = 'warn';
  }

  // 3. 分数滑落检测（与 baseline 比对）
  if (baseline && typeof baseline.passRate === 'number') {
    const currentRate = total > 0 ? stats.passed / total : 0;
    const slide = baseline.passRate - currentRate;
    if (slide > 0.05) { // 5% 绝对滑落阈值
      verdict = verdict === 'pass' ? 'warn' : verdict; // 滑落不覆盖既有 block
      findings.push({
        id: 'watchship.score-slide',
        layer: 'behavior',
        severity: 'warn',
        component: 'watchship',
        target: 'aggregate',
        evidence: `Score slide detected: baseline passRate ${(baseline.passRate * 100).toFixed(1)}% → current ${(currentRate * 100).toFixed(1)}% (Δ${(slide * 100).toFixed(1)}%)`,
        remediation: 'Compare with last release candidate; if regression confirmed, investigate before shipping'
      });
    }
  }

  return {
    verdict,
    findings,
    stats,
    report: {
      schemaVersion: '0.1.0',
      findings,
      verdict,
      stats,
      meta: {
        tool: 'watchship',
        startedAt: new Date().toISOString(),
        durationMs: 0,
        runnerVersion: '0.1.0'
      }
    }
  };
}

// T2.3 flaky 策略
/**
 * 显式重试执行器：对失败场景显式重试，直到通过或达到上限
 * 语义：重试直到「连续通过数达 passK」算过；预算耗尽仍未过 → 交给 orchestrate 聚合全部尝试。
 * 注意：重试前的失败轮不计入聚合采样（那是 orchestrate 的 pass^k 语义，不是本函数的）。
 * @param {Function} evalFn - 单轮评测函数，返回 { verdict, findings }
 * @param {number} retryK - 最多重试次数
 * @param {number} passK - pass^k 要求（必须连续通过 k 次算过）
 * @returns {Promise<object>} 综合判定
 */
async function flakyRunner(evalFn, { retryK = 0, passK = 1, flakyK = 0, baseline = null } = {}) {
  const attempts = [];        // 所有尝试记录
  let consecutivePass = 0;    // 连续通过计数
  let finalResult = null;     // 最后一轮结果

  const maxAttempts = Math.max(passK, retryK + 1);

  for (let i = 0; i < maxAttempts; i++) {
    const result = await evalFn(i);
    attempts.push(result);
    finalResult = result;

    const isBlock = (result.findings || []).some(f => f.severity === 'block');
    if (isBlock) {
      consecutivePass = 0;
    } else {
      consecutivePass++;
      if (consecutivePass >= passK) break; // 显式重试通过
    }
  }

  // 预算耗尽仍未通过 passK → 交给 orchestrate 聚合全部尝试
  if (consecutivePass < passK) {
    return orchestrate({ rounds: attempts, passK, flakyK, baseline, retryK });
  }

  // 显式重试通过 → 直接返回通过轮的判定，附重试记录
  return {
    verdict: finalResult.verdict,
    findings: [
      ...finalResult.findings,
      {
        id: 'watchship.retry-passed',
        layer: 'behavior',
        severity: 'info',
        component: 'watchship',
        target: 'aggregate',
        evidence: `Passed after ${attempts.length} attempts (explicit retry, retryK=${retryK}, passK=${passK})`,
        remediation: 'No action needed; retains evidence of the flaky incident for airmark report'
      }
    ],
    stats: { total: attempts.length, passed: 1, failed: attempts.length - 1 },
    report: {
      schemaVersion: '0.1.0',
      findings: finalResult.findings,
      verdict: finalResult.verdict,
      meta: {
        tool: 'watchship-flaky',
        startedAt: new Date().toISOString(),
        durationMs: 0,
        runnerVersion: '0.1.0',
        retryAttempts: attempts.length
      }
    }
  };
}

module.exports = {
  orchestrate,
  flakyRunner
};