import { analyzeWin, findWaits, knownCounts, resolveHandState, validPosition, type HainanContext, type WaitResult, type WinAnalysis } from "./hainan-mahjong.ts";
import { estimateDrawProbability, type DrawProbability } from "./draw-probability.ts";

export type Shanten = { minimum: number; standard: number; sevenPairs: number | null; orphans: number | null; paths: string[] };
export type EffectiveDraw = { tile: number; remaining: number; nextShanten: number };
export type Efficiency = { shanten: Shanten; draws: EffectiveDraw[]; outs: number; liveKinds: number; waits: WaitResult[]; probability: DrawProbability };
export type DiscardOption = Efficiency & { discard: number; discardOuts: number };
export type PositionAnalysis = { mode: "invalid" | "win" | "waiting" | "discard"; error?: string; win?: WinAnalysis; efficiency?: Efficiency; options?: DiscardOption[]; unknownMelds: number };
export type Continuation = { tile: number; remaining: number; win: WinAnalysis | null; options: DiscardOption[] };
export type Improvement = { tile: number; remaining: number; discard: number; outs: number; gain: number };
const total = (hand: number[]) => hand.reduce((a, b) => a + b, 0);
const ORPHANS = [0,8,9,17,18,26,27,28,29,30,31,32,33];
const suitCache = new Map<string, number[]>();
const distanceCache = new Map<string, Shanten>();
const boundedSet = <T>(cache: Map<string, T>, key: string, value: T, limit: number) => {
  if (cache.size >= limit) cache.clear();
  cache.set(key, value); return value;
};

// Maximal overlap with every legal target in one suit, indexed by 2 * melds + pair.
// The two carries are sequences started at the preceding two ranks. Unlike a
// taatsu-count shortcut, this also enforces the four-copy limit in target hands.
function suitTargets(hand: number[], capacity: number[], suited: boolean, maxMelds: number): number[] {
  const key = `${suited ? 1 : 0}:${maxMelds}:${hand.join("")}:${capacity.join("")}`;
  const cached = suitCache.get(key); if (cached) return cached;
  let states = new Map<number, number>([[0, 0]]);
  const encode = (m: number, p: number, a: number, b: number) => (((m * 2 + p) * 5 + a) * 5 + b);
  for (let rank = 0; rank < hand.length; rank++) {
    const next = new Map<number, number>();
    for (const [packed, overlap] of states) {
      const b = packed % 5, a = Math.floor(packed / 5) % 5;
      const p = Math.floor(packed / 25) % 2, m = Math.floor(packed / 50);
      for (let pair = 0; pair <= 1 - p; pair++) for (let triplet = 0; triplet <= Math.min(1, maxMelds - m); triplet++) {
        const maxStart = suited && rank < 7 ? maxMelds - m - triplet : 0;
        for (let start = 0; start <= maxStart; start++) {
          const target = a + b + pair * 2 + triplet * 3 + start;
          if (target > capacity[rank]) continue;
          const id = encode(m + triplet + start, p + pair, start, a);
          const value = overlap + Math.min(hand[rank], target);
          if (value > (next.get(id) ?? -1)) next.set(id, value);
        }
      }
    }
    states = next;
  }
  const result = Array((maxMelds + 1) * 2).fill(-Infinity) as number[];
  for (let m = 0; m <= maxMelds; m++) for (let p = 0; p < 2; p++) result[m * 2 + p] = states.get(encode(m, p, 0, 0)) ?? -Infinity;
  return boundedSet(suitCache, key, result, 24000);
}

function fixedCounts(context: HainanContext) {
  const fixed = Array(34).fill(0) as number[];
  for (const meld of context.melds) for (const tile of meld.tiles) fixed[tile]++;
  return fixed;
}

function distance(hand: number[], fixed: number[], special: boolean): Shanten {
  const count = total(hand), targetSize = count % 3 === 1 ? count + 1 : count;
  const melds = (targetSize - 2) / 3;
  const key = `${special ? 1 : 0}:${hand.join("")}:${fixed.join("")}`;
  const cached = distanceCache.get(key); if (cached) return cached;
  let dp = Array((melds + 1) * 2).fill(-Infinity) as number[]; dp[0] = 0;
  for (const [start, end] of [[0,9],[9,18],[18,27],[27,34]]) {
    const suit = suitTargets(hand.slice(start, end), fixed.slice(start, end).map(n => 4 - n), start < 27, melds);
    const next = Array(dp.length).fill(-Infinity) as number[];
    for (let m = 0; m <= melds; m++) for (let p = 0; p < 2; p++) {
      for (let sm = 0; sm <= melds - m; sm++) for (let sp = 0; sp <= 1 - p; sp++) {
        next[(m + sm) * 2 + p + sp] = Math.max(next[(m + sm) * 2 + p + sp], dp[m * 2 + p] + suit[sm * 2 + sp]);
      }
    }
    dp = next;
  }
  const standard = targetSize - dp[melds * 2 + 1] - 1;
  let sevenPairs: number | null = null, orphans: number | null = null;
  if (special && targetSize === 14) {
    // This app's Hainan rule permits four identical tiles to form two pairs.
    let pairs = Array(8).fill(-Infinity) as number[]; pairs[0] = 0;
    for (let tile = 0; tile < 34; tile++) {
      const next = [...pairs];
      for (let used = 0; used <= 7; used++) for (let add = 1; add <= 2 && used + add <= 7; add++) {
        next[used + add] = Math.max(next[used + add], pairs[used] + Math.min(hand[tile], add * 2));
      }
      pairs = next;
    }
    sevenPairs = 13 - pairs[7];
    const unique = ORPHANS.reduce((n, tile) => n + Math.min(1, hand[tile]), 0);
    orphans = 13 - unique - Number(ORPHANS.some(tile => hand[tile] >= 2));
  }
  const minimum = Math.min(standard, sevenPairs ?? Infinity, orphans ?? Infinity);
  const paths = [["普通面子牌",standard],["七对",sevenPairs],["十三幺",orphans]].filter(([,n]) => n === minimum).map(([name]) => String(name));
  return boundedSet(distanceCache, key, { minimum, standard, sevenPairs, orphans, paths }, 18000);
}

export function calculateShanten(hand: number[], context: HainanContext): Shanten | null {
  if (resolveHandState(total(hand), context.melds.length).mode === "invalid" || !validPosition(hand, context)) return null;
  return distance(hand, fixedCounts(context), context.melds.length === 0 && total(hand) >= 13);
}

function efficiency(hand: number[], context: HainanContext, known: number[]): Efficiency {
  const fixed = fixedCounts(context), special = context.melds.length === 0 && total(hand) === 13;
  const shanten = distance(hand, fixed, special);
  const draws: EffectiveDraw[] = [];
  for (let tile = 0; tile < 34; tile++) {
    if (hand[tile] + fixed[tile] >= 4) continue;
    const candidate = [...hand]; candidate[tile]++;
    const nextShanten = distance(candidate, fixed, special).minimum;
    if (nextShanten < shanten.minimum) draws.push({ tile, remaining: Math.max(0, 4 - known[tile]), nextShanten });
  }
  const shapeContext = { ...context, visible: Array(34).fill(0) };
  const waits = shanten.minimum === 0 ? findWaits(hand, shapeContext, known) : [];
  const outs = draws.reduce((n, d) => n + d.remaining, 0);
  const unknownMelds = resolveHandState(total(hand), context.melds.length).unknownMelds;
  return { shanten, draws, outs, liveKinds: draws.filter(d => d.remaining > 0).length, waits, probability: estimateDrawProbability(outs, known, unknownMelds) };
}

export function analyzeEfficiency(hand: number[], context: HainanContext, known = knownCounts(hand, context)): Efficiency | null {
  if (resolveHandState(total(hand), context.melds.length).mode !== "waiting" || !validPosition(hand, context)) return null;
  return efficiency(hand, context, known);
}

export function analyzeDiscardEfficiency(hand: number[], context: HainanContext, known = knownCounts(hand, context)): DiscardOption[] {
  if (resolveHandState(total(hand), context.melds.length).mode !== "discard" || !validPosition(hand, context)) return [];
  return hand.flatMap((count, discard) => {
    if (!count) return [];
    const next = [...hand]; next[discard]--;
    const result = efficiency(next, context, known);
    return [{ ...result, discard, discardOuts: result.waits.filter(w => w.discardWin === true).reduce((n, w) => n + w.remaining, 0) }];
  }).sort((a,b) => a.shanten.minimum - b.shanten.minimum || b.outs - a.outs || b.discardOuts - a.discardOuts || b.liveKinds - a.liveKinds || a.discard - b.discard);
}

export function analyzePosition(hand: number[], context: HainanContext, continueAfterWin = false): PositionAnalysis {
  const state = resolveHandState(total(hand), context.melds.length);
  if (state.mode === "invalid" || !validPosition(hand, context)) return { mode: "invalid", error: state.error || "牌数不合法：请检查副露或同种牌是否超过四张。", unknownMelds: 0 };
  const win = analyzeWin(hand, context, false);
  if (win.structuralWin && !continueAfterWin) return { mode: "win", win, unknownMelds: state.unknownMelds };
  if (state.mode === "waiting") return { mode: "waiting", efficiency: efficiency(hand, context, knownCounts(hand, context)), unknownMelds: state.unknownMelds };
  return { mode: "discard", options: analyzeDiscardEfficiency(hand, context), unknownMelds: state.unknownMelds };
}

export function exploreDraw(hand: number[], context: HainanContext, tile: number, known = knownCounts(hand, context)): Continuation | null {
  if (!Number.isInteger(tile) || tile < 0 || tile >= 34 || resolveHandState(total(hand), context.melds.length).mode !== "waiting" || !validPosition(hand, context)) return null;
  if (known[tile] >= 4 || hand[tile] + fixedCounts(context)[tile] >= 4) return null;
  const drawn = [...hand]; drawn[tile]++;
  const seen = [...known]; seen[tile]++;
  const shapeContext = { ...context, visible: Array(34).fill(0) };
  const win = analyzeWin(drawn, shapeContext, false);
  return { tile, remaining: 4 - known[tile], win: win.structuralWin ? win : null, options: win.structuralWin ? [] : analyzeDiscardEfficiency(drawn, shapeContext, seen) };
}

export function findImprovements(hand: number[], context: HainanContext, known = knownCounts(hand, context)): Improvement[] {
  const base = analyzeEfficiency(hand, context, known); if (!base) return [];
  const effective = new Set(base.draws.map(d => d.tile));
  const improvements: Improvement[] = [];
  for (let tile = 0; tile < 34; tile++) {
    if (effective.has(tile) || known[tile] >= 4) continue;
    const next = exploreDraw(hand, context, tile, known)?.options[0];
    if (next && next.shanten.minimum === base.shanten.minimum && next.outs > base.outs) {
      improvements.push({ tile, remaining: 4 - known[tile], discard: next.discard, outs: next.outs, gain: next.outs - base.outs });
    }
  }
  return improvements.sort((a,b) => b.gain - a.gain || a.tile - b.tile);
}

export const shantenLabel = (value: number) => value < 0 ? "已成牌" : value === 0 ? "已听牌" : `${["零","一","两","三","四","五","六","七","八"][value] ?? value}向听`;
