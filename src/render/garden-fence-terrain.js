import { hash } from '../math.js';
import { PLACEMENT_CELL_SIZE as CELL, project } from '../world/grid.js';
import { fieldPoly } from '../systems/field-shape.js';

const lerp=(a,b,t)=>[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t];
const line=(c,a,b,col,w)=>{c.beginPath();c.moveTo(...a);c.lineTo(...b);c.lineWidth=w;c.strokeStyle=col;c.stroke();};
const ellipse=(c,p,rx,ry,col)=>{c.beginPath();c.ellipse(p[0],p[1],rx,ry,0,0,Math.PI*2);c.fillStyle=col;c.fill();};
const raise=(p,h)=>[p[0],p[1]-h];
const unit=Math.hypot(...project(CELL,0));

// Thin, patchy winter snow. The world uses pale snow over hill-shaded land,
// not an opaque white slab. Break up the garden's old flat white base with
// muted dormant ground, irregular snow cover and a little exposed soil.
// This is clipped by the caller to the actual plot polygon.
function paintWinterGround(c,polygon,seed,lod){
  const pts=polygon.map(p=>project(...p));
  c.save();
  c.globalAlpha=.87;
  c.beginPath();pts.forEach((p,i)=>i?c.lineTo(...p):c.moveTo(...p));c.closePath();
  c.fillStyle='#9da99d';c.fill();
  const u0=Math.min(...polygon.map(p=>p[0])),u1=Math.max(...polygon.map(p=>p[0]));
  const v0=Math.min(...polygon.map(p=>p[1])),v1=Math.max(...polygon.map(p=>p[1]));
  const step=CELL*(lod===0?.35:.7);
  const nx=Math.min(250,Math.ceil((u1-u0)/step)),ny=Math.min(250,Math.ceil((v1-v0)/step));
  for(let i=0;i<nx;i++)for(let j=0;j<ny;j++){
    const r=hash(seed+i,j,881),s=hash(seed+i,j,882);
    const u=u0+(i+.5+(r-.5)*.35)*step,v=v0+(j+.5+(s-.5)*.35)*step;
    const p=project(u,v),size=unit*(lod===0?.23:.36);
    if(r>.24){
      c.globalAlpha=.19+.27*s;
      ellipse(c,p,size*(.8+s),size*(.35+.25*r),r>.72?'#e5edf1':'#cbd7d6');
    }else if(lod===0&&s>.4){
      c.globalAlpha=.19;
      ellipse(c,p,size*.7,size*.3,'#736b57');
    }
  }
  c.restore();
}

export function paintGardenMargin(c,plot,{frozen=false,lod=0,seed=1}={}){
  const polygon=fieldPoly(plot);
  c.save();c.lineCap='round';
  if(frozen)paintWinterGround(c,polygon,seed,lod);
  for(let e=0;e<polygon.length;e++){
    const a=polygon[e],b=polygon[(e+1)%polygon.length];
    const len=Math.hypot(b[0]-a[0],b[1]-a[1]);
    const steps=Math.min(500,Math.ceil(len/(CELL*.18)));
    for(let i=0;i<steps;i++){
      const r=hash(seed,e*2003+i,771),t=(i+.5+(r-.5)*.5)/steps;
      const p=project(a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t);
      const w=unit*(.13+.12*hash(seed,e*2003+i,772));
      if(r>.24){
        c.globalAlpha=frozen?.23:.30;
        ellipse(c,[p[0]+(r-.5)*unit*.12,p[1]],w,w*.33,frozen?'#b9c6c6':r>.6?'#4f6541':'#6f7650');
      }
      if(lod===0&&r>.63){
        c.globalAlpha=frozen?.45:.75;
        const h=unit*(.06+.12*hash(seed,e*2003+i,773));
        line(c,p,[p[0]-w*.12,p[1]-h],frozen?'#b7c6c5':'#65784a',unit*.014);
        line(c,p,[p[0]+w*.16,p[1]-h*.7],frozen?'#b7c6c5':'#7e8854',unit*.013);
      }
    }
  }
  c.restore();
}

export function paintWeatheredFence(c,a,b,{frozen=false,lod=0,k=unit,seed=1,gate=false}={}){
  const length=Math.hypot(b[0]-a[0],b[1]-a[1]);if(length<.001)return;
  const h=k*.40;c.save();c.lineCap='butt';
  line(c,[a[0]+k*.09,a[1]+k*.06],[b[0]+k*.09,b[1]+k*.06],'#1f281c35',k*.085);
  if(lod===0&&!frozen){const n=Math.max(2,Math.ceil(length/(k*.16)));
    for(let i=0;i<=n;i++){const r=hash(seed,i,781);if(r<.48)continue;
      const p=lerp(a,b,i/n),z=k*(.035+r*.065);
      line(c,p,[p[0]+(r-.5)*k*.05,p[1]-z],r>.8?'#84905b':'#5d7447',k*.018);
    }
  }
  for(const z of [.33,.73])line(c,raise(a,h*z),raise(b,h*z),frozen?'#797c70':'#67523a',k*(lod===0?.028:.048));
  if(lod===0){const n=Math.max(2,Math.ceil(length/(k*.12)));
    for(let i=0;i<=n;i++){
      const p=lerp(a,b,i/n),r=hash(seed,i,782),lean=(hash(seed,i,783)-.5)*k*.025;
      const top=h*(.86+.13*r),col=frozen?'#858a80':r>.65?'#8a7351':r>.3?'#776146':'#65533e';
      line(c,p,[p[0]+lean,p[1]-top],col,k*.031);
      if(r>.68)line(c,[p[0]-k*.009,p[1]-h*.15],[p[0]+lean-k*.009,p[1]-top*.9],'#a18b66',k*.009);
    }
  }
  const posts=Math.max(1,Math.round(length/(k*.8)));
  for(let i=0;i<=posts;i++){
    const p=lerp(a,b,i/posts),r=hash(seed,i,784),top=h*(1.04+r*.11);
    line(c,p,raise([p[0]+(r-.5)*k*.015,p[1]],top),'#493a2b',k*(lod===0?.05:.07));
    if(lod===0)line(c,[p[0]-k*.013,p[1]],[p[0]-k*.013,p[1]-top*.9],'#826c4c',k*.012);
  }
  if(frozen)line(c,raise(a,h*.94),raise(b,h*.94),'#e6eded',k*.03);
  c.restore();
}
export function paintWeatheredGate(c,a,b,{frozen=false,k=unit}={}){
  const h=k*.4;
  for(const p of [a,b])line(c,p,raise(p,h*1.15),'#453526',k*.065);
  for(const z of [.28,.58,.84])line(c,raise(a,h*z),raise(b,h*z),'#806647',k*.035);
  line(c,raise(a,h*.28),raise(b,h*.84),'#6c5137',k*.03);
  if(frozen)line(c,raise(a,h*.88),raise(b,h*.88),'#e6eded',k*.025);
}

// Plane-cut palings at cottages, dressed stone with matching gate piers at townhouses.
// Fence pieces still sort against villagers and buildings independently.
export function paintGardenBoundary(c,a,b,{tier,frozen,lod,k,seed}){
  if(tier===1)return paintWeatheredFence(c,a,b,{frozen,lod,k,seed});
  const length=Math.hypot(b[0]-a[0],b[1]-a[1]);
  if(length<.001)return;
  const lit=b[0]<a[0],h=k*.36;
  const rail=(z,color,w)=>line(c,raise(a,h*z),raise(b,h*z),color,k*w);
  rail(0,'#251e1966',.12);
  if(tier===2){
    for(const z of [.23,.73])rail(z,'#60452d',lod===2?.085:.05);
    const n=Math.max(1,Math.round(length/(k*.2)));
    if(lod<2)for(let i=0;i<n;i++){
      const q=lerp(a,b,(i+.5)/n);
      line(c,q,raise(q,h),lit?'#aa8155':'#886444',k*.092);
      if(!lod)line(c,raise(q,h*.94),raise(q,h*1.04),frozen?'#e6eceb':'#d3ae77',k*.065);
    }
    rail(.86,frozen?'#d9e0df':'#815936',.046);
  }else{
    c.beginPath();c.moveTo(...a);c.lineTo(...b);c.lineTo(...raise(b,h));c.lineTo(...raise(a,h));
    c.closePath();c.fillStyle=lit?'#a79a80':'#887e6d';c.fill();
    if(!lod){
      const n=Math.max(1,Math.round(length/(k*.48)));
      rail(.5,'#51493c77',.025);
      for(let i=0;i<n;i++){
        const p=lerp(a,b,i/n),q=lerp(a,b,(i+.5)/n);
        line(c,p,raise(p,h*.5),'#51493c88',k*.025);
        line(c,raise(q,h*.5),raise(q,h),'#51493c88',k*.025);
      }
    }
    rail(.9,'#51493d',.066);
    rail(1,frozen?'#e5eeee':'#c7b999',.09);
  }
  const posts=Math.max(1,Math.round(length/(k*(tier===2?1.2:2.8))));
  for(let i=0;i<=posts;i++){
    const q=lerp(a,b,i/posts),cap=raise(q,h*1.25);
    line(c,q,cap,tier===2?'#67452c':'#756855',k*(tier===2?.085:.17));
    ellipse(c,cap,k*(tier===2?.053:.115),k*.052,frozen?'#edf2f2':tier===2?'#c89b65':'#d3c5a7');
  }
}
