import test from "node:test";
import assert from "node:assert/strict";
import {Samples,chunkStats} from "../src/performance-stats.js";

test("rolling percentiles retain stalls and order after wrap",()=>{
  const frames=new Samples(4);
  for(const x of [2,10,20,50,1200,NaN,-1])frames.add(x);
  assert.deepEqual(frames.recent(3),[20,50,1200]);
  assert.deepEqual(frames.summary(),{samples:4,averageMs:320,p95Ms:1200,p99Ms:1200,
    worstMs:1200,atLeast50ms:2,over33ms:2});
  frames.clear();assert.equal(frames.summary().samples,0);
});
test("counts active, cached and seasonal terrain pixels once",()=>{
  const sprite={texture:{source:{pixelWidth:512,pixelHeight:512}}};
  const layer={active:new Map([[1,sprite]]),inactive:new Map([[2,sprite]])};
  assert.deepEqual(chunkStats({layers:[layer],seasons:new Map([["winter",{layers:[layer]}]])}),
    {active:2,cached:2,terrainMiB:4});
});
test("profiling is opt-in, can be reset, and drops hidden intervals",async()=>{
  const off=await import("../src/performance-timings.js");
  off.beginFrame(1);off.endFrame();assert.deepEqual(off.getTimings(),[]);
  globalThis.location={search:"?perf=1"};
  globalThis.document=new EventTarget();
  try{
    const perf=await import("../src/performance-timings.js?enabled");
    for(const t of [20,40,60]){
      perf.beginFrame(t);assert.equal(perf.measure("phase",()=>7),7);perf.endFrame();
    }
    assert.equal(perf.snapshot().fps,50);
    assert.equal(perf.getTimings()[0].samples,3);
    document.dispatchEvent(new Event("visibilitychange"));
    perf.beginFrame(12000);perf.endFrame();
    assert.equal(perf.snapshot().interval.samples,0);
    perf.resetTimings();assert.deepEqual(perf.getTimings(),[]);
  }finally{delete globalThis.document;delete globalThis.location;delete globalThis.atlasPerformanceTimings;}
});
