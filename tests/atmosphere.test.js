import test from "node:test";
import assert from "node:assert/strict";
import {atmosphere, makeMist, mistWeight} from "../src/render/atmosphere.js";
import {paintEmbers, paintGlow} from "../src/render/firelight.js";
import {makeBakerySurface} from "../src/render/bakery-art.js";
import {castShadow} from "../src/render/building-shadow.js";
import {makeClouds} from "../src/render/clouds.js";
import {makeWeatherEffects} from "../src/systems/Weather.js";

const clear = Object.freeze({type:"clear",strength:0});
const wetland = {land:[1],elevation:[15],coast:[100],lakeDistance:[80],
  streamDistance:[0],moisture:[.8],index:()=>0};

function canvasFixture(t) {
  const records=[];
  const createElement=()=>{
    const calls=[];
    const gradient={addColorStop(){}};
    const ctx = new Proxy({createRadialGradient:()=>gradient, createLinearGradient:()=>gradient},
      {get:(obj,k)=>obj[k]??((...args)=>calls.push([k,...args]))});
    const canvas={getContext:()=>ctx,setAttribute(){},calls};
    records.push(canvas);
    return canvas;
  };
  globalThis.window={devicePixelRatio:2};
  globalThis.document={createElement,hidden:false};
  t.after(()=>{delete globalThis.window;delete globalThis.document;});
  return {records,createElement,container:{appendChild(){}}};
}

test("weather and annual seasons blend through every month boundary",()=>{
  for (let m=1;m<=12;m++) {
    assert.deepEqual(atmosphere(m,1,clear),atmosphere(m%12+1,0,clear));
  }
  const summer=atmosphere(7,.5,clear);
  assert.ok(atmosphere(11,.5,clear).mist>summer.mist);
  assert.ok(atmosphere(7,.5,{type:"storm",strength:1}).wind>summer.wind);
  assert.equal(atmosphere(1,.5,{type:"snow",strength:1}).mist,1);
});

test("fog settles in wet valleys, avoiding peaks and open sea",()=>{
  const sample=overrides=>mistWeight({...wetland,...overrides},5,10);
  assert.ok(sample({})>sample({streamDistance:[200]}));
  assert.equal(sample({elevation:[530]}),0);
  assert.equal(sample({land:[0]}),0);
  assert.equal(sample({index:()=>-1}),0);
});

test("fog reuses a bounded bank across drift and small pans, then follows the camera",t=>{
  const {records,createElement}=canvasFixture(t);
  const ink=createElement().getContext();
  let probes=0,left=0;
  const camera={width:600,height:400,zoom:.2,bounds:()=>[left,0,left+600,400],
    screenAt:(x,y)=>[x-left,y]};
  const mist=makeMist({...wetland,index:()=>{probes++;return 0;}});
  mist(ink,camera,0,1);
  assert.equal(probes,0);
  camera.zoom=1;
  mist(ink,camera,0,1);
  const count=probes;
  assert.ok(count>0);
  left=30;
  mist(ink,camera,10,1);
  assert.equal(probes,count);
  left=500;
  mist(ink,camera,12,1);
  assert.equal(probes,count*2);
  assert.equal(records.length,5);
});

test("still skies stay idle, but accept a weather change and a camera move",t=>{
  const {container,records}=canvasFixture(t);
  const sky=makeClouds(container,wetland);
  const camera={width:600,height:400,zoom:1,reducedMotion:true,
    projection:[1,0,0,1],bounds:()=>[0,0,600,400],screenAt:(x,y)=>[x,y]};
  sky.resize(600,400);
  const air=atmosphere(10,.5,clear);
  sky.draw(camera,0,false,false,air);
  const count=records[0].calls.length;
  sky.draw(camera,100,false,false,air);
  assert.equal(records[0].calls.length,count);
  sky.draw(camera,200,false,true,atmosphere(10,.5,{type:"rain",strength:1}));
  assert.ok(records[0].calls.length>count);
  sky.draw(camera,300,true,true,air);
  assert.equal(records[0].calls.filter(([op])=>op==="clearRect").length,3);
});

test("weather batches precipitation into three paths and clears after the front",t=>{
  const {container,records}=canvasFixture(t);
  const weather=makeWeatherEffects(container);
  weather.resize(1920,1080);
  const calls=records[0].calls;
  weather.draw({type:"rain",strength:1},0,0,false);
  assert.equal(calls.filter(([k])=>k==="stroke").length,3);
  weather.draw({type:"snow",strength:1},100,0,false);
  assert.equal(calls.filter(([k])=>k==="arc").length,310);
  assert.equal(calls.filter(([k])=>k==="fill").length,3);
  weather.draw(clear,200,0,false);
  assert.equal(calls.at(-1)[0],"clearRect");
});

test("bakery fire is anchored only on visible oven mouths, including snow",t=>{
  canvasFixture(t);
  for (const rotation of [0,1,2,3]) {
    const site={u0:0,v0:0,u1:.5,v1:.5,type:"bakery",rotation};
    const {effects,left,top,width,height}=makeBakerySurface(site,false,0);
    assert.deepEqual(makeBakerySurface(site,true,0).effects,effects);
    assert.equal(!!effects.forge,rotation===0||rotation===3);
    if(effects.forge){
      const [x,y]=effects.forge;
      assert.ok(x>=left && x<=left+width && y>=top && y<=top+height);
    }
  }
});

test("local firelight has a bounded flicker and deterministic ember positions",()=>{
  function draw(seconds){
    const calls=[];
    const ink={};
    for(const op of ["circle","poly","ellipse","fill"]) ink[op]=(...args)=>{calls.push([op,...args]);return ink;};
    paintGlow(ink,[4,3]);
    paintEmbers(ink,ink,[4,3],seconds,.3);
    assert.ok(ink.alpha>=.59 && ink.alpha<=1);
    return calls;
  }
  assert.deepEqual(draw(0),draw(0));
  assert.notDeepEqual(draw(0),draw(.7));
});

test("fixed southeast penumbra grows with height over the same contact footprint",t=>{
  const {createElement}=canvasFixture(t);
  const sample=height=>{
    const c=createElement();
    castShadow(c.getContext(),[[-4,0],[0,-2],[4,0],[0,2]],height);
    return c.calls;
  };
  const low=sample(3),tall=sample(9);
  assert.deepEqual(low.slice(0,8),tall.slice(0,8));
  const direction=calls=>calls.find(([op])=>op==="translate").slice(1);
  assert.ok(direction(tall).every((v,i)=>v>direction(low)[i] && direction(low)[i]>0));
});
