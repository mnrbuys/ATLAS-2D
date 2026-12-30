import { fieldPoly } from '../systems/field-shape.js';
import { PLACEMENT_CELL_SIZE as CELL } from '../world/grid.js';

export function gardenAxes(plot){
  const poly=fieldPoly(plot);let best=[1,0],longest=0;
  for(let i=0;i<poly.length;i++){
    const a=poly[i],b=poly[(i+1)%poly.length],dx=b[0]-a[0],dy=b[1]-a[1],length=Math.hypot(dx,dy);
    if(length>longest+1e-8){longest=length;best=[dx/length,dy/length];}
  }
  if(best[0]<-1e-8||(Math.abs(best[0])<1e-8&&best[1]<0))best=best.map(x=>-x);
  return {along:best,across:[-best[1],best[0]],polygon:poly};
}
export function insidePolygon(poly,x,y){
  let inside=false;
  for(let i=0,j=poly.length-1;i<poly.length;j=i++){
    const a=poly[i],b=poly[j];
    if((a[1]>y)!==(b[1]>y)&&x<(b[0]-a[0])*(y-a[1])/(b[1]-a[1])+a[0])inside=!inside;
  }
  return inside;
}
export function edgeDistance(poly,x,y){
  let closest=Infinity;
  for(let i=0;i<poly.length;i++){
    const a=poly[i],b=poly[(i+1)%poly.length],dx=b[0]-a[0],dy=b[1]-a[1];
    const t=Math.max(0,Math.min(1,((x-a[0])*dx+(y-a[1])*dy)/(dx*dx+dy*dy||1)));
    closest=Math.min(closest,Math.hypot(x-a[0]-t*dx,y-a[1]-t*dy));
  }
  return closest;
}

// Refine every row-end transition to the actual inset plot boundary.
// The old whole-plant-spacing endpoints produced jagged stair steps.
export function gardenRows(plot,reserved=[],margin=CELL*.34){
  const {along,across,polygon}=gardenAxes(plot);
  const dot=(p,axis)=>p[0]*axis[0]+p[1]*axis[1];
  const lo=Math.min(...polygon.map(p=>dot(p,along))),hi=Math.max(...polygon.map(p=>dot(p,along)));
  const min=Math.min(...polygon.map(p=>dot(p,across))),max=Math.max(...polygon.map(p=>dot(p,across)));
  const point=(s,t)=>[along[0]*s+across[0]*t,along[1]*s+across[1]*t];
  const valid=(s,t)=>{
    const [x,y]=point(s,t);
    return insidePolygon(polygon,x,y)&&edgeDistance(polygon,x,y)>=margin
      &&!reserved.some(([u,v])=>x>=u&&x<u+CELL&&y>=v&&y<v+CELL);
  };
  const refine=(bad,good,t)=>{
    for(let i=0;i<14;i++){
      const mid=(bad+good)/2;
      if(valid(mid,t))good=mid;else bad=mid;
    }
    return good;
  };
  const rows=[],rowSpacing=CELL*.36,plantSpacing=CELL*.25,sampleStep=CELL*.08;
  for(let r=0,t=min+margin+rowSpacing/2;t<max-margin&&r<120;r++,t+=rowSpacing){
    let start=null,previous=lo-margin,wasValid=false;
    const count=Math.min(4000,Math.ceil((hi-lo+2*margin)/sampleStep));
    for(let i=0;i<=count;i++){
      const s=i===count?hi+margin:lo-margin+i*sampleStep,now=valid(s,t);
      if(now&&!wasValid)start=refine(previous,s,t);
      if(!now&&wasValid&&start!==null){
        const end=refine(s,previous,t);
        if(end-start>=plantSpacing*.75){
          // First and last points are the accurately refined bed endpoints.
          // Interior points are planting positions. The painter already
          // omits planting at the boundary using edgeDistance.
          const points=[point(start,t)];
          for(let p=start+plantSpacing*.5;p<end-plantSpacing*.25;p+=plantSpacing)points.push(point(p,t));
          points.push(point(end,t));
          rows.push({index:r,points});
        }
        start=null;
      }
      previous=s;wasValid=now;
    }
  }
  return {rows,polygon,along,across,margin};
}

// Plan raised beds in placement cells, parallel to the longest boundary.
// Carry the gate axis through the beds so the opening stays clear. The painter
// clips the beds to the actual outline, including diagonal and concave sides.
export function gardenBeds(plot,gate,tier){
  const {polygon,along,across}=gardenAxes(plot);
  const dot=(p,axis)=>(p[0]*axis[0]+p[1]*axis[1])/CELL;
  const bounds=axis=>{
    const values=polygon.map(p=>dot(p,axis));
    return [Math.min(...values),Math.max(...values)];
  };
  const [x0,x1]=bounds(along),[y0,y1]=bounds(across);
  const point=(x,y)=>[CELL*(x*along[0]+y*across[0]),CELL*(x*along[1]+y*across[1])];
  const formal=tier===3;
  const span=Math.min(x1-x0,y1-y0);
  const gap=Math.min(formal?.68:.43,span*.18);
  const inset=Math.min(formal?.42:.29,span*.09);
  const direction=gate && [gate.inside[0]-gate.mid[0],gate.inside[1]-gate.mid[1]];
  const acrossGate=direction && Math.abs(dot(direction,across))>=Math.abs(dot(direction,along));
  function intervals(lo,hi,axis,entrance,spacing){
    const center=entrance?dot(gate.mid,axis):(lo+hi)/2;
    const split=entrance || (formal && hi-lo>=3.5);
    const ranges=split ? [[lo+inset,center-gap/2],[center+gap/2,hi-inset]] : [[lo+inset,hi-inset]];
    const result=[];
    for(const [start,end] of ranges){
      if(end-start<.32)continue;
      const count=Math.max(1,Math.round((end-start+gap)/spacing));
      const step=(end-start+gap)/count;
      for(let i=0;i<count;i++)result.push([start+i*step,start+(i+1)*step-gap]);
    }
    return {result,center};
  }
  const xs=intervals(x0,x1,along,acrossGate,formal?5:8);
  const ys=intervals(y0,y1,across,direction && !acrossGate,formal?5:1.95);
  const beds=[];
  for(const [top,bottom] of ys.result)for(const [left,right] of xs.result){
    // Skip empty parts of long, deeply indented plots before drawing crop rows.
    const mid=point((left+right)/2,(top+bottom)/2);
    if(!insidePolygon(polygon,...mid) && edgeDistance(polygon,...mid)>CELL*Math.hypot(right-left,bottom-top)/2)continue;
    beds.push({left,right,top,bottom});
  }
  const center=point(xs.center,ys.center);
  const ornament=formal && span>=5 && insidePolygon(polygon,...center)
    && edgeDistance(polygon,...center)>=CELL*1.7 ? center : null;
  const paths=[];
  if(formal){
    for(const [x] of xs.result.slice(1))paths.push([[x-gap/2,y0],[x-gap/2,y1]]);
    for(const [y] of ys.result.slice(1))paths.push([[x0,y-gap/2],[x1,y-gap/2]]);
  }
  return {polygon,point,beds,ornament,paths,gap};
}
