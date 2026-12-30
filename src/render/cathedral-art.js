import { buildingBounds, structureSurface } from "./building-art.js";
import { castShadow } from "./building-shadow.js";
import { layout, up, poly, line, oval, door, box } from "./brewing-art.js";
import { solidSpire, weatheredGabled } from "./roof-weathering.js";

// The masons' foundations and the finished cathedral share the same plan.
// The west portal is centred on edge zero between the two smaller towers.
const hall=(rect,h,rise,kind,alongT=true)=>({rect,h,rise,kind,alongT,stone:true,church:true,
  tower:kind==="belfry" || kind==="lantern"});
export const cathedralParts=[
  hall([.28,.055,.72,.53],16,8,"nave"),
  hall([.30,.65,.70,.955],14,7,"choir"),
  hall([.13,.19,.29,.5],8,3,"aisle"),
  hall([.71,.19,.87,.5],8,3,"aisle"),
  hall([.04,.5,.38,.69],13,6,"transept",false),
  hall([.62,.5,.96,.69],13,6,"transept",false),
  hall([.11,.04,.31,.2],26,14,"belfry"),
  hall([.69,.04,.89,.2],26,14,"belfry"),
  hall([.36,.49,.64,.70],31,21,"lantern"),
];

const dressed=lit=>lit?"#ded2ae":"#ab9e84";
const length=p=>Math.hypot(p(1,0)[0]-p(0,0)[0],p(1,0)[1]-p(0,0)[1])||1;

// The same pointed openings appear in the smaller stone parish church.
export function lancet(c,p,s,z,w,h,lit,lod){
  const arch=(x,y,rise,color)=>poly(c,[p(s-x,y),p(s+x,y),p(s+x,y+rise*.72),
    p(s+x*.68,y+rise*.89),p(s,y+rise),p(s-x*.68,y+rise*.89),p(s-x,y+rise*.72)],color);
  if(lod<2)arch(w*1.34,z-.27,h+.68,dressed(lit));
  arch(w,z,h,"#28252a");
  if(lod===2)return;
  arch(w*.71,z+.25,h-.53,lit?"#405b73":"#304658");
  if(!lod){
    for(const y of [.28,.61]){
      poly(c,[p(s-w*.55,z+h*y),p(s,z+h*(y+.12)),p(s+w*.55,z+h*y),p(s,z+h*(y-.12))],
        y<.5?"#b35e46":"#d7a659");
      line(c,p(s-w,z+h*y),p(s+w,z+h*y),"#2d2829",.14);
    }
    line(c,p(s,z),p(s,z+h*.82),"#857b66",.15);
  }
  line(c,p(s-w*1.45,z-.09),p(s+w*1.45,z-.09),dressed(lit),.32);
}

function rose(c,p,z,r,lit,lod){
  const w=r/length(p);
  const radial=(a,t)=>p(.5+Math.cos(a)*w*t,z+Math.sin(a)*r*t);
  const disc=(size,color)=>poly(c,Array.from({length:24},(_,i)=>radial(i*Math.PI/12,size)),color);
  disc(1.2,dressed(lit));disc(1,"#37313a");
  if(lod<2)for(let i=0;i<12;i++){
    const a=i*Math.PI/6;
    poly(c,[radial(a,.16),radial(a-.2,.68),radial(a,.92),radial(a+.2,.68)],
      ["#bd6748","#628fa4","#d6b168","#526e8c"][i%4]);
    line(c,radial(a+.26,.25),radial(a+.26,1),dressed(lit),.14);
  }
  disc(.26,"#d2ac60");
}

function buttress(c,p,s,w,h,lit){
  line(c,p(s,0),p(s,h),"#695e4c",w);
  line(c,p(s,0),p(s,h),dressed(lit),w*.63);
  for(const t of [.31,.68,1])line(c,p(s-.035,h*t),p(s+.035,h*t),dressed(lit),.37);
}

function steeple(c,L,part,frozen,lod,seed){
  const {rect,h,rise}=part;
  const g=L.quad(...rect);
  const eaves=box(c,g,0,h,L.turn,["#8c816a","#bdb094","#d0bda3"]);
  for(let i=0;i<4;i++){
    const face=(i+L.turn)&3;
    if(face!==1&&face!==2)continue;
    const a=g[i],b=g[(i+1)%4],lit=face===2;
    const p=(s,z)=>[a[0]+(b[0]-a[0])*s,a[1]+(b[1]-a[1])*s-z];
    const trim=dressed(lit);
    if(!lod)for(let z=1;z<h;z+=.95)line(c,p(0,z),p(1,z),"#53473444",.14);
    for(const z of [1,h*.42,h-8,h-1,h])line(c,p(0,z),p(1,z),trim,.46);
    for(const s of [.065,.935])buttress(c,p,s,1,h,lit);
    for(const s of [.345,.655])lancet(c,p,s,h-7,.105,5.25,lit,lod);
    if(part.kind==="belfry"){
      lancet(c,p,.5,3,.11,6,lit,lod);
      lancet(c,p,.5,12,.14,4.7,lit,lod);
    }
  }
  const [x,y]=L.point((rect[0]+rect[2])/2,(rect[1]+rect[3])/2);
  const peak=[x,y-h-rise],cross=up(peak,1.85);
  solidSpire(c,eaves,peak,{material:"shingles",finish:"smoke",frozen,lod,seed});
  if(lod<2)for(const pt of eaves){
    line(c,pt,peak,frozen?"#e4eded":"#91846c",.22);
    line(c,pt,up(pt,1.6),"#c6b594",.56);
    oval(c,up(pt,1.78),.28,.36,"#bf9752");
  }
  line(c,peak,up(peak,2.7),"#5d4228",.43);
  line(c,up(peak,.08),up(peak,2.7),"#dcad54",.25);
  line(c,[x-.94,cross[1]],[x+.94,cross[1]],"#d3a044",.42);
}

export function makeCathedralSurface(building,frozen,lod=0,seed=0){
  const L=layout(building),bounds=buildingBounds(building);
  bounds[1]-=30;
  const depth=({rect})=>L.point((rect[0]+rect[2])/2,(rect[1]+rect[3])/2)[1];
  const surface=structureSurface(bounds,c=>{
    castShadow(c,L.quad(.11,.045,.89,.94),20);
    for(const part of [...cathedralParts].sort((a,b)=>depth(a)-depth(b))){
      const {kind,h}=part;
      if(part.tower){steeple(c,L,part,frozen,lod,seed);continue;}
      const aisle=kind==="aisle";
      weatheredGabled(c,L,{...part,upper:"stone",plinth:1,material:"shingles",finish:"ash",seed,frozen,lod,
        openings(i,p,lit){
          const end=i%2===(part.alongT?0:1);
          const len=length(p);
          line(c,p(0,h-.5),p(1,h-.5),dressed(lit),.5);
          if(!end || aisle){
            const bays=Math.max(1,Math.round(len/4.3));
            for(let n=0;n<bays;n++){
              const s=(n+.5)/bays;
              lancet(c,p,s,h-6.3,.72/len,4.95,lit,lod);
              if(lod<2 && kind==="choir")lancet(c,p,s,1.7,.6/len,4,lit,lod);
            }
            if(lod<2)for(let j=1;j<bays;j++)buttress(c,p,j/bays,.98,h-.8,lit);
          }else{
            const portal=kind==="nave" && i===0;
            const z=portal?11.8:9.7;
            rose(c,p,z,portal?3.4:2.25,lit,lod);
            if(portal){
              lancet(c,p,.5,0,2.56/len,7.8,lit,lod);
              door(c,p,.5,1.87/len,5.7,lod);
              line(c,p(.5,0),p(.5,5.7),"#402d23",.25);
            }else for(const s of [.32,.5,.68])lancet(c,p,s,2,.055,4.2,lit,lod);
            for(const s of [.08,.92])buttress(c,p,s,1.18,h,lit);
            if(lod<2)lancet(c,p,.5,h+.48,.04,2.8,lit,lod);
          }
        }});
    }
  },[4,2,1][lod]);
  return {...surface,effects:{}};
}
