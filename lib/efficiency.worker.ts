import { analyzePosition, exploreDraw, findImprovements } from "./mahjong-efficiency.ts";
import type { HainanContext } from "./hainan-mahjong.ts";

export type AnalysisRequest = { action: "position" | "draw" | "improvements"; hand: number[]; context: HainanContext; known?: number[]; tile?: number; continueAfterWin?: boolean };
self.onmessage = (event: MessageEvent<AnalysisRequest>) => {
  try {
    const r = event.data;
    const result = r.action === "position" ? analyzePosition(r.hand, r.context, r.continueAfterWin)
      : r.action === "draw" ? exploreDraw(r.hand, r.context, r.tile ?? -1, r.known)
      : findImprovements(r.hand, r.context, r.known);
    self.postMessage({ result });
  } catch {
    self.postMessage({ error: "计算未完成，请检查牌面后重试。" });
  }
};
