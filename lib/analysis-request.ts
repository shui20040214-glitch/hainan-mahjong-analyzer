import { analyzePosition, exploreDraw, findImprovements, type PositionAnalysis, type Continuation, type Improvement } from "./mahjong-efficiency.ts";
import type { HainanContext } from "./hainan-mahjong.ts";

export type AnalysisRequest = { action: "position" | "draw" | "improvements"; hand: number[]; context: HainanContext; known?: number[]; tile?: number; continueAfterWin?: boolean };
export type AnalysisResult = PositionAnalysis | Continuation | Improvement[] | null;
export type CalculationReply = { result: AnalysisResult; error?: never } | { error: string; result?: never };

// Shared by the worker and page-thread fallback. Importing this module never
// registers global event handlers, so it is safe in either execution context.
export function executeAnalysis(request: AnalysisRequest): AnalysisResult {
  if (request.action === "position") return analyzePosition(request.hand, request.context, request.continueAfterWin);
  if (request.action === "draw") return exploreDraw(request.hand, request.context, request.tile ?? -1, request.known);
  return findImprovements(request.hand, request.context, request.known);
}
