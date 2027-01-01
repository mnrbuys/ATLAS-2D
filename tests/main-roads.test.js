import test from "node:test";
import assert from "node:assert/strict";
import { COUNTRYSIDE_ZOOM, DETAIL_THRESHOLD } from "../src/config.js";
import { mainRoadOverlay } from "../src/render/realm-borders.js";
import { RoadManager } from "../src/systems/RoadManager.js";

function map() {
  const roads = new RoadManager();
  const points = [[0,0], [4,1], [9,3], [10,8]];
  const road = {from:"bath", to:"bristol", points};
  const sections = points.slice(1).map((end,i)=>({road, points:[points[i],end],
    minX:points[i][0], minY:points[i][1], maxX:end[0], maxY:end[1]}));
  for (const section of sections) roads.sections.add(section);
  roads.sections.add({road:{source:{}}, points:[[9,3],[9,4]]});
  const draw = mainRoadOverlay(roads);
  function render(zoom) {
    const lines = [], markers = [], widths = [];
    const ink = {beginPath(){}, moveTo(){}, arc(x,y){markers.push([x,y]);}, fill(){},
      stroke(){widths.push(this.lineWidth);}};
    draw(ink, {zoom,screenAt:(x,y)=>[x*zoom,y*zoom]}, paths=>{
      for(const path of paths)lines.push(path.points);
    });
    return {lines,markers,widths};
  }
  return {render,roads,sections};
}

test("atlas and countryside highlight the inter-town route, leaving local streets and settlement art alone",()=>{
  const {render,sections} = map();
  const lines = sections.map(s=>s.points);
  const atlas = render(.01);
  assert.deepEqual(atlas.lines,lines);
  assert.deepEqual(atlas.markers,[[0,0],[.1,.08]]);
  assert.ok(atlas.widths[0]>atlas.widths[1] && atlas.widths[1]>=1);
  const countryside = render(COUNTRYSIDE_ZOOM);
  assert.deepEqual(countryside.lines,lines);
  assert.deepEqual(countryside.markers,[]);
  assert.deepEqual(render(DETAIL_THRESHOLD).lines,lines);
  assert.deepEqual(render(DETAIL_THRESHOLD+.01).lines,[]);
});

test("a road cut leaves the surviving sections visible without drawing across the gap",()=>{
  const {render,roads,sections} = map();
  roads.demolish(sections[1]);
  for(const zoom of [.01,COUNTRYSIDE_ZOOM])
    assert.deepEqual(render(zoom).lines,[sections[0].points,sections[2].points]);
});
