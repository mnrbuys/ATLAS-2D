// Opt-in, read-only baseline monitor. Import from the browser console:
// import('./src/performance-monitor.js')
// Does not alter the simulation, game renderer or save data.
const samples=[];
let last=0,frames=0,slow=0,interval=0,observer;
const panel=document.createElement('aside');
panel.id='atlas-perf-monitor';
panel.setAttribute('aria-label','Atlas performance monitor');
panel.style.cssText='position:fixed;z-index:99999;right:12px;top:12px;max-width:min(320px,calc(100vw - 24px));padding:12px 14px;background:#18231fee;color:#f2f0de;border:1px solid #a4a68a;border-radius:9px;font:12px/1.5 system-ui,sans-serif;box-shadow:0 4px 18px #0008';
const title=document.createElement('strong');title.textContent='Atlas 2D | Performance baseline';
const readout=document.createElement('pre');readout.style.cssText='white-space:pre-wrap;margin:8px 0;font:inherit';readout.setAttribute('aria-live','off');
const button=document.createElement('button');button.type='button';button.textContent='Copy snapshot';button.style.cssText='padding:5px 9px;margin-right:8px;cursor:pointer';
const close=document.createElement('button');close.type='button';close.textContent='Close';close.style.cssText='padding:5px 9px;cursor:pointer';
panel.append(title,readout,button,close);document.body.append(panel);
let lastReport='';
const percentile=(a,p)=>a.length?a[Math.min(a.length-1,Math.floor((a.length-1)*p))]:0;
function report(){
  const sorted=[...samples].sort((a,b)=>a-b);
  const mean=sorted.length?sorted.reduce((a,b)=>a+b,0)/sorted.length:0;
  const fps=mean?1000/mean:0;
  const memory=performance.memory?.usedJSHeapSize;
  const chunks=document.getElementById('chunks')?.textContent?.trim()||'n/a';
  const zoom=document.getElementById('zoom-value')?.textContent?.trim()||'n/a';
  const lod=document.getElementById('map')?.dataset.lod||'n/a';
  lastReport=`FPS (observed): ${fps.toFixed(1)}\nFrame interval avg: ${mean.toFixed(1)} ms\nFrame interval p95: ${percentile(sorted,.95).toFixed(1)} ms\nFrame interval p99: ${percentile(sorted,.99).toFixed(1)} ms\nLong tasks (>50ms): ${slow}\nZoom: ${zoom} | terrain LOD: ${lod}\nVisible chunks (HUD): ${chunks}\nJS heap: ${memory?(memory/1048576).toFixed(1)+' MiB':'unavailable'}\nSample frames: ${sorted.length}\nNote: interval is not CPU render time.`;
  readout.textContent=lastReport;
}
function tick(now){
  if(document.hidden){last=0;frames=requestAnimationFrame(tick);return;}
  if(last){const dt=now-last;if(dt>0&&dt<1000){samples.push(dt);if(samples.length>600)samples.shift();}}
  last=now;frames=requestAnimationFrame(tick);
}
try{observer=new PerformanceObserver(list=>{for(const entry of list.getEntries())if(entry.duration>=50)slow++;});observer.observe({entryTypes:['longtask']});}catch{}
frames=requestAnimationFrame(tick);
interval=setInterval(report,1000);report();
button.addEventListener('click',async()=>{
  const text=`${new Date().toISOString()}\n${lastReport}`;
  try{await navigator.clipboard.writeText(text);button.textContent='Copied';setTimeout(()=>button.textContent='Copy snapshot',1500);}
  catch{console.info('Atlas performance snapshot:\n'+text);button.textContent='See console';}
});
close.addEventListener('click',()=>{cancelAnimationFrame(frames);clearInterval(interval);observer?.disconnect();panel.remove();});
