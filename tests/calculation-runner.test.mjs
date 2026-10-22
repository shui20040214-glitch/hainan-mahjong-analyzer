import assert from "node:assert/strict";
import test from "node:test";
import { setTimeout as delay } from "node:timers/promises";
import { startCalculation } from "../lib/calculation-runner.ts";
import { executeAnalysis } from "../lib/analysis-request.ts";
const empty=()=>Array(34).fill(0);
const counts=tiles=>{const h=empty();for(const t of tiles)h[t]++;return h;};
const context=()=>({seatWind:"east",roundWind:"east",flowers:[],melds:[],visible:empty()});
const request=()=>({action:"position",hand:counts([1,1,2,10,11,11,12,17]),context:context()});
function fakeWorker() {
  return { onmessage:null,onerror:null,onmessageerror:null,terminated:0,sent:0,
    postMessage(){this.sent++;},terminate(){this.terminated++;} };
}
function fallbackResult(input, factory, timeout=2500) {
  return new Promise(resolve=>startCalculation(input,factory,resolve,timeout));
}

test("Worker unavailable or constructor denied falls back to the same result", async()=>{
  for(const factory of [()=>null,()=>{throw new Error("SecurityError: Worker blocked");}]) {
    const input=request(), reply=await fallbackResult(input,factory);
    assert.deepEqual(reply.result,executeAnalysis(input));
    assert.equal(reply.result.options[0].discard,17);assert.equal(reply.result.options[0].outs,33);
  }
});

test("the seven-tile position in the reported screenshot computes without Worker",async()=>{
  const input={...request(),hand:counts([1,2,10,11,11,12,17])};
  const reply=await fallbackResult(input,()=>{throw new Error("constructor blocked");});
  assert.equal(reply.result.mode,"waiting");
  assert.equal(reply.result.efficiency.shanten.minimum,1);
  assert.ok(reply.result.efficiency.draws.length>0);
});

test("postMessage errors terminate the created worker and use local calculation",async()=>{
  const worker=fakeWorker();worker.postMessage=()=>{throw new Error("cannot send");};
  const reply=await fallbackResult(request(),()=>worker);
  assert.ok(reply.result);assert.equal(worker.terminated,1);
  assert.equal(worker.onmessage,null);assert.equal(worker.onerror,null);
});

test("asynchronous worker error and messageerror both fall back",async()=>{
  for(const eventName of ["onerror","onmessageerror"]){
    const worker=fakeWorker();let pending;
    const result=new Promise(resolve=>{pending=startCalculation(request(),()=>worker,resolve);});
    let prevented=false;
    worker[eventName]({preventDefault(){prevented=true;}});
    const reply=await result;
    assert.ok(reply.result);assert.equal(worker.terminated,1);
    if(eventName==="onerror")assert.equal(prevented,true);
    pending();
  }
});

test("silent worker timeout falls back and late responses cannot replace the result",async()=>{
  const worker=fakeWorker(), replies=[];let done;
  const result=new Promise(resolve=>{done=resolve;});
  const cancel=startCalculation(request(),()=>worker,reply=>{replies.push(reply);done(reply);},1);
  const lateMessage=worker.onmessage,lateError=worker.onerror;
  const reply=await result;
  assert.equal(reply.result.options[0].outs,33);assert.equal(worker.terminated,1);
  lateMessage({data:{result:{mode:"stale"}}});lateError({preventDefault(){}});
  await delay(5);
  assert.equal(replies.length,1);cancel();
});

test("successful worker results clear the watchdog and terminate the worker",async()=>{
  const worker=fakeWorker(),replies=[];
  const cancel=startCalculation(request(),()=>worker,reply=>replies.push(reply),1);
  worker.onmessage({data:{result:{mode:"worker-result"}}});
  await delay(10);
  assert.equal(replies.length,1);assert.equal(replies[0].result.mode,"worker-result");
  assert.equal(worker.terminated,1);cancel();
});

test("null and empty array are accepted as completed worker results",async()=>{
  for(const value of [null,[]]){
    const worker=fakeWorker(),replies=[];
    const cancel=startCalculation(request(),()=>worker,reply=>replies.push(reply),1);
    worker.onmessage({data:{result:value}});
    await delay(5);assert.deepEqual(replies,[{result:value}]);cancel();
  }
});

test("malformed or error worker messages fall back once",async()=>{
  for(const data of [null,{}, {error:"worker failed"}]){
    const worker=fakeWorker();const result=fallbackResult(request(),()=>worker);
    const onmessage=worker.onmessage;
    onmessage({data});onmessage({data});
    assert.equal((await result).result.options[0].outs,33);assert.equal(worker.terminated,1);
  }
});

test("cancelling a queued fallback does not compute or deliver a reply",async()=>{
  let accessed=false,replied=false;
  const input={...request(),get hand(){accessed=true;throw new Error("must not calculate");}};
  const cancel=startCalculation(input,()=>null,()=>{replied=true;});cancel();
  await delay(10);assert.equal(accessed,false);assert.equal(replied,false);
});

test("cancelled worker cannot reply or fall back on a subsequent error",async()=>{
  const worker=fakeWorker();let replied=false;
  const cancel=startCalculation(request(),()=>worker,()=>{replied=true;},1);
  const onmessage=worker.onmessage,onerror=worker.onerror;
  cancel();onmessage({data:{result:{mode:"stale"}}});onerror({preventDefault(){}});
  await delay(5);assert.equal(replied,false);assert.equal(worker.terminated,1);
});

test("all request actions preserve results and original known counts in fallback",async()=>{
  const original=request(),hand=[...original.hand];hand[17]--;
  const inputs=[original,
    {...original,hand:counts([0,1,2,9,10,11,22,22])},
    {...original,action:"draw",hand,tile:1,known:original.hand},
    {...original,action:"improvements",hand,known:original.hand},
    {...original,hand:empty()},
    {...original,action:"improvements",hand:empty()}
  ];
  for(const input of inputs)assert.deepEqual((await fallbackResult(input,()=>null)).result,executeAnalysis(input));
  const win=await fallbackResult(inputs[1],()=>null);
  assert.equal(win.result.mode,"win");assert.equal(win.result.options,undefined);
});

test("local execution failure produces a single actionable error",async()=>{
  const reply=await fallbackResult({...request(),hand:null},()=>null);
  assert.equal(reply.result,undefined);assert.match(reply.error,/重新录入/);
  assert.doesNotMatch(reply.error,/更换|换用|Web Worker/);
});
