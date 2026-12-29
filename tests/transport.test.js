import test from "node:test";
import assert from "node:assert/strict";
import {Road,ROAD_SURFACES} from "../src/world/roads.js";
import {makeRoadPainter,roadPlacementCell} from "../src/render/roads.js";
import {makeCellRoadPainter} from "../src/render/road-cell-painter.js";
import {wheelTrackProfile,roadSamples,paintWheelTracks,paintRoadsideDetails,roadPalette} from "../src/render/road-dressing.js";
import {cartCargo,cartPose,paintCart} from "../src/render/cart-art.js";
import {createVillagerRenderer} from "../src/render/villagers.js";
import {walkingAction,walkerFrame} from "../src/render/peasant-art.js";
import {TextureBudget} from "../src/render/texture-budget.js";
function recording(){
  const calls=[],gradient={addColorStop(){}},ctx=new Proxy({createLinearGradient:()=>gradient,createRadialGradient:()=>gradient,createPattern:()=>({setTransform(){}})},{
    get(t,k){return t[k]??((...args)=>calls.push([k,...args]));},
    set(t,k,v){calls.push([k,v]);t[k]=v;return true;}
  });
  return {width:0,height:0,getContext:()=>ctx,calls};
}
globalThis.document={createElement:recording};
globalThis.Path2D=class{
  calls=[];
  moveTo(...a){this.calls.push(["M",...a]);}
  lineTo(...a){this.calls.push(["L",...a]);}
  ellipse(...a){this.calls.push(["E",...a]);}
  rect(...a){this.calls.push(["R",...a]);}
  closePath(){this.calls.push(["Z"]);}
};
globalThis.DOMMatrix=class{scale(){return this;}};
const segment=(a,b,start=a)=>({p:[a,0],q:[b,0],nx:0,ny:1,start,roadSeed:42});
test("road wear uses route-distance samples and stays within the original width",()=>{
  for(const road of [Road.STONE,Road.GRAVEL,Road.MUD]){
    for(let d=0;d<200;d+=.23)for(const side of [-1,1]){
      const a=wheelTrackProfile(road,42,d,side,4),b=wheelTrackProfile(road,42,d+.01,side,4);
      assert.ok(Math.abs(a.center)+a.half<2);
      assert.ok(Math.abs(a.center-b.center)<.01);
      assert.equal(Math.sign(a.center),side);
    }
    assert.notDeepEqual(roadPalette(road,"winter"),roadPalette(road,"summer"));
  }
  const collect=segments=>{const result=[];for(const s of segments)roadSamples(s,1.65,351,(_x,_y,_dx,_dy,_nx,_ny,i,seed,d)=>result.push([i,seed,d]));return result;};
  assert.deepEqual(collect([segment(0,90)]),collect([segment(0,23.1),segment(23.1,54),segment(54,90)]));
});
test("low LOD omits decorative tracks and props, and verge clearance protects structures",()=>{
  const s=[segment(0,600)],canvas=recording(),ctx=canvas.getContext();
  paintWheelTracks(ctx,s,Road.GRAVEL,4,0,"winter");
  paintRoadsideDetails(ctx,s,Road.GRAVEL,4,0);
  assert.equal(canvas.calls.length,0);
  paintWheelTracks(ctx,s,Road.GRAVEL,4,2,"winter",()=>true);
  assert.ok(canvas.calls.filter(([k])=>k==="stroke").every(([,path])=>!path.calls.length));
  const ok=recording(),blocked=recording();
  let checks=0;
  paintRoadsideDetails(ok.getContext(),s,Road.GRAVEL,4,2,{clear:()=>{checks++;return true;}});
  paintRoadsideDetails(blocked.getContext(),s,Road.GRAVEL,4,2,{clear:()=>false});
  assert.ok(checks>0);
  assert.ok(ok.calls.length>blocked.calls.length);
});
test("decorated road and bridge rendering retains the original road geometry and speeds",()=>{
  const roads=[{surface:Road.STONE,points:[[-90,0],[100,0]]},{surface:Road.GRAVEL,points:[[-90,25],[100,25]]}];
  const water={distance:x=>Math.abs(x)-20};
  const plain=makeRoadPainter(roads,water),dressed=makeCellRoadPainter(roads,water);
  assert.deepEqual(plain.existing,dressed.existing);
  assert.equal(plain.existing[0].prepared.bridges.length,1);
  for(let x=-100;x<=100;x+=4){
    const cell=roadPlacementCell(x/64,-x/64,.125);
    assert.equal(dressed.occupies(cell),plain.occupies(cell));
    assert.equal(dressed.walkingSpeed(x,0),plain.walkingSpeed(x,0));
    assert.deepEqual(dressed.bridgeAt(x,0),plain.bridgeAt(x,0));
  }
  const canvas=recording();
  for(let tier=0;tier<=2;tier++)for(const season of ["summer","winter"]){
    dressed.paint(canvas.getContext(),[-100,-30,110,60],false,tier,season);
    dressed.paint(canvas.getContext(),[-100,-30,110,60],true,tier,season);
  }
  assert.ok(canvas.calls.length>100);
  assert.equal(ROAD_SURFACES[Road.STONE].villagerSpeed,1.5);
});
const haul={haul:true,action:"Carrying Barley",load:6,item:"Barley",path:[[0,0],[4,0],[8,0],[8,4],[12,4],[16,4]],travel:2.4,position:[8,1.6]};
test("carts represent real bulk deliveries and follow bends without altering tasks",()=>{
  assert.equal(cartCargo(haul),"sacks");
  assert.equal(cartCargo({...haul,item:"Logs"}),"timber");
  assert.equal(cartCargo({...haul,item:"Iron ore"}),"stone");
  for(const task of [{...haul,load:2},{...haul,unloading:.1},{...haul,action:"Fetching Barley"},{...haul,slaughter:true},{}])assert.equal(cartPose(task),null);
  const before=JSON.stringify(haul),pose=cartPose(haul);
  assert.ok(Math.abs(pose.at[0]-7.15)<1e-8);
  assert.equal(pose.at[1],0);assert.equal(pose.cargo,"sacks");
  assert.equal(cartPose(haul,true).frame,0);
  assert.equal(cartPose({...haul,blocked:true}).frame,0);
  assert.equal(JSON.stringify(haul),before);
  assert.equal(cartPose({...haul,travel:0}),null);
  assert.equal(cartPose({...haul,path:[[0,0],[4,0]]}),null);
  assert.equal(cartCargo({action:"Carrying",field:{produce:6,product:"Wheat"},bin:{}}),"sacks");
  assert.ok(walkingAction("CartPull"));
  assert.equal(walkerFrame(3,3,true,false,"CartPull"),-1);
});
test("cart cargo, heading and wheel poses are deterministic with stable anchors",()=>{
  const paints=[];
  for(const cargo of ["timber","stone","sacks","crates"])for(let heading=0;heading<8;heading++){
    const a=paintCart(cargo,heading,0),b=paintCart(cargo,heading,1);
    assert.deepEqual([a.left,a.top,a.width,a.height],[b.left,b.top,b.width,b.height]);
    assert.notDeepEqual(a.canvas.calls,b.canvas.calls);
    assert.deepEqual(a.canvas.calls,paintCart(cargo,heading,0).canvas.calls);
    paints.push(JSON.stringify(a.canvas.calls));
  }
  assert.equal(new Set(paints).size,32);
});
test("visible hauling cart shares the texture budget and releases on unloading or culling",()=>{
  const children=[];
  const layer={addChild(sprite){children.push(sprite);return sprite;}};
  class Sprite{
    anchor={set(){}};scale={set(){}};visible=true;
    position={set:(x,y)=>{this.x=x;this.y=y;}};
    destroy(){children.splice(children.indexOf(this),1);}
  }
  const pixi={Sprite,Texture:{from(canvas){return {width:canvas.width,height:canvas.height,source:{pixelWidth:canvas.width,pixelHeight:canvas.height},destroy(){}};}}};
  const path=Object.assign(()=>[],{revision:1,bridgeDisplay:(x,y)=>[x,y-2]});
  const memory=new TextureBudget({limit:0});
  const renderer=createVillagerRenderer(pixi,layer,path,null,memory);
  const task={...haul,travel:2.4,position:[8,1.6]};
  const person={id:1,key:1,age:25,gender:"Male",farmTask:task};
  const population={villages:[{u:0,v:0,residents:[person],sites:[]}],npcTowns:[]};
  const camera={zoom:4,x:0,y:0,width:100,height:100,bounds:()=>[-50,-50,50,50]};
  renderer.update(population,camera,1,true);
  assert.equal(children.length,2);assert.equal(memory.entries.size,2);
  assert.ok(Math.abs(children[1].x-7.15)<1e-8);assert.equal(children[1].y,-2);
  task.load=0;renderer.update(population,camera,2,true);
  assert.equal(children.length,1);assert.equal(memory.entries.size,1);
  task.load=6;renderer.update(population,camera,3,true);assert.equal(children.length,2);
  renderer.clear();assert.equal(children.length,0);assert.equal(memory.entries.size,0);
});
