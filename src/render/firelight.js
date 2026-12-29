// Local coordinates are supplied by the painter only for visible openings.
// Keep the spill in the building's depth group, underneath the smoke and sparks.
export function paintGlow(light, [x,y]) {
  light.ellipse(x+.45,y+1.25,5.7,1.85).fill({color:0xff953e,alpha:.10});
  light.ellipse(x+.25,y+.95,3.8,1.24).fill({color:0xffac44,alpha:.15});
  light.circle(x,y,3.25).fill({color:0xf56b25,alpha:.12});
  light.circle(x,y,2.16).fill({color:0xf46b21,alpha:.19});
  light.ellipse(x,y,1.48,.92).fill({color:0xff8022,alpha:.7});
  light.ellipse(x,y,.86,.48).fill({color:0xffce61,alpha:.95});
}

export function paintEmbers(ink, light, [x,y], seconds, phase) {
  const t = seconds + phase * 17;
  const heat = .8 + Math.sin(t*7)*.10 + Math.sin(t*13.7)*.06 + Math.sin(t*3)*.04;
  light.alpha = heat;
  const sway = Math.sin(t*6.8)*.23;
  ink.poly([x-.6,y+.2,x+sway,y-heat*1.23,x+.5,y+.2])
    .fill({color:0xffed98,alpha:heat});
  for (let i=0;i<2;i++) {
    const p=(seconds*(.72+i*.13)+phase+i*.47)%1;
    const dx=p*(1.45+.48*Math.sin(t*3+i*2)), dy=p*(3.6+i*.8);
    ink.circle(x+dx,y-dy,.23-.12*p).fill({color:0xffda79,alpha:(1-p)*.92});
  }
}
