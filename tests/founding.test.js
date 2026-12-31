import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { world } from "./settlement-fixture.js";
import { serializeGame, applyGame } from "../src/systems/SaveGame.js";
import { squareCentre } from "../src/systems/hamlet.js";
import { project } from "../src/world/grid.js";
import { COUNTRYSIDE_ZOOM, DETAIL_THRESHOLD, TERRAIN_FADE_END } from "../src/config.js";
import { Camera } from "../src/camera/camera.js";
import { createHud } from "../src/ui/hud.js";
import { createFounding } from "../src/ui/Founding.js";

class Element extends EventTarget {
  value="";
  dataset={};
  children=[];
  style={setProperty(){}};
  classList={
    names:new Set(),
    add(name){this.names.add(name);},
    remove(name){this.names.delete(name);},
    toggle(name,on){if(on)this.add(name);else this.remove(name);},
  };
  append(...items){this.children.push(...items);}
  prepend(item){this.children.unshift(item);}
  replaceChildren(...items){this.children=items;}
  setAttribute(key,value){this[key]=value;}
  getAttribute(key){return this[key];}
  querySelectorAll(){return [];}
  querySelector(key){return this[key]??=new Element();}
  showModal(){this.open=true;}
  close(){this.open=false;}
  select(){}
  setCustomValidity(value){this.validationMessage=value;}
  reportValidity(){}
  fire(name){this.dispatchEvent(new Event(name,{cancelable:true}));}
}

// Use the production HUD, camera and village save format with a synthetic
// district boundary and deterministic road checks.
function setup(game){
  const html=readFileSync(new URL("../index.html",import.meta.url),"utf8");
  const ids=new Map([...html.matchAll(/ id="([^"]+)"/g)].map(m=>[m[1],new Element()]));
  const el=id=>ids.get(id);
  globalThis.HTMLCanvasElement=class {};
  globalThis.window=new EventTarget();
  globalThis.document=Object.assign(new EventTarget(),{
    body:new Element(),getElementById:el,createElement:()=>new Element(),
    querySelectorAll:selector=>selector==="[data-place]" ?
      [...el("labels").children,...el("places").children].filter(n=>n.dataset.place) : [],
  });
  const camera=new Camera({matches:false},{matches:true});
  camera.resize(1080,760);
  const hud=createHud(camera,[],[],[],[{id:"other",name:"Other",kind:"Town",icon:"house",x:0,y:0}]);
  const boundary=camera.x+10;
  const renderer={subregionAt:x=>({name:x>boundary?"East":"West"})};
  const roads=[];
  let grant;
  const founding=createFounding({...game,camera,hud,map:el("map"),renderer,
    buildings:{validate:()=>({})},
    roadManager:{plan:()=>({reason:""}),place:points=>{roads.push(points);return {};}},
    buildMenu:{grant(type,options){grant=options;}},
  });
  return {el,camera,hud,renderer,roads,founding,finish:()=>grant.onPlaced()};
}

test("zoom, cross districts, reject water, cancel or name a site and return home after reload",()=>{
  const game=world();
  const {el,camera,renderer,roads,founding,finish}=setup(game);
  founding.begin();
  camera.flyTo(camera.x,camera.y,3);
  camera.snapToTarget();
  founding.districtsLoaded();
  assert.equal(founding.stage,"site");
  assert.equal(founding.save().district,"West");
  assert.equal(el("founding-preview").hidden,false);
  founding.refresh([700,400]);
  assert.equal(founding.save().district,"East");
  el("founding-back").fire("click");
  camera.snapToTarget();
  founding.refresh(null);
  assert.equal(founding.stage,"district");
  assert.equal(el("founding-preview").hidden,true);
  camera.flyTo(camera.x,camera.y,3);
  camera.snapToTarget();
  founding.refresh(null);
  const find=renderer.subregionAt;
  renderer.subregionAt=()=>null;
  founding.pickAt(720,400);
  assert.ok(el("founding-preview").classList.names.has("blocked"));
  assert.ok(!el("name-settlement").open);
  renderer.subregionAt=find;
  founding.pickAt(400,400);
  assert.ok(el("name-settlement").open);
  const input=el("settlement-name"), suggestion=input.value;
  assert.ok(suggestion);
  el("randomise-name").fire("click");
  assert.notEqual(input.value,suggestion);
  el("name-settlement").fire("cancel");
  assert.ok(!el("name-settlement").open);
  founding.pickAt(680,400);
  el("move-square").fire("click");
  assert.equal(roads.length,0);
  assert.equal(game.population.villages.length,0);
  founding.pickAt(410,400);
  input.value="  ";
  el("name-form").fire("submit");
  assert.ok(input.validationMessage);
  assert.equal(roads.length,0);
  input.value="  Oak Hollow  ";
  input.fire("input");
  el("name-form").fire("submit");
  assert.equal(roads.length,1);
  assert.equal(founding.village.residents.length,8);
  assert.equal(founding.village.name,"Oak Hollow");
  assert.equal(el("founding-preview").hidden,true);
  finish();
  const data=JSON.parse(JSON.stringify(serializeGame({...game,camera,founding:founding.save()})));
  const copy=world();
  assert.deepEqual(applyGame(data,copy),[]);
  const loaded=setup(copy);
  loaded.founding.restore(data.founding,copy.population.villages.find(v=>v.square));
  assert.equal(loaded.founding.village.name,"Oak Hollow");
  assert.equal(loaded.el("places").children[0].dataset.place,"player-home");
  loaded.hud.focusPlace("other");
  loaded.hud.resetCamera();
  loaded.camera.snapToTarget();
  loaded.hud.update(0,1,null,null,false);
  assert.deepEqual([loaded.camera.x,loaded.camera.y],project(...squareCentre(data.founding.square)));
  const banner=loaded.el("labels").children.find(n=>n.dataset.place==="player-home");
  assert.equal(banner.hidden,true);
  for (const [zoom,hidden] of [[DETAIL_THRESHOLD,false],[TERRAIN_FADE_END,false],
    [TERRAIN_FADE_END-.01,true],[COUNTRYSIDE_ZOOM,false],[DETAIL_THRESHOLD+.01,true]]) {
    loaded.camera.flyTo(loaded.camera.x,loaded.camera.y,zoom);
    loaded.camera.snapToTarget();
    loaded.hud.update(0,1,null,null,false);
    assert.equal(banner.hidden,hidden,"Home banner at zoom "+zoom);
  }
  assert.equal(banner.children[1].textContent,"Oak Hollow");
  assert.equal(banner["aria-pressed"],"true");
});
