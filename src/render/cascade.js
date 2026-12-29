import { clamp, hash, mix } from "../math.js";
import { clearCurrent } from "./river-surface.js";

// The survey flags an estimated elevation drop, not a measured vertical
// cliff. Large confirmed drops receive a stylised broken cascade; lower
// drops retain the existing rapids treatment. The water mask is untouched.
export const CASCADE_DROP = 15;

export function cascadeSegments(site, water, bridgeAt = () => false) {
  if(site.drop < CASCADE_DROP || site.points.length<2)return [];
  const lengths=[0];
  for(let i=1;i<site.points.length;i++){
    const a=site.points[i-1],b=site.points[i];
    lengths.push(lengths[i-1]+Math.hypot(b.x-a.x,b.y-a.y));
  }
  const total=lengths.at(-1);
  if(total<8)return [];
  // Locate the lip towards the downstream half, on the surveyed centreline.
  const at=total*.59;
  let i=1;
  while(lengths[i]<at)i++;
  const a=site.points[i-1],b=site.points[i],span=lengths[i]-lengths[i-1];
  if(!span)return [];
  const t=(at-lengths[i-1])/span, u=(b.x-a.x)/span, v=(b.y-a.y)/span;
  const radius=mix(a.width??10,b.width??10,t);
  const x=mix(a.x,b.x,t),y=mix(a.y,b.y,t);
  const count=Math.max(1,Math.min(11,Math.round(radius/2.8)));
  const intensity=clamp((site.drop-CASCADE_DROP)/25,0,1);
  const segments=[];
  for(let j=0;j<count;j++){
    const seed=hash(site.index,j,781);
    const side=radius*1.50*((j+.25+seed*.5)/count-.5);
    const skew=(seed-.5)*3+side*.15;
    const px=x-v*side+u*skew,py=y+u*side+v*skew;
    const length=Math.min(5.5+intensity*4.5, total*.16);
    const width=Math.min(2.6,radius*.6,Math.max(.65,radius/count*.56));
    // Check the full sheet and plunge-pool footprint once at collection.
    // All painted strokes below fit inside this swept rectangle.
    const cx=px+u*length*.38,cy=py+v*length*.38;
    if(!clearCurrent(water,bridgeAt,cx,cy,u,v,length*.95,width*1.5+.5))continue;
    segments.push({x:px,y:py,u,v,length,width,seed,intensity});
  }
  return segments;
}

function line(ctx,x,y,xx,yy,width,color){
  ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(xx,yy);
  ctx.strokeStyle=color;ctx.lineWidth=width;ctx.stroke();
}

// Broken horizontal lip at the step, rolling pale sheets into a short
// turbulent plunge pool. No new canvas, texture or per-frame spatial search.
export function paintCascade(ctx,segments,seconds=0,part="all"){
  if(!segments.length)return;
  ctx.save();
  ctx.lineCap="round";
  if(part!=="flow"){
    for(const {x,y,u,v,width} of segments){
      line(ctx,x-v*width,y+u*width,x+v*width,y-u*width,.95,"#203c416e");
      line(ctx,x-v*width+u*.35,y+u*width+v*.35,
        x+v*width+u*.35,y-u*width+v*.35,.48,"#b6ddd29e");
    }
  }
  if(part!=="lip"){
    for(const {x,y,u,v,width,length,seed,intensity} of segments){
      const phase=(seconds*(1.25+intensity*.8)+seed)%1;
      ctx.globalAlpha=.60+Math.sin(phase*Math.PI)*.27;
      line(ctx,x+u*.65,y+v*.65,x+u*length*.63,y+v*length*.63,
        width*1.28,"#c8eee8a8");
      ctx.globalAlpha=.48+.45*Math.sin(phase*Math.PI);
      const offset=(seed-.5)*width*.75,head=length*(.1+phase*.45);
      line(ctx,x+u*head-v*offset,y+v*head+u*offset,
        x+u*(head+length*.30)-v*offset,y+v*(head+length*.30)+u*offset,
        Math.max(.35,width*.43),"#f2fff4da");
      const pool=length*.85,spread=width*(.83+.28*Math.sin(phase*Math.PI));
      line(ctx,x+u*pool-v*spread,y+v*pool+u*spread,
        x+u*pool+v*spread,y+v*pool-u*spread,.62,"#d4f1e48f");
    }
  }
  ctx.restore();
}
