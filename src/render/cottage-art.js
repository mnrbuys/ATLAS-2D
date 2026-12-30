import { buildingBounds, structureSurface } from "./building-art.js";
import { castShadow } from "./building-shadow.js";
import { architectureStyle } from "./architecture.js";
import { paintFieldstone } from "./fieldstone.js";
import { weatheredGabled } from "./roof-weathering.js";
import { box, layout, door, windowOpening, up, poly, line, oval, barrel, basket } from "./brewing-art.js";
import { hovelAppearance } from "./hovel-art.js";

export function cottageFrame(type) {
  const small=type.startsWith("cottage-3x3"), large=type.startsWith("cottage-4x4");
  return {rect:[.12,.12,.88,.88], alongT:true, entry:small?2:1,
    h:small?8.2:large?9.4:8.9, rise:small?4.35:large?5.6:4.85, stone:type.endsWith("-stone")};
}

export function chimney(c,L,at,z,frozen,lod) {
  const q=w=>L.quad(.5-w,at-w,.5+w,at+w);
  const stack=q(.052);
  box(c,stack,z-.86,3.72,L.turn,["#715144","#ae785b","#cb987d"]);
  if (lod<2) for (let i=0;i<4;i++) {
    if (((i+L.turn)&3)!==1 && ((i+L.turn)&3)!==2) continue;
    for (let k=0;k<5;k++)
      line(c,up(stack[i],z+k*.55),up(stack[(i+1)&3],z+k*.55),"#e7cfad88",.13);
  }
  box(c,q(.066),z+2.7,.54,L.turn,["#65483d","#986b54",frozen?"#e7eef0":"#c29576"]);
  const mouth=up(L.point(.5,at),z+3.25);
  oval(c,mouth,.66,.32,"#2d2723");
  return mouth;
}

// A shallow porch on the long wall. The tiled hood projects over two posts.
function porch(c,L,frozen,lod) {
  const corners=L.quad(.87,.385,.982,.615);
  for (const foot of [corners[1],corners[2]]) {
    line(c,foot,up(foot,3.78),"#4d3424",.42);
    if(lod===0)line(c,foot,up(foot,3.78),"#957550",.17);
  }
  const roof=corners.map((q,i)=>up(q,i===1||i===2?3.71:4.47));
  poly(c,roof,frozen?"#d8e2e4":"#634d39");
  line(c,roof[1],roof[2],"#37271e",.34);
  if(lod===0) for(const t of [.33,.66]){
    const cut=s=>up(L.point(.87+.112*t,s),4.47-.76*t);
    line(c,cut(.385),cut(.615),frozen?"#cad5d8":"#877057",.19);
  }
}

export function dormer(c,L,h,rise,frozen,lod,center=.5) {
  // The near slope changes with rotation. The ridge runs along local t.
  const side=L.turn===0 || L.turn===1 ? 1 : -1;
  const at=(s,z)=>up(L.point(.5+side*.296,center+(s-.5)),h+rise*.22+z);
  const a=at(.4,0),b=at(.6,0),e=up(a,1.7),f=up(b,1.7),peak=at(.5,2.9);
  const back=up(L.point(.5+side*.10,center),h+rise*.76);
  poly(c,[a,b,f,peak,e],"#d9c7a3");
  line(c,a,e,"#4f3929",.27);line(c,b,f,"#4f3929",.27);
  const join=L.turn%2===0?f:e;
  poly(c,[join,peak,back],frozen?"#d8dfdf":"#4b4036");
  line(c,e,peak,"#543e2d",.37);line(c,f,peak,"#543e2d",.37);
  poly(c,[at(.46,.2),at(.54,.2),at(.54,1.53),at(.46,1.53)],"#2b2720");
  if(lod===0) line(c,at(.5,.2),at(.5,1.53),"#9c7c57",.14);
}

export function windowBox(c,p,s,w,z,flower) {
  poly(c,[p(s-w,z),p(s+w,z),p(s+w,z-.43),p(s-w,z-.43)],"#754832");
  line(c,p(s-w,z),p(s+w,z),"#bc8452",.23);
  for(let i=0;i<7;i++){
    const q=p(s+w*(i/3-1),z+.1);
    oval(c,q,.29,.22,i%2?"#536434":"#718046");
    if (i%2) oval(c,up(q,.18),.14,.13,flower);
  }
}

export function makeCottageSurface(building,frozen,lod=0) {
  const a=building.appearanceSeed??hovelAppearance(building.id??1);
  const L=layout(building), {rect,h,rise,entry,stone}=cottageFrame(building.type);
  const {point,quad}=L, effects={}, beam=architectureStyle().timber;
  const floor=h*.55, flowers=["#cd6550","#efb545","#e5d8a9"][a.detail%3];
  const surface=structureSurface(buildingBounds(building),c=>{
    castShadow(c,quad(...rect),h+rise*.24);
    const props=[point(.055,.28),point(.93,.79),point(.26,.945)];
    const depth=point(.5,.5)[1];
    const dress=front=>{
      if(lod===2)return;
      props.forEach((pt,i)=>{
        if((pt[1]>depth)!==front)return;
        if(i===0)barrel(c,pt,1.6,.78);
        else if(i===1)basket(c,pt);
        else if(!frozen) {
          oval(c,pt,1.13,.46,"#45312069");
          for(let k=0;k<5;k++){
            const q=[pt[0]+Math.cos(k*2)*.71,pt[1]-.48+Math.sin(k*2)*.31];
            oval(c,q,.55,.42,k%2?"#677b3b":"#405d30");
            oval(c,up(q,.27),.19,.15,flowers);
          }
        }
      });
    };
    dress(false);
    weatheredGabled(c,L,{rect,h,rise,alongT:true,plinth:stone?floor:1,
      upper:"plaster",material:"shingles",lod,frozen,seed:a.seed,
      openings(i,p,lit){
        const len=Math.hypot(p(1,0)[0]-p(0,0)[0],p(1,0)[1]-p(0,0)[1]);
        const w=Math.min(.086,.76/len);
        if(stone && lod<2) paintFieldstone(c,p,floor,0,a.seed+i,lit?1.06:.78,lod);
        line(c,p(0,floor),p(1,floor),beam,.59);
        if(lod<2){
          line(c,p(0,floor+.22),p(1,floor+.22),"#c7a478",.14);
          for(const edge of [0,1])
            line(c,p(edge,floor+.05),p(edge?.79:.21,h-.2),beam,.36);
        }
        if(i===entry) {
          door(c,p,.5,1.04/len,3.48,lod);
          line(c,p(.5-1.56/len,3.88),p(.5+1.56/len,3.88),beam,.42);
        }
        for(const s of [.24,.76]){
          if(i!==entry || len>11)windowOpening(c,p,s,w,1.87,1.54,lit,lod,"shutter");
          windowOpening(c,p,s,w,floor+.94,1.58,lit,lod,"shutter");
          if(lod===0 && !frozen && (s<.5 || i===entry)) windowBox(c,p,s,w*1.38,floor+.64,flowers);
        }
        if(i%2===0) {
          line(c,p(.06,h),p(.5,h+rise*.84),beam,.35);
          line(c,p(.94,h),p(.5,h+rise*.84),beam,.35);
          windowOpening(c,p,.5,w*.77,h+.68,1.13,lit,lod,"louvre");
        }
      }});
    if (entry===1 && L.turn<2) porch(c,L,frozen,lod);
    if (building.type.startsWith("cottage-4x4") && lod<2) dormer(c,L,h,rise,frozen,lod);
    const mouth=chimney(c,L,a.variant%2?.29:.71,h+rise,frozen,lod);
    if (lod===0) effects.smoke=mouth;
    dress(true);
  },[4,2,1][lod]);
  return {...surface,effects};
}
