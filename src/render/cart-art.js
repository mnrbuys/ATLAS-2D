// A cart is an optional visual representation of a real, existing delivery.
// No simulation task, path, speed, capacity or save data is changed.
import { structureSurface } from "./building-art.js";
import { mix } from "../math.js";
import { BUILDINGS } from "../systems/BuildingManager.js";

export function cartCargo(task) {
  if(task?.merchantCart)return "crates";
  if(!task||task.slaughter||task.unloading||!task.action?.startsWith("Carrying"))return null;
  let load=(task.haul||task.feed||task.forestry)?task.load:task.field&&task.bin&&!task.row?Math.min(6,task.field.produce):0;
  const capacity=BUILDINGS[task.bin?.type]?.capacity;
  if(task.field&&Number.isFinite(capacity)&&task.bin?.inventory?.output){
    load=Math.min(load,Math.max(0,capacity-Object.values(task.bin.inventory.output).reduce((sum,n)=>sum+n,0)));
  }
  if(!(load>=4))return null;
  const item=(task.item??task.field?.product??"").toLowerCase();
  return /log|plank|firewood|shingle|wood/.test(item)?"timber":/ore|stone|clay|iron/.test(item)?"stone":
    /grain|barley|wheat|flour|flax|malt|oat|rye/.test(item)?"sacks":"crates";
}

export function cartPose(task,reduced=false) {
  const cargo=cartCargo(task),path=task?.path,travel=task?.travel;
  if(!cargo||!path||!Number.isFinite(travel)||travel>=path.length-1)return null;
  if(!task.merchantCart&&(path.length<4||travel<.65||travel>=path.length-1-.05))return null;
  // Follow a short distance behind the worker along the actual route,
  // including bends and ramps, rather than cutting across corners.
  const i=Math.floor(travel),a=path[i],b=path[i+1];
  const worker=task.position??a.map((x,j)=>mix(x,b[j],travel-i));
  let point=worker,remaining=2.45;
  for(let k=i;k>=0;k--){
    const previous=path[k],length=Math.hypot(point[0]-previous[0],point[1]-previous[1]);
    if(length>=remaining){
      point=point.map((x,j)=>mix(x,previous[j],remaining/length));
      remaining=0;break;
    }
    remaining-=length;point=previous;
  }
  if(remaining>0)return null;
  const dx=worker[0]-point[0],dy=worker[1]-point[1];
  if(Math.hypot(dx,dy)<1)return null;
  return {cargo,at:point,heading:(Math.round(Math.atan2(dy,dx)/Math.PI*4)+8)%8,
    frame:reduced||task.blocked?0:Math.floor(travel*5)%4};
}

export function paintCart(cargo,heading,frame,lod=3){
  return structureSurface([-4,-4,4,3],c=>{
    const angle=heading*Math.PI/4,dx=Math.cos(angle),dy=Math.sin(angle),nx=-dy,ny=dx;
    const at=(l,s,z=0)=>[l*dx+s*nx,l*dy+s*ny-z];
    const poly=(colour,points)=>{c.beginPath();points.forEach((p,i)=>i?c.lineTo(...p):c.moveTo(...p));c.closePath();c.fillStyle=colour;c.fill();};
    const line=(colour,width,...points)=>{c.beginPath();points.forEach((p,i)=>i?c.lineTo(...p):c.moveTo(...p));c.strokeStyle=colour;c.lineWidth=width;c.stroke();};
    const oval=(colour,x,y,rx,ry)=>{c.beginPath();c.ellipse(x,y,rx,ry,0,0,Math.PI*2);c.fillStyle=colour;c.fill();};
    c.lineCap=c.lineJoin="round";
    c.save();c.rotate(angle);oval("#28332336",-.1,.12,1.7,.85);c.restore();
    const far=ny>=0?-.96:.96,near=-far;
    function wheel(side){
      const rim=Array.from({length:17},(_,i)=>{const t=i*Math.PI/8;return at(-.16+Math.cos(t)*.78,side,.83+Math.sin(t)*.78);});
      line("#47372c",.22,...rim);line("#a6895e",.10,...rim);
      for(let i=0;i<6;i++){const t=i*Math.PI/3+frame*Math.PI/12;line("#795e43",.12,at(-.16,side,.83),at(-.16+Math.cos(t)*.68,side,.83+Math.sin(t)*.68));}
      oval("#514433",...at(-.16,side,.83),.13,.14);
    }
    wheel(far);
    for(const s of [-.63,.63])line("#62482d",.19,at(-1.25,s,1.06),at(2.25,s*.54,1.43));
    for(const s of [-.63,.63])line("#b29260",.075,at(-1.25,s,1.12),at(2.25,s*.54,1.49));
    poly("#69503a",[at(-1.28,-.85,1),at(1.10,-.85,1),at(1.10,.85,1),at(-1.28,.85,1)]);
    poly("#9b754d",[at(-1.28,-.85,1.15),at(1.10,-.85,1.15),at(1.10,.85,1.15),at(-1.28,.85,1.15)]);
    if(cargo==="timber"){
      for(let i=0;i<4;i++){
        const s=-.60+i*.38;line("#62472e",.39,at(-1.38,s,1.52),at(1.22,s,1.52));
        line("#b18c58",.14,at(-1.36,s,1.66),at(1.16,s,1.66));
      }
      for(const l of [-.6,.55])line("#ddc698",.08,at(l,-.78,1.41),at(l,.78,1.70));
    }else if(cargo==="sacks"||cargo==="stone"){
      for(let l of [-.74,.01,.74])for(let s of [far*.45,near*.45]){
        const [x,y]=at(l,s,1.49);
        oval(cargo==="sacks"?"#877456":"#575b53",x,y,.45,.37);
        oval(cargo==="sacks"?"#c9b589":"#a4a79d",x-.055,y-.10,.36,.28);
        if(cargo==="sacks")line("#78684b",.08,[x-.14,y-.25],[x+.14,y-.24]);
      }
    }else{
      for(const l of [-.72,.25]){
        poly("#b99660",[at(l,-.68,1.87),at(l+.7,-.68,1.87),at(l+.7,.68,1.87),at(l,.68,1.87)]);
        poly("#876442",[at(l,near*.70,1.15),at(l+.7,near*.70,1.15),at(l+.7,near*.70,1.87),at(l,near*.70,1.87)]);
        line("#5e4934",.09,at(l,-.05,1.88),at(l+.7,-.05,1.88));
      }
    }
    poly("#765436",[at(-1.33,near*.87,1.05),at(1.15,near*.87,1.05),at(1.15,near*.87,1.45),at(-1.33,near*.87,1.45)]);
    line("#bd9a68",.11,at(-1.33,near*.87,1.47),at(1.15,near*.87,1.47));
    wheel(near);
  },lod>=3?4:2);
}
