import {snapshot,historyMs,resetTimings,profiling} from "./performance-timings.js";

function mount(){
  const panel=document.createElement("aside");
  panel.id="atlas-perf-monitor";
  panel.setAttribute("aria-label","Atlas performance monitor");
  panel.style.cssText="position:fixed;z-index:99999;right:12px;top:12px;width:min(320px,calc(100vw - 24px));max-height:85vh;overflow:auto;box-sizing:border-box;padding:14px;background:#102821f5;color:#efe7cd;border:1px solid #9f936c;border-radius:8px;font:13px/1.55 system-ui;box-shadow:0 5px 24px #0006";
  const add=(tag,text="")=>{
    const node=document.createElement(tag);node.textContent=text;panel.append(node);return node;
  };
  const heading=add("strong","Atlas · Waiting for first frame");
  const graph=add("canvas");graph.width=300;graph.height=62;
  graph.style.cssText="width:100%;display:block;margin-top:9px;background:#0a1b17";
  graph.setAttribute("aria-label","Last 150 frame intervals with guides at 16.7 and 33.3 milliseconds");
  const ctx=graph.getContext("2d");
  const body=add("pre");
  body.style.cssText="white-space:pre-wrap;margin:7px 0 12px;font:12px/1.55 monospace;color:inherit";
  let tasks=null,observer,since=performance.now();
  try{
    if(PerformanceObserver.supportedEntryTypes.includes("longtask")){
      observer=new PerformanceObserver(list=>{
        for(const e of list.getEntries())if(e.startTime>=since&&!document.hidden)tasks++;
      });
      observer.observe({entryTypes:["longtask"]});tasks=0;
    }
  }catch{}
  let capture=null;
  function cancel(){
    clearTimeout(capture);capture=null;
    record.textContent="Record 30 s";
  }
  function reset(){
    cancel();
    since=performance.now();resetTimings();
    if(tasks!==null)tasks=0;
  }
  function read(){return {...snapshot(),longTasks:tasks,elapsedMs:performance.now()-since};}
  function render(){
    if(document.hidden)return;
    const {fps,interval,timings,scene,heapMiB}=read();
    const fmt=x=>x==null?"—":x.toFixed(1);
    const cpu=timings.find(t=>t.name==="Total frame CPU");
    heading.textContent=scene?fmt(fps)+" FPS · "+fmt(cpu?.p95Ms)+" ms CPU p95":"Atlas · Loading";
    ctx.clearRect(0,0,300,62);
    ctx.fillStyle="#436159";
    for(const y of [29,45])ctx.fillRect(0,y,300,1);
    historyMs().forEach((ms,i)=>{
      ctx.fillStyle=ms>=50?"#ff8870":ms>1000/30?"#e9bc66":"#76d7b3";
      ctx.fillRect(i*2,62-Math.min(62,ms),1.6,Math.min(62,ms));
    });
    if(!scene)return;
    const cost=name=>fmt(timings.find(t=>t.name===name)?.p95Ms);
    body.textContent=[
      "Frame interval · 16.7 / 33.3 ms guides",
      "p95 "+fmt(interval.p95Ms)+"   p99 "+fmt(interval.p99Ms)+"   max "+fmt(interval.worstMs),
      "≥50 ms "+interval.atLeast50ms+"   Long tasks "+(tasks??"—"),
      "CPU p95 (ms per call)",
      "Simulation "+cost("Simulation: villagers")+"  Fields "+cost("Terrain: fields"),
      "Chunks "+cost("Map: terrain chunks")+"  Buildings "+cost("Map: buildings"),
      "Animation "+cost("Renderer: animation")+"  People "+cost("Renderer: villagers"),
      "Zoom "+scene.zoom.toFixed(2)+"   LOD "+scene.tier+"   "+scene.backend,
      "Chunks "+scene.active+" active / "+scene.cached+" cached",
      "Terrain "+fmt(scene.terrainMiB)+" MiB est.  Heap "+fmt(heapMiB),
      "Textures "+fmt(scene.textureMiB)+" / "+scene.textureLimitMiB+" MiB est.",
      "Peak "+fmt(scene.peakTextureMiB)+" MiB · "+scene.textureEvictions+" evicted",
      "Visible · "+scene.buildings+" buildings / "+scene.villagers+" people",
      "Residents "+scene.population+"   Samples "+interval.samples,
      "Terrain startup "+(scene.terrainMs/1000).toFixed(2)+" s"
    ].join("\n");
  }
  function button(label,action){
    const b=add("button",label);b.type="button";b.onclick=action;
    b.style.cssText="padding:6px 8px;margin:2px;color:#fff4ce;background:#275043;border:1px solid #728e7d;font:12px system-ui;cursor:pointer";
    return b;
  }
  button("Reset",()=>{reset();render();});
  function save(){
    const url=URL.createObjectURL(new Blob([JSON.stringify(read(),null,2)],{type:"application/json"}));
    const a=document.createElement("a");a.href=url;a.download="atlas-"+Date.now()+".json";a.click();
    setTimeout(()=>URL.revokeObjectURL(url),1000);
  }
  button("Export JSON",save);
  const record=button("Record 30 s",()=>{
    if(capture){cancel();return;}
    if(!snapshot().scene)return;
    reset();record.textContent="Cancel recording";
    capture=setTimeout(()=>{cancel();save();},30000);
  });
  button("Copy",async e=>{
    const b=e.currentTarget,text=JSON.stringify(read());
    try{await navigator.clipboard.writeText(text);b.textContent="Copied";}
    catch{console.info(text);b.textContent="Console";}
    setTimeout(()=>b.textContent="Copy",1500);
  });
  button("Close",()=>panel.remove());
  document.body.append(panel);
  const timer=setInterval(render,1000);
  document.addEventListener("visibilitychange",reset);
  const cleanup=new MutationObserver(()=>{
    if(panel.isConnected)return;
    cancel();clearInterval(timer);observer?.disconnect();cleanup.disconnect();
    document.removeEventListener("visibilitychange",reset);
    delete globalThis.atlasBenchmark;
  });
  cleanup.observe(document.body,{childList:true});
  globalThis.atlasBenchmark={reset,read};
  render();
}
if(profiling)mount();
