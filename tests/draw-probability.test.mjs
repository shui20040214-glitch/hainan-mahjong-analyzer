import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import vm from "node:vm";
import ts from "typescript";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import * as probability from "../lib/draw-probability.ts";
import { analyzePosition, analyzeDiscardEfficiency, analyzeEfficiency, exploreDraw } from "../lib/mahjong-efficiency.ts";
import { knownCounts } from "../lib/hainan-mahjong.ts";
const empty = () => Array(34).fill(0);
const counts = tiles => { const hand=empty();for(const tile of tiles)hand[tile]++;return hand; };
const context = () => ({seatWind:"east",roundWind:"east",flowers:[],melds:[],visible:empty()});
const screenshot = () => counts([1,1,2,10,11,11,12,17]);

test("screenshot probabilities share denominator 128 and retain shanten-first ranking",()=>{
  const rows=analyzeDiscardEfficiency(screenshot(),context());
  assert.deepEqual(rows.map(r=>r.discard),[17,2,11,1,10,12]);
  assert.deepEqual(rows.map(r=>probability.formatProbability(r.probability)),["≈ 25.8%","≈ 22.7%","≈ 21.9%","≈ 10.2%","≈ 37.5%","≈ 34.4%"]);
  assert.ok(rows.every(r=>r.probability.unseen===128&&r.probability.rough));
  assert.ok(rows[4].probability.percent>rows[0].probability.percent);
});

test("initial discard and simulated next discard remain known; the draw reduces denominator",()=>{
  const original=screenshot(),hand=[...original];hand[17]--;
  const c=context(),known=knownCounts(original,c);
  assert.equal(analyzeEfficiency(hand,c,known).probability.unseen,128);
  const first=exploreDraw(hand,c,0,known).options.find(r=>r.discard===11);
  assert.equal(first.probability.unseen,127);assert.equal(first.outs,2);
  assert.equal(probability.formatProbability(first.probability),"≈ 1.6%");
  const second=exploreDraw(hand,c,1,known).options.find(r=>r.discard===11);
  assert.equal(second.probability.unseen,127);assert.equal(second.outs,11);
  assert.equal(probability.formatProbability(second.probability),"≈ 8.7%");
});

test("visible useful and non-useful tiles update numerator and denominator correctly",()=>{
  const c=context();c.visible[0]=1;
  const useful=analyzeDiscardEfficiency(screenshot(),c).find(r=>r.discard===17);
  assert.equal(useful.outs,32);assert.equal(useful.probability.unseen,127);
  assert.equal(useful.probability.percent,32/127*100);
  c.visible=empty();c.visible[31]=1;
  const unrelated=analyzeDiscardEfficiency(screenshot(),c).find(r=>r.discard===17);
  assert.equal(unrelated.outs,33);assert.equal(unrelated.probability.unseen,127);
  assert.equal(unrelated.probability.percent,33/127*100);
});

test("only explicitly recorded meld tiles are subtracted and complete records remove rough label",()=>{
  const c=context();
  assert.equal(analyzeDiscardEfficiency(screenshot(),c)[0].probability.unseen,128);
  c.melds=[{id:"r",type:"pong",tiles:[31,31,31]},{id:"g",type:"pong",tiles:[32,32,32]}];
  const result=analyzeDiscardEfficiency(screenshot(),c).find(r=>r.discard===17);
  assert.equal(result.probability.unseen,122);assert.equal(result.probability.rough,false);
  assert.equal(result.probability.percent,result.outs/122*100);
});

test("flowers do not change probability; each open or concealed kong subtracts four",()=>{
  const c=context();const before=analyzeDiscardEfficiency(screenshot(),c)[0].probability;
  c.flowers=[0,1,2,3,4,5,6,7];
  assert.deepEqual(analyzeDiscardEfficiency(screenshot(),c)[0].probability,before);
  for(const type of ["kong-open","kong-concealed"]){
    c.melds=[{id:"k",type,tiles:[31,31,31,31]},{id:"p",type:"pong",tiles:[32,32,32]}];
    const result=analyzeDiscardEfficiency(screenshot(),c).find(r=>r.discard===17);
    assert.equal(result.probability.unseen,121);assert.equal(result.probability.rough,false);
  }
});

test("exhausted waits are zero percent but no remaining denominator is unavailable",()=>{
  const c=context();c.visible[27]=3;
  const result=analyzeEfficiency(counts([27]),c);
  assert.equal(result.probability.unseen,132);assert.equal(result.probability.percent,0);
  assert.equal(probability.formatProbability(result.probability),"≈ 0.0%");
  const noUnknown=probability.estimateDrawProbability(0,Array(34).fill(4));
  assert.equal(noUnknown.unseen,0);assert.equal(noUnknown.percent,null);
  assert.equal(probability.formatProbability(noUnknown),"无法估算");
});

test("invalid estimator inputs never yield NaN, infinity, or misleading percentages",()=>{
  for(const known of [[],Array(34).fill(5),Array(34).fill(-1),Array(34).fill(NaN),Array(34).fill(0.5)])assert.equal(probability.estimateDrawProbability(5,known).percent,null);
  for(const outs of [-1,NaN,Infinity,137,0.5])assert.equal(probability.estimateDrawProbability(outs,empty()).percent,null);
  assert.equal(probability.estimateDrawProbability(136,empty()).percent,100);
});

test("fully concealed hands are estimated, not rough; winning screen invents no probability",()=>{
  const hand=counts([0,1,2,3,4,5,6,7,8,10,11,22,22]);
  const ready=analyzeEfficiency(hand,context());
  assert.equal(ready.probability.unseen,123);assert.equal(ready.probability.rough,false);
  hand[9]++;const win=analyzePosition(hand,context());
  assert.equal(win.mode,"win");assert.equal(win.efficiency,undefined);assert.equal(win.options,undefined);
});

test("labels distinguish next-draw completion, tenpai and shanten reduction",()=>{
  assert.equal(probability.probabilityLabel(0),"下次摸牌成牌");
  assert.equal(probability.probabilityLabel(1),"下次进听");
  assert.equal(probability.probabilityLabel(2),"下次降向听");
  assert.equal(probability.probabilityLabel(6),"下次降向听");
});

// Source-level React rendering (no browser automation) verifies user-visible
// labels and invalid/rough states without relying on worker/browser support.
const require=createRequire(import.meta.url);
const compiled=ts.transpileModule(readFileSync(new URL("../app/probability.tsx",import.meta.url),"utf8"),{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX}}).outputText;
const module={exports:{}};
vm.runInNewContext(compiled,{exports:module.exports,module,require:name=>name==="../lib/draw-probability"?probability:require(name)});
test("rendered probability shows approximation and explicit rough estimate, never an upper bound",()=>{
  const value=analyzeDiscardEfficiency(screenshot(),context())[0];
  const html=renderToStaticMarkup(React.createElement(module.exports.ProbabilityLine,{value}));
  assert.match(html,/下次进听/);assert.match(html,/≈ 25\.8%/);assert.match(html,/粗略估算/);assert.doesNotMatch(html,/≤/);
  const explanation=renderToStaticMarkup(React.createElement(module.exports.ProbabilityExplanation,{value}));
  assert.match(explanation,/33 张有效进张 ÷ 128/);assert.match(explanation,/不是概率上限/);assert.match(explanation,/下一张非花摸牌/);
});

test("rendered complete-information and zero-denominator states stay honest",()=>{
  const value=analyzeEfficiency(counts([0,1,2,3,4,5,6,7,8,10,11,22,22]),context());
  const html=renderToStaticMarkup(React.createElement(module.exports.ProbabilityLine,{value}));
  assert.match(html,/>估算</);assert.doesNotMatch(html,/粗略估算/);assert.match(html,/下次摸牌成牌/);
  value.probability={unseen:0,percent:null,rough:false};
  const unavailable=renderToStaticMarkup(React.createElement(module.exports.ProbabilityLine,{value}));
  assert.match(unavailable,/无法估算/);assert.doesNotMatch(unavailable,/NaN|Infinity|100\.0%/);
});
