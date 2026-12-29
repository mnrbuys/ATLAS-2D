import test from "node:test";
import assert from "node:assert/strict";
import { hedgeDepth, hedgeCuts, mergeHedgeCuts, walkerHedgeDepth } from "../src/systems/hedge-depth.js";
import { project } from "../src/world/grid.js";

for (const b of [[2.5,2],[2,2.5]]) {
  test("feet determine which side of a sloped hedge is visible toward "+b,()=>{
    const a=[2,2], zIndex=hedgeDepth(a,b,[]);
    const piece={start:project(...a),end:project(...b),sprite:{zIndex}};
    for(const t of [.15,.5,.95]){
      const point=a.map((v,i)=>v+(b[i]-v)*t);
      const [x,y]=project(...point);
      const base=(point[0]+point[1])*100;
      assert.ok(walkerHedgeDepth(x,y+1,base+6.25,[piece])>zIndex);
      assert.ok(walkerHedgeDepth(x,y-1,base-6.25,[piece])<zIndex);
    }
  });
}
test("building-adjusted gates respect feet and leave distant walkers unchanged",()=>{
  const pieces=[{start:[0,10],end:[8,10],sprite:{zIndex:500.002}}];
  assert.ok(walkerHedgeDepth(4,11,500.001,pieces)>500.002);
  assert.ok(walkerHedgeDepth(4,9,510,pieces)<500.002);
  assert.equal(walkerHedgeDepth(20,11,300,pieces),300);
  assert.equal(walkerHedgeDepth(4,28,300,pieces),300);
});

// A cottage at u 2..2.5, v 2..2.5 sorts at 500.
const cottage={type:"cottage",u0:2,v0:2,u1:2.5,v1:2.5};

test("a hedge running past the back of a building stays behind it",()=>{
  // Its far end sorts deeper than the cottage, which used to drag the whole
  // piece over the roof.
  assert.ok(hedgeDepth([1.9,1.5],[1.9,3.5],[cottage])<500);
});
test("a short hedge in front of a building is lifted above it",()=>{
  assert.ok(hedgeDepth([2.6,2],[2.6,2.2],[cottage])>500);
  assert.ok(hedgeDepth([2,2.6],[2.4,2.6],[cottage])>500);
});
test("a hedge behind a building's back edge sorts below it",()=>{
  assert.ok(hedgeDepth([2,1.9],[2.5,1.9],[cottage])<500);
});
test("buildings whose art cannot reach the piece are ignored",()=>{
  const far={type:"cottage",u0:20,v0:2,u1:20.5,v1:2.5};
  assert.equal(hedgeDepth([1.9,1.5],[1.9,3.5],[far]),hedgeDepth([1.9,1.5],[1.9,3.5],[]));
});
test("flat sites such as pastures do not affect hedge depth",()=>{
  const pasture={type:"cow-pasture",u0:2,v0:2,u1:2.5,v1:2.5};
  assert.equal(hedgeDepth([1.9,1.5],[1.9,3.5],[pasture]),hedgeDepth([1.9,1.5],[1.9,3.5],[]));
});
test("diagonal buildings are judged against their real outline",()=>{
  // A diamond footprint centred on (3,3); its front corner sorts at 650.
  const diamond={type:"cottage",u0:2.5,v0:2.5,u1:3.5,v1:3.5,poly:[[3,2.5],[3.5,3],[3,3.5],[2.5,3]]};
  // A run passing behind its back corner: behind, even though its far end sorts deeper.
  assert.ok(hedgeDepth([1,2.4],[5,2.4],[diamond])<650);
  // Just outside the front-right face: in front.
  assert.ok(hedgeDepth([3.4,3.4],[3.6,3.2],[diamond])>650);
});
test("pieces are cut where they pass a nearby footprint's corners",()=>{
  const cuts=hedgeCuts([1.9,1.5],[1.9,3.5],[cottage]);
  assert.ok(cuts.length>=2);
  for(const t of cuts) assert.ok(t>0&&t<1);
  // The part that runs behind the cottage, between its back and left corners, sorts below it.
  const edges=[0,...cuts,1], a=[1.9,1.5], b=[1.9,3.5];
  const behind=edges.slice(0,-1).map((t,i)=>[[a[0],a[1]+(b[1]-a[1])*t],[a[0],a[1]+(b[1]-a[1])*edges[i+1]]])
    .find(([p,q])=>p[1]<=2&&q[1]>=2.3);
  assert.ok(behind && hedgeDepth(...behind,[cottage])<500);
  assert.deepEqual(hedgeCuts([1.9,1.5],[1.9,3.5],[{...cottage,u0:40,u1:40.5}]),[]);
});

test("extra hedge cuts skip gateways and slivers but keep regular cuts",()=>{
  // A 4-tile side with regular cuts every 1 tile and a gate spanning 0.45..0.55.
  const merged=mergeHedgeCuts([0,.25,.5,.75],[.1,.26,.5,.52,.9,.995],[[.45,.55]],4);
  assert.deepEqual(merged,[0,.1,.25,.5,.75,.9]);
});
