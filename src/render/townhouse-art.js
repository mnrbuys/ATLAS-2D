import { buildingBounds, structureSurface } from "./building-art.js";
import { castShadow } from "./building-shadow.js";
import { architectureStyle } from "./architecture.js";
import { paintFieldstone } from "./fieldstone.js";
import { weatheredGable } from "./roof-weathering.js";
import { layout, door, windowOpening, mix, up, poly, line, oval, barrel } from "./brewing-art.js";
import { hovelAppearance } from "./hovel-art.js";
import { chimney, dormer, windowBox } from "./cottage-art.js";

export function townhouseFrame(type) {
  const small=type.startsWith("townhouse-3x3"), large=type.startsWith("townhouse-4x4");
  return {rect:[.075,.075,.925,.925], alongT:true, entry:small?2:1,
    h:small?13:large?14.6:13.8, rise:small?5.3:large?6.7:5.8, stone:type.endsWith("-stone")};
}

function casement(c,p,s,w,z,lit,lod,paint) {
  const rect=(a,b,l,h,color)=>poly(c,[p(a,l),p(b,l),p(b,h),p(a,h)],color);
  rect(s-w,s+w,z,z+2,"#332a24");
  if (lod===2) return;
  for (const side of [-1,1]) {
    const at=x=>s+x*w*side;
    rect(at(1.06),at(1.65),z,z+2,paint);
    if(lod===0){
      rect(at(.14),at(.78),z+.19,z+1.23,lit?"#9a8b6d":"#60594b");
      rect(at(.14),at(.78),z+1.46,z+1.83,lit?"#e7c683":"#ad966a");
      for(const h of [.38,1.66]) line(c,p(at(1.08),z+h),p(at(1.62),z+h),"#342820",.14);
    }
  }
  line(c,p(s-w*1.3,z-.1),p(s+w*1.3,z-.1),"#815a39",.32);
}

export function makeTownhouseSurface(building,frozen,lod=0) {
  const a=building.appearanceSeed??hovelAppearance(building.id??1);
  const L=layout(building), frame=townhouseFrame(building.type);
  const {h,rise,entry,stone,rect}=frame, floor=h/3;
  const {timber,plaster}=architectureStyle(), effects={};
  const paint=["#75422e","#34584f","#4f5c68"][a.variant%3];
  const flower=["#e39a34","#ca5042","#fff3bb"][a.detail%3];
  const surface=structureSurface(buildingBounds(building),c=>{
    castShadow(c,L.quad(...rect),h+rise*.3);
    // Each upper floor projects beyond the beams supporting it.
    for(const [level,inset] of [.15,.11,rect[0]].entries()) {
      const g=L.quad(inset,inset,1-inset,1-inset);
      const masonry=level===0 || (stone && level===1);
      for(let i=0;i<4;i++){
        const face=(i+L.turn)&3;
        if(face!==1 && face!==2) continue;
        const lit=face===2;
        const p=(s,z)=>up(mix(g[i],g[(i+1)&3],s),level*floor+z);
        const len=Math.hypot(p(1,0)[0]-p(0,0)[0],p(1,0)[1]-p(0,0)[1]);
        const wall=lit?plaster:"#9d886b";
        const beam=(s,z,t,y,w=.38)=>line(c,p(s,z),p(t,y),timber,w);
        poly(c,[p(0,0),p(1,0),p(1,floor),p(0,floor)],masonry?(lit?"#b6ab93":"#877d6c"):wall);
        if(masonry && lod<2) paintFieldstone(c,p,floor,0,a.seed+level*4+i,lit?1.09:.78,lod);
        const bays=level && len>12 ? 3 : 2;
        if(!masonry){
          for(let n=0;n<=bays;n++)beam(n/bays,0,n/bays,floor,.46);
          if(lod<2) for(const edge of [0,1]){
            const dir=edge?-1:1;
            beam(edge,0,edge+dir*.23,floor*.72);
            beam(edge,floor,edge+dir*.18,floor*.46);
          }
        }
        if(level===0 && i===entry){
          door(c,p,.5,1.12/len,3.5,lod);
          line(c,p(.5-1.64/len,3.94),p(.5+1.64/len,3.94),"#d2bd99",.42);
        }
        for(let j=0;j<bays;j++){
          const s=(j+.5)/bays,w=Math.min(.09,.83/len);
          if(!level){
            if(i!==entry || len>11)windowOpening(c,p,s,w*.8,1.48,1.82,lit,lod,"louvre");
          }else{
            casement(c,p,s,w,1.06,lit,lod,paint);
            if(lod===0 && !frozen && level===1 && (j+i)%2===0)
              windowBox(c,p,s,w*1.42,.8,flower);
          }
        }
        if(level){
          beam(0,0,1,0,.69);
          if(lod<2)line(c,p(0,.2),p(1,.2),"#bc9465",.14);
        }
        line(c,p(0,floor-.3),p(1,floor-.3),"#2c211c66",.65);
        if(level===2 && i%2===0){
          const peak=floor+rise;
          poly(c,[p(0,floor),p(1,floor),p(.5,peak)],wall);
          beam(0,floor,1,floor,.58);
          for(const edge of [0,1]){
            beam(edge,floor,.5,peak,.56);
            if(lod<2)beam(.26+.48*edge,floor,.5,peak-.38);
          }
          windowOpening(c,p,.5,.06,floor+.78,1.87,lit,lod,"louvre");
        }
      }
    }
    weatheredGable(c,L,{...frame,material:"shingles",finish:stone?"ash":"chestnut",lod,frozen,seed:a.seed});
    if(lod<2){
      for(const t of entry===1?[.33,.67]:[.5]) dormer(c,L,h,rise,frozen,lod,t);
      for(const t of [rect[1],rect[3]]){
        const tip=up(L.point(.5,t),h+rise);
        line(c,tip,up(tip,1.28),timber,.34);
        oval(c,up(tip,1.31),.29,.29,"#c8944b");
      }
      if(L.turn<2)barrel(c,L.point(.93,.8),1.7,.75);
    }
    const stacks=L.turn===1||L.turn===2 ? [.76,.24]:[.24,.76];
    for(const t of stacks){
      const mouth=chimney(c,L,t,h+rise,frozen,lod);
      if(lod===0 && t===.24)effects.smoke=mouth;
    }
  },[4,2,1][lod]);
  return {...surface,effects};
}
