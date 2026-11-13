import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { executeAnalysis } from '../lib/analysis-request.ts';

const source = readFileSync(new URL('../miniprogram/utils/calculation.js', import.meta.url), 'utf8');
const workerSource = readFileSync(new URL('../miniprogram/workers/calculation.js', import.meta.url), 'utf8');
const normalize = value => JSON.parse(JSON.stringify(value));
const empty = () => Array(34).fill(0);
const counts = tiles => { const hand = empty(); for (const tile of tiles) hand[tile]++; return hand; };
const context = () => ({ seatWind: 'east', roundWind: 'east', flowers: [], melds: [], visible: empty() });
const request = () => ({ action: 'position', hand: counts([1, 1, 2, 10, 11, 11, 12, 17]), context: context() });

function clock() {
  let id = 0;
  const pending = new Map();
  return {
    setTimeout(callback, ms) { pending.set(++id, { callback, ms }); return id; },
    clearTimeout(key) { pending.delete(key); },
    flush() {
      while (pending.size) {
        const [key, item] = [...pending].sort((a, b) => a[1].ms - b[1].ms)[0];
        pending.delete(key); item.callback();
      }
    },
    get size() { return pending.size; },
  };
}
function loadRunner(execute = executeAnalysis) {
  const timers = clock();
  const module = { exports: {} };
  vm.runInNewContext(source, {
    module,
    require(name) { assert.equal(name, './core.js'); return { executeAnalysis: execute }; },
    setTimeout: timers.setTimeout, clearTimeout: timers.clearTimeout,
  }, { filename: 'calculation.js' });
  return { start: module.exports.startCalculation, timers };
}
function fakeWorker() {
  return {
    handlers: {}, messages: [], terminated: 0,
    onMessage(fn) { this.handlers.message = fn; },
    onError(fn) { this.handlers.error = fn; },
    onProcessKilled(fn) { this.handlers.killed = fn; },
    postMessage(message) { this.messages.push(normalize(message)); },
    terminate() { this.terminated++; },
  };
}
function api(thread) {
  return { createWorker(path) { assert.equal(path, 'workers/calculation.js'); return thread; } };
}

test('native runner returns original core result when worker is unavailable or creation throws', () => {
  for (const wxApi of [null, {}, { createWorker() { throw new Error('unsupported'); } }]) {
    const { start, timers } = loadRunner();
    const replies = [], input = request();
    start(input, reply => replies.push(reply), { wxApi });
    assert.equal(replies.length, 0, 'fallback yields once before calculation');
    timers.flush();
    assert.deepEqual(normalize(replies), [{ result: executeAnalysis(input) }]);
    assert.equal(replies[0].result.options[0].discard, 17);
    assert.equal(replies[0].result.options[0].outs, 33);
  }
});

test('successful direct and wrapped native messages complete once and clear watchdog', () => {
  for (const wrapped of [false, true]) {
    const { start, timers } = loadRunner(() => { throw new Error('fallback should not run'); });
    const thread = fakeWorker(), replies = [];
    start(request(), value => replies.push(value), { wxApi: api(thread) });
    const response = { id: thread.messages[0].id, result: { mode: 'worker-result' } };
    thread.handlers.message(wrapped ? { message: response } : response);
    thread.handlers.message(response); thread.handlers.error();
    timers.flush();
    assert.deepEqual(normalize(replies), [{ result: { mode: 'worker-result' } }]);
    assert.equal(thread.terminated, 1);
    assert.equal(timers.size, 0);
  }
});

test('null and empty-array native results are valid completed replies', () => {
  for (const result of [null, []]) {
    const { start, timers } = loadRunner(), thread = fakeWorker(), replies = [];
    start(request(), value => replies.push(value), { wxApi: api(thread) });
    thread.handlers.message({ id: thread.messages[0].id, result }); timers.flush();
    assert.deepEqual(normalize(replies), [{ result }]);
  }
});

test('postMessage failure, runtime error, and process reclamation fall back once', () => {
  for (const trigger of ['send', 'error', 'killed']) {
    const { start, timers } = loadRunner(), thread = fakeWorker(), replies = [];
    if (trigger === 'send') thread.postMessage = () => { throw new Error('send failed'); };
    start(request(), value => replies.push(value), { wxApi: api(thread) });
    if (trigger !== 'send') { thread.handlers[trigger](); thread.handlers[trigger](); }
    timers.flush();
    assert.equal(replies.length, 1);
    assert.equal(replies[0].result.options[0].outs, 33);
    assert.equal(thread.terminated, 1);
  }
});

test('silent worker timeout ignores its eventual late result', () => {
  const { start, timers } = loadRunner(), thread = fakeWorker(), replies = [];
  start(request(), value => replies.push(value), { wxApi: api(thread), timeoutMs: 1 });
  timers.flush();
  thread.handlers.message({ id: thread.messages[0].id, result: { mode: 'stale' } });
  assert.equal(replies.length, 1);
  assert.equal(replies[0].result.options[0].outs, 33);
});

test('malformed and explicit error replies use local fallback, foreign IDs are ignored', () => {
  for (const kind of ['null', 'error', 'undefined', 'foreign']) {
    const { start, timers } = loadRunner(), thread = fakeWorker(), replies = [];
    start(request(), value => replies.push(value), { wxApi: api(thread) });
    const id = thread.messages[0].id;
    const response = kind === 'null' ? null : kind === 'error' ? { id, error: 'failed' }
      : kind === 'undefined' ? { id, result: undefined } : { id: id + 1, result: { mode: 'stale' } };
    thread.handlers.message(response);
    if (kind === 'foreign') assert.equal(thread.terminated, 0);
    timers.flush();
    assert.equal(replies.length, 1);
    assert.equal(replies[0].result.options[0].outs, 33);
  }
});

test('native runner works without optional error listeners and tolerates cleanup errors', () => {
  const { start, timers } = loadRunner(), thread = fakeWorker(), replies = [];
  delete thread.onError; delete thread.onProcessKilled;
  thread.terminate = () => { throw new Error('already reclaimed'); };
  start(request(), reply => replies.push(reply), { wxApi: api(thread) });
  thread.handlers.message({ id: thread.messages[0].id, result: null });
  timers.flush(); assert.deepEqual(normalize(replies), [{ result: null }]);
});

test('cancelling worker and queued fallback suppresses all replies and computation', () => {
  for (const thread of [null, fakeWorker()]) {
    let calls = 0;
    const { start, timers } = loadRunner(() => { calls++; return null; });
    const replies = [];
    const cancel = start(request(), reply => replies.push(reply), { wxApi: thread ? api(thread) : null });
    cancel(); cancel();
    if (thread) { thread.handlers.message({ id: thread.messages[0].id, result: null }); thread.handlers.error(); }
    timers.flush();
    assert.equal(calls, 0); assert.equal(replies.length, 0);
    if (thread) assert.equal(thread.terminated, 1);
  }
});

test('latest request cancels prior work before creating another Worker', () => {
  const { start, timers } = loadRunner(), first = fakeWorker(), second = fakeWorker(), replies = [];
  let count = 0;
  const wxApi = { createWorker() {
    if (count++ === 0) return first;
    assert.equal(first.terminated, 1, 'destroy the first worker before constructing second');
    return second;
  } };
  const oldCancel = start(request(), () => replies.push('old'), { wxApi });
  start(request(), reply => replies.push(reply), { wxApi });
  oldCancel(); // A late cleanup from the old Page/request cannot cancel the new one.
  first.handlers.message({ id: first.messages[0].id, result: null });
  second.handlers.message({ id: second.messages[0].id, result: [] }); timers.flush();
  assert.deepEqual(normalize(replies), [{ result: [] }]);
});

test('replacing an unavailable-worker request cancels its queued fallback', () => {
  let calls = 0;
  const { start, timers } = loadRunner(() => { calls++; return null; });
  const replies = [];
  start(request(), () => replies.push('old'), { wxApi: null });
  start(request(), () => replies.push('new'), { wxApi: null });
  timers.flush();
  assert.equal(calls, 1); assert.deepEqual(replies, ['new']);
});

test('local computation uses an immutable request snapshot', () => {
  const input = request(), original = normalize(input), replies = [];
  const { start, timers } = loadRunner();
  start(input, value => replies.push(value), { wxApi: null });
  input.hand.fill(0); input.context.visible[17] = 4;
  timers.flush();
  assert.deepEqual(normalize(replies[0].result), executeAnalysis(original));
});

test('all actions preserve local result including win priority and known discarded tile', () => {
  const original = request(), afterDiscard = [...original.hand]; afterDiscard[17]--;
  const inputs = [original,
    { ...request(), hand: counts([0, 1, 2, 9, 10, 11, 22, 22]) },
    { ...request(), action: 'draw', hand: afterDiscard, tile: 9, known: original.hand },
    { ...request(), action: 'improvements', hand: afterDiscard, known: original.hand },
    { ...request(), hand: empty() },
  ];
  for (const input of inputs) {
    const { start, timers } = loadRunner(), replies = [];
    start(input, value => replies.push(value), { wxApi: null }); timers.flush();
    assert.deepEqual(normalize(replies[0]), { result: executeAnalysis(input) });
  }
  assert.equal(executeAnalysis(inputs[1]).mode, 'win');
  assert.equal(executeAnalysis(inputs[1]).options, undefined);
});

test('unserializable inputs and local exceptions return an actionable error once', () => {
  const circular = request(); circular.circular = circular;
  for (const input of [circular, { ...request(), hand: null }]) {
    const { start, timers } = loadRunner(), replies = [];
    start(input, value => replies.push(value), { wxApi: null }); timers.flush();
    assert.equal(replies.length, 1);
    assert.match(replies[0].error, /重新录入/);
    assert.doesNotMatch(replies[0].error, /浏览器|Web Worker/);
  }
});

test('native worker entry executes direct/wrapped protocol and contains errors', () => {
  const replies = [];
  let handler;
  vm.runInNewContext(workerSource, {
    require(name) { assert.equal(name, './core.js'); return { executeAnalysis }; },
    worker: { onMessage(fn) { handler = fn; }, postMessage(value) { replies.push(normalize(value)); } },
  }, { filename: 'workers/calculation.js' });
  handler({ id: 10, request: request() });
  handler({ message: { id: 11, request: { ...request(), hand: counts([0, 1, 2, 9, 10, 11, 22, 22]) } } });
  handler({ id: 12, request: { action: 'unknown' } });
  handler({ id: 13, request: { ...request(), hand: null } });
  handler(null); handler({ noId: true });
  assert.equal(replies.length, 4);
  assert.deepEqual(replies[0], { id: 10, result: executeAnalysis(request()) });
  assert.equal(replies[1].result.mode, 'win');
  assert.equal(replies[1].result.options, undefined);
  assert.equal(replies[2].id, 12); assert.ok(replies[2].error);
  assert.equal(replies[3].id, 13); assert.ok(replies[3].error);
});
