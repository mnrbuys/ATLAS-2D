import { hash } from "../math.js";
import { castShadow } from "./building-shadow.js";
import { weatheredGabled } from "./roof-weathering.js";
import { up, mix, line, oval, poly, door, windowOpening, barrel, basket, shadow, box } from "./brewing-art.js";

const oak="#593d29", trim="#bb9059", linen="#e4cfa1";
const dyes=["#8c3c30","#385c76","#936628","#42665a"];

// Bolts hung on a tenter frame, with folds and woven borders.
function tenter({c,point,lod,frozen,seed},s0,t0,s1,t1){
  const a=point(s0,t0),b=point(s1,t1),p=(s,z)=>up(mix(a,b,s),z);
  line(c,a,b,"#342d2055",.7);
  for(const q of [a,b])line(c,q,up(q,3.9),oak,.32);
  line(c,p(-.04,3.6),p(1.04,3.6),frozen?"#e5ebeb":trim,.32);
  for(let i=0;i<3;i++){
    const s=.045+i*.316,w=.273,z=.65+hash(seed,i,72)*.64;
    const color=i===0?linen:dyes[(i+Math.floor(hash(seed,1,78)*4))%4];
    poly(c,[p(s,3.61),p(s+w,3.61),p(s+w,z),p(s+w*.5,z-.14),p(s,z)],color);
    if(lod===2)continue;
    line(c,p(s+w*.68,3.5),p(s+w*.65,z),"#261e1844",.32);
    line(c,p(s+w*.29,3.5),p(s+w*.32,z),"#fff4d133",.23);
    for(const offset of [.25,.51])line(c,p(s,z+offset),p(s+w,z+offset),i===0?oak:linen,.12);
  }
}

function loom({c,point,lod}){
  const a=point(.09,.83),b=point(.39,.83);
  const p=(s,h)=>up(mix(a,b,s),h);
  for(const foot of [a,b]){
    line(c,foot,up(foot,4.15),oak,.38);
    line(c,[foot[0]-1,foot[1]+.5],up(foot,2.45),trim,.25);
  }
  if(lod<2)for(let j=1;j<15;j++)line(c,p(j/15,3.74),p(j/15,.78),j%4?linen:dyes[1],.16);
  for(const h of [.7,2,3.8])line(c,p(-.05,h),p(1.05,h),oak,.35);
  poly(c,[p(.08,1.95),p(.92,1.95),p(.92,.82),p(.08,.82)],dyes[1]);
  line(c,p(.08,1.33),p(.92,1.33),linen,.23);
}

function awning({c,point,lod,frozen}){
  const pt=(s,t)=>up(point(.53+.37*s,.68+t*.235),4.65-t*1.1);
  for(const s of [0,1])line(c,point(.53+.37*s,.915),pt(s,1),oak,.28);
  for(let i=0;i<7;i++){
    const a=i/7,b=(i+1)/7,col=i%2?linen:dyes[0];
    poly(c,[pt(a,0),pt(b,0),pt(b,1),pt(a,1)],frozen?"#e5eeec":col);
    poly(c,[pt(a,1),pt(b,1),up(pt(b,1),-.5),up(pt((a+b)/2,1),-.72),up(pt(a,1),-.5)],col);
    if(!lod)line(c,pt(a,0),pt(a,1),"#422c212e",.13);
  }
}

// A street display of tunics. Sleeves hang clear of the workbench.
function garments({c,point,lod}){
  const a=point(.06,.85),b=point(.47,.85),p=(s,z)=>up(mix(a,b,s),z);
  for(const q of [a,b])line(c,q,up(q,3.94),oak,.28);
  line(c,p(-.06,3.8),p(1.06,3.8),trim,.36);
  for(const [s,col] of [[.26,dyes[3]],[.73,dyes[0]]]){
    const at=(x,y)=>p(s+x*.21,3.58-y);
    poly(c,[[-.27,0],[-.75,.19],[-1,1.2],[-.66,1.3],[-.46,.86],[-.6,2.5],[.6,2.5],
      [.46,.86],[.66,1.3],[1,1.2],[.75,.19],[.27,0]].map(q=>at(...q)),col);
    if(lod<2){
      line(c,at(-.27,0),at(0,.38),linen,.13);line(c,at(0,.38),at(.27,0),linen,.13);
      line(c,at(-.5,1.28),at(.5,1.28),oak,.24);
      line(c,at(-.57,2.31),at(.57,2.31),trim,.15);
    }
  }
}

function workshop(k,add,tailor){
  const {c,L,point,quad,frozen,lod,seed}=k;
  const rect=tailor?[.10,.08,.90,.68]:[.08,.08,.85,.64],h=tailor?9.2:7.1;
  castShadow(c,quad(...rect),h+3);
  add(.47,.36,()=>weatheredGabled(c,L,{rect,h,rise:tailor?5.4:4.8,alongT:tailor,
    material:"shingles",finish:tailor?"chestnut":"elm",upper:"plaster",plinth:1.15,lod,frozen,seed,
    openings(i,p,lit){
      const front=i===2;
      if(front)door(c,p,tailor?.54:.45,.087,3.65,lod);
      line(c,p(0,4.45),p(1,4.45),oak,.48);
      for(const s of [.22,.78]){
        windowOpening(c,p,s,.062,1.84,1.6,lit,lod,"shutter");
        if(tailor)windowOpening(c,p,s,.066,5.45,1.85,lit,lod,"shutter");
      }
      if(!tailor)for(const s of [.19,.39,.61,.81])windowOpening(c,p,s,.048,5.02,1.25,lit,lod,"louvre");
      if(tailor && i%2===0)windowOpening(c,p,.5,.052,h+.8,1.65,lit,lod,"louvre");
    }}));
  if(tailor){
    add(.28,.85,()=>garments(k));
    add(.72,.84,()=>{
      box(c,quad(.56,.78,.86,.89),0,1.12,L.turn,["#68462f","#82593d","#ae865e"]);
      if(lod<2)for(let i=0;i<3;i++)box(c,quad(.59,.795,.83,.88),1.12+i*.27,.29,L.turn,[oak,dyes[i],i===2?linen:dyes[i]]);
      awning(k);
    });
    if(lod<2)add(.06,.49,()=>basket(c,point(.06,.49)));
  }else{
    add(.24,.83,()=>loom(k));
    add(.77,.84,()=>tenter(k,.57,.84,.97,.84));
    add(.94,.38,()=>tenter(k,.94,.13,.94,.63));
    if(lod<2)add(.45,.89,()=>{
      const p=point(.45,.89);
      shadow(c,p,1.33,.5);basket(c,p);
      for(let i=0;i<7;i++)oval(c,[p[0]+Math.sin(i*2)*.57,p[1]-.87-hash(seed,i,59)*.54],.4,.33,i%2?"#cebf9d":"#efe0bc");
    });
    if(lod<2)add(.1,.73,()=>barrel(c,point(.1,.73),1.7,.81));
  }
}

export const textileShops={
  weaver:{build:(k,add)=>workshop(k,add,false)},
  tailor:{build:(k,add)=>workshop(k,add,true)},
};
