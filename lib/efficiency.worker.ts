import { executeAnalysis, type AnalysisRequest } from "./analysis-request.ts";

self.onmessage = (event: MessageEvent<AnalysisRequest>) => {
  try {
    const result = executeAnalysis(event.data);
    self.postMessage({ result });
  } catch {
    self.postMessage({ error: "计算未完成，请检查牌面后重试。" });
  }
};
