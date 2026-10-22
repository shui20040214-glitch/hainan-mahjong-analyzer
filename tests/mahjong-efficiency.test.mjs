import assert from "node:assert/strict";
import test from "node:test";
import { calculateShanten, analyzeEfficiency, analyzeDiscardEfficiency, analyzePosition, exploreDraw, findImprovements } from "../lib/mahjong-efficiency.ts";
import { findWaits, analyzeWin, knownCounts } from "../lib/hainan-mahjong.ts";
const empty = () => Array(34).fill(0);
const counts = tiles => { const h = empty(); for (const t of tiles) h[t]++; return h; };
const context = () => ({ seatWind: "east", roundWind: "east", flowers: [], melds: [], visible: empty() });
const screenshot = () => counts([1,1,2,10,11,11,12,17]);

test("all screenshot discards are ranked by distance before tile count", () => {
  const rows = analyzeDiscardEfficiency(screenshot(), context());
  assert.deepEqual(rows.map(r => [r.discard,r.shanten.minimum,r.liveKinds,r.outs]), [[17,1,10,33],[2,1,9,29],[11,1,8,28],[1,1,4,13],[10,2,14,48],[12,2,13,44]]);
  assert.deepEqual(rows[0].draws.map(d => d.tile), [0,1,2,3,4,9,10,11,12,13]);
  assert.deepEqual(rows[0].waits, []);
});

test("winning positions suppress discard suggestions unless explicitly requested", () => {
  const hand = counts([0,1,2,9,10,11,22,22]);
  const win = analyzePosition(hand, context());
  assert.equal(win.mode, "win"); assert.equal(win.win.discardWin, true); assert.equal(win.options, undefined);
  assert.equal(analyzePosition(hand, context(), true).mode, "discard");
  const pending = analyzePosition(counts([24,24]), context());
  assert.equal(pending.mode, "win"); assert.equal(pending.win.discardWin, null);
});

test("ordinary, seven-pairs and thirteen-orphans paths are all considered", () => {
  const seven = counts([0,0,0,0,12,12,12,12,24,24,24,24,27]);
  assert.equal(calculateShanten(seven, context()).sevenPairs, 0);
  assert.deepEqual(analyzeEfficiency(seven, context()).draws.map(d => d.tile), [27]);
  seven[27]++; assert.equal(analyzePosition(seven, context()).mode, "win");
  const orphans = counts([0,8,9,17,18,26,27,28,29,30,31,32,33]);
  assert.equal(calculateShanten(orphans, context()).orphans, 0);
  assert.equal(analyzeEfficiency(orphans, context()).draws.length, 13);
  orphans[0]++; assert.equal(calculateShanten(orphans, context()).minimum, -1);
  assert.equal(calculateShanten(counts([0,0,9,9,18,18,27]), context()).sevenPairs, null);
});

test("four-copy capacity rules out phantom fifth-tile completions", () => {
  assert.equal(calculateShanten(counts([27,27,27,27]), context()).minimum, 1);
  assert.equal(calculateShanten(counts([27,27,27,27,28,28,28]), context()).minimum, 1);
  const c = context(); c.melds = [{ id: "p", type: "pong", tiles: [27,27,27] }];
  assert.equal(calculateShanten(counts([27]), c).minimum, 1);
  assert.equal(calculateShanten(counts([0,1,2,27]), c).minimum, 1);
  assert.ok(!analyzeEfficiency(counts([27]), c).draws.some(d => d.tile === 27));
});

test("visible exhausted tiles preserve structural distance but contribute zero outs", () => {
  const c = context(); c.visible[27] = 3;
  const result = analyzeEfficiency(counts([27]), c);
  assert.equal(result.shanten.minimum, 0); assert.equal(result.outs, 0); assert.equal(result.liveKinds, 0);
  assert.equal(result.draws[0].remaining, 0);
  assert.equal(exploreDraw(counts([27]), c, 27), null);
});

test("continuations count the initial discard, drawn tile and subsequent discard", () => {
  const original = screenshot(), hand = [...original]; hand[17]--;
  const c = context(), known = knownCounts(original, c);
  const next = exploreDraw(hand, c, 1, known);
  const row = next.options.find(r => r.discard === 11);
  assert.equal(row.shanten.minimum, 0); assert.equal(row.outs, 11);
  assert.deepEqual(row.draws.map(d => [d.tile,d.remaining]), [[0,4],[2,3],[3,4]]);
  const one = exploreDraw(hand, c, 0, known).options.find(r => r.discard === 11);
  assert.equal(one.outs, 2);
  const pair = analyzeDiscardEfficiency(counts([24,24]), c)[0];
  assert.equal(pair.outs, 2);
});

test("improvement draws are separate from shanten-reducing draws", () => {
  const original = screenshot(), hand = [...original]; hand[17]--;
  const c = context(), known = knownCounts(original, c);
  const base = analyzeEfficiency(hand, c, known), improving = findImprovements(hand, c, known);
  assert.ok(improving.length > 0);
  for (const draw of improving) {
    assert.ok(!base.draws.some(d => d.tile === draw.tile));
    const row = exploreDraw(hand, c, draw.tile, known).options[0];
    assert.equal(row.shanten.minimum, base.shanten.minimum);
    assert.ok(row.outs > base.outs);
    assert.equal(draw.gain, row.outs - base.outs);
  }
});

test("distant unformed hands return every discard and all advancing draws", () => {
  const hand = counts([0,3,6,9,12,15,18,21,24,27,28,29,30,31]);
  const rows = analyzeDiscardEfficiency(hand, context());
  assert.equal(rows.length, 14); assert.ok(rows[0].shanten.minimum >= 3);
  assert.ok(rows.every(r => r.draws.length > 0));
});

test("invalid positions produce no analysis and never crash", () => {
  assert.equal(calculateShanten(empty(), context()), null);
  assert.equal(analyzePosition(counts([0,1,2]), context()).mode, "invalid");
  assert.equal(calculateShanten(counts([0,0,0,0,0]), context()), null);
  assert.equal(exploreDraw(counts([0]), context(), -1), null);
});

// Independent oracle: enumerate complete target pairs and unordered melds.
// It shares no rank-DP, shanten formula or cache with the implementation.
const groups = [...Array.from({length:34},(_,t)=>[t,t,t]), ...Array.from({length:3},(_,s)=>Array.from({length:7},(_,r)=>[s*9+r,s*9+r+1,s*9+r+2])).flat()];
function oracle(hand, fixed) {
  const count = hand.reduce((a,b)=>a+b,0), targetSize = count % 3 === 1 ? count+1 : count;
  const needed = (targetSize-2)/3, target = empty(); let best = Infinity;
  function visit(start, left, missing) {
    if (missing >= best) return;
    if (!left) { best = missing; return; }
    for (let g = start; g < groups.length; g++) {
      const added = []; let extra = 0, legal = true;
      for (const tile of groups[g]) {
        if (target[tile]+fixed[tile] >= 4) { legal = false; break; }
        if (target[tile] >= hand[tile]) extra++;
        target[tile]++; added.push(tile);
      }
      if (legal) visit(g, left-1, missing+extra);
      for (const tile of added) target[tile]--;
    }
  }
  for (let pair = 0; pair < 34; pair++) {
    if (fixed[pair] > 2) continue;
    target[pair] = 2; visit(0, needed, Math.max(0,2-hand[pair])); target[pair] = 0;
  }
  return best-1;
}
let seed = 20261022;
const random = max => { seed=(Math.imul(seed,1664525)+1013904223)>>>0; return seed%max; };
test("120 deterministic short hands match independent complete-target enumeration", () => {
  for (const size of [1,2,4,5,7,8]) for (let sample=0; sample<20; sample++) {
    const c=context(), fixed=empty();
    const numMelds=random(Math.floor((14-size)/3)+1);
    for (let m=0; m<numMelds; m++) {
      let tiles, type;
      do { const g=random(groups.length); tiles=[...groups[g]]; type=g<34?"pong":"chow"; if(type==="pong"&&random(3)===0){tiles.push(tiles[0]);type=random(2)?"kong-open":"kong-concealed";} } while (tiles.some(t=>fixed[t]+tiles.filter(x=>x===t).length>4));
      c.melds.push({id:String(m),type,tiles}); for(const t of tiles)fixed[t]++;
    }
    const hand=empty(); for(let n=0;n<size;){const t=random(34);if(hand[t]+fixed[t]<4){hand[t]++;n++;}}
    const actual=calculateShanten(hand,c);
    assert.equal(actual.minimum,oracle(hand,fixed),JSON.stringify({hand,c}));
    if(size%3===1) assert.equal(actual.minimum===0,findWaits(hand,c).length>0);
    else assert.equal(actual.minimum===-1,analyzeWin(hand,c,false).structuralWin);
  }
});

test("special distances match independent pair counting and orphan targets", () => {
  const terminals=[0,8,9,17,18,26,27,28,29,30,31,32,33];
  for(let sample=0;sample<150;sample++) {
    const hand=empty(), size=13+sample%2;for(let n=0;n<size;){const t=random(34);if(hand[t]<4){hand[t]++;n++;}}
    const value=calculateShanten(hand,context());
    assert.equal(value.sevenPairs,6-hand.reduce((n,c)=>n+Math.floor(c/2),0));
    const orphanCost=Math.min(...terminals.map(pair=>terminals.reduce((n,t)=>n+Math.max(0,(t===pair?2:1)-hand[t]),0)))-1;
    assert.equal(value.orphans,orphanCost);
  }
});

test("full-size generated legal wins and waits agree with the original win solver", () => {
  for(let sample=0; sample<120; sample++) {
    let hand;
    do {
      hand=empty();const pair=random(34);hand[pair]=2;
      for(let m=0;m<4;m++) for(const tile of groups[random(groups.length)])hand[tile]++;
    } while(hand.some(n=>n>4));
    assert.equal(calculateShanten(hand,context()).standard,-1);
    assert.equal(analyzePosition(hand,context()).mode,"win");
    const present=hand.flatMap((n,t)=>n?[t]:[]), remove=present[random(present.length)];hand[remove]--;
    assert.equal(calculateShanten(hand,context()).standard,0);
    const result=analyzeEfficiency(hand,context());
    assert.deepEqual(result.draws.map(d=>d.tile),findWaits(hand,context()).map(w=>w.tile));
  }
});

test("browser worker message contract returns win before any discard results", async () => {
  const previous=globalThis.self;let response;
  try {
    globalThis.self={postMessage(value){response=value;}};
    await import("../lib/efficiency.worker.ts");
    globalThis.self.onmessage({data:{action:"position",hand:counts([0,1,2,9,10,11,22,22]),context:context()}});
    assert.equal(response.result.mode,"win");assert.equal(response.result.options,undefined);
    assert.equal(response.result.win.groups.reduce((n,g)=>n+g.tiles.length,0),8);
    globalThis.self.onmessage({data:{action:"position",hand:screenshot(),context:context()}});
    assert.equal(response.result.options[0].discard,17);assert.equal(response.result.options[0].outs,33);
  } finally { if(previous===undefined)delete globalThis.self;else globalThis.self=previous; }
});
