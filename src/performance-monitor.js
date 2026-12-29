// Opt-in baseline diagnostics. Import once from the browser console.
// This measures browser frame cadence, not the CPU cost of the Atlas renderer.
const existing = document.getElementById('atlas-perf-monitor');
if (existing) existing.remove();
const samples = [];
let last = 0, raf = 0, timer = 0, observer, slow = 0, stopped = false;
const panel = document.createElement('aside');
panel.id = 'atlas-perf-monitor';
panel.setAttribute('aria-label', 'Atlas performance monitor');
panel.style.cssText = 'position:fixed;z-index:99999;right:12px;top:12px;max-width:min(340px,calc(100vw - 24px));padding:12px 14px;background:#18231fee;color:#f2f0de;border:1px solid #a4a68a;border-radius:9px;font:12px/1.5 system-ui,sans-serif;box-shadow:0 4px 18px #0008';
const title = document.createElement('strong'); title.textContent = 'Atlas 2D | Performance baseline';
const readout = document.createElement('pre'); readout.style.cssText = 'white-space:pre-wrap;margin:8px 0;font:inherit'; readout.setAttribute('aria-live','off');
const copy = document.createElement('button'); copy.type='button'; copy.textContent='Copy snapshot';
const close = document.createElement('button'); close.type='button'; close.textContent='Close';
for(const button of [copy,close]) button.style.cssText='padding:5px 9px;margin-right:8px;cursor:pointer';
panel.append(title,readout,copy,close); document.body.append(panel);
let lastReport='';
function percentile(sorted,p){return sorted.length ? sorted[Math.min(sorted.length-1,Math.ceil(sorted.length*p)-1)] : 0;}
function report(){
  const sorted=[...samples].sort((a,b)=>a-b);
  const avg=sorted.length ? sorted.reduce((a,b)=>a+b,0)/sorted.length : 0;
  const heap=performance.memory?.usedJSHeapSize;
  const chunks=document.getElementById('chunks')?.textContent?.trim()||'n/a';
  const zoom=document.getElementById('zoom-value')?.textContent?.trim()||'n/a';
  const lod=document.getElementById('map')?.dataset.lod||'n/a';
  lastReport=[`Browser RAF cadence: ${avg?(1000/avg).toFixed(1):'n/a'} FPS`, `Frame interval avg: ${avg.toFixed(1)} ms`, `Frame interval p95: ${percentile(sorted,.95).toFixed(1)} ms`, `Frame interval p99: ${percentile(sorted,.99).toFixed(1)} ms`, `Long tasks since activation (>50 ms): ${slow}`, `Zoom: ${zoom} | terrain LOD: ${lod}`, `Visible chunks (HUD): ${chunks}`, `JS heap: ${heap!=null?(heap/1048576).toFixed(1)+' MiB':'unavailable'}`, `Sample frames: ${sorted.length}`, 'RAF cadence is not Atlas render CPU time.'].join('\n');
  readout.textContent=lastReport;
}
function tick(now){
  if(stopped)return;
  if(document.hidden){last=0;raf=requestAnimationFrame(tick);return;}
  if(last){const dt=now-last;if(dt>0&&dt<1000){samples.push(dt);if(samples.length>600)samples.shift();}}
  last=now;raf=requestAnimationFrame(tick);
}
function onVisibility(){last=0;samples.length=0;}
document.addEventListener('visibilitychange',onVisibility);
try{observer=new PerformanceObserver(list=>{for(const entry of list.getEntries())if(entry.duration>=50)slow++;});observer.observe({entryTypes:['longtask']});}catch{}
function stop(){if(stopped)return;stopped=true;cancelAnimationFrame(raf);clearInterval(timer);observer?.disconnect();document.removeEventListener('visibilitychange',onVisibility);panel.remove();}
// Removing the panel, including on repeated import, also stops its observers.
const removalObserver=new MutationObserver(()=>{if(!panel.isConnected){removalObserver.disconnect();stop();}});
removalObserver.observe(document.body,{childList:true});
raf=requestAnimationFrame(tick);timer=setInterval(report,1000);report();
copy.addEventListener('click',async()=>{const text=`${new Date().toISOString()}\n${lastReport}`;try{await navigator.clipboard.writeText(text);copy.textContent='Copied';}catch{console.info('Atlas performance snapshot:\n'+text);copy.textContent='See console';}setTimeout(()=>{if(!stopped)copy.textContent='Copy snapshot';},1500);});
close.addEventListener('click',stop);
