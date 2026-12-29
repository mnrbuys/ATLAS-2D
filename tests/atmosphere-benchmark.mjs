// Optional native Canvas smoke and CPU comparison. Requires @napi-rs/canvas.
import {createRequire} from "node:module";
import {writeFileSync} from "node:fs";
import assert from "node:assert/strict";
import {makeClouds} from "../src/render/clouds.js";
import {makeWeatherEffects} from "../src/systems/Weather.js";
import {atmosphere} from "../src/render/atmosphere.js";

const {createCanvas}=createRequire(import.meta.url)("@napi-rs/canvas");
globalThis.window={devicePixelRatio:1};
globalThis.document={hidden:false,createElement:()=>Object.assign(createCanvas(1,1),{setAttribute(){}})};
const width=960,height=540,zoom=2;
const camera={width,height,zoom,projection:[1,0,0,1],reducedMotion:false,
  bounds:()=>[0,0,width/zoom,height/zoom],screenAt:(x,y)=>[x*zoom,y*zoom]};
const terrain={index:()=>0,land:[1],elevation:[15],moisture:[.8],lakeDistance:[500],
  coast:[140],streamDistance:[12]};
const layers=[];
const parent={appendChild:canvas=>layers.push(canvas)};
const clouds=makeClouds(parent,terrain);
const effects=makeWeatherEffects(parent);
const gallery=createCanvas(width,height*3), ctx=gallery.getContext("2d");
let now=0;
for(const [i,type] of ["clear","storm","snow"].entries()){
  const local={type,strength:i===0?0:1};
  const air=atmosphere([7,8,1][i],.5,local);
  clouds.resize(width,height);
  effects.resize(width,height);
  function frame(){
    now+=50;
    clouds.draw(camera,now,false,false,air);
    effects.draw(local,now,.05,true,air.wind);
    for(const layer of layers)layer.getContext("2d").getImageData(10,10,1,1);
  }
  for(let n=0;n<35;n++)frame();
  const samples=[];
  for(let n=0;n<5;n++){
    const start=performance.now();
    for(let j=0;j<12;j++)frame();
    samples.push((performance.now()-start)/12);
  }
  console.log(type,samples.sort((a,b)=>a-b)[2].toFixed(2),"ms per overlay paint");
  ctx.fillStyle="#647953";
  ctx.fillRect(0,i*height,width,height);
  for(const [j,canvas] of layers.entries()){
    const data=canvas.getContext("2d").getImageData(0,0,canvas.width,canvas.height).data;
    assert.equal(data.some((x,k)=>k%4===3&&x>0),j===0||i>0);
    ctx.drawImage(canvas,0,i*height,width,height);
  }
}
if(process.argv[2])writeFileSync(process.argv[2],gallery.toBuffer("image/png"));
