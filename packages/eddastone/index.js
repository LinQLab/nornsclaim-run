// eddastone — 场景 schema 校验器（Task 5，D-008 生态扩展）
// 定位：场景作者的门禁前置——写完 scenario.json 先过校验，错误左移到运行前。
// eddastone 即场景 schema 名（`eddastone-scenario/0.1`），校验器住 schema 的家。
//
// 规则来源（不发明新契约，全部左移自现有 fail-closed 语义）：
// - INTERFACE.md §4：字段表 + priority/runtime 词表
// - packages/runner/cli.js：runtime 词表 fail-closed、mistcode 必须带 offlineScript、
//   maxRounds < 1 无效
// - packages/nornfire：断言类型词表（file-content | exit-code），未知类型视为失败——
//   校验器提前拦，省一轮白跑
//
// 分级：errors（拦，exit 1）/ warnings（提示不拦，如 cli-subprocess 未声明 workspace）。
'use strict';
const fs = require('fs');
const path = require('path');

const PRIORITY_VOCAB = ['smoke', 'full'];
const RUNTIME_VOCAB = ['mistcode-runtime', 'cli-subprocess'];
const ASSERTION_TYPE_VOCAB = ['file-content', 'exit-code'];

function isNonEmptyString(v) {
  return typeof v === 'string' && v.trim() !== '';
}

// ---- 单场景校验：validateScenario(scenario) → { ok, errors, warnings } ----
function validateScenario(scenario) {
  const errors = [];
  const warnings = [];

  if (!scenario || typeof scenario !== 'object' || Array.isArray(scenario)) {
    return { ok: false, errors: [{ path: 'scenario', message: 'scenario must be a JSON object' }], warnings };
  }

  // id / domain：必填非空字符串
  if (!isNonEmptyString(scenario.id)) {
    errors.push({ path: 'id', message: 'required, non-empty string' });
  }
  if (!isNonEmptyString(scenario.domain)) {
    errors.push({ path: 'domain', message: 'required, non-empty string' });
  }

  // priority：词表 smoke | full
  if (!isNonEmptyString(scenario.priority)) {
    errors.push({ path: 'priority', message: 'required (smoke | full)' });
  } else if (!PRIORITY_VOCAB.includes(scenario.priority)) {
    errors.push({ path: 'priority', message: `unknown value "${scenario.priority}" — must be one of: ${PRIORITY_VOCAB.join(' | ')}` });
  }

  // runtime：可选；填了必须在词表内（与 runner fail-closed 一致）
  if (scenario.runtime !== undefined && scenario.runtime !== null) {
    if (!RUNTIME_VOCAB.includes(scenario.runtime)) {
      errors.push({ path: 'runtime', message: `unknown runtime "${scenario.runtime}" — registered values: ${RUNTIME_VOCAB.join(' | ')}` });
    } else if (scenario.runtime === 'mistcode-runtime') {
      // 左移自 cli.js：mistcode run 无 offlineScript 是空转，不是「跑过了」。
      // offlineScript 两种合法形态：非空字符串（文件路径）或非空对象（内嵌剧本，dogfood 场景自包含）
      const script = scenario.mistcode && scenario.mistcode.offlineScript;
      const validScript = isNonEmptyString(script)
        || (script && typeof script === 'object' && !Array.isArray(script) && Object.keys(script).length > 0);
      if (!validScript) {
        errors.push({ path: 'mistcode.offlineScript', message: 'required when runtime=mistcode-runtime (non-empty string path or embedded script object)' });
      }
    } else if (scenario.runtime === 'cli-subprocess' && !isNonEmptyString(scenario.workspace)) {
      // cli driver 缺省 workspace = 调用目录——门禁语义下容易把调用目录当工作区写垃圾
      warnings.push({ path: 'workspace', message: 'cli-subprocess scenario without workspace: the invocation directory becomes the agent workspace (recommended: declare a relative workspace)' });
    }
  }

  // instruction 回退链（cli.js 语义）：instruction / description / steps 至少一项
  const hasSteps = Array.isArray(scenario.steps) && scenario.steps.length > 0;
  if (!isNonEmptyString(scenario.instruction) && !isNonEmptyString(scenario.description) && !hasSteps) {
    errors.push({ path: 'instruction', message: 'scenario needs at least one of: instruction / description / steps[]' });
  }

  // finalState：可选数组；断言类型词表 + file-content 的 path/expected 必填
  if (scenario.finalState !== undefined && scenario.finalState !== null) {
    if (!Array.isArray(scenario.finalState)) {
      errors.push({ path: 'finalState', message: 'must be an array' });
    } else {
      scenario.finalState.forEach((a, i) => {
        const at = `finalState[${i}]`;
        if (!a || typeof a !== 'object') {
          errors.push({ path: at, message: 'assertion must be an object' });
          return;
        }
        if (!ASSERTION_TYPE_VOCAB.includes(a.type)) {
          errors.push({ path: `${at}.type`, message: `unknown assertion type "${a.type}" — nornfire would fail it anyway; registered: ${ASSERTION_TYPE_VOCAB.join(' | ')}` });
        }
        if (a.type === 'file-content' && !isNonEmptyString(a.path)) {
          errors.push({ path: `${at}.path`, message: 'required for file-content assertions' });
        }
        if (a.expected === undefined || a.expected === null || a.expected === '') {
          errors.push({ path: `${at}.expected`, message: 'required' });
        }
        if (a.blocker !== undefined && typeof a.blocker !== 'boolean') {
          errors.push({ path: `${at}.blocker`, message: 'must be a boolean when present' });
        }
      });
    }
  }

  // maxRounds：可选；数字且 ≥ 1（左移自 cli.js 的 round-limit finding）
  if (scenario.maxRounds !== undefined && scenario.maxRounds !== null) {
    if (typeof scenario.maxRounds !== 'number' || !Number.isFinite(scenario.maxRounds)) {
      errors.push({ path: 'maxRounds', message: 'must be a number' });
    } else if (scenario.maxRounds < 1) {
      errors.push({ path: 'maxRounds', message: 'must be >= 1' });
    }
  }

  // 其余登记字段仅类型提示：workspace / disabledOps / persona / subdomain / source
  if (scenario.workspace !== undefined && !isNonEmptyString(scenario.workspace)) {
    errors.push({ path: 'workspace', message: 'must be a non-empty string when present' });
  }
  if (scenario.disabledOps !== undefined && !Array.isArray(scenario.disabledOps)) {
    errors.push({ path: 'disabledOps', message: 'must be an array when present' });
  }

  return { ok: errors.length === 0, errors, warnings };
}

// ---- manifest 校验：validateManifest(manifest, baseDir, opts) ----
// 校验 counts 一致性（声明计数 vs scenarios 实际）、path 可读、id/priority 与文件一致。
// opts.readScenario(pathStr)：注入读取器（manifest 的 path 可相对仓库根）——默认 baseDir 拼接。
function validateManifest(manifest, baseDir, opts = {}) {
  const errors = [];
  const warnings = [];
  const readScenario = opts.readScenario || ((p) => {
    const file = path.resolve(baseDir, p);
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  });

  if (!manifest || typeof manifest !== 'object' || Array.isArray(manifest)) {
    return { ok: false, errors: [{ path: 'manifest', message: 'manifest must be a YAML/JSON object' }], warnings };
  }

  const scenarios = Array.isArray(manifest.scenarios) ? manifest.scenarios : null;
  if (!scenarios) {
    errors.push({ path: 'scenarios', message: 'required array' });
    return { ok: false, errors, warnings };
  }

  // 每条：path 可读 + 文件内 id/priority 与条目一致
  const actualCounts = { smoke: 0, full: 0, other: 0 };
  scenarios.forEach((entry, i) => {
    const at = `scenarios[${i}]`;
    if (!entry || typeof entry !== 'object') {
      errors.push({ path: at, message: 'must be an object' });
      actualCounts.other++;
      return;
    }
    if (!isNonEmptyString(entry.path)) {
      errors.push({ path: `${at}.path`, message: 'required' });
      actualCounts.other++;
      return;
    }
    let scn = null;
    try {
      scn = readScenario(entry.path);
    } catch (e) {
      errors.push({ path: `${at}.path`, message: `cannot read scenario file "${entry.path}": ${e.message}` });
      actualCounts.other++;
      return;
    }
    if (scn && typeof scn === 'object') {
      if (isNonEmptyString(entry.id) && scn.id !== entry.id) {
        errors.push({ path: `${at}.id`, message: `manifest says "${entry.id}" but file has "${scn.id}"` });
      }
      if (isNonEmptyString(entry.priority) && isNonEmptyString(scn.priority) && entry.priority !== scn.priority) {
        errors.push({ path: `${at}.priority`, message: `manifest says "${entry.priority}" but file has "${scn.priority}"` });
      }
      const pr = isNonEmptyString(scn.priority) ? scn.priority : (isNonEmptyString(entry.priority) ? entry.priority : 'other');
      if (pr === 'smoke' || pr === 'full') actualCounts[pr]++; else actualCounts.other++;
    } else {
      actualCounts.other++;
    }
  });

  // counts 一致性（声明 vs 实际）
  if (manifest.counts && typeof manifest.counts === 'object') {
    for (const key of ['smoke', 'full', 'total']) {
      if (typeof manifest.counts[key] === 'number') {
        const actual = key === 'total'
          ? actualCounts.smoke + actualCounts.full + actualCounts.other
          : actualCounts[key];
        if (manifest.counts[key] !== actual) {
          errors.push({ path: `counts.${key}`, message: `manifest declares ${manifest.counts[key]}, actual ${actual}` });
        }
      }
    }
  } else {
    warnings.push({ path: 'counts', message: 'missing — declared counts are the drift guard, recommend adding' });
  }

  return { ok: errors.length === 0, errors, warnings };
}

module.exports = {
  validateScenario,
  validateManifest,
  PRIORITY_VOCAB,
  RUNTIME_VOCAB,
  ASSERTION_TYPE_VOCAB,
};
