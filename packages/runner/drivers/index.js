// Driver 注册表 — agent 无关执行器的唯一入口
// 契约见 drivers/CONTRACT.md。新 driver 在本文件登记，禁止在 runner 其它位置 import 具体 driver。
// 模块制：runner 包为 ESM（package.json type:module），兄弟判定包（nornfire/watchship/mock-agent）
// 为 CommonJS —— ESM→CJS 命名导入互操作，路径写全（ESM 不做目录解析，必须带 /index.js）。

import path from 'path';
import { fileURLToPath } from 'url';
import { runMockAgent } from '../../mock-agent/index.js';
import { createCliDriver } from './cli/index.js';

const registry = new Map();

// import.meta.dirname 需 Node >= 20.11；engines 声明 >=18，故用 fileURLToPath(dirname(url)) 全版本兼容
// 注意：fileURLToPath(import.meta.url) 是文件路径，需先 dirname 取目录再上三级，少一级会偏到 packages/
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..'); // drivers/ → runner/ → packages/ → 根

/**
 * 登记一个 driver
 * @param {object} driver 符合 CONTRACT.md §3 的对象
 */
export function registerDriver(driver) {
  if (!driver || typeof driver.name !== 'string' || typeof driver.run !== 'function') {
    throw new Error('Invalid driver: needs name + run()');
  }
  registry.set(driver.name, driver);
}

/**
 * 取 driver；未登记时抛错（fail-closed，不静默回落 mock）
 */
export function getDriver(name) {
  const d = registry.get(name);
  if (!d) {
    throw new Error(`Driver "${name}" not registered. Available: [${[...registry.keys()].join(', ')}]`);
  }
  return d;
}

export function listDrivers() {
  return [...registry.entries()].map(([name, d]) => ({
    name, kind: d.kind, hasHealth: typeof d.health === 'function'
  }));
}

// ---- 登记内置 driver ----

// mock：终态产物 stub（packages/mock-agent），mock 层链路验证用
// 自有约定：断言语路径 /mock-out/X 解析为 ROOT/mock-out/X（resolveAssertions 钩子，runner 不感知此约定）
registerDriver({
  name: 'mock',
  kind: 'local',
  async run(task, scenario) {
    const { exitCode, artifacts } = runMockAgent(scenario);
    return {
      exitCode,
      toolCalls: [],
      finalState: {
        files: artifacts.map(f => ({ path: path.join(ROOT, 'mock-out', f), exists: true })),
        exitCode
      },
      missing: ['toolCalls', 'spans'],
      errors: []
    };
  },
  resolveAssertions(scenario) {
    return (scenario.finalState || []).map(a => ({
      ...a,
      path: a.path.startsWith('/mock-out/')
        ? path.join(ROOT, 'mock-out', a.path.replace('/mock-out/', ''))
        : a.path
    }));
  }
});

// cli：通用子进程 driver（drivers/cli/index.js），惰性登记——
// 需要 --cmd 参数，且不应在注册表加载时 spawn 任何进程。

/**
 * 登记（或覆盖登记）cli driver，返回实例
 * @param {string} cmd - agent 可执行文件，如 "node my-agent.js"
 */
export function ensureCliDriver(cmd) {
  if (!cmd || typeof cmd !== 'string') {
    throw new Error('cli driver requires --cmd="<executable> [args]"');
  }
  const driver = createCliDriver({ cmd });
  registerDriver(driver);
  return driver;
}

// mistcode：狗粮专用 driver（drivers/mistcode/index.js），惰性登记——
// 需要 MistCode 仓库根与离线脚本，不应在注册表加载时解析这些路径。
import { createMistcodeDriver } from './mistcode/index.js';

/**
 * 登记（或覆盖登记）mistcode driver，返回实例
 * @param {object} opts - { mistRoot, script, token }
 */
export function ensureMistcodeDriver(opts) {
  const driver = createMistcodeDriver(opts);
  registerDriver(driver);
  return driver;
}