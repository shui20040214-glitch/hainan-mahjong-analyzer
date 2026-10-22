import { executeAnalysis, type AnalysisRequest, type CalculationReply } from "./analysis-request.ts";

type CalculationWorker = Pick<Worker, "onmessage" | "onerror" | "onmessageerror" | "postMessage" | "terminate">;

// Workers are an optimization, never a prerequisite for seeing an analysis.
// A single phase owns the result, including after timeout/late worker events.
export function startCalculation(
  request: AnalysisRequest,
  createWorker: () => CalculationWorker | null,
  onReply: (reply: CalculationReply) => void,
  timeoutMs = 2500,
) {
  let phase: "worker" | "local" | "settled" | "cancelled" = "worker";
  let worker: CalculationWorker | null = null;
  let watchdog: ReturnType<typeof setTimeout> | undefined;
  let localTimer: ReturnType<typeof setTimeout> | undefined;

  function stopWorker() {
    clearTimeout(watchdog); watchdog = undefined;
    if (worker) {
      worker.onmessage = null; worker.onerror = null; worker.onmessageerror = null;
      try { worker.terminate(); } catch { /* Cleanup must not block fallback. */ }
      worker = null;
    }
  }
  function finish(reply: CalculationReply) {
    if (phase === "settled" || phase === "cancelled") return;
    phase = "settled"; stopWorker(); clearTimeout(localTimer);
    onReply(reply);
  }
  function fallback() {
    if (phase !== "worker") return;
    phase = "local"; stopWorker();
    // Yield once so the selection/loading state can render before computation.
    localTimer = setTimeout(() => {
      if (phase !== "local") return;
      try { finish({ result: executeAnalysis(request) }); }
      catch { finish({ error: "牌效计算未完成，请重新录入手牌后重试。" }); }
    }, 0);
  }
  try {
    worker = createWorker();
    if (!worker) fallback();
    else {
      worker.onmessage = event => {
        if (phase !== "worker") return;
        const response = event.data;
        if (response && typeof response === "object" && "result" in response && response.result !== undefined) finish({ result: response.result });
        else fallback();
      };
      worker.onerror = event => { event.preventDefault(); fallback(); };
      worker.onmessageerror = () => fallback();
      watchdog = setTimeout(fallback, timeoutMs);
      worker.postMessage(request);
    }
  } catch { fallback(); }
  return () => {
    phase = "cancelled"; stopWorker(); clearTimeout(localTimer);
  };
}
