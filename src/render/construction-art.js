import { cathedralParts } from "./cathedral-art.js";
import { homes } from "../systems/Housing.js";
import { townhouseFrame, makeTownhouseSurface } from "./townhouse-art.js";
import { cottageFrame, makeCottageSurface } from "./cottage-art.js";
import { makeHovelSurface } from "./hovel-art.js";
import { schoolHall, schoolOpenings } from "./school-art.js";
import { hash } from "../math.js";
import { architectureStyle, materialHex } from "./architecture.js";
import { buildingBounds, structureSurface } from "./building-art.js";
import { castShadow } from "./building-shadow.js";
import { makeChurchSurface, roundWindow, tower, uprights } from "./parish-church-art.js";
import { fisheryTurn } from "./fishery-art.js";
import { mix, up, poly, line, oval, shadow, layout, box, walls, gabled, roofFace, door, windowOpening, barrel } from "./brewing-art.js";

// Normalised rectangles in the same rotating frame as the finished painters.
// Heights are measured from ground level, including raised floors.
const hall = (rect,h,rise,options={}) => ({rect,h,rise,...options});
const workshop = hall([.08,.09,.88,.64],5.6,4.6);
const plans = {
  "builders-workshop":[workshop],
  "carpenters-workshop":[hall([.13,.12,.87,.76],5.1,3.65,{plinth:.64})],
  "joiners-workshop":[hall([.18,.18,.82,.82],5.85,5.85)],
  "firewood-yard":[hall([.37,.09,.89,.45],3.55,2.15,{open:true})],
  school:[schoolHall],
  tavern:[hall([.08,.06,.92,.46],8,5,{plinth:3.3})],
  farmhouse:[hall([.08,.1,.7,.8],7,5.6,{alongT:true,entry:1,doorAt:.38}),hall([.7,.47,.88,.78],3.7,1.5)],
  "small-farmhouse":[hall([.13,.1,.8,.84],4.9,2.4,{alongT:true,entry:1})],
  barn:[hall([.17,.15,.83,.85],6.25,5.2,{alongT:true,entry:1,hip:true,boards:true})],
  granary:[hall([.18,.18,.82,.82],7.6,4.8,{lift:2.4,boards:true,hip:true})],
  "small-granary":[hall([.17,.17,.83,.83],5.9,2.85,{lift:1.65,boards:true,hip:true})],
  "water-mill":[hall([.14,.14,.86,.86],8.2,4.3,{plinth:2.95})],
  windmill:[hall([.32,.31,.68,.69],13.4,3.4,{lift:5.6,entry:0,alongT:true,boards:true})],
  bakery:[hall([.08,.08,.68,.57],6.9,4.4),hall([.61,.6,.96,.91],2.3,1.3,{stone:true,hip:true})],
  malthouse:[hall([.12,.3,.88,.96],7.4,5.2,{alongT:true,plinth:3}),hall([.17,.03,.83,.3],9.2,4,{hip:true,stone:true})],
  "brew-house":[hall([.05,.3,.63,.92],8,5.8,{boards:true}),hall([.64,.38,.78,.86],4.4,1.2,{open:true,alongT:true})],
  dairy:[hall([.12,.12,.72,.64],5.4,4.2)],
  butcher:[hall([.08,.08,.9,.64],6,4.6,{plinth:.9})],
  weaver:[hall([.08,.08,.85,.64],7.1,4.8)],
  tailor:[hall([.10,.08,.90,.68],9.2,5.4,{alongT:true})],
  tannery:[hall([.06,.06,.5,.42],4.8,4,{boards:true,alongT:true})],
  forester:[hall([.12,.07,.82,.5],4.7,4.2,{alongT:true,boards:true})],
  "logging-camp":[hall([.08,.08,.44,.42],4.2,3.8,{boards:true})],
  "sawyer-yard":[hall([.06,.06,.5,.36],4,1.5,{open:true})],
  "charcoal-burner":[hall([.08,.1,.32,.34],2.1,2.6,{hip:true,boards:true})],
  woodworker:[hall([.1,.1,.66,.62],5.6,4.4,{boards:true,alongT:true})],
  "hunters-lodge":[hall([.12,.1,.7,.62],4.8,4.2,{boards:true})],
  fishery:[hall([.14,.08,.72,.5],4.6,4,{boards:true})],
  "salt-house":[hall([.08,.08,.58,.5],5.6,4.6,{stone:true,alongT:true}),hall([.64,.1,.95,.52],4,1.4,{open:true})],
  smokehouse:[hall([.16,.12,.76,.6],6.2,4.4,{boards:true,alongT:true})],
  "deep-mine":[hall([.06,.06,.4,.36],4.6,3.8,{stone:true}),hall([.5,.44,.74,.68],8,1.6,{open:true})],
  mason:[hall([.08,.08,.56,.5],5.4,4.4,{stone:true,alongT:true}),hall([.62,.08,.95,.48],4,1.5,{open:true})],
  "potters-workshop":[hall([.36,.06,.94,.4],4.8,4.4,{boards:true})],
  blacksmith:[hall([.14,.08,.78,.52],4.6,4.2,{stone:true,alongT:true})],
  "small-storehouse":[hall([.16,.14,.84,.76],5.1,3.6,{lift:.9,boards:true,alongT:true})],
  storehouse:[hall([.12,.1,.88,.8],8.6,6,{plinth:3.6,boards:true,alongT:true})],
  "trade-house":[hall([.08,.06,.92,.94],8.7,5.8,{lift:4.3,alongT:true})],
  "market-stall":[hall([.14,.16,.86,.75],3.9,1.15,{open:true})],
};

const homePainters = [makeHovelSurface, makeCottageSurface, makeTownhouseSurface];
export const housePainter = type => homePainters[homes[type].tier-1];

function parts({type,appearanceSeed:a}) {
  if (homes[type]?.tier===3) return [townhouseFrame(type)];
  const stone = type.includes("stone");
  if (homes[type]?.tier===2) return [cottageFrame(type)];
  if (homes[type]?.tier===1) {
    const small = type.startsWith("hovel-2x2");
    return [hall(small ? [.165,.08,.835,.90] : [.15,.15,.85,.85],
      small ? 4.25+a.variant*.08 : 5+a.variant*.12,
      small ? 3.65+a.wall*.12 : 4.4+a.wall*.18,{stone,alongT:true,entry:small ? 2 : 1})];
  }
  if (type==="cathedral")return cathedralParts;
  if (type.endsWith("-church")) {
    const style = {stone,alongT:true,boards:!stone,church:true};
    return [
      hall([.3,.03,.7,.27],stone ? 19.5 : 13.5,stone ? 9 : 10,{...style,hip:true,tower:true}),
      hall([.13,.25,.87,.72],stone ? 8.2 : 7,stone ? 6.4 : 7.5,style),
      hall([.25,.7,.75,.95],stone ? 6.6 : 6,stone ? 5.2 : 6,{...style,chancel:true}),
    ];
  }
  return plans[type] ?? [];
}

function timber(c,a,b,w=.52) {
  line(c,a,b,"#48301f",w);
  line(c,up(a,w*.17),up(b,w*.17),"#b58450",w*.5);
}

function stock(c,L,lod,frozen,stage=2) {
  const {quad,turn,point} = L;
  const pile = point(.72,.87);
  shadow(c,pile,3.1,1.25);
  for (let i=0;i<(lod===2?1:stage>=6?2:4);i++) {
    const h = lod===2 ? 1.4 : .4;
    box(c,quad(.53,.78,.93-i*.015,.94),i*h,h-.03,turn,
      ["#a47b4f","#755033",frozen ? "#d2d8d7" : "#d0a46c"]);
  }
  if (lod<2) {
    for (const s of [.6,.81]) {
      const a=point(s,.94), b=point(s,.78);
      line(c,a,up(a,1.6),"#503e2c",.22);
      line(c,up(a,1.6),up(b,1.6),"#503e2c",.22);
    }
    for(let i=0;i<(stage>=5?3:5);i++) {
      const x=.07+(i%3)*.105, y=.78+Math.floor(i/3)*.09;
      box(c,quad(x,y,x+.1,y+.085),0,.55+i%2*.4,turn,["#776f61","#9b917d","#c9bda6"]);
    }
  }
}

function foundation(c,g,turn,stage,lod,frozen) {
  const centre = mix(g[0],g[2],.5), profile=architectureStyle();
  const outer = g.map(p=>mix(centre,p,1.12));
  poly(c,outer,frozen ? "#b5b9b3" : "#765d41");
  if(stage===1) {
    // Excavated strips, layout strings, setting-out pegs and a few loose
    // rubble stones make this recognisably a site, not an intact slab.
    const inside=g.map(p=>mix(centre,p,.77));
    for(let i=0;i<4;i++) {
      const j=(i+1)%4, a=g[i],b=g[j];
      poly(c,[a,b,inside[j],inside[i]],"#49382c");
      line(c,mix(a,inside[i],.45),mix(b,inside[j],.45),"#ae9470",.22);
      if(lod<2)for(let k=0;k<6;k++){
        const t=(k+.3+hash(i,k,941)*.4)/6,p=mix(mix(a,b,t),mix(inside[i],inside[j],t),.5);
        oval(c,p,.20+hash(i,k,942)*.26,.18,materialHex("#a09582",profile.stone));
      }
      timber(c,outer[i],up(outer[i],1.9),.35);
      line(c,up(outer[i],1.4),up(outer[j],1.4),"#f0d9a3",.14);
    }
    return;
  }
  const h=stage===2?.56:.85;
  const top = box(c,g,0,h,turn,["#665d51","#948472",frozen?"#dddfd7":"#b7aa91"].map((col,i)=>frozen&&i===2?col:materialHex(col,profile.stone)));
  poly(c,top.map(q=>mix(up(centre,h),q,.78)),stage===2?"#85684c":"#987957");
  if(lod<2)for(let i=0;i<4;i++){
    const a=top[i],b=top[(i+1)%4];
    for(let k=1;k<7;k++){
      const q=mix(a,b,k/7);
      line(c,q,mix(q,up(centre,h),.12),"#5c4e3b95",.15);
    }
  }
}

function frame(c,g,h,base,lod,open) {
  const e=g.map(p=>up(p,h));
  for(let i=0;i<4;i++) {
    const j=(i+1)%4, a=g[i], b=g[j];
    const count=open || lod===2 ? 1 : 3;
    timber(c,up(a,base),up(b,base));
    for(let k=0;k<count;k++){
      const foot=mix(a,b,k/count);
      timber(c,up(foot,base),up(foot,h),k ? .42 : .68);
    }
    timber(c,e[i],e[j]);
    if(!open && lod<2) timber(c,up(a,base),mix(e[i],e[j],.58),.43);
    if(lod===0) timber(c,up(b,h-(h-base)*.35),mix(e[j],e[i],.24),.36);
  }
}

// Build the corners higher than the centre. Individual courses stop at
// different stones, leaving a stepped edge and a visible cap on each run.
function risingStone(c,g,h,turn,lod,frozen) {
  const {stone}=architectureStyle();
  for(const side of [0,3,1,2]) {
    const i=(side-turn+4)%4,a=g[i],b=g[(i+1)%4];
    const at=(t,z)=>up(mix(a,b,t),z);
    const count=lod===2 ? 4 : 8;
    const rows=Math.max(3,Math.ceil(h*.86)), step=h*.9/rows;
    for(let j=0;j<count;j++) {
      const edge=Math.abs(2*(j+.5)/count-1);
      const n=Math.ceil(rows*(.45+.46*edge));
      const l=j/count,r=(j+1)/count;
      const z=.64+n*step;
      const shade=side===1 || side===0;
      for(let k=0;k<n;k++) {
        const bottom=.64+k*step, top=bottom+step;
        poly(c,[at(l,bottom),at(r,bottom),at(r,top),at(l,top)],
          materialHex(shade ? ((j+k)%3 ? "#807669" : "#726959") : ((j+k)%3 ? "#b3a58d" : "#a59881"),stone));
        if(lod===0) {
          line(c,at(l,top),at(r,top),"#40382888",.13);
          line(c,at(l,bottom),at(l,top),"#40382866",.13);
        }
      }
      const a1=at(l,z), b1=at(r,z), mid=up(mix(g[0],g[2],.5),z);
      poly(c,[a1,b1,mix(b1,mid,.14),mix(a1,mid,.14)],frozen ? "#e5e9e6" : "#d5c9ae");
    }
  }
}

function roofFrame(c,e,o,lod,frozen,covered=false) {
  // Pair the rafters across the ridge. Leave the daylight between them
  // clear until the roofer finishes the roof.
  const [a,b,d,f]=o.alongT ? [e[0],e[3],e[2],e[1]] : e;
  const hip=o.tower ? .5 : o.hip ? .26 : 0;
  const peak=t=>up(mix(mix(a,b,t),mix(f,d,t),.5),o.rise);
  const n=lod===2 ? 2 : lod===1 ? 4 : o.open ? 4 : 6;
  for(let i=0;i<4;i++) timber(c,e[i],e[(i+1)%4],.6);
  for(let i=0;i<=n;i++) {
    const t=i/n, top=peak(hip+(1-2*hip)*t);
    const l=mix(a,b,t),r=mix(f,d,t);
    if(!(i%2)) timber(c,l,r,.48);
    for(const foot of [l,r]) {
      const tail=mix(top,foot,1.075);
      timber(c,tail,top,lod===2 ? .64 : .52);
      if(lod===0) line(c,up(tail,.12),up(top,.12),"#daa566",.16);
    }
    if(lod===0 && !(i%3)) timber(c,mix(l,top,.45),mix(r,top,.45),.33);
  }
  if(hip) {
    timber(c,mix(a,f,.5),peak(hip));
    timber(c,mix(b,d,.5),peak(1-hip));
  }
  timber(c,peak(hip),peak(1-hip),.66);
  if(frozen) line(c,up(peak(hip),.2),up(peak(1-hip),.2),"#e1e9e7",.3);
  if(covered){
    // Part of the roof gets laid from the rear; the remainder still shows
    // the rafters. Use exactly the ridge geometry of the open frame.
    const faces=[[a,b,peak(1-hip),peak(hip)],[f,d,peak(1-hip),peak(hip)]];
    faces.sort((p,q)=>p[0][1]+p[1][1]-q[0][1]-q[1][1]);
    for(const [i,[p,q,r,s]] of faces.entries()){
      const fraction=i===0?.74:.48;
      const partial=[p,mix(p,q,fraction),mix(s,r,fraction),s];
      roofFace(c,partial,mix(p,q,.5)[0]<mix(s,r,.5)[0],frozen,lod,489+i,o.roofKind??"thatch");
      if(lod<2)timber(c,partial[1],partial[2],.29);
    }
    if(hip){
      const face=[a,f,peak(hip),peak(hip)];
      roofFace(c,face,mix(a,f,.5)[0]<peak(hip)[0],frozen,lod,490,o.roofKind??"thatch");
    }
  }
}

function ladder(c,g,turn,h) {
  const i=(6-turn)%4;
  const top=up(mix(g[i],g[(i+1)%4],.27),h+.45);
  const foot=[top[0]-h*.31,top[1]+h+1.1];
  for(const dx of [-.66,.66]) timber(c,[foot[0]+dx,foot[1]],[top[0]+dx,top[1]],.33);
  const n=Math.ceil(h/.85);
  for(let i=1;i<=n;i++) {
    const [x,y]=mix(foot,top,i/(n+1));
    line(c,[x-.66,y],[x+.66,y],"#c29e6c",.25);
  }
}

// A single lashed scaffold platform on the visible face. Model-space
// offsets are small; the existing surface bounds and footprint stay fixed.
function scaffold(c,g,turn,h,lod) {
  if(lod===2||h<3)return;
  const i=(5-turn+4)%4,j=(i+1)%4,centre=mix(g[0],g[2],.5);
  const a=mix(centre,mix(g[i],g[j],.18),1.12),b=mix(centre,mix(g[i],g[j],.82),1.12);
  const z=Math.min(h*.62,7.5);
  for(const foot of [a,b]){
    timber(c,foot,up(foot,z+.7),.39);
    oval(c,up(foot,z+.22),.16,.09,"#d3b77b");
  }
  timber(c,up(a,z),up(b,z),.7);
  timber(c,up(a,z+.10),up(b,z+.10),.28);
  timber(c,up(a,.4),up(b,z-.12),.29);
  if(lod===0)for(const p of [a,b])line(c,up(p,z+.29),up(p,z-.29),"#d1bd94",.15);
}

function drawPart(c,L,o,stage,lod,frozen) {
  const {turn}=L, g=L.quad(...o.rect);
  const {h,rise,lift=0,stone,open,boards,plinth=.8}=o;
  foundation(c,g,turn,stage,lod,frozen);
  if(stage<=2) return;
  if(lift) {
    frame(c,g,lift,0,lod,true);
    box(c,g,lift-.48,.48,turn,["#453125","#775534","#916c44"]);
  }
  if(stage<=4 || open) {
    const partial=stage===3?Math.max(lift+.7,h*.58):h;
    if(stone) risingStone(c,g,partial,turn,lod,frozen);
    else frame(c,g,partial,lift || .8,lod,open);
    if(stage===4&&!stone&&!open){
      // Wattle woven into one lower bay; the remaining frame stays open.
      const i=(6-turn)%4, j=(i+1)%4, p=(s,z)=>up(mix(g[i],g[j],s),z);
      const low=lift||.85, high=low+(h-low)*.57;
      poly(c,[p(.02,low),p(.39,low),p(.39,high),p(.02,high)],"#b49b71");
      if(lod<2)for(let k=1;k<8;k++)line(c,p(.02,low+(high-low)*k/8),p(.39,low+(high-low)*k/8),"#69533a88",.18);
    }
    if(stage===4)scaffold(c,g,turn,h,lod);
    if(stage<=4) return;
  }
  const e=g.map(q=>up(q,h));
  if(o.tower) {
    tower({...L,c,lod,seed:23},o.rect,h,{timber:!stone});
    poly(c,e,"#4d3929");
  } else if(!open) {
    const gables=o.hip ? [] : o.alongT ? [0,2] : [1,3];
    const ridgeFor=i=>up(mix(e[i],e[(i+1)%4],.5),rise);
    // Back walls and a shaded loft floor are visible through the trusses.
    poly(c,e,boards ? "#493424" : "#59422d");
    if(lod<2) for(let j=1;j<12;j++) {
      const a=mix(e[0],e[3],j/12),b=mix(e[1],e[2],j/12);
      line(c,a,b,"#2e221c",.14);
      line(c,up(a,.16),up(b,.16),"#836040",.14);
    }
    for(let i=0;i<4;i++) {
      const edge=(i+turn)%4;
      if((edge===0 || edge===3) && gables.includes(i))
        poly(c,[e[i],e[(i+1)%4],ridgeFor(i)],stone ? "#6f685d" : "#85694c");
    }
    walls(c,{g:g.map(p=>up(p,lift)),e,h:h-lift,turn,gables,ridgeFor,rise,
      plinth:stone || lift ? 0 : plinth,upper:stone ? "rubble" : boards ? "studs" : "plaster",
      seed:23,lod,
      paintUpper:boards ? (ctx,p,options)=>uprights(ctx,p,{...options,
        len:Math.hypot(p(1,0)[0]-p(0,0)[0],p(1,0)[1]-p(0,0)[1])}) : undefined,
      openings:o.school ? schoolOpenings(c,lod) : (i,p,lit)=>{
        if(o.church) {
          const panes=i%2 ? (o.chancel ? [.5] : [.2,.5,.8]) : o.chancel && i===2 ? [.5] : [];
          for(const s of panes) roundWindow(c,p,s,o.chancel ? .045 : .026,3,stone ? 2.4 : 1.2,lit,lod);
        } else if(i===(o.entry ?? 2) && h-lift>3) door(c,p,o.doorAt ?? .5,.12,Math.min(3.8,h-lift-.4),lod);
        else if(h-lift>3) windowOpening(c,p,.52,.09,1.85,1.4,lit,lod);
      }});
  }
  roofFrame(c,e,o,lod,frozen,stage===6);
  if(lod<2 && !open && h>3) ladder(c,g,turn,Math.min(h,10));
  if(!open&&stage>=5)scaffold(c,g,turn,h,lod);
}

// Ponds, open pits and furnaces have no roof to frame.
function earthworks(c,L,type,phase,lod,frozen) {
  const {quad,point}=L, pond=type==="fish-pond";
  if(type==="bloomery") {
    foundation(c,quad(.31,.23,.69,.61),L.turn,phase*2,lod,frozen);
    if(phase>1) {
      const base=point(.5,.42);
      for(let i=0;i<(phase===2 ? 5 : 9);i++) {
        const w=2.4-i*.13, p=up(base,i*.76+.8);
        oval(c,p,w,w*.55,"#673f2c");
        oval(c,up(p,.22),w,w*.55,"#b67e56");
        oval(c,up(p,.28),w*.72,w*.42,"#482c20");
      }
      frame(c,quad(.22,.12,.78,.19),phase===2?1.5:3,.1,lod,true);
    }
    return;
  }
  const outside=quad(.09,.1,.9,.89);
  poly(c,outside,"#927655");
  for(let i=0;i<4;i++) {
    const a=outside[i],b=outside[(i+1)%4];
    for(let n=0;n<5;n++) {
      const q=mix(a,b,n/5);
      timber(c,q,up(q,phase===3?1.35:.88),.36);
    }
    line(c,up(a,.73),up(b,.73),phase===3?"#654529":"#ead8ac",phase===3?.5:.18);
  }
  if(phase===1) return;
  poly(c,quad(.15,.16,.84,.83),"#604b37");
  poly(c,quad(.21,.22,.78,.77),phase===3 && pond ? (frozen?"#bccfcf":"#55706b") : "#3f3529");
  if(phase===3) {
    const beam=quad(.16,.57,.42,.83);
    frame(c,beam,pond ? 1.8 : 4.6,0,lod,true);
    if(!pond) ladder(c,beam,L.turn,4.6);
  }
}

function yard(c,L,frozen,lod) {
  const {quad,point}=L;
  poly(c,quad(.04,.04,.96,.96),frozen ? "#d6d9d39c" : "#987b54b0");
  if(lod===2) return;
  for(let i=0;i<60;i++) {
    const p=point(.04+.92*hash(i,13),.04+.92*hash(i,31));
    oval(c,p,.16+hash(i,27)*.61,.22,i%3 ? "#4430212e" : "#f1d99e4d");
  }
}

export function makeConstructionSurface(building,frozen,lod,stage) {
  const phase=Math.ceil(stage/2);
  const L=layout(building.type==="fishery" ? {...building,rotation:fisheryTurn(building)} : building);
  if(building.upgradeTo==="stone-church"){
    const model=stage<4 ? building : {...building,type:building.upgradeTo};
    const surface=makeChurchSurface(model,frozen,lod,building.siteSeed);
    const [tower,nave]=parts(model);
    for(const part of [tower,nave]){
      const g=L.quad(...part.rect);
      scaffold(surface.context,g,L.turn,part.h,lod);
      if(lod<2 && stage>1)ladder(surface.context,g,L.turn,Math.min(10,part.h));
    }
    return surface;
  }
  if(building.upgradeTo){
    // Keep the occupied dwelling standing under the builders' scaffold.
    const model=stage<4 ? building : {...building,type:building.upgradeTo};
    const surface=housePainter(model.type)(model,frozen,lod);
    const [frame]=parts({...building,type:building.upgradeTo});
    const g=L.quad(...frame.rect);
    const height=stage<4 ? parts(building)[0].h+1 : frame.h;
    scaffold(surface.context,g,L.turn,height,lod);
    if(lod<2 && stage>1) ladder(surface.context,g,L.turn,height);
    return surface;
  }
  const roofKind=homes[building.type]?.tier>=2||building.type==="stone-church"||building.type==="cathedral"||["weaver","tailor","school","malthouse","brew-house","storehouse","granary","water-mill","trade-house","bakery","windmill"].includes(building.type)?"shingles":"thatch";
  const blocks=parts(building).map(part=>({...part,roofKind,school:part===schoolHall}));
  const bounds=buildingBounds(building);
  if(building.type==="cathedral")bounds[1]-=30;
  const surface=structureSurface(bounds,c=>{
    yard(c,L,frozen,lod);
    const items=[];
    for(const part of blocks) {
      const g=L.quad(...part.rect);
      castShadow(c,g,stage<=2?1:stage===3?part.h*.58:part.h*.9);
      items.push({y:mix(g[0],g[2],.5)[1],draw:()=>drawPart(c,L,part,stage,lod,frozen)});
    }
    if(!blocks.length) earthworks(c,L,building.type,phase,lod,frozen);
    items.push({y:L.point(.5,.87)[1],draw:()=>stock(c,L,lod,frozen,stage)});
    for(const item of items.sort((a,b)=>a.y-b.y)) item.draw();
  },[4,2,1][lod]);
  return {...surface,effects:{}};
}

export function makeBuildersWorkshopSurface(building,frozen,lod=0) {
  const L=layout(building),{point,quad,turn}=L;
  const surface=structureSurface(buildingBounds(building),c=>{
    yard(c,L,frozen,lod);
    castShadow(c,quad(...workshop.rect),7);
    const front=()=>{
      stock(c,L,lod,frozen);
      // Carpenter's trestles carrying a long squared timber.
      const a=point(.08,.74),b=point(.47,.74);
      for(const t of [.16,.84]) {
        const foot=mix(a,b,t);
        for(const side of [-1,1]) timber(c,[foot[0]+side*.82,foot[1]+.2],up(foot,1.95),.44);
      }
      timber(c,up(a,1.8),up(b,1.8),.82);
      barrel(c,point(.93,.46),1.8,.84);
    };
    if(turn===1 || turn===2) front();
    gabled(c,L,{...workshop,plinth:1.05,upper:"plaster",roof:"thatch",frozen,lod,seed:35,
      openings:(i,p,lit)=>{
        if(i===2) {
          door(c,p,.44,.13,4.2,lod);
          // Suspended board with a pale carpenter's mallet.
          const sign=[p(.67,2.32),p(.94,2.32),p(.94,4.64),p(.67,4.64)];
          poly(c,sign,"#49301f");
          poly(c,sign.map(q=>mix(q,p(.805,3.48),.85)),"#814029");
          line(c,p(.805,2.73),p(.805,4.02),"#ecd7a0",.32);
          line(c,p(.745,3.97),p(.865,3.97),"#f3d9a1",.68);
          windowOpening(c,p,.17,.065,2,1.6,lit,lod);
        } else for(const s of [.28,.72]) windowOpening(c,p,s,.085,2,1.7,lit,lod);
      }});
    if(turn===0 || turn===3) front();
  },[4,2,1][lod]);
  return {...surface,effects:{}};
}

