import { hash } from "../math.js";
import { project } from "../world/grid.js";
import { FRUIT, matureAt, harvestAt } from "../systems/Orchards.js";
import { DAYS_PER_MONTH } from "../systems/Calendar.js";
import { foliageDepth } from "./depth-foliage.js";

const colours={
  apple:["#8b271f","#df5131"],pear:["#ac7920","#f1cf57"],
  plum:["#432948","#9763a5"],cherry:["#741c30","#cb2340"],
};
const leaf=["#314426","#3e572b","#517136","#6e883d","#92a948","#b3bc62"];
const gold=["#5c4527","#775327","#96612b","#b47731","#d09a3a","#e3b654"];

// A shared sprite is rooted at (64,112). Keep the ground, shadow, bark
// and individual clusters of fruit on the same depth plane as the trunk.
function paint(pixi,crop,variant,phase,lod) {
  const canvas=document.createElement("canvas"), r=[1,.625,.375][lod];
  canvas.width=canvas.height=128*r;
  const c=canvas.getContext("2d");
  c.scale(r,r);
  c.translate(64,112);
  const dot=(x,y,a,b,col,angle=0)=>{
    c.fillStyle=col;c.beginPath();c.ellipse(x,y,a,b,angle,0,Math.PI*2);c.fill();
  };
  const line=(x,y,u,v,w,col)=>{
    c.strokeStyle=col;c.lineWidth=w;c.beginPath();c.moveTo(x,y);c.lineTo(u,v);c.stroke();
  };
  c.lineCap="round";
  const random=(i,k)=>hash(variant+39,i,k+201);
  const fruit=(x,y,s)=>{
    const [dark,bright]=colours[crop];
    dot(x+.5,y+1,s+.6,s+.6,dark);
    dot(x,y,s,s,bright);
    if(crop==="pear")dot(x,y-s*.72,s*.69,s*.88,bright);
    if(!lod)dot(x-s*.35,y-s*.47,s*.32,s*.29,"#fff7c5b0");
  };
  if(phase==="baskets"){
    for(let i=0;i<3;i++){
      const x=[0,-21,19][i],y=[-14,-1,1][i];
      dot(x+6,y,23,7,"#27251972");
      c.fillStyle="#7c4c2a";c.fillRect(x-17,y-19,34,18);
      for(let j=0;j<3;j++)dot(x,y-j*6,17,5,"#b3844d");
      dot(x,y-18,18,6,"#e2b567");dot(x,y-18,15,4,"#684426");
      for(let j=0;j<9;j++)fruit(x+(j%5-2)*5,y-20+random(i,j)*6,3.6);
    }
  }else if(phase==="stake"){
    dot(0,0,33,12,"#523c2980");
    line(0,0,0,-28,6,"#68462c");line(-1,-27,-1,-15,3,"#d9ae76");
  }else{
    const bare=phase==="winter", palette=phase==="autumn"?gold:leaf;
    const lean=variant*2-3;
    dot(17,-1,39,12,"#20261839");dot(3,0,18,7,"#20211355");
    for(const sign of [-1,1])line(0,-7,sign*8,0,4,"#493728");
    line(0,-1,lean,-42,7,"#473321");line(-1,-3,lean-1,-40,3,"#91704a");
    const clusters=[];
    for(let i=0;i<9;i++){
      const a=i*2.4+variant*.68,d=i<6?1:.55;
      const x=lean+Math.cos(a)*d*(crop==="pear"?21:30);
      const y=-62+Math.sin(a)*d*(crop==="pear"?29:22)+random(i,1)*8;
      line(lean,-26-i,x*.62,y+16,4,"#543c27");
      line(x*.62,y+16,x,y,2.8,"#63452e");
      if(bare)for(const sign of [-1,1]){
        line(x,y,x+sign*11,y-13,1.9,"#614837");
        line(x+sign*5,y-7,x+sign*14,y-9,1.3,"#756048");
        line(x*.62-1,y+15,x-1,y,.95,"#f9f4dc");
      }
      clusters.push([x,y]);
    }
    if(!bare)for(const [i,[x,y]] of clusters.entries()){
      dot(x,y,19,16,palette[0]);
      for(let j=0;j<13;j++){
        const a=j*2.4,dx=Math.cos(a)*14,dy=Math.sin(a)*12;
        dot(x+dx,y+dy,7+random(i,j)*4,7,palette[Math.round(2-dy/9-dx/18)]);
      }
      const n=[115,44,12][lod];
      for(let j=0;j<n;j++){
        const a=j*2.4,d=Math.sqrt(random(i,j+22))*19;
        const u=Math.cos(a)*d,v=Math.sin(a)*d*.81;
        const shade=Math.min(5,Math.max(0,Math.floor(2+random(i,j+105)*3-(u+v)*.11)));
        dot(x+u,y+v,2.8+lod,1.65+lod,palette[shade],a);
        if(phase==="bloom" && j%6===0)
          dot(x+u,y+v,2.6,2.3,j%12 ? "#fff3de" : crop==="cherry"?"#f6a5b2":"#eac1ac");
      }
      if(phase==="fruit")for(let j=0;j<4;j++){
        const u=x+random(i,j+170)*26-13,v=y+random(i,j+180)*22-9;
        line(u,v,u+2,v-6,1.2,"#52401e");
        fruit(u,v,crop==="cherry"?2.8:3.65);
        if(crop==="cherry")fruit(u+4,v+1,2.55);
      }
    }
  }
  return {texture:pixi.Texture.from(canvas,true)};
}

function spriteAt(pixi,view,at,buildings) {
  const [x,y]=project(...at), sprite=new pixi.Sprite();
  sprite.anchor.set(.5,112/128);
  sprite.position.set(x,y);
  const piece={sprite,shared:true,frames:[],depth:foliageDepth(x,y,buildings)};
  view.pieces.push(piece);
  return piece;
}

export function updateOrchard(pixi,view,field,tick,frost,lod,cache,memory,buildings) {
  // Growth and seasons only need a daily refresh. Worker actions and
  // granary deliveries still change the visible fruit immediately.
  const day=Math.floor(tick);
  if(view.day===day && view.revision===field.treeRevision && view.produce===field.produce)return false;
  view.day=day;
  view.revision=field.treeRevision;
  view.produce=field.produce;
  const kind=FRUIT[field.crop];
  if(!view.orchard){
    view.orchard=field.trees.map(tree=>spriteAt(pixi,view,tree.at,buildings));
    view.baskets=spriteAt(pixi,view,field.pile,buildings);
  }
  const month=Math.floor(tick/DAYS_PER_MONTH)%12+1;
  let changed=false;
  function show(piece,phase,variant,size){
    const key=["orchard",field.crop,variant,phase,lod].join("/");
    if(piece.key!==key){
      const asset=cache.acquire(key,()=>paint(pixi,field.crop,variant,phase,lod));
      if(piece.frames.length)memory.release(piece.frames[0]);
      piece.frames=[asset.texture];
      piece.sprite.texture=asset.texture;
      piece.key=key;
      changed=true;
    }
    if(piece.size!==size){
      piece.sprite.width=piece.sprite.height=piece.size=size;
      changed=true;
    }
  }
  for(const [i,tree] of field.trees.entries()){
    const piece=view.orchard[i];
    if(!kind || tree.planted==null){show(piece,"stake",0,4);continue;}
    const mature=matureAt(tree,kind);
    const growth=Math.min(1,Math.floor(8*(tick-tree.planted)/(mature-tree.planted))/8);
    const phase=frost || month===12 || month<=2 ? "winter" : harvestAt(tree,kind,tick)<=tick ? "fruit"
      : tick>=mature && (month===4 || month===5) ? "bloom" : month>=10 ? "autumn" : "leaf";
    show(piece,phase,i%4,(4.6+10*growth)*(.95+.1*hash(field.id,i,23)));
  }
  if(view.baskets.sprite.visible!==!!field.produce){
    view.baskets.sprite.visible=!!field.produce;
    changed=true;
  }
  if(field.produce)show(view.baskets,"baskets",0,8+Math.min(3,field.produce/3));
  return changed;
}
