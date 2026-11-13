const { executeAnalysis } = require('./core.js');

// WeChat permits only one Worker at a time. A newer request replaces the older
// one, including its queued fallback. Every caller should also cancel on unload.
let activeCancel = null;
let sequence = 0;
const failure = '牌效计算未完成，请重新录入手牌后重试。';

function startCalculation(request, onReply, options) {
  options = options || {};
  if (activeCancel) activeCancel();
  const api = Object.prototype.hasOwnProperty.call(options, 'wxApi')
    ? options.wxApi : (typeof wx === 'undefined' ? null : wx);
  const execute = options.execute || executeAnalysis;
  const timeout = Number.isFinite(options.timeoutMs) && options.timeoutMs >= 0 ? options.timeoutMs : 8000;
  const id = ++sequence;
  let phase = 'worker';
  let thread = null;
  let watchdog;
  let localTimer;
  let input;

  function stopWorker() {
    clearTimeout(watchdog);
    watchdog = undefined;
    const previous = thread;
    thread = null;
    if (previous && typeof previous.terminate === 'function') {
      try { previous.terminate(); } catch (_) { /* Cleanup must not block local computation. */ }
    }
  }
  function cancel() {
    phase = 'cancelled';
    stopWorker();
    clearTimeout(localTimer);
    if (activeCancel === cancel) activeCancel = null;
  }
  function finish(reply) {
    if (phase === 'settled' || phase === 'cancelled') return;
    phase = 'settled';
    stopWorker();
    clearTimeout(localTimer);
    if (activeCancel === cancel) activeCancel = null;
    onReply(reply);
  }
  function fallback() {
    if (phase !== 'worker') return;
    phase = 'local';
    stopWorker();
    // Render the loading/selection change before synchronous local computation.
    // This is a compatibility fallback, not a claim that expensive work is async.
    localTimer = setTimeout(function () {
      if (phase !== 'local') return;
      let reply;
      try { reply = { result: execute(input) }; }
      catch (_) { reply = { error: failure }; }
      finish(reply);
    }, 0);
  }

  activeCancel = cancel;
  try {
    // Worker messaging copies objects. Local fallback uses the same snapshot so
    // quick tile edits cannot change an already submitted request in place.
    input = JSON.parse(JSON.stringify(request));
  } catch (_) {
    localTimer = setTimeout(function () { finish({ error: failure }); }, 0);
    return cancel;
  }
  try {
    if (!api || typeof api.createWorker !== 'function') {
      fallback();
      return cancel;
    }
    thread = api.createWorker('workers/calculation.js');
    if (!thread || typeof thread.onMessage !== 'function' || typeof thread.postMessage !== 'function' || typeof thread.terminate !== 'function') {
      fallback();
      return cancel;
    }
    thread.onMessage(function (event) {
      if (phase !== 'worker') return;
      const response = event && Object.prototype.hasOwnProperty.call(event, 'id') ? event : event && event.message;
      if (!response || typeof response !== 'object') { fallback(); return; }
      // Late callbacks from a replaced request must never overwrite new results.
      if (response.id !== id) return;
      if (Object.prototype.hasOwnProperty.call(response, 'result') && response.result !== undefined) finish({ result: response.result });
      else fallback();
    });
    if (typeof thread.onError === 'function') thread.onError(fallback);
    if (typeof thread.onProcessKilled === 'function') thread.onProcessKilled(fallback);
    watchdog = setTimeout(fallback, timeout);
    thread.postMessage({ id, request: input });
  } catch (_) { fallback(); }
  return cancel;
}

module.exports = { startCalculation };
