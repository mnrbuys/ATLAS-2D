import { hash } from '../math.js';
import { buildingBounds, structureSurface } from './building-art.js';
import { castShadow } from './building-shadow.js';
import { up, poly, line, oval, shadow, layout, walls, sackPile, barrel, basket } from './brewing-art.js';
import { roofFaceLit } from './roof-weathering.js';

// Tier 1 hovels: low, earthfast one-room dwellings for peasants and labourers.
// Crude wattle-and-daub walls on crooked roundwood posts (or drystone rubble
// on the -stone variants), a heavy, sagging straw thatch with a thick eave,
// a soot-rimmed smoke hole instead of a chimney, unglazed openings and a
// plank door hung on leather straps.
//
// LOD follows the shared building contract (malthouse, brewhouse, tavern,
// storehouses): textures are rasterised at [4, 2, 1] × the base resolution;
// lod 0 adds fine material detail, lod 1 keeps the broad textures and key
// props, and lod 2 keeps only the silhouette, colour masses and openings.
const RESOLUTION=[4,2,1];

const mix=(a,b,t)=>[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t];
const shade=(hex,k)=>'#'+hex.slice(1,7).match(/../g).map(s=>Math.min(255,Math.round(parseInt(s,16)*k)).toString(16).padStart(2,'0')).join('')+hex.slice(7);
const wallLen=p=>Math.hypot(p(1,0)[0]-p(0,0)[0],p(1,0)[1]-p(0,0)[1])||1;
const visible=(i,turn)=>{const f=(i+turn)&3;return f===1||f===2;};
function polyline(c,pts,color,width){c.beginPath();pts.forEach((q,i)=>i?c.lineTo(...q):c.moveTo(...q));c.strokeStyle=color;c.lineWidth=width;c.stroke();}
function clipTo(c,pts){c.beginPath();pts.forEach((q,i)=>i?c.lineTo(...q):c.moveTo(...q));c.closePath();c.clip();}

function rand(seed,n){let x=Math.imul((seed|0)+n*127,1664525)+1013904223;x^=x>>>16;return (x>>>0)/4294967296;}
export function hovelAppearance(id){
  const seed=Math.imul(id|0,2654435761)>>>0;
  return {variant:Math.floor(rand(seed,1)*5),roof:Math.floor(rand(seed,2)*5),wall:Math.floor(rand(seed,3)*5),
    timber:Math.floor(rand(seed,4)*5),detail:Math.floor(rand(seed,5)*5),seed};
}

const THATCH={
  honey:['#a88b55','#9b7d4a','#b19662','#8a6f42','#a3864f'],
  grey:['#8e866f','#807862','#9a917a','#7b7360','#938a72'],
  dark:['#7d6849','#705c40','#887250','#62503a','#77623f'],
};
const DAUB_SUN=['#a8916b','#9c845f','#b29c77','#94805e'],DAUB_SHADE=['#7c6a50','#715f47','#857258','#6b5a43'];
const POST_SUN='#5a4430',POST_SHADE='#3f3022',ROUNDWOOD='#4e3a27';

// ---- Walls -----------------------------------------------------------------

// Wattle and daub: clay and dung pressed over woven hazel, never quite flat,
// with the weave showing where the daub has fallen away and a band of mud
// splashed up from the yard. Crooked roundwood posts stand at the corners.
function daubWall(c,p,{h,rise=0,lod,seed,lit}){
  const pal=lit?DAUB_SUN:DAUB_SHADE,len=wallLen(p),post=lit?POST_SUN:POST_SHADE;
  poly(c,[p(0,0),p(1,0),p(1,h),...(rise?[p(.5,h+rise)]:[]),p(0,h)],pal[0]);
  if(lod<2){
    // Hand-applied daub dries unevenly; broad blotches survive downsampling.
    const n=lod===0?Math.max(5,Math.round(len/1.4)):3;
    for(let i=0;i<n;i++){
      const s=.05+hash(seed,i,401)*.9,w=.05+hash(seed,i,402)*.1,z=hash(seed,i,403)*h*.6,z1=Math.min(h-.15,z+1+hash(seed,i,404)*h*.45);
      const s0=Math.max(0,s-w),s1=Math.min(1,s+w);
      poly(c,[p(s0,z+.2),p(s,z),p(s1,z+.25),p(s1-.01,z1-.1),p(s+.02,z1),p(s0+.01,z1-.15)],pal[1+i%3]);
    }
    // Patches where the daub has fallen away from the woven wattle.
    const patches=lod===0?(hash(seed,0,405)<.6?1:2):(hash(seed,0,405)<.55?1:0);
    for(let k=0;k<patches;k++){
      const cs=.22+hash(seed,k,406)*.56,cz=1+hash(seed,k,407)*Math.max(.2,h-2.4);
      const ws=Math.min(.18,(.9+hash(seed,k,408)*.5)/len),hz=.5+hash(seed,k,409)*.35;
      const rim=Array.from({length:8},(_,j)=>{const a=j/8*Math.PI*2,r=.8+hash(seed,k*8+j,410)*.4;return p(cs+Math.cos(a)*ws*r,cz+Math.sin(a)*hz*r);});
      poly(c,rim,lit?'#4f3d2a':'#3a2c1f');
      c.save();clipTo(c,rim);
      const stakes=lod===0?5:3;
      for(let m=0;m<stakes;m++){const s=cs-ws+2*ws*(m+.5)/stakes;line(c,p(s,cz-hz*1.2),p(s,cz+hz*1.2),lit?'#6e5638':'#56432c',lod===0?.17:.22);}
      const rows=lod===0?Math.round(hz*2/.2):2;
      for(let r=0;r<rows;r++){
        const z=cz-hz+(r+.5)*2*hz/rows;
        polyline(c,Array.from({length:stakes*2+1},(_,m)=>p(cs-ws*1.2+2.4*ws*m/(stakes*2),z+((m+r)%2?.06:-.06))),lit?'#9d7d52':'#7a6142',lod===0?.16:.22);
      }
      c.restore();
      if(lod===0)polyline(c,[...rim,rim[0]],lit?'#cdb99266':'#9e8c6c55',.12);
    }
    // Shrinkage cracks.
    if(lod===0)for(let i=0;i<3;i++){
      const s=.1+hash(seed,i,411)*.8,z=.8+hash(seed,i,412)*(h-1.6);
      polyline(c,[p(s,z),p(s+.012,z+.35),p(s-.006,z+.7),p(s+.01,z+1)],'#4e3f2e70',.09);
    }
  }
  // Mud splashed up from the yard.
  if(lod<2){
    const n=lod===0?16:8;
    const ragged=Array.from({length:n+1},(_,j)=>p(j/n,.45+hash(seed,j,413)*(lod===0?.4:.25)));
    poly(c,[p(0,0),p(1,0),...ragged.reverse()],lit?'#4f3f2c70':'#3a2e2160');
  }else poly(c,[p(0,0),p(1,0),p(1,.5),p(0,.5)],'#4f402d40');
  // Crooked roundwood corner posts, a mid post on long walls, and the wall plate.
  for(const [n,s] of [.018,.982].entries()){
    const lean=(hash(seed,n,414)-.5)*.025;
    line(c,p(s+lean,0),p(s,h),post,.62);
    if(lod<2)line(c,p(s+lean+.006,.1),p(s+.006,h-.1),lit?'#8a6c4a88':'#6a523a77',.14);
  }
  if(lod<2&&len>9){const lean=(hash(seed,3,414)-.5)*.02;line(c,p(.5+lean,0),p(.5,h),post,.48);}
  polyline(c,[p(0,h-.08),p(.5,h-.12),p(1,h-.08)],post,.42);
}

// ---- Openings --------------------------------------------------------------

// A plank door hung on leather straps in a rough-cut opening under a crooked
// roundwood lintel. No iron.
function plankDoor(c,p,s,w,hh,lit,lod,seed){
  const k=lit?1:.78;
  poly(c,[p(s-w*1.14,0),p(s+w*1.14,0),p(s+w*1.1,hh+.12),p(s-w*1.16,hh+.08)],'#241c15');
  const boards=[1,3,4][2-lod]??1,tones=['#6e5136','#7a5a3b','#664a31','#735539'],gap=w*.05;
  for(let b=0;b<boards;b++){
    const s0=s-w+2*w*b/boards+(b?gap:0),s1=s-w+2*w*(b+1)/boards;
    poly(c,[p(s0,.04),p(s1,.04),p(s1,hh-hash(seed,b,421)*.12),p(s0,hh-hash(seed,b+1,421)*.12)],shade(tones[b%4],k));
  }
  if(lod<2){
    for(const z of [hh*.22,hh*.74]){
      line(c,p(s-w*.96,z),p(s-w*.12,z),'#3a2818',lod===0?.24:.3);
      if(lod===0)oval(c,p(s-w*.92,z),.12,.09,'#2a1d13');
    }
    if(lod===0){line(c,p(s+w*.7,hh*.5),p(s+w*.78,hh*.42),'#c2a97a',.07);oval(c,p(s+w*.7,hh*.5),.07,.06,'#3a2818');}
  }
  line(c,p(s-w*1.42,hh+.14),p(s+w*1.36,hh+.3),ROUNDWOOD,.42);
  if(lod<2)line(c,p(s-w*1.3,hh+.3),p(s+w*1.25,hh+.44),'#8d6f4b88',.12);
}

// An unglazed opening with a wicker or board shutter propped open beside it.
function unglazed(c,p,s,w,z,hh,lit,lod,seed){
  const k=lit?1:.76;
  poly(c,[p(s-w,z),p(s+w,z+.04),p(s+w*.96,z+hh),p(s-w*1.04,z+hh-.03)],'#1f1914');
  line(c,p(s-w*1.4,z+hh+.1),p(s+w*1.35,z+hh+.16),ROUNDWOOD,.3);
  if(lod===2)return;
  const wicker=hash(seed,0,451)>.45,a=s+w*1.25,b=s+w*2.45;
  const leaf=[p(a,z),p(b,z+.08),p(b,z+hh+.04),p(a,z+hh)];
  poly(c,leaf,shade(wicker?'#8a7048':'#6f5539',k));
  if(lod===0){
    if(wicker){
      for(let r=1;r<4;r++)line(c,p(a,z+hh*r/4),p(b,z+hh*r/4+.03),'#5a463099',.1);
      for(let r=1;r<3;r++)line(c,p(a+(b-a)*r/3,z+.02),p(a+(b-a)*r/3,z+hh),'#5a463099',.1);
    }else line(c,p((a+b)/2,z+.04),p((a+b)/2,z+hh),'#4a372588',.1);
    oval(c,p(s,z-.08),w*3,.08,'#6a58407a');
  }
}

// ---- Roof ------------------------------------------------------------------

// A heavy thatch overhangs the walls at the eaves and gables, and the long
// ridge bows a little under its weight. `at(s, t)` runs from the eave (t = 0)
// to the ridge (t = 1), with s along the ridge.
function roofFrame([a,b,d,f],{sag,ox,oy}){
  const a1=mix(a,b,-ox),b1=mix(a,b,1+ox),f1=mix(f,d,-ox),d1=mix(f,d,1+ox);
  const a2=mix(f1,a1,1+oy),b2=mix(d1,b1,1+oy);
  const bow=s=>4*s*(1-s);
  const eave=s=>{const q=mix(a2,b2,s);return [q[0],q[1]+sag*.45*bow(s)];};
  const ridge=s=>{const q=mix(f1,d1,s);return [q[0],q[1]+sag*bow(s)];};
  const at=(s,t)=>mix(eave(s),ridge(s),t);
  const N=12,outline=[...Array.from({length:N+1},(_,i)=>at(i/N,0)),...Array.from({length:N+1},(_,i)=>at(1-i/N,1))];
  return {at,eave,ridge,outline};
}

function thatchFace(c,F,{lit,frozen,lod,seed,palette}){
  const k=lit?1:.74,pal=palette.map(x=>shade(x,k));
  poly(c,F.outline,frozen?(lit?'#dfe7e8':'#b7c4c6'):pal[0]);
  c.save();clipTo(c,F.outline);
  if(!frozen){
    // Courses laid from the eave up, each lapping the one below with a
    // ragged, shadowed butt edge.
    const courses=[7,4,2][lod],n=[18,9,3][lod];
    for(let i=0;i<courses;i++){
      const t0=i/courses,t1=(i+1)/courses;
      const lower=Array.from({length:n+1},(_,j)=>F.at(j/n,t0+(lod<2?(hash(seed,i*31+j,432)-.5)*(lod===0?.04:.02):0)));
      poly(c,[...lower,F.at(1,t1+.02),F.at(0,t1+.02)],pal[1+Math.floor(hash(seed,i,431)*(pal.length-1))]);
      if(lod<2&&i>0)polyline(c,lower,lit?'#3b2e1f55':'#2a20165e',lod===0?.22:.3);
    }
    // Straw fibres following the fall of the roof.
    if(lod<2){
      const count=lod===0?150:55;
      for(let i=0;i<count;i++){
        const s=hash(seed,i,433),t=hash(seed,i,434)*.94,l=(lod===0?.05:.08)+hash(seed,i,435)*.06;
        line(c,F.at(s,Math.min(1,t+l)),F.at(s+(hash(seed,i,436)-.5)*.012,t),
          i%3?(lit?'#d9bf8566':'#a68f6655'):'#3f31215c',lod===0?.13:.2);
      }
    }
    // Weathering: darker damp patches, and moss where the slope stays shaded.
    const patches=lod===2?(lit?0:1):(lit?2:4)+(lod===0?2:0);
    for(let i=0;i<patches;i++){
      const s=.08+hash(seed,i,437)*.84,t=.1+hash(seed,i,438)*.6,w=.05+hash(seed,i,439)*.09,v=.08+hash(seed,i,440)*.1;
      poly(c,[F.at(s-w,t),F.at(s,t-v),F.at(s+w,t+.02),F.at(s+w*.2,t+v),F.at(s-w*.7,t+v*.8)],
        lit?'#4d402a30':(i%2?'#4c5a3a48':'#3e352540'));
    }
  }else if(lod<2){
    for(let i=1;i<[6,3][lod];i++)polyline(c,Array.from({length:9},(_,j)=>F.at(j/8,i/[6,3][lod]+(hash(seed,i*9+j,442)-.5)*.03)),'#9fb0b455',.2);
    if(lod===0)for(let i=0;i<24;i++){const q=F.at(hash(seed,i,443),hash(seed,i,444));oval(c,q,.18,.08,'#f6fafab0');}
  }
  c.restore();
}

// The thick, cut-straw eave that sits low over the front wall, with the
// shadow it throws onto the daub beneath.
function eaveLip(c,F,{lit,frozen,lod,seed,palette}){
  const n=[22,10,2][lod],thick=.55;
  const top=Array.from({length:n+1},(_,j)=>F.at(j/n,0));
  const bottom=top.map((q,j)=>[q[0],q[1]+thick+(lod<2&&j>0&&j<n?(hash(seed,j,441)-.5)*(lod===0?.3:.16):0)]);
  if(!frozen)poly(c,[...bottom,...bottom.map(q=>[q[0],q[1]+.75]).reverse()],lod===2?'#1a140e22':'#1a140e30');
  poly(c,[...top,...[...bottom].reverse()],frozen?(lit?'#c9d3d4':'#a9b6b8'):shade(palette[3],lit?.8:.6));
  if(frozen)return;
  if(lod<2)polyline(c,top.map(q=>[q[0],q[1]+.12]),shade(palette[2],lit?1.05:.8),lod===0?.18:.25);
  if(lod===0)for(let j=0;j<n*2;j++){
    const q=F.at(hash(seed,j,442),0);
    line(c,[q[0],q[1]+thick*.6],[q[0]+(hash(seed,j,443)-.5)*.15,q[1]+thick+.12+hash(seed,j,444)*.25],'#c7aa6e70',.1);
  }
}

// The thickness of the thatch along a visible gable (the verge).
function verge(c,F,s,{lit,frozen,lod,palette}){
  const n=[8,4,1][lod],edge=Array.from({length:n+1},(_,j)=>F.at(s,j/n));
  poly(c,[...edge,...edge.map(q=>[q[0],q[1]+.38]).reverse()],frozen?'#c3cdce':shade(palette[3],lit?.72:.56));
}

function ridgeRoll(c,front,{frozen,lod}){
  const n=[16,8,2][lod],pts=Array.from({length:n+1},(_,j)=>front.ridge(j/n));
  polyline(c,pts,frozen?'#e9eeee':'#6e5737',[1.1,1,.9][lod]);
  polyline(c,pts.map(q=>[q[0],q[1]-.25]),frozen?'#f6f9f9':'#a88c5c',.42);
  if(frozen||lod===2)return;
  // Hazel liggers pegged along the ridge, cross-spars close up.
  for(const t of [.9,.8])polyline(c,Array.from({length:n+1},(_,j)=>front.at(j/n,t)),'#5d4a30',lod===0?.2:.26);
  if(lod===0){
    const len=Math.hypot(...[0,1].map(i=>front.ridge(0)[i]-front.ridge(1)[i])),m=Math.max(6,Math.round(len/1.3));
    for(let k=0;k<m;k++){
      const s=(k+.5)/m;
      line(c,front.at(s-.022,.79),front.at(s+.022,.91),'#5d4a30',.15);
      line(c,front.at(s+.022,.79),front.at(s-.022,.91),'#5d4a30',.15);
    }
  }
}

// A soot-rimmed hole in the thatch, flush with the slope, with a soot streak
// running down from it. Hovels had no chimney.
function smokeHole(c,front,sv,{frozen,lod,seed}){
  const v=front.at(sv,.9);
  if(!frozen){
    if(lod<2)for(let k=0;k<[5,3][lod];k++){
      const s=sv+(hash(seed,k,452)-.5)*.05;
      line(c,front.at(s,.86),front.at(s+(hash(seed,k,453)-.5)*.02,.5+hash(seed,k,454)*.22),'#2a221a38',lod===0?.35:.5);
    }else line(c,front.at(sv,.86),front.at(sv,.62),'#2a221a30',.7);
  }
  oval(c,v,.8,.36,frozen?'#c3ccce':'#3b2f22b0');
  oval(c,[v[0],v[1]+.03],.52,.23,'#1d1712');
  if(lod===0&&!frozen)for(let k=0;k<6;k++){
    const a=k/6*Math.PI*2,q=[v[0]+Math.cos(a)*.75,v[1]+Math.sin(a)*.32];
    line(c,q,[q[0]+Math.cos(a)*.18,q[1]+Math.sin(a)*.1],'#2b2219aa',.1);
  }
  return [v[0],v[1]-.3];
}

// ---- Yard ------------------------------------------------------------------

function woodpile(c,[x,y],lod){
  shadow(c,[x,y],1.6,.45);
  c.save();c.translate(x,y);c.scale(.5,.5);
  for(let row=0;row<3;row++)for(let col=0;col<4-row%2;col++){
    const q=[(col-1.5+(row%2)*.5)*1.13,-.45-row*.8];
    line(c,[q[0]+1.65,q[1]-.88],q,'#765536',.87);
    oval(c,q,.5,.39,'#bb9667');if(lod===0)oval(c,q,.19,.14,'#916943');
  }
  c.restore();
}
function choppingBlock(c,[x,y],lod){
  shadow(c,[x,y],.9,.3);
  poly(c,[[x-.7,y-1.1],[x+.7,y-1.1],[x+.7,y],[x-.7,y]],'#6f5137');
  oval(c,[x,y],.7,.28,'#6f5137');oval(c,[x,y-1.1],.7,.28,'#b8935f');
  if(lod===0)oval(c,[x,y-1.1],.35,.13,'#9c7a4e');
  line(c,[x+.1,y-1.2],[x+.9,y-2.6],'#8a6a45',.3);
  poly(c,[[x+.7,y-2.7],[x+1.25,y-2.45],[x+1.05,y-2.05]],'#7b7d74');
}
function tub(c,[x,y]){
  shadow(c,[x,y],1.4,.45);
  poly(c,[[x-1.1,y-.85],[x+1.1,y-.85],[x+.95,y],[x-.95,y]],'#7c5a39');
  oval(c,[x,y-.85],1.1,.42,'#a07c52');oval(c,[x,y-.87],.88,.32,'#3f4a48');
  line(c,[x-1.05,y-.42],[x+1.05,y-.42],'#4e3a27',.2);
}
function ivy(c,p,s,h,seed,frozen,lod){
  if(lod===2)return;
  const top=h*(.5+hash(seed,0,211)*.3),n=lod===0?12:7;
  let prev=p(s,0);
  for(let i=1;i<=n;i++){
    const q=p(s+Math.sin(i*1.3+(seed&7))*.015,top*i/n);
    line(c,prev,q,'#4e5e37',.26);
    for(let j=0;j<(lod===0?3:2);j++){
      const a=hash(seed,i*5+j,212)*Math.PI*2;
      oval(c,[q[0]+Math.cos(a)*.4,q[1]+Math.sin(a)*.26],.22,.16,frozen?'#7f8a6f':j%2?'#5f7a43':'#7d9150');
    }
    prev=q;
  }
}

// Mud trodden in at the doorstep. The shared entrance path carries on from
// here to the plot edge, so only the first stretch is churned and puddled.
function doorstepMud(c,point,from,to,{frozen,lod,seed}){
  const n=[4,3,2][lod],end=mix(from,to,.45);
  for(let k=0;k<n;k++)oval(c,point(...mix(from,end,k/(n-1))),1.3-k*.1,.5,frozen?'#a8a49a40':'#5a473352');
  if(frozen||lod===2)return;
  oval(c,point(...from),1.15,.44,'#4a3a2870');
  if(lod===0){
    for(let i=0;i<6;i++){const q=point(...mix(from,end,hash(seed,i,461)));oval(c,[q[0]+(hash(seed,i,462)-.5)*1.8,q[1]+(hash(seed,i,463)-.5)*.7],.13,.07,'#7a684e88');}
    if(hash(seed,0,464)>.4){const q=point(...mix(from,end,.6));oval(c,[q[0]+.35,q[1]],.55,.2,'#4f5b5970');oval(c,[q[0]+.2,q[1]-.04],.26,.07,'#a9b8b550');}
  }
}

export function makeHovelSurface(building,frozen,lod=0){
  const a=building.appearanceSeed??hovelAppearance(building.id??1),seed=a.seed;
  const stone=building.type.endsWith('-stone'),small=building.type.startsWith('hovel-2x2');
  const L=layout(building),{point,quad,turn}=L,effects={};
  const sLen=turn&1?building.v1:building.u1,tLen=turn&1?building.u1:building.v1;
  // The smallest hovel is a narrow one-room dwelling entered at the gable.
  const alongT=small||tLen>=sLen;
  const rect=small?[.165,.08,.835,.9]:[.15,.15,.85,.85];
  const h=small?3.45+a.variant*.06:3.9+a.variant*.1;
  const rise=small?3.9+a.wall*.1:4.7+a.wall*.15;
  const front=small?2:alongT?1:2,rear=(front+2)&3;
  const entry=small?(a.variant%2?.59:.41):.5;
  const material=building.type==='hovel-3x3-stone'?'honey':building.type==='hovel-2x3-stone'?'dark':(['grey','honey','dark'][Math.floor(hash(seed,0,619)*3)]??'grey');
  const palette=THATCH[material];
  const surface=structureSurface(buildingBounds(building),c=>{
    castShadow(c,quad(...rect),h+rise*.6);
    const [l,t,r,b]=rect,sd=small?r+(l-r)*entry:.5;
    const from=[[sd,t],[r,sd],[sd,b],[l,sd]][front],to=[[sd,.02],[.98,sd],[sd,.98],[.02,sd]][front];
    doorstepMud(c,point,from,to,{frozen,lod,seed});
    const items=[];
    items.push({y:point(.5,.5)[1],draw:()=>{
      const g=quad(...rect),e=g.map(q=>up(q,h));
      const ridge=alongT?[up(mix(e[0],e[1],.5),rise),up(mix(e[3],e[2],.5),rise)]:[up(mix(e[0],e[3],.5),rise),up(mix(e[1],e[2],.5),rise)];
      const gables=alongT?[0,2]:[1,3];
      const ridgeFor=i=>alongT?ridge[i===0?0:1]:ridge[i===1?1:0];
      walls(c,{g,e,h,turn,gables,ridgeFor,rise,upper:stone?'rubble':'plaster',lod,seed,
        paintUpper:stone?undefined:daubWall,
        openings:(i,p,lit,wallH)=>{
          const len=wallLen(p);
          if(small){
            if(i===front)plankDoor(c,p,entry,.86/len,2.55,lit,lod,seed+i);
            else if(i%2===1)unglazed(c,p,i===1?.34:.66,.4/len,1.35,.6,lit,lod,seed+i);
            return;
          }
          if(hash(seed,i,213)<.45)ivy(c,p,hash(seed,i,214)<.5?.06:.94,wallH,seed+i*31,frozen,lod);
          const dw=1/len,ww=.42/len;
          if(i===front){
            plankDoor(c,p,.5,dw,2.75,lit,lod,seed+i);
            const off=dw*1.4+ww*1.6;
            if(.5-off-ww*1.3>.08)unglazed(c,p,.5+(hash(seed,i,215)<.5?-off:off),ww,1.5,.65,lit,lod,seed+i);
          }else if(i===rear)unglazed(c,p,hash(seed,i,216)<.5?.3:.7,ww,1.5,.65,lit,lod,seed+i);
          else unglazed(c,p,.5,ww*.8,1.6,.5,lit,lod,seed+i);
        }});
      const faces=(alongT?[[e[0],e[3],ridge[1],ridge[0]],[e[1],e[2],ridge[1],ridge[0]]]:[[e[0],e[1],ridge[1],ridge[0]],[e[3],e[2],ridge[1],ridge[0]]])
        .sort((x,y)=>(x[0][1]+x[1][1])-(y[0][1]+y[1][1]));
      const frames=faces.map(f=>roofFrame(f,{sag:small?.22:.32,ox:small?.07:.05,oy:.1}));
      const lits=faces.map(f=>roofFaceLit(f,rise));
      frames.forEach((F,k)=>thatchFace(c,F,{lit:lits[k],frozen,lod,seed:seed+k*17,palette}));
      eaveLip(c,frames[1],{lit:lits[1],frozen,lod,seed,palette});
      // s = 0 lies at gable 0 (ridge along t) or gable 3 (ridge along s).
      const ends=gables.filter(i=>visible(i,turn)).map(i=>alongT?(i===0?0:1):(i===3?0:1));
      for(const s of ends)frames.forEach((F,k)=>verge(c,F,s,{lit:lits[k],frozen,lod,palette}));
      ridgeRoll(c,frames[1],{frozen,lod});
      effects.smoke=smokeHole(c,frames[1],.32+a.roof*.07,{frozen,lod,seed});
      // Short crossed rafter ends where the ridge meets a visible gable.
      if(lod<2)for(const s of ends){
        const [x,y]=frames[1].ridge(s);
        line(c,[x-.5,y+.22],[x+.36,y-.58],frozen?'#5e5348':ROUNDWOOD,.26);
        line(c,[x+.5,y+.22],[x-.36,y-.58],frozen?'#5e5348':ROUNDWOOD,.26);
      }
    }});
    // Sparse yard clutter: up to three props close up, two at mid zoom, none far out.
    const max=[small?2:3,small?1:2,0][lod]??0;
    if(max){
      const slots=small?[[a.detail%2?.08:.92,.8],[a.detail%2?.92:.08,.32]]:[[.05,.24],[.76,.05],[.95,.76],[.24,.95]];
      const kinds=small?[p=>basket(c,p),p=>(a.detail>2?tub(c,p):woodpile(c,p,lod))]
        :[p=>woodpile(c,p,lod),p=>tub(c,p),p=>{basket(c,p);if(lod===0)basket(c,[p[0]+1.3,p[1]+.3]);},p=>sackPile(c,p,seed+3,lod===0?3:2),p=>choppingBlock(c,p,lod),p=>barrel(c,p,1.3,.55)];
      const o=Math.floor(hash(seed,0,220)*kinds.length);
      let placed=0;
      slots.forEach((s,k)=>{
        if(placed>=max||(!small&&hash(seed,k,221)>.7))return;
        const p=point(...s),draw=small?kinds[k]:kinds[(k+o)%kinds.length];placed++;
        items.push({y:p[1],draw:()=>draw(p)});
      });
    }
    items.sort((x,y)=>x.y-y.y).forEach(item=>item.draw());
  },RESOLUTION[lod]??1);
  return {...surface,effects};
}
