import { hash, clamp } from '../math.js';
import { architectureStyle } from './architecture.js';

const mix=(a,b,t)=>[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t];
function stroke(c,a,b,color,width){c.beginPath();c.moveTo(...a);c.lineTo(...b);c.strokeStyle=color;c.lineWidth=width;c.stroke();}
function patch(c,points,color){c.beginPath();points.forEach((p,i)=>i?c.lineTo(...p):c.moveTo(...p));c.closePath();c.fillStyle=color;c.fill();}

// Clipped, directional thatch bundles and patch repairs. Broad eave stains
// and the ridge read even at the middle detail tier; fine strands at close.
export function thatchGrain(c,a,b,d,e,seed,lod){
  if(lod>=2)return;
  const style=architectureStyle(), at=(s,t)=>mix(mix(a,b,s),mix(e,d,s),t);
  c.save();c.beginPath();c.moveTo(...a);for(const p of [b,d,e])c.lineTo(...p);c.closePath();c.clip();
  const bands=lod===0?12:6;
  for(let i=0;i<bands;i++){
    const s=i/bands, q=(i+1)/bands, t=.28+hash(seed,i,125)*.50;
    patch(c,[at(s,0),at(q,0),at(q,t*.8),at(s,t)],
      i%3===0?'#d0b27a29':style.condition&&style.damp>.7?'#3e523527':'#4f3b2425');
    if(style.condition===2&&hash(seed,i,126)>.76) {
      patch(c,[at(s,.36),at(q,.35),at(q,.65),at(s,.67)],'#d9bd7c52');
    }
  }
  const count=lod===0?96:42;
  for(let i=0;i<count;i++){
    const t=(i+hash(seed,i,121))/count,z=hash(seed,i,122);
    const ridge=mix(e,d,t),edge=mix(a,b,t);
    const start=mix(ridge,edge,z*.91),end=mix(ridge,edge,Math.min(1,z*.91+.18+hash(seed,i,123)*.31));
    stroke(c,start,end,i%2?'#d1b47691':'#503b2594',lod===0?.28:.47);
  }
  stroke(c,at(0,.065),at(1,.065),'#4c392469',lod===0?.29:.43);
  stroke(c,at(0,.94),at(1,.94),'#d8bb805c',.36);
  if(lod===0)for(let i=0;i<bands;i++){
    const s=(i+.5)/bands;
    stroke(c,at(s,.91),at(s+.012,.99),'#594731a0',.19);
  }
  c.restore();
}

// Small deterministic marks and repairs follow the wall plane. Clip to the
// eaves/gable: they are never an overlay on neighbouring roofs or ground.
export function wallGrain(c,point,bottom,top,seed,lod,lit){
  if(lod>=2)return;
  const style=architectureStyle();
  if(top(.5)<=bottom)return;
  c.save();
  c.beginPath();c.moveTo(...point(0,bottom));c.lineTo(...point(1,bottom));
  for(let i=8;i>=0;i--)c.lineTo(...point(i/8,Math.max(bottom,top(i/8))));
  c.closePath();c.clip();
  const n=lod===0?39:17;
  for(let i=0;i<n;i++){
    const t=.04+hash(seed,i,131)*.84,end=Math.min(.96,t+.024+hash(seed,i,132)*.085);
    const ceiling=Math.min(top(t),top(end));
    if(ceiling<bottom+.2)continue;
    const z=bottom+.18+hash(seed,i,133)*Math.max(0,ceiling-bottom-.44);
    stroke(c,point(t,z),point(end,z+.13),i%2?(lit?'#e0cba073':'#c6af8a65'):'#55443160',lod===0?.26:.42);
  }
  if(style.condition>0)for(let i=0;i<(lod===0?7:3);i++) {
    const s=hash(seed,i,136), width=.025+hash(seed,i,137)*.08;
    const z=bottom+(top(s)-bottom)*hash(seed,i,138)*.65;
    const end=clamp(s+width,0,1), h=.18+style.condition*.22;
    patch(c,[point(s,z),point(end,z+.07),point(end,z+h),point(s,z+h*.72)],
      i%2?'#ded1b63a':style.damp>.7?'#58644847':'#78654b38');
    if(lod===0&&style.condition===2&&i%3===0)
      stroke(c,point(s,z+h),point(s+width*.12,z+h+.5),'#67574387',.13);
  }
  c.restore();
}
