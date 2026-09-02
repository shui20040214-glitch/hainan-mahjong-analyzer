export type Wind = "east" | "south" | "west" | "north";
export type MeldType = "chow" | "pong" | "kong-open" | "kong-concealed";
export type Meld = { id: string; type: MeldType; tiles: number[] };
export type HainanContext = { seatWind: Wind; roundWind: Wind; flowers: number[]; melds: Meld[]; visible: number[] };
type ShapeMeld = { kind: "sequence" | "triplet"; tile: number; open: boolean };
type Decomposition = { pair: number | null; melds: ShapeMeld[]; special?: "seven-pairs" | "thirteen-orphans" };
export type WinAnalysis = { structuralWin: boolean; discardWin: boolean; selfDrawWin: boolean; fans: string[]; shape: string };
export type WaitResult = { tile: number; remaining: number; discardWin: boolean; selfDrawWin: boolean; fans: string[]; shape: string };

const WIND_TILE: Record<Wind, number> = { east: 27, south: 28, west: 29, north: 30 };
const MATCHING_FLOWERS: Record<Wind, number[]> = { east: [0, 4], south: [1, 5], west: [2, 6], north: [3, 7] };
const ORPHANS = [0, 8, 9, 17, 18, 26, 27, 28, 29, 30, 31, 32, 33];
export const TILE_NAMES = ["1万","2万","3万","4万","5万","6万","7万","8万","9万","1筒","2筒","3筒","4筒","5筒","6筒","7筒","8筒","9筒","1条","2条","3条","4条","5条","6条","7条","8条","9条","东","南","西","北","中","发","白"];
export const FLOWER_NAMES = ["春", "夏", "秋", "冬", "梅", "兰", "菊", "竹"];

const sum = (values: number[]) => values.reduce((total, value) => total + value, 0);
const isSuited = (tile: number) => tile < 27;
const is258 = (tile: number) => isSuited(tile) && [1, 4, 7].includes(tile % 9);
const fixedShapes = (melds: Meld[]): ShapeMeld[] => melds.map((meld) => ({ kind: meld.type === "chow" ? "sequence" : "triplet", tile: meld.tiles[0], open: meld.type !== "kong-concealed" }));

function standardDecompositions(counts: number[], fixed: Meld[]): Decomposition[] {
  const neededMelds = 4 - fixed.length;
  if (neededMelds < 0 || sum(counts) !== neededMelds * 3 + 2) return [];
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

function fanLabels(decomposition: Decomposition, counts: number[], context: HainanContext, selfDraw: boolean) {
  const fans = new Set<string>();
  const pair = decomposition.pair;
  const allTiles = [...counts];
  for (const meld of context.melds) for (const tile of meld.tiles) allTiles[tile]++;
  if (selfDraw) fans.add("自摸");
  if (context.flowers.some((flower) => MATCHING_FLOWERS[context.seatWind].includes(flower))) fans.add("本位花");
  if (decomposition.special === "seven-pairs") fans.add("七对");
  if (decomposition.special === "thirteen-orphans") fans.add("十三幺");
  if (pair !== null && is258(pair)) fans.add("二五八作将");
  if (!context.melds.some((meld) => meld.type !== "kong-concealed")) fans.add("门清");
  const triplets = decomposition.melds.filter((meld) => meld.kind === "triplet");
  if (triplets.some((meld) => meld.tile >= 31)) fans.add("箭刻");
  if (triplets.some((meld) => meld.tile === WIND_TILE[context.seatWind])) fans.add("门风刻");
  if (triplets.some((meld) => meld.tile === WIND_TILE[context.roundWind])) fans.add("圈风刻");
  if (!decomposition.special && decomposition.melds.length === 4) {
    if (decomposition.melds.every((meld) => meld.kind === "triplet")) fans.add("碰碰胡");
    const forbiddenPair = pair === null || pair >= 31 || pair === WIND_TILE[context.seatWind] || pair === WIND_TILE[context.roundWind];
    if (decomposition.melds.every((meld) => meld.kind === "sequence") && !forbiddenPair) fans.add("全顺子");
  }
  const present = allTiles.map((count, tile) => count ? tile : -1).filter((tile) => tile >= 0);
  const suitedGroups = new Set(present.filter(isSuited).map((tile) => Math.floor(tile / 9)));
  const hasHonors = present.some((tile) => tile >= 27);
  if (suitedGroups.size === 1) fans.add(hasHonors ? "混一色" : "清一色");
  return [...fans];
}

export function analyzeWin(counts: number[], context: HainanContext, selfDraw: boolean): WinAnalysis {
  const decompositions = [...standardDecompositions(counts, context.melds), ...specialDecompositions(counts, context.melds)];
  if (!decompositions.length) return { structuralWin: false, discardWin: false, selfDrawWin: false, fans: [], shape: "未成牌" };
  const scored = decompositions.map((decomposition) => ({ decomposition, fans: fanLabels(decomposition, counts, context, selfDraw) })).sort((a, b) => b.fans.length - a.fans.length);
  const best = scored[0];
  const shape = best.decomposition.special === "seven-pairs" ? "七对" : best.decomposition.special === "thirteen-orphans" ? "十三幺" : "四面子一将";
  return { structuralWin: true, selfDrawWin: true, discardWin: best.fans.some((fan) => fan !== "自摸"), fans: best.fans, shape };
}

export function knownCounts(hand: number[], context: HainanContext) {
  const known = hand.map((count, tile) => count + (context.visible[tile] ?? 0));
  for (const meld of context.melds) for (const tile of meld.tiles) known[tile]++;
  return known;
}

export function findWaits(hand: number[], context: HainanContext, known = knownCounts(hand, context)): WaitResult[] {
  const waits: WaitResult[] = [];
  for (let tile = 0; tile < 34; tile++) {
    const remaining = 4 - known[tile];
    if (remaining <= 0) continue;
    const candidate = [...hand]; candidate[tile]++;
    const self = analyzeWin(candidate, context, true);
    if (!self.structuralWin) continue;
    const discard = analyzeWin(candidate, context, false);
    waits.push({ tile, remaining, discardWin: discard.discardWin, selfDrawWin: true, fans: discard.discardWin ? discard.fans : self.fans, shape: self.shape });
  }
  return waits;
}

export const meldLabel = (type: MeldType) => ({ chow: "吃", pong: "碰", "kong-open": "明杠", "kong-concealed": "暗杠" } as const)[type];
export const windName = (wind: Wind) => ({ east: "东", south: "南", west: "西", north: "北" } as const)[wind];
