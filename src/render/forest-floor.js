import { hash } from "../math.js";
import { path } from "./chunk-surface.js";

// Tiny hand-painted, seeded clumps, not additional animated objects or
// cached chunk textures. The largest footprint is six world units.
export function paintForestFloor(ctx, x, y, kind, seed, season, detail) {
  const dormant = season === "winter" || season === "dormant";
  const autumn = season === "autumn";
  const frozen = season === "winter";
  if (kind === "deadwood") {
    const dx = (hash(seed, 1, 920)-.5)*6, dy = 1 + hash(seed, 2, 920)*1.8;
    ctx.lineCap = "round";
    ctx.strokeStyle = "#443a2b99";
    ctx.lineWidth = 1.5;
    path(ctx, [[x-dx,y-dy],[x+dx,y+dy]]); ctx.stroke();
    ctx.strokeStyle = frozen ? "#e1e7e1" : "#9a8b62";
    ctx.lineWidth = .56;
    path(ctx, [[x-dx,y-dy-.45],[x+dx,y+dy-.45]]); ctx.stroke();
    if (detail) {
      ctx.fillStyle = "#b0a181";ctx.fillRect(x+dx-.4,y+dy-.25,.8,.65);
    }
    return;
  }
  const colors = frozen ? ["#69776a","#c0ccc3"] : dormant || autumn ? ["#6c593a","#b08e52"]
    : kind === "bracken" ? ["#586539","#9eab64"] : ["#34553a","#8fa15e"];
  if (!detail) {
    ctx.fillStyle = colors[0];ctx.fillRect(x-1.4,y-1,2.8,1.6);
    ctx.fillStyle = colors[1];ctx.fillRect(x-.5,y-1.6,1.1,.8);
    return;
  }
  ctx.lineCap = "round";
  const count = 3 + Math.floor(hash(seed,2,919)*3);
  for (let i=0;i<count;i++) {
    const r = hash(seed,i,921), sway = (hash(seed,i,922)-.5)*7;
    const height = 1.8+r*3.6;
    const bx = x+(i/count-.5)*3;
    ctx.strokeStyle = colors[0];ctx.lineWidth = .48;
    ctx.beginPath();ctx.moveTo(bx,y);
    ctx.quadraticCurveTo(bx+sway*.15,y-height*.67,bx+sway,y-height);ctx.stroke();
    for(let k=1;k<=3;k++) {
      const t=k/4, fx=bx+sway*t*t, fy=y-height*t;
      const span=(1.5-t)*(.7+r*.6);
      ctx.strokeStyle=k===3?colors[1]:colors[0];ctx.lineWidth=.46;
      path(ctx,[[fx-span,fy-.65],[fx,fy],[fx+span,fy-.7]]);ctx.stroke();
    }
    if (kind === "bluebell" && !dormant) {
      ctx.fillStyle=i%2?"#9997c4":"#6f77ac";
      ctx.fillRect(bx+sway-.35,y-height-.5, .9, .9);
      ctx.fillRect(bx+sway+.32,y-height+.45,.65,.7);
    } else if (kind === "bilberry" && !dormant) {
      ctx.fillStyle=autumn?"#985b48":"#59647d";
      ctx.fillRect(bx+sway-.25,y-height-.2,.8,.65);
    }
  }
}
