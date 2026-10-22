export type DrawProbability = { unseen: number | null; percent: number | null; rough: boolean };

// One next non-flower draw, under a uniform unrecorded-tile model. Unknown
// melds are deliberately NOT guessed or subtracted: their effect is unknown
// on both numerator and denominator. This is not an upper probability bound.
export function estimateDrawProbability(outs: number, known: number[], unknownMelds = 0): DrawProbability {
  const rough = unknownMelds > 0;
  if (known.length !== 34 || known.some(n => !Number.isInteger(n) || n < 0 || n > 4)) return { unseen: null, percent: null, rough };
  const unseen = 136 - known.reduce((n, count) => n + count, 0);
  const valid = unseen > 0 && Number.isInteger(outs) && outs >= 0 && outs <= unseen;
  return { unseen, percent: valid ? outs / unseen * 100 : null, rough };
}

export const probabilityLabel = (shanten: number) => shanten === 0 ? "下次摸牌成牌" : shanten === 1 ? "下次进听" : "下次降向听";
export const formatProbability = (estimate: DrawProbability) => estimate.percent === null ? "无法估算" : `≈ ${estimate.percent.toFixed(1)}%`;
