import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

export const root = fileURLToPath(new URL('../', import.meta.url));
export const output = path.join(root, 'dist-miniprogram');
export const plain = value => JSON.parse(JSON.stringify(value));
export const event = id => ({ currentTarget: { dataset: { id } } });

// Native CommonJS loader. No Node globals or browser APIs are exposed to app JS.
export function miniRuntime({ overrides = {}, globals = {} } = {}) {
  const cache = new Map();
  const sandbox = vm.createContext({ setTimeout, clearTimeout, console, ...globals });
  function load(relative) {
    const filename = path.resolve(output, relative.endsWith('.js') ? relative : relative + '.js');
    if (Object.hasOwn(overrides, filename)) return overrides[filename];
    if (cache.has(filename)) return cache.get(filename).exports;
    const module = { exports: {} }; cache.set(filename, module);
    const wrapper = new vm.Script('(function(require,module,exports){' + fs.readFileSync(filename, 'utf8') + '\n})', { filename }).runInContext(sandbox, { timeout: 10000 });
    wrapper(specifier => {
      if (!specifier.startsWith('.')) throw new Error('Unexpected external dependency: ' + specifier);
      return load(path.relative(output, path.resolve(path.dirname(filename), specifier)));
    }, module, module.exports);
    return module.exports;
  }
  return { load, sandbox };
}

export function mountPage({ deferred = false } = {}) {
  let definition;
  const jobs = [], timers = new Map(); let sequence = 0;
  let modal;
  const globals = {
    Page: value => { definition = value; },
    wx: { showModal: options => { modal = options; } },
    setTimeout: callback => { timers.set(++sequence, callback); return sequence; },
    clearTimeout: id => timers.delete(id),
  };
  const overrides = {};
  const runtime = miniRuntime({ overrides, globals });
  const core = runtime.load('utils/core');
  overrides[path.join(output, 'utils/calculation.js')] = { startCalculation(request, callback) {
    const job = { request, callback, cancelled: false }; jobs.push(job);
    if (!deferred) callback({ result: core.executeAnalysis(request) });
    return () => { job.cancelled = true; };
  } };
  runtime.load('pages/index/index');
  const page = { ...definition, data: plain(definition.data), setData(update) { Object.assign(this.data, plain(update)); } };
  page.onLoad();
  return { page, core, jobs, get modal() { return modal; }, flush() {
    const callbacks = [...timers.values()]; timers.clear(); callbacks.forEach(fn => fn());
  }, reply(job, force) { if (force || !job.cancelled) job.callback({ result: core.executeAnalysis(job.request) }); } };
}
