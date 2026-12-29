import { hash, mix } from "../math.js";
import { Road } from "../world/roads.js";

// Material shades are muted and distinct even at a distance. Winter leaves
// the travelled beds exposed, with a colder palette and pale verges.
const PALETTES = {
  [Road.STONE]: ["#85877b","#b0b1a0","#575d54"],
  [Road.GRAVEL]: ["#9b8568","#c1ad89","#72604d"],
  [Road.MUD]: ["#806349","#a08358","#564332"],
};
const WINTER = {
  [Road.STONE]: ["#828880","#b9c2bb","#59645e"],
  [Road.GRAVEL]: ["#978e7c","#c6baa7","#6c675c"],
  [Road.MUD]: ["#786b58","#a29680","#514c43"],
};
export const roadPalette = (surface,season) => (season==="winter"?WINTER:PALETTES)[surface];

function noise(seed,d,scale,salt) {
  const x=d/scale,i=Math.floor(x),t=x-i;
  return mix(hash(seed,i,salt),hash(seed,i+1,salt),t*t*(3-2*t));
}

// World-distance noise, independent of chunk boundaries, LOD and segment
// subdivision. The same rut centre is used by patches and pooled water.
export function wheelTrackProfile(surface,seed,distance,side,width) {
  const bend=(noise(seed,distance,9.5,330)-.5)*.065;
  const wear=noise(seed+side*719,distance,6.5,331);
  const center=width*(side*(.225+.021*(wear-.5))+bend);
  const half=width*(surface===Road.STONE?.063:surface===Road.GRAVEL?.073:.081)*( .74+.45*wear);
  return {center,half,wear};
}

// Batched paired wheel tracks. Use rounded joins and two widths for
// worn / less worn sections rather than allocating a polygon per rut.
// Break through 2x2 common-bed junctions to avoid striping a plaza.
export function paintWheelTracks(ctx,segments,surface,width,tier,season,wideAt=()=>false) {
  if(tier<2||!segments.length)return;
  const stone=surface===Road.STONE,mud=surface===Road.MUD;
  const worn=new Path2D(),light=new Path2D(),shallow=new Path2D();
  for(const {p,q,nx=0,ny=0,start=0,roadSeed=0} of segments) {
    const length=Math.hypot(q[0]-p[0],q[1]-p[1]);
    if(!length||wideAt((p[0]+q[0])/2,(p[1]+q[1])/2))continue;
    for(const side of [-1,1]){
      const a=wheelTrackProfile(surface,roadSeed,start,side,width),b=wheelTrackProfile(surface,roadSeed,start+length,side,width);
      const path=tier===2&&a.wear+b.wear>1?worn:shallow;
      path.moveTo(p[0]+nx*a.center,p[1]+ny*a.center);
      path.lineTo(q[0]+nx*b.center,q[1]+ny*b.center);
      if(tier===2){
        const sideLit=stone?0:(nx*.6+ny>=0?-1:1);
        light.moveTo(p[0]+nx*(a.center+sideLit*a.half),p[1]+ny*(a.center+sideLit*a.half));
        light.lineTo(q[0]+nx*(b.center+sideLit*b.half),q[1]+ny*(b.center+sideLit*b.half));
      }
    }
  }
  ctx.save();ctx.lineCap="round";
  ctx.strokeStyle=stone?"#454a4138":mud?"#4835268f":"#62503e67";
  ctx.lineWidth=width*(stone?.11:mud?.14:.125);ctx.stroke(shallow);
  if(tier===2){ctx.lineWidth=width*(stone?.135:mud?.16:.15);ctx.stroke(worn);}
  if(tier===2){
    ctx.strokeStyle=season==="winter"?"#d3d6ca80":stone?"#d5d2ba71":mud?"#c3a17885":"#d1b88e75";
    ctx.lineWidth=width*.035;ctx.stroke(light);
  }
  ctx.restore();
}

// Keep sample phase in the route's longitudinal coordinates so neighboring
// chunk paints and different segment divisions use the same decoration.
export function roadSamples(segment,spacing,salt,draw) {
  const {p,q,nx=0,ny=0,start=0,roadSeed=0}=segment;
  const dx=q[0]-p[0],dy=q[1]-p[1],len=Math.hypot(dx,dy);
  if(!len)return;
  for(let i=Math.floor(start/spacing);i*spacing<start+len;i++){
    const d=(i+.18+hash(roadSeed,i,salt)*.64)*spacing;
    if(d<start||d>=start+len)continue;
    const t=(d-start)/len;
    draw(p[0]+dx*t,p[1]+dy*t,dx/len,dy/len,nx,ny,i,roadSeed,d);
  }
}

const circle=(path,x,y,rx,ry,angle=0)=>{
  path.moveTo(x+rx*Math.cos(angle),y+rx*Math.sin(angle));
  path.ellipse(x,y,rx,ry,angle,0,Math.PI*2);
};

// Low flora, gravel spill, edge drains and occasional timber wayposts.
// Nothing is painted in neighbouring occupied areas or across a junction.
// Only the sparse posts extend a little beyond the reserved road corridor.
export function paintRoadsideDetails(ctx,segments,surface,width,tier,{season,shared=()=>false,clear=()=>true,wideAt=()=>false}={}) {
  if(tier<2||!segments.length)return;
  const stone=surface===Road.STONE,mud=surface===Road.MUD,frozen=season==="winter";
  const grass=new Path2D(),gravel=new Path2D(),glint=new Path2D(),drain=new Path2D(),flowers=new Path2D(),posts=[];
  for(const seg of segments){
    roadSamples(seg,2.5,351,(x,y,dx,dy,nx,ny,i,seed,d)=>{
      if(wideAt(x,y))return;
      const side=hash(seed,i,352)>.5?1:-1,offset=side*width*.45;
      if(shared(x+nx*side*(width*.5+.9),y+ny*side*(width*.5+.9)))return;
      const px=x+nx*offset,py=y+ny*offset,r=hash(seed,i,353);
      if(r<.36 && !stone){
        const a=.35+hash(seed,i,354)*.28;
        drain.moveTo(px-dx*a,py-dy*a);drain.lineTo(px+dx*a,py+dy*a);
      }else if(r<.72 || frozen || stone){
        const size=.11+hash(seed,i,355)*.18;
        circle(gravel,px,py,size,size*.63,Math.atan2(dy,dx));
        if(tier===2)circle(glint,px-size*.22,py-size*.18,size*.53,size*.27);
      }else{
        const h=.38+hash(seed,i,356)*.42;
        for(let j=-1;j<=1;j++){
          grass.moveTo(px+j*.11,py);
          grass.lineTo(px+j*.26,py-h*(1-Math.abs(j)*.24));
        }
        if(tier===2&&season==="spring"&&hash(seed,i,357)>.78)circle(flowers,px,py-h,.13,.11);
      }
    });
    if(tier===2&&surface!==Road.MUD)roadSamples(seg,76,361,(x,y,dx,dy,nx,ny,i,seed)=>{
      // Place low signs well away from bridges, road junctions, fields and
      // buildings. A failed candidate simply leaves a natural verge.
      if(hash(seed,i,362)>.58||wideAt(x,y))return;
      const sign=hash(seed,i,363)>.5?1:-1;
      const px=x+nx*sign*(width*.5+1.6),py=y+ny*sign*(width*.5+1.6);
      if(!shared(px,py)&&clear(px,py))posts.push({x:px,y:py,face:dx*sign>=0?1:-1});
    });
  }
  ctx.save();
  ctx.lineCap="round";ctx.strokeStyle=mud?"#4d3e306f":"#61574566";ctx.lineWidth=.19;ctx.stroke(drain);
  ctx.fillStyle=frozen?"#b7bdb5":stone?"#777c6e":"#8d7b5e";ctx.fill(gravel);
  ctx.fillStyle=frozen?"#e4e9e3":"#d4c09b";ctx.fill(glint);
  ctx.lineWidth=.13;ctx.strokeStyle=frozen?"#bfc6b5":season==="autumn"?"#9a9051":"#7f8b50";ctx.stroke(grass);
  ctx.fillStyle="#e5dca0";ctx.fill(flowers);
  for(const {x,y,face} of posts){
    ctx.fillStyle="#302a2250";ctx.beginPath();ctx.ellipse(x+.45,y+.15,.85,.32,0,0,Math.PI*2);ctx.fill();
    ctx.lineWidth=.54;ctx.strokeStyle="#644c35";ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(x,y-2.35);ctx.stroke();
    ctx.lineWidth=.17;ctx.strokeStyle="#c1a173";ctx.beginPath();ctx.moveTo(x-.13,y-.12);ctx.lineTo(x-.13,y-2.30);ctx.stroke();
    ctx.fillStyle="#98744c";ctx.beginPath();ctx.moveTo(x-face*.75,y-2.22);ctx.lineTo(x+face*.60,y-2.25);
    ctx.lineTo(x+face*1.04,y-1.87);ctx.lineTo(x+face*.60,y-1.5);ctx.lineTo(x-face*.75,y-1.48);ctx.closePath();ctx.fill();
    ctx.lineWidth=.12;ctx.strokeStyle="#d4b68b";ctx.beginPath();ctx.moveTo(x-face*.62,y-2.15);ctx.lineTo(x+face*.59,y-2.15);ctx.stroke();
  }
  ctx.restore();
}
