const { executeAnalysis } = require('./core.js');

// This is the native WeChat worker global, not browser self/onmessage. All
// required code is built inside workers/, as required by the native runtime.
worker.onMessage(function (event) {
  const message = event && Object.prototype.hasOwnProperty.call(event, 'id') ? event : event && event.message;
  if (!message || !Number.isInteger(message.id)) return;
  let reply;
  try {
    const request = message.request;
    if (!request || !['position', 'draw', 'improvements'].includes(request.action)) throw new Error('Invalid request');
    reply = { id: message.id, result: executeAnalysis(request) };
  } catch (_) {
    reply = { id: message.id, error: '牌效计算未完成，请重试。' };
  }
  worker.postMessage(reply);
});
