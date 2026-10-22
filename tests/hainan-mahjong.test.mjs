import assert from "node:assert/strict";
import test from "node:test";
import { analyzeWin, analyzeDiscards, findWaits, knownCounts, resolveHandState } from "../lib/hainan-mahjong.ts";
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

test("short hands infer missing melds without requiring their input", () => {
  for (const length of [1, 4, 7, 10, 13]) {
    assert.equal(resolveHandState(length, 0).mode, "waiting");
    assert.equal(resolveHandState(length + 1, 0).mode, "discard");
    assert.equal(resolveHandState(length, 0).unknownMelds, (13 - length) / 3);
  }
  const waits = findWaits(counts([0,1,2,12,13,24,24]), baseContext());
  assert.deepEqual(waits.map((w) => w.tile), [11,14]);
  assert.ok(waits.every((w) => w.unknownMelds === 2 && w.discardWin === null && w.selfDrawWin));
});

test("partial meld input keeps discard permission unknown until a fan is established", () => {
  const hand = counts([0,1,2,12,13,24,24]);
  const context = baseContext();
  context.melds = [{ id: "n", type: "pong", tiles: [30,30,30] }];
  assert.ok(findWaits(hand, context).every((w) => w.unknownMelds === 1 && w.discardWin === null));
  context.melds.push({ id: "s", type: "pong", tiles: [28,28,28] });
  assert.ok(findWaits(hand, context).every((w) => w.unknownMelds === 0 && w.discardWin === false));
  context.melds[1] = { id: "r", type: "pong", tiles: [31,31,31] };
  assert.ok(findWaits(hand, context).every((w) => w.discardWin === true && w.fans.includes("箭刻")));
});

test("a known 258 pair establishes a fan even with omitted melds", () => {
  const waits = findWaits(counts([0,1,2,12,13,22,22]), baseContext());
  assert.deepEqual(waits.map((w) => w.tile), [11,14]);
  assert.ok(waits.every((w) => w.discardWin === true && w.fans.includes("二五八作将")));
});

test("unknown melds never imply whole-hand fans", () => {
  for (const tiles of [[0,1,2,3,4,6,6], [0,0,0,6]]) {
    const waits = findWaits(counts(tiles), baseContext());
    assert.ok(waits.length > 0);
    for (const wait of waits) {
      assert.ok(!wait.fans.some((fan) => ["门清", "清一色", "混一色", "碰碰胡", "全顺子"].includes(fan)));
    }
  }
});

test("one-tile waits work and discarding does not return that tile to the wall", () => {
  const waits = findWaits(counts([24]), baseContext());
  assert.deepEqual(waits.map((w) => w.tile), [24]);
  assert.equal(waits[0].remaining, 3);
  assert.equal(waits[0].discardWin, null);
  const rows = analyzeDiscards(counts([24,24]), baseContext());
  assert.equal(rows.length, 1);
  assert.equal(rows[0].discard, 24);
  assert.equal(rows[0].waits[0].remaining, 2);
  assert.equal(rows[0].selfOuts, 2);
});

test("exhausted tiles remain structural waits with zero remaining copies", () => {
  const context = baseContext(); context.visible[24] = 3;
  const waits = findWaits(counts([24]), context);
  assert.equal(waits.length, 1);
  assert.equal(waits[0].tile, 24);
  assert.equal(waits[0].remaining, 0);
});

test("invalid counts, duplicate copies and excess melds are rejected", () => {
  for (const length of [0, 3, 6, 9, 12, 15]) assert.equal(resolveHandState(length, 0).mode, "invalid");
  assert.equal(resolveHandState(13, 1).mode, "invalid");
  assert.equal(resolveHandState(7, 3).mode, "invalid");
  const context = baseContext(); context.visible[24] = 4;
  assert.deepEqual(findWaits(counts([24]), context), []);
  context.visible = empty();
  context.melds = [{ id: "bad", type: "chow", tiles: [8,9,10] }];
  assert.deepEqual(findWaits(counts([24]), context), []);
});

test("seven pairs remains a complete fourteen-tile hand only", () => {
  const result = analyzeWin(counts([0,0,2,2,9,9,12,12,18,18,21,21,31,31]), baseContext(), false);
  assert.equal(result.shape, "七对");
  assert.equal(result.unknownMelds, 0);
  assert.equal(analyzeWin(counts([0,0,9,9,18,18,31,31]), baseContext(), false).structuralWin, false);
});
