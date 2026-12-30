import { hash } from "../math.js";
import { project } from "../world/grid.js";
import { treeStage } from "../systems/Forestry.js";
import { paintFoliage } from "./foliage-sprites.js";
import { foliageDepth } from "./depth-foliage.js";

// Reuse a canopy across growth stages. The feet remain fixed while the
// crown and contact shadow scale up in the building depth layer.
const size = [0,4.5,8,12,16,21];
function texture(pixi,tree,variant,season,lod,stage) {
  const canvas=document.createElement("canvas");
  const r=lod===0?2:1;
  canvas.width=96*r;canvas.height=104*r;
  const c=canvas.getContext("2d");
  c.scale(r,r);
  const oval=(x,y,w,h,colour)=>{
    c.beginPath();c.ellipse(x,y,w,h,0,0,Math.PI*2);c.fillStyle=colour;c.fill();
  };
  if (stage>0) {
    oval(56,93,33,9,"#1b231d30");
    oval(50,93,19,6,"#19251a4a");
    paintFoliage(c,{x:48,y:93,size:96,species:tree.species,variant,season},lod===0);
  } else {
    oval(48,93,30,9,"#513c2977");
    c.fillStyle="#553922";c.fillRect(38,78,20,15);
    oval(48,78,11,5,"#d2ae72");
    oval(48,78,6,3,"#996c43");
  }
  return {texture:pixi.Texture.from(canvas,true)};
}

export function updateWoodlot(pixi,view,field,tick,season,lod,cache,memory,buildings) {
  let changed=false;
  if (!view.trees) {
    view.trees=field.trees.map(tree=>{
      const [x,y]=project(...tree.at);
      const n=hash(x*4,y*4,175);
      const sprite=new pixi.Sprite();
      sprite.anchor.set(.5,93/104);
      sprite.position.set(x,y);
      const piece={tree,sprite,shared:true,frames:[],depth:foliageDepth(x,y,buildings),
        variant:4+Math.floor(n*5)*2,scale:.83+n*.36};
      view.pieces.push(piece);
      return piece;
    });
  }
  for (const piece of view.trees) {
    const {tree,sprite,variant}=piece,stage=treeStage(tree,tick);
    if (stage===piece.stage) continue;
    changed=true;
    piece.stage=stage;
    sprite.visible=stage!==0;
    if (!sprite.visible) continue;
    const key=stage>0?["tree",tree.species,variant,season,lod].join("/"):"ground/"+stage+"/"+lod;
    if (piece.key!==key) {
      const asset=cache.acquire(key,()=>texture(pixi,tree,variant,season,lod,stage));
      if (piece.frames.length) memory.release(piece.frames[0]);
      piece.frames=[asset.texture];
      sprite.texture=asset.texture;
      piece.key=key;
    }
    sprite.width=stage>0?size[stage]*piece.scale:6;
    sprite.height=sprite.width*104/96;
  }
  return changed;
}
