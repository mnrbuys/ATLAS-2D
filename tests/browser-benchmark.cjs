const { chromium } = require('playwright');
const fs = require('node:fs');
(async () => {
  fs.mkdirSync('benchmark-results', { recursive: true });
  const browser = await chromium.launch({headless:true,args:['--disable-dev-shm-usage']});
  const page = await browser.newPage({viewport:{width:1440,height:900},deviceScaleFactor:1});
  const errors=[];
  page.on('pageerror', error=>errors.push(error.message));
  const response=await page.goto('http://<scrubbed-url-domain>/index.html?perf=1',{waitUntil:'domcontentloaded',timeout:60000});
  if(!response.ok())throw Error(`HTTP ${response.status()}`);
  await page.waitForTimeout(20000);
  const state=await page.evaluate(()=>({notice:document.getElementById('notice')?.textContent,noticeHidden:document.getElementById('notice')?.hidden,monitor:!!document.getElementById('atlas-perf-monitor'),timings:globalThis.atlasPerformanceTimings?.getTimings?.()||[]}));
  await page.screenshot({path:'benchmark-results/atlas-smoke.png',fullPage:true});
  if(errors.length)throw Error('Browser errors: '+errors.join(' | '));
  if(!state.noticeHidden)throw Error('Atlas did not finish loading: '+state.notice);
  if(!state.monitor)throw Error('Performance monitor missing with ?perf=1');
  if(!state.timings.some(x=>x.name==='Total frame CPU'&&x.samples>0))throw Error('Game loop timing not recorded');
  // This measures a reproducible idle start-page scene, not settlement performance.
  const result={scenario:'idle start page, 1440x900, DPR 1, headless Chromium, 20 s warmup',timestamp:new Date().toISOString(),timings:state.timings,errors};
  fs.writeFileSync('benchmark-results/results.json',JSON.stringify(result,null,2));
  console.log(JSON.stringify(result,null,2));
  await browser.close();
})().catch(error=>{console.error(error);process.exitCode=1;});
