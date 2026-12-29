import {Samples} from "./performance-stats.js";
export const profiling=new URLSearchParams(globalThis.location?.search).get("perf")==="1";
const phases=new Map();
const cadence=new Samples();
let start=null,last=null,readScene;
function record(name,ms){
  if(!phases.has(name))phases.set(name,new Samples());
  phases.get(name).add(ms);
}
export function beginFrame(now){
  if(!profiling||document.hidden)return;
  start=performance.now();
  if(last!==null&&now>last)cadence.add(now-last);
  last=now;
}
export function measure(name,callback){
  if(start===null)return callback();
  const t=performance.now();
  try{return callback();}finally{record(name,performance.now()-t);}
}
export function endFrame(){
  if(start!==null)record("Total frame CPU",performance.now()-start);
  start=null;
}
export function getTimings(){
  return Array.from(phases,([name,series])=>({name,...series.summary()}));
}
export function resetTimings(){
  phases.clear();cadence.clear();start=last=null;
}
export function setSceneReader(fn){readScene=fn;}
export function snapshot(){
  const interval=cadence.summary();
  return {timestamp:new Date().toISOString(),fps:interval.averageMs?1000/interval.averageMs:null,
    interval,timings:getTimings(),scene:readScene?.()??null,
    heapMiB:performance.memory?.usedJSHeapSize/1048576||null};
}
export const historyMs=()=>cadence.recent(150);
if(profiling){
  document.addEventListener("visibilitychange",resetTimings);
  globalThis.atlasPerformanceTimings={getTimings,resetTimings,snapshot};
}
