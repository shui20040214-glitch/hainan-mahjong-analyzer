import assert from "node:assert/strict";
import test from "node:test";
import { analyzeWin, findWaits, knownCounts } from "../lib/hainan-mahjong.ts";
const empty = () => Array(34).fill(0);
const baseContext = () => ({ seatWind: "east", roundWind: "east", flowers: [], melds: [], visible: empty() });
const counts = (tiles) => { const out = empty(); for (const tile of tiles) out[tile]++; return out; };

test("closed 258-pair hand waits on both ends and may accept discard", () => {
  const waits = findWaits(counts([0,1,2,3,4,5,6,7,8,10,11,22,22]), baseContext());
  assert.deepEqual(waits.map((wait) => wait.tile), [9,12]);
  assert.ok(waits.every((wait) => wait.discardWin));
  assert.ok(waits.every((wait) => wait.fans.includes("二五八作将")));
});

test("an open hand with no Hainan fan can only win by self draw", () => {
  const context = baseContext();
  context.melds = [{ id:"a", type:"pong", tiles:[0,0,0] }, { id:"b", type:"chow", tiles:[3,4,5] }, { id:"c", type:"chow", tiles:[6,7,8] }];
  const waits = findWaits(counts([10,11,24,24]), context);
  assert.deepEqual(waits.map((wait) => wait.tile), [9,12]);
  assert.ok(waits.every((wait) => !wait.discardWin && wait.selfDrawWin));
});

test("a matching seat flower supplies the fan required for discard win", () => {
  const context = baseContext(); context.flowers = [0];
  context.melds = [{ id:"a", type:"pong", tiles:[0,0,0] }, { id:"b", type:"chow", tiles:[3,4,5] }, { id:"c", type:"chow", tiles:[6,7,8] }];
  const waits = findWaits(counts([10,11,24,24]), context);
  assert.ok(waits.every((wait) => wait.discardWin && wait.fans.includes("本位花")));
});

test("thirteen orphans is recognized", () => {
  const result = analyzeWin(counts([0,0,8,9,17,18,26,27,28,29,30,31,32,33]), baseContext(), false);
  assert.equal(result.structuralWin, true); assert.equal(result.shape, "十三幺"); assert.ok(result.fans.includes("十三幺"));
});

test("remaining tiles subtract visible tiles", () => {
  const context = baseContext(); context.visible[9] = 1;
  const hand = counts([0,1,2,3,4,5,6,7,8,10,11,22,22]);
  const waits = findWaits(hand, context, knownCounts(hand, context));
  assert.equal(waits.find((wait) => wait.tile === 9)?.remaining, 3);
});
