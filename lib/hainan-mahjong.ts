export type Wind = "east" | "south" | "west" | "north";
export type MeldType = "chow" | "pong" | "kong-open" | "kong-concealed";
export type Meld = { id: string; type: MeldType; tiles: number[] };
export type HainanContext = { seatWind: Wind; roundWind: Wind; flowers: number[]; melds: Meld[]; visible: number[] };
type ShapeMeld = { kind: "sequence" | "triplet"; tile: number; open: boolean };
type Decomposition = { pair: number | null; melds: ShapeMeld[]; special?: "seven-pairs" | "thirteen-orphans" };
// null means omitted melds could supply a fan; it does not mean self-draw only.
export type WinAnalysis = { structuralWin: boolean; discardWin: boolean | null; selfDrawWin: boolean; fans: string[]; shape: string; unknownMelds: number; groups?: { label: string; tiles: number[] }[] };
export type WaitResult = { tile: number; remaining: number; discardWin: boolean | null; selfDrawWin: boolean; fans: string[]; shape: string; unknownMelds: number };
export type HandState = { mode: "waiting" | "discard" | "invalid"; unknownMelds: number; error: string };

const WIND_TILE: Record<Wind, number> = { east: 27, south: 28, west: 29, north: 30 };
const MATCHING_FLOWERS: Record<Wind, number[]> = { east: [0, 4], south: [1, 5], west: [2, 6], north: [3, 7] };
const ORPHANS = [0, 8, 9, 17, 18, 26, 27, 28, 29, 30, 31, 32, 33];
export const TILE_NAMES = ["1万","2万","3万","4万","5万","6万","7万","8万","9万","1筒","2筒","3筒","4筒","5筒","6筒","7筒","8筒","9筒","1条","2条","3条","4条","5条","6条","7条","8条","9条","东","南","西","北","中","发","白"];
export const FLOWER_NAMES = ["春", "夏", "秋", "冬", "梅", "兰", "菊", "竹"];

const sum = (values: number[]) => values.reduce((total, value) => total + value, 0);
const isSuited = (tile: number) => tile < 27;
const is258 = (tile: number) => isSuited(tile) && [1, 4, 7].includes(tile % 9);
const fixedShapes = (melds: Meld[]): ShapeMeld[] => melds.map((meld) => ({ kind: meld.type === "chow" ? "sequence" : "triplet", tile: meld.tiles[0], open: meld.type !== "kong-concealed" }));

export function resolveHandState(handTotal: number, recordedMelds: number): HandState {
  if (!Number.isInteger(handTotal) || handTotal < 1 || handTotal > 14 || handTotal % 3 === 0) {
    return { mode: "invalid", unknownMelds: 0, error: "输入 1、4、7、10、13 张看听牌；2、5、8、11、14 张比较弃牌。" };
  }
  const mode = handTotal % 3 === 1 ? "waiting" : "discard";
  const completedTotal = handTotal + (mode === "waiting" ? 1 : 0);
  const unknownMelds = (14 - completedTotal) / 3 - recordedMelds;
  if (!Number.isInteger(recordedMelds) || recordedMelds < 0 || unknownMelds < 0) {
    return { mode: "invalid", unknownMelds: 0, error: "手牌与已录副露的组数不匹配，请移除重复录入的牌或副露。" };
  }
  return { mode, unknownMelds, error: "" };
}

export function validPosition(counts: number[], context: HainanContext) {
  if (counts.length !== 34 || context.visible.length !== 34 || context.melds.length > 4) return false;
  if ([...counts, ...context.visible].some((n) => !Number.isInteger(n) || n < 0 || n > 4)) return false;
  for (const meld of context.melds) {
    const [tile] = meld.tiles;
    if (meld.tiles.some((id) => !Number.isInteger(id) || id < 0 || id > 33)) return false;
    if (meld.type === "chow") {
      if (meld.tiles.length !== 3 || tile >= 27 || tile % 9 > 6 || meld.tiles[1] !== tile + 1 || meld.tiles[2] !== tile + 2) return false;
    } else {
      if (!["pong", "kong-open", "kong-concealed"].includes(meld.type) || meld.tiles.length !== (meld.type === "pong" ? 3 : 4) || meld.tiles.some((id) => id !== tile)) return false;
    }
  }
  return knownCounts(counts, context).every((n) => n <= 4);
}

function standardDecompositions(counts: number[], fixed: Meld[]): Decomposition[] {
  const state = resolveHandState(sum(counts), fixed.length);
  if (state.mode !== "discard") return [];
  const neededMelds = (sum(counts) - 2) / 3;
  const results: Decomposition[] = [];
  const working = [...counts];
  let activePair = -1;
  function collect(groups: ShapeMeld[]) {
    const tile = working.findIndex((count) => count > 0);
    if (tile < 0) {
      if (groups.length === neededMelds) results.push({ pair: activePair, melds: [...fixedShapes(fixed), ...groups] });
      return;
    }
    if (groups.length >= neededMelds) return;
    if (working[tile] >= 3) {
      working[tile] -= 3;
      collect([...groups, { kind: "triplet", tile, open: false }]);
      working[tile] += 3;
    }
    if (tile < 27 && tile % 9 <= 6 && working[tile + 1] > 0 && working[tile + 2] > 0) {
      working[tile]--; working[tile + 1]--; working[tile + 2]--;
      collect([...groups, { kind: "sequence", tile, open: false }]);
      working[tile]++; working[tile + 1]++; working[tile + 2]++;
    }
  }
  for (let tile = 0; tile < 34; tile++) {
    if (working[tile] < 2) continue;
    activePair = tile; working[tile] -= 2; collect([]); working[tile] += 2;
  }
  return results;
}

function specialDecompositions(counts: number[], fixed: Meld[]): Decomposition[] {
  if (fixed.length || sum(counts) !== 14) return [];
  const out: Decomposition[] = [];
  const pairs = counts.reduce((total, count) => total + Math.floor(count / 2), 0);
  if (pairs === 7 && counts.every((count) => count % 2 === 0)) out.push({ pair: null, melds: [], special: "seven-pairs" });
  if (ORPHANS.every((tile) => counts[tile] >= 1) && ORPHANS.some((tile) => counts[tile] >= 2)) out.push({ pair: null, melds: [], special: "thirteen-orphans" });
  return out;
}

function fanLabels(decomposition: Decomposition, counts: number[], context: HainanContext, selfDraw: boolean, unknownMelds: number) {
  const fans = new Set<string>();
  const pair = decomposition.pair;
  const allTiles = [...counts];
  for (const meld of context.melds) for (const tile of meld.tiles) allTiles[tile]++;
  if (selfDraw) fans.add("自摸");
  if (context.flowers.some((flower) => MATCHING_FLOWERS[context.seatWind].includes(flower))) fans.add("本位花");
  if (decomposition.special === "seven-pairs") fans.add("七对");
  if (decomposition.special === "thirteen-orphans") fans.add("十三幺");
  if (pair !== null && is258(pair)) fans.add("二五八作将");
  if (unknownMelds === 0 && !context.melds.some((meld) => meld.type !== "kong-concealed")) fans.add("门清");
  const triplets = decomposition.melds.filter((meld) => meld.kind === "triplet");
  if (triplets.some((meld) => meld.tile >= 31)) fans.add("箭刻");
  if (triplets.some((meld) => meld.tile === WIND_TILE[context.seatWind])) fans.add("门风刻");
  if (triplets.some((meld) => meld.tile === WIND_TILE[context.roundWind])) fans.add("圈风刻");
  if (unknownMelds === 0 && !decomposition.special && decomposition.melds.length === 4) {
    if (decomposition.melds.every((meld) => meld.kind === "triplet")) fans.add("碰碰胡");
    const forbiddenPair = pair === null || pair >= 31 || pair === WIND_TILE[context.seatWind] || pair === WIND_TILE[context.roundWind];
    if (decomposition.melds.every((meld) => meld.kind === "sequence") && !forbiddenPair) fans.add("全顺子");
  }
  const present = allTiles.map((count, tile) => count ? tile : -1).filter((tile) => tile >= 0);
  const suitedGroups = new Set(present.filter(isSuited).map((tile) => Math.floor(tile / 9)));
  const hasHonors = present.some((tile) => tile >= 27);
  if (unknownMelds === 0 && suitedGroups.size === 1) fans.add(hasHonors ? "混一色" : "清一色");
  return [...fans];
}

export function analyzeWin(counts: number[], context: HainanContext, selfDraw: boolean): WinAnalysis {
  const state = resolveHandState(sum(counts), context.melds.length);
  const noWin: WinAnalysis = { structuralWin: false, discardWin: false, selfDrawWin: false, fans: [], shape: "未成牌", unknownMelds: state.unknownMelds };
  if (state.mode !== "discard" || !validPosition(counts, context)) return noWin;
  const decompositions = [...standardDecompositions(counts, context.melds), ...specialDecompositions(counts, context.melds)];
  if (!decompositions.length) return noWin;
  const scored = decompositions.map((decomposition) => ({ decomposition, fans: fanLabels(decomposition, counts, context, selfDraw, state.unknownMelds) })).sort((a, b) => b.fans.length - a.fans.length);
  const best = scored[0];
  const shape = best.decomposition.special === "seven-pairs" ? "七对" : best.decomposition.special === "thirteen-orphans" ? "十三幺" : "四面子一将";
  const discardWin = best.fans.some((fan) => fan !== "自摸") ? true : state.unknownMelds > 0 ? null : false;
  const groups: { label: string; tiles: number[] }[] = [];
  if (best.decomposition.special === "seven-pairs") {
    counts.forEach((count, tile) => { for (let n = 0; n < count / 2; n++) groups.push({ label: "对子", tiles: [tile,tile] }); });
  } else if (best.decomposition.special === "thirteen-orphans") {
    groups.push({ label: "十三幺", tiles: ORPHANS });
    groups.push({ label: "重张", tiles: [ORPHANS.find(tile => counts[tile] === 2)!] });
  } else {
    for (const meld of context.melds) groups.push({ label: meldLabel(meld.type), tiles: meld.tiles });
    for (const meld of best.decomposition.melds.slice(context.melds.length)) groups.push({ label: meld.kind === "sequence" ? "顺子" : "刻子", tiles: meld.kind === "sequence" ? [meld.tile,meld.tile+1,meld.tile+2] : [meld.tile,meld.tile,meld.tile] });
    if (best.decomposition.pair !== null) groups.push({ label: "将", tiles: [best.decomposition.pair,best.decomposition.pair] });
  }
  return { structuralWin: true, selfDrawWin: true, discardWin, fans: best.fans, shape: state.unknownMelds ? "手牌结构成牌" : shape, unknownMelds: state.unknownMelds, groups };
}

export function knownCounts(hand: number[], context: HainanContext) {
  const known = hand.map((count, tile) => count + (context.visible[tile] ?? 0));
  for (const meld of context.melds) for (const tile of meld.tiles) known[tile]++;
  return known;
}

export function findWaits(hand: number[], context: HainanContext, known = knownCounts(hand, context)): WaitResult[] {
  if (resolveHandState(sum(hand), context.melds.length).mode !== "waiting" || !validPosition(hand, context)) return [];
  const waits: WaitResult[] = [];
  // Visible/discarded copies affect availability, not the structural wait.
  const shapeContext = { ...context, visible: Array(34).fill(0) };
  const owned = knownCounts(hand, shapeContext);
  for (let tile = 0; tile < 34; tile++) {
    const remaining = Math.max(0, 4 - known[tile]);
    if (owned[tile] >= 4) continue;
    const candidate = [...hand]; candidate[tile]++;
    const self = analyzeWin(candidate, shapeContext, true);
    if (!self.structuralWin) continue;
    const discard = analyzeWin(candidate, shapeContext, false);
    waits.push({ tile, remaining, discardWin: discard.discardWin, selfDrawWin: true, fans: discard.fans, shape: self.shape, unknownMelds: self.unknownMelds });
  }
  return waits;
}

export function analyzeDiscards(hand: number[], context: HainanContext) {
  if (resolveHandState(sum(hand), context.melds.length).mode !== "discard" || !validPosition(hand, context)) return [];
  // Keep the discarded tile in known counts: it never returns to the wall.
  const known = knownCounts(hand, context);
  return hand.flatMap((count, discard) => {
    if (!count) return [];
    const next = [...hand]; next[discard]--;
    const waits = findWaits(next, context, known);
    return [{ discard, waits, selfOuts: sum(waits.map((w) => w.remaining)), discardOuts: sum(waits.filter((w) => w.discardWin === true).map((w) => w.remaining)), unknownOuts: sum(waits.filter((w) => w.discardWin === null).map((w) => w.remaining)) }];
  }).sort((a, b) => b.selfOuts - a.selfOuts || b.discardOuts - a.discardOuts || b.waits.length - a.waits.length || a.discard - b.discard);
}

export const meldLabel = (type: MeldType) => ({ chow: "吃", pong: "碰", "kong-open": "明杠", "kong-concealed": "暗杠" } as const)[type];
export const windName = (wind: Wind) => ({ east: "东", south: "南", west: "西", north: "北" } as const)[wind];
