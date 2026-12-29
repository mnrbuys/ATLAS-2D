const {chromium}=require("playwright");
const fs=require("node:fs");
const assert=require("node:assert/strict");
const base=process.env.ATLAS_URL||"http://127.0.0.1:8765/";
const duration=Number(process.env.ATLAS_SAMPLE_MS||30000);
const runs=Number(process.env.ATLAS_RUNS||1);
const scenes=[
  ["overview","",false],
  ["winchester","place=winchester&zoom=2",false],
  ["paused","place=winchester&zoom=2&speed=0",false],
  ["winchester-pan","place=winchester&zoom=4",true],
  ["dorset-pan","place=dorset-coast&zoom=4",true]
];
async function main(){
  assert(Number.isInteger(runs)&&runs>0&&duration>=1000);
  fs.mkdirSync("benchmark-results",{recursive:true});
  const browser=await chromium.launch({headless:true,args:["--disable-dev-shm-usage"]});
  const results=[];
  try{
    for(let run=1;run<=runs;run++)for(const [name,params,pan] of scenes){
      const page=await browser.newPage({viewport:{width:1440,height:900},deviceScaleFactor:1});
      const errors=[];
      page.on("pageerror",err=>errors.push(err.message));
      const response=await page.goto(new URL("index.html?perf=1&"+params,base).href,{waitUntil:"domcontentloaded",timeout:180000});
      assert(response.ok(),"Failed to load Atlas");
      await page.waitForFunction(()=>document.querySelector("#notice")?.hidden&&
        globalThis.atlasBenchmark?.read().scene?.pending===false,null,{timeout:180000,polling:500});
      const readyMs=await page.evaluate(()=>performance.now());
      await page.waitForTimeout(15000);
      const start=await page.evaluate(()=>{atlasBenchmark.reset();return atlasBenchmark.read().scene;});
      if(params)assert.equal(start.zoom,pan?4:2);
      if(pan)await page.keyboard.down("ArrowRight");
      await page.waitForTimeout(duration);
      if(pan)await page.keyboard.up("ArrowRight");
      const data=await page.evaluate(()=>atlasBenchmark.read());
      assert.deepEqual(errors,[]);
      assert(data.interval.samples>0&&data.timings.some(x=>x.name==="Total frame CPU"&&x.samples>0));
      assert(Number.isFinite(data.scene.terrainMiB));
      for(const sample of [start,data.scene]){
        assert(sample.textureMiB>0 && sample.peakTextureMiB>=sample.textureMiB);
        assert(sample.textureLimitMiB>0 && Number.isInteger(sample.textureEvictions));
        assert(sample.textureMiB<=sample.textureLimitMiB || sample.idleTextures===0,
          "Over budget with evictable textures");
      }
      const renders=data.scene.renders-start.renders;
      assert(Number.isInteger(renders)&&renders>=0&&renders<=data.interval.samples+1,
        "Expected at most one Pixi render per frame");
      if(name==="paused"){
        assert.equal(data.scene.speed,0);
        assert.equal(data.scene.tick,start.tick);
        assert(renders<=1,"Repeated Pixi draws in a settled paused view");
      }
      if(pan)assert.notEqual(data.scene.x,start.x,"Camera did not pan");
      results.push({run,name,browser:browser.version(),readyMs,start,...data});
      fs.writeFileSync("benchmark-results/results.json",JSON.stringify(results,null,2));
      console.log(name,JSON.stringify(data.interval));
      await page.screenshot({path:"benchmark-results/"+name+"-"+run+".png"});
      await page.close();
    }
  }finally{await browser.close();}
}
main().catch(e=>{console.error(e);process.exitCode=1;});
