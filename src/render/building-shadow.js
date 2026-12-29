// Shared ground shadow, cast down and to the east to match the established
// building lighting. `ground` is the projected footprint quad (world units).
export function castShadow(c,ground,height){
  const xs=ground.map(p=>p[0]),ys=ground.map(p=>p[1]);
  const x0=Math.min(...xs),x1=Math.max(...xs),y0=Math.min(...ys),y1=Math.max(...ys);
  const w=(x1-x0)*.64;
  if(!(w>0))return;
  c.save();
  // A tight footprint shadow holds the walls against the soil. The softer
  // penumbra reaches farther from tall structures in a fixed SE direction.
  const cx=(x0+x1)/2,cy=(y0+y1)/2;
  c.beginPath();
  for(let i=0;i<ground.length;i++){
    const x=cx+(ground[i][0]-cx)*1.06,y=cy+(ground[i][1]-cy)*1.07+.26;
    if(i===0)c.moveTo(x,y);else c.lineTo(x,y);
  }
  c.closePath();
  c.fillStyle="#1c211938";
  c.fill();
  c.translate(cx+height*.58,cy+height*.21);
  c.rotate(.23);
  c.scale(w+height*.11,Math.max(w*.32,(y1-y0)*.56));
  const g=c.createRadialGradient(0,0,.3,0,0,1);
  g.addColorStop(0,'#19221e75');g.addColorStop(.57,'#19221e49');g.addColorStop(1,'#19221e00');
  c.fillStyle=g;c.fillRect(-1,-1,2,2);
  c.restore();
}

// Paint a cast shadow beneath an already rendered surface.
export function addShadowBeneath(surface,ground,height){
  const {context:c,canvas,left,top,width,height:h}=surface;
  const sx=canvas.width/width,sy=canvas.height/h;
  c.save();
  try{
    c.setTransform(sx,0,0,sy,-left*sx,-top*sy);
    c.globalCompositeOperation='destination-over';
    castShadow(c,ground,height);
  }finally{c.restore();}
  return surface;
}
