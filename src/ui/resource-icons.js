// Small painted thumbnails for every good in the economy. Each painter draws
// into a 32 × 32 unit square with muted, weathered colours so the icons sit
// with the atlas rather than on top of it. Unknown goods get a marked crate.

const INK = "#2a2118";
const C = {
  sack: "#b39a6c", sackDark: "#8a7350", grain: "#d9b45a", barley: "#c9a24c",
  flour: "#ece3cf", malt: "#a7743d", bread: "#b9773a", crust: "#8c5226",
  wood: "#7a5232", woodLight: "#a8784b", bark: "#4f3622", ring: "#c89a64",
  stone: "#8f8c84", stoneLight: "#b3afa5", clay: "#9c5b3b", iron: "#5c5f63",
  ember: "#d66a2c", ale: "#c58a2e", cheese: "#e0bf5c", meat: "#a3423a", fat: "#e8cbb4",
  fish: "#7f97a0", fishDark: "#55707a", smoke: "#9a6b3a", wool: "#e7e1d2",
  leather: "#8a5a34", hide: "#a57b52", milk: "#f2efe6", salt: "#efeee9", brine: "#7aa0ab",
  ore: "#6d5a4a", oreFleck: "#b4643c", green: "#6f7d45",
};

function outline(ctx, w = 1.4) { ctx.lineWidth = w; ctx.strokeStyle = INK; ctx.stroke(); }
function fill(ctx, color) { ctx.fillStyle = color; ctx.fill(); }
function shade(ctx, x, y, w, h, alpha = .18) {
  const g = ctx.createLinearGradient(x, y, x + w, y + h);
  g.addColorStop(0, `rgba(255,255,255,${alpha})`);
  g.addColorStop(1, `rgba(0,0,0,${alpha + .08})`);
  ctx.fillStyle = g; ctx.fill();
}

function sack(ctx, body, tie = C.sackDark) {
  ctx.beginPath();
  ctx.moveTo(11, 9); ctx.quadraticCurveTo(6, 16, 7, 24); ctx.quadraticCurveTo(8, 29, 16, 29);
  ctx.quadraticCurveTo(24, 29, 25, 24); ctx.quadraticCurveTo(26, 16, 21, 9); ctx.closePath();
  fill(ctx, body); shade(ctx, 7, 9, 18, 20); outline(ctx);
  ctx.beginPath(); ctx.moveTo(11, 9); ctx.lineTo(13, 5); ctx.lineTo(19, 5); ctx.lineTo(21, 9);
  fill(ctx, body); outline(ctx);
  ctx.beginPath(); ctx.moveTo(11, 9.5); ctx.lineTo(21, 9.5); ctx.lineWidth = 2; ctx.strokeStyle = tie; ctx.stroke();
}
function spill(ctx, color, points) {
  ctx.fillStyle = color;
  for (const [x, y] of points) { ctx.beginPath(); ctx.ellipse(x, y, 1.6, 1, .4, 0, Math.PI * 2); ctx.fill(); }
}
function log(ctx, x, y, len, r) {
  ctx.beginPath(); ctx.rect(x, y - r, len, r * 2); fill(ctx, C.wood); shade(ctx, x, y - r, 0, r * 2); outline(ctx, 1.1);
  ctx.beginPath(); ctx.ellipse(x + len, y, r * .55, r, 0, 0, Math.PI * 2); fill(ctx, C.ring); outline(ctx, 1.1);
  ctx.beginPath(); ctx.ellipse(x + len, y, r * .25, r * .45, 0, 0, Math.PI * 2); ctx.strokeStyle = C.woodLight; ctx.lineWidth = .8; ctx.stroke();
}
function barrel(ctx, body = C.wood, band = C.iron) {
  ctx.beginPath(); ctx.moveTo(10, 5); ctx.quadraticCurveTo(6, 16, 10, 28); ctx.lineTo(22, 28);
  ctx.quadraticCurveTo(26, 16, 22, 5); ctx.closePath(); fill(ctx, body); shade(ctx, 6, 5, 20, 0); outline(ctx);
  for (const y of [10, 23]) { ctx.beginPath(); ctx.moveTo(8.6, y); ctx.lineTo(23.4, y); ctx.lineWidth = 2; ctx.strokeStyle = band; ctx.stroke(); }
  for (const x of [13, 16, 19]) { ctx.beginPath(); ctx.moveTo(x, 6); ctx.lineTo(x, 27); ctx.lineWidth = .5; ctx.strokeStyle = "rgba(0,0,0,.35)"; ctx.stroke(); }
}
function lump(ctx, x, y, r, color, seed = 0) {
  // A rounded, irregular stone: smooth curves through the midpoints of a
  // jittered polygon so the edge reads as weathered rather than shattered.
  const pts = [];
  for (let i = 0; i < 8; i++) {
    const a = i / 8 * Math.PI * 2 + seed * .4, k = r * (.86 + .14 * Math.sin(i * 2.7 + seed * 1.9));
    pts.push([x + Math.cos(a) * k, y + Math.sin(a) * k * .78]);
  }
  const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  ctx.beginPath();
  let start = mid(pts[7], pts[0]);
  ctx.moveTo(...start);
  for (let i = 0; i < 8; i++) { const m = mid(pts[i], pts[(i + 1) % 8]); ctx.quadraticCurveTo(...pts[i], ...m); }
  ctx.closePath(); fill(ctx, color); shade(ctx, x - r, y - r, r * 2, r * 2, .22); outline(ctx, 1.1);
}
function fishShape(ctx, x, y, s, body) {
  ctx.save(); ctx.translate(x, y); ctx.scale(s, s);
  ctx.beginPath(); ctx.moveTo(-10, 0); ctx.quadraticCurveTo(-2, -6, 7, 0); ctx.quadraticCurveTo(-2, 6, -10, 0); ctx.closePath();
  fill(ctx, body); shade(ctx, -10, -6, 0, 12); outline(ctx, 1.2 / s);
  ctx.beginPath(); ctx.moveTo(7, 0); ctx.lineTo(12, -4); ctx.lineTo(12, 4); ctx.closePath(); fill(ctx, body); outline(ctx, 1.2 / s);
  ctx.beginPath(); ctx.arc(-6, -1, .9, 0, Math.PI * 2); ctx.fillStyle = INK; ctx.fill();
  ctx.restore();
}

export const RESOURCE_ICONS = {
  "Wheat Grain"(ctx) { sack(ctx, C.sack); spill(ctx, C.grain, [[6,28],[9,29.5],[25,29],[28,28]]);},
  Barley(ctx) {
    sack(ctx, "#a99470");
    ctx.strokeStyle = C.barley; ctx.lineWidth = 1.3;
    for (const [x, t] of [[14, -.2], [17, .15]]) { ctx.beginPath(); ctx.moveTo(x, 9); ctx.lineTo(x + t * 10, 1); ctx.stroke(); }
    spill(ctx, C.barley, [[13.5,3],[15.5,2],[17.5,3.5],[19,2]]);
  },
  Rye(ctx) { sack(ctx, "#9c8a66"); spill(ctx, "#8d7444", [[7,28],[25,29],[28,28]]); },
  Flax(ctx) {
    ctx.strokeStyle = C.green; ctx.lineWidth = 1.4;
    for (const x of [11, 14, 17, 20]) { ctx.beginPath(); ctx.moveTo(16, 29); ctx.quadraticCurveTo(x, 18, x, 5); ctx.stroke(); }
    ctx.beginPath(); ctx.rect(12, 19, 8, 3); fill(ctx, C.sackDark); outline(ctx, 1);
    spill(ctx, "#7d8fb0", [[11,5],[14,4],[17,5],[20,4]]);
  },
  Flour(ctx) { sack(ctx, C.flour, "#9a8f78"); ctx.beginPath(); ctx.ellipse(16, 29.5, 9, 1.6, 0, 0, Math.PI*2); ctx.fillStyle = "rgba(236,227,207,.7)"; ctx.fill(); },
  Malt(ctx) { sack(ctx, "#a08766"); spill(ctx, C.malt, [[6,28],[9,29.5],[23,29.5],[26,28],[28.5,29]]); },
  Bread(ctx) {
    ctx.beginPath(); ctx.ellipse(16, 19, 12, 8, 0, Math.PI, 0); ctx.lineTo(28, 23); ctx.quadraticCurveTo(16, 26, 4, 23); ctx.closePath();
    fill(ctx, C.bread); shade(ctx, 4, 11, 0, 15, .25); outline(ctx);
    ctx.strokeStyle = C.crust; ctx.lineWidth = 1.3;
    for (const x of [10, 15, 20]) { ctx.beginPath(); ctx.moveTo(x, 13.5); ctx.lineTo(x + 3, 17.5); ctx.stroke(); }
  },
  Ale(ctx) { barrel(ctx); ctx.beginPath(); ctx.ellipse(16, 16.5, 3, 3, 0, 0, Math.PI*2); fill(ctx, C.ale); outline(ctx, .9); },
  "Raw Milk"(ctx) {
    ctx.beginPath(); ctx.moveTo(9, 9); ctx.lineTo(10, 28); ctx.lineTo(22, 28); ctx.lineTo(23, 9); ctx.closePath();
    fill(ctx, C.woodLight); shade(ctx, 9, 9, 14, 0); outline(ctx);
    ctx.beginPath(); ctx.ellipse(16, 9, 7, 2.2, 0, 0, Math.PI*2); fill(ctx, C.milk); outline(ctx, 1);
    for (const y of [14, 23]) { ctx.beginPath(); ctx.moveTo(9.3, y); ctx.lineTo(22.7, y); ctx.lineWidth = 1.6; ctx.strokeStyle = C.iron; ctx.stroke(); }
    ctx.beginPath(); ctx.moveTo(9, 9); ctx.quadraticCurveTo(16, 1, 23, 9); ctx.lineWidth = 1; ctx.strokeStyle = INK; ctx.stroke();
  },
  Cheese(ctx) {
    ctx.beginPath(); ctx.moveTo(4, 21); ctx.lineTo(27, 13); ctx.lineTo(28, 22); ctx.lineTo(5, 27); ctx.closePath();
    fill(ctx, C.cheese); shade(ctx, 4, 13, 0, 14); outline(ctx);
    ctx.beginPath(); ctx.moveTo(4, 21); ctx.lineTo(27, 13); ctx.lineTo(18, 9); ctx.closePath(); fill(ctx, "#ead07a"); outline(ctx);
    ctx.fillStyle = "#b8963c"; for (const [x,y,r] of [[11,23,1.3],[19,21,1.6],[24,19,1]]) { ctx.beginPath(); ctx.arc(x,y,r,0,Math.PI*2); ctx.fill(); }
  },
  Meat(ctx) {
    ctx.beginPath(); ctx.ellipse(14, 17, 10, 8, -.3, 0, Math.PI*2); fill(ctx, C.meat); shade(ctx, 4, 9, 20, 16); outline(ctx);
    ctx.beginPath(); ctx.ellipse(14, 17, 6, 4.5, -.3, 0, Math.PI*2); ctx.strokeStyle = C.fat; ctx.lineWidth = 1.4; ctx.stroke();
    ctx.beginPath(); ctx.rect(22, 21, 7, 3); fill(ctx, C.fat); outline(ctx, 1);
    ctx.beginPath(); ctx.arc(29, 21, 1.8, 0, Math.PI*2); ctx.arc(29, 24.5, 1.8, 0, Math.PI*2); fill(ctx, C.fat); outline(ctx, .9);
  },
  Carcasses(ctx) {
    ctx.beginPath(); ctx.moveTo(16, 2); ctx.lineTo(16, 6); ctx.lineWidth = 1.4; ctx.strokeStyle = C.iron; ctx.stroke();
    ctx.beginPath(); ctx.moveTo(12, 6); ctx.quadraticCurveTo(16, 4, 20, 6); ctx.quadraticCurveTo(25, 18, 20, 30); ctx.lineTo(12, 30);
    ctx.quadraticCurveTo(7, 18, 12, 6); ctx.closePath(); fill(ctx, "#b4574c"); shade(ctx, 7, 4, 18, 0); outline(ctx);
    ctx.strokeStyle = C.fat; ctx.lineWidth = 1.2;
    for (const y of [12, 17, 22]) { ctx.beginPath(); ctx.moveTo(11, y); ctx.quadraticCurveTo(16, y + 2, 21, y); ctx.stroke(); }
  },
  Hides(ctx) {
    ctx.beginPath(); ctx.moveTo(6, 7); ctx.lineTo(11, 9); ctx.lineTo(16, 5); ctx.lineTo(21, 9); ctx.lineTo(26, 7);
    ctx.lineTo(24, 16); ctx.lineTo(27, 26); ctx.lineTo(20, 24); ctx.lineTo(16, 29); ctx.lineTo(12, 24); ctx.lineTo(5, 26); ctx.lineTo(8, 16); ctx.closePath();
    fill(ctx, C.hide); shade(ctx, 5, 5, 22, 24); outline(ctx);
    ctx.fillStyle = "rgba(70,45,25,.45)"; for (const [x,y] of [[13,14],[19,18],[15,21]]) { ctx.beginPath(); ctx.ellipse(x,y,2.2,1.4,.5,0,Math.PI*2); ctx.fill(); }
  },
  Leather(ctx) {
    ctx.beginPath(); ctx.roundRect(5, 9, 22, 16, 2); fill(ctx, C.leather); shade(ctx, 5, 9, 0, 16); outline(ctx);
    ctx.beginPath(); ctx.ellipse(27, 17, 3, 8, 0, 0, Math.PI*2); fill(ctx, "#9a6a40"); outline(ctx, 1);
    ctx.setLineDash([1.5, 1.5]); ctx.beginPath(); ctx.roundRect(7.5, 11.5, 16, 11, 1); ctx.strokeStyle = "#d8b588"; ctx.lineWidth = .8; ctx.stroke(); ctx.setLineDash([]);
  },
  Wool(ctx) {
    for (const [x, y, r] of [[11,19,7],[20,18,7.5],[15.5,12,6.5],[16,22,6]]) { ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI*2); fill(ctx, C.wool); shade(ctx, x-r, y-r, r*2, r*2, .1); outline(ctx, 1.1); }
    ctx.strokeStyle = "#b8ad97"; ctx.lineWidth = .8;
    for (const [x, y] of [[12,18],[19,16],[16,22]]) { ctx.beginPath(); ctx.arc(x, y, 2, 0, Math.PI*1.5); ctx.stroke(); }
  },
  Logs(ctx) { log(ctx, 3, 22, 20, 4.5); log(ctx, 6, 13, 19, 4.5); },
  Firewood(ctx) {
    ctx.fillStyle = "rgba(42,33,24,.25)"; ctx.beginPath(); ctx.ellipse(16, 28, 12, 2, 0, 0, Math.PI*2); ctx.fill();
    for (const [x, y, a] of [[6,24,.0],[8,17,-.15],[10,10,.1]]) {
      ctx.save(); ctx.translate(x, y); ctx.rotate(a);
      ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(18, 0); ctx.lineTo(20, 4); ctx.lineTo(2, 5); ctx.closePath(); fill(ctx, C.woodLight); shade(ctx, 0, 0, 0, 5); outline(ctx, 1);
      ctx.beginPath(); ctx.moveTo(18, 0); ctx.lineTo(20, 4); ctx.lineTo(23, 1); ctx.closePath(); fill(ctx, C.ring); outline(ctx, 1);
      ctx.restore();
    }
  },
  Planks(ctx) {
    for (const [y, c] of [[22, C.woodLight], [16, "#b48656"], [10, C.woodLight]]) {
      ctx.beginPath(); ctx.moveTo(3, y); ctx.lineTo(25, y - 4); ctx.lineTo(29, y - 2); ctx.lineTo(7, y + 2); ctx.closePath(); fill(ctx, c); outline(ctx, 1);
      ctx.beginPath(); ctx.moveTo(3, y); ctx.lineTo(7, y + 2); ctx.lineTo(7, y + 5); ctx.lineTo(3, y + 3); ctx.closePath(); fill(ctx, C.wood); outline(ctx, 1);
      ctx.beginPath(); ctx.moveTo(7, y + 2); ctx.lineTo(29, y - 2); ctx.lineTo(29, y + 1); ctx.lineTo(7, y + 5); ctx.closePath(); fill(ctx, "#8e6440"); outline(ctx, 1);
    }
  },
  Charcoal(ctx) {
    for (const [x, y, r, s] of [[11,22,6,1],[21,22,6,2],[16,15,6,3],[9,27,3,4],[24,27,3,5]]) lump(ctx, x, y, r, "#2f2d2b", s);
    ctx.fillStyle = C.ember; for (const [x,y] of [[13,16],[19,21],[10,23]]) { ctx.beginPath(); ctx.arc(x,y,.9,0,Math.PI*2); ctx.fill(); }
  },
  "Wooden Goods"(ctx) {
    ctx.beginPath(); ctx.ellipse(13, 21, 9, 5, 0, 0, Math.PI); ctx.lineTo(4, 21); ctx.closePath(); fill(ctx, C.woodLight); shade(ctx, 4, 21, 0, 5); outline(ctx);
    ctx.beginPath(); ctx.ellipse(13, 21, 9, 2.4, 0, 0, Math.PI*2); fill(ctx, "#8e6440"); outline(ctx, 1);
    ctx.beginPath(); ctx.moveTo(19, 5); ctx.lineTo(27, 16); ctx.lineWidth = 2.2; ctx.strokeStyle = C.wood; ctx.stroke();
    ctx.beginPath(); ctx.ellipse(27.5, 18.5, 3, 4.2, -.6, 0, Math.PI*2); fill(ctx, C.woodLight); outline(ctx, 1);
  },
  "Wooden Shingles"(ctx) {
    for (let row = 0; row < 3; row++) for (let i = 0; i < 4; i++) {
      const x = 4 + i * 6.3 + (row % 2) * 3, y = 7 + row * 7;
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + 6, y); ctx.lineTo(x + 6, y + 8); ctx.quadraticCurveTo(x + 3, y + 9.5, x, y + 8); ctx.closePath();
      fill(ctx, (i + row) % 2 ? "#8e6440" : C.woodLight); outline(ctx, .9);
    }
  },
  "Wooden Furniture"(ctx) {
    ctx.beginPath(); ctx.rect(8, 4, 3, 15); fill(ctx, C.wood); outline(ctx, 1);
    ctx.beginPath(); ctx.rect(8, 16, 16, 3.5); fill(ctx, C.woodLight); outline(ctx, 1);
    for (const x of [8, 21]) { ctx.beginPath(); ctx.rect(x, 19.5, 3, 9); fill(ctx, C.wood); outline(ctx, 1); }
    ctx.beginPath(); ctx.moveTo(11, 8); ctx.lineTo(11, 11); ctx.lineWidth = 1; ctx.strokeStyle = INK; ctx.stroke();
  },
  Game(ctx) {
    ctx.beginPath(); ctx.moveTo(16, 3); ctx.lineTo(16, 8); ctx.lineWidth = 1.2; ctx.strokeStyle = C.leather; ctx.stroke();
    ctx.beginPath(); ctx.ellipse(16, 18, 6, 10, 0, 0, Math.PI*2); fill(ctx, "#8b6a48"); shade(ctx, 10, 8, 12, 0); outline(ctx);
    ctx.beginPath(); ctx.moveTo(12, 9); ctx.lineTo(9, 5); ctx.moveTo(20, 9); ctx.lineTo(23, 5); ctx.lineWidth = 2; ctx.strokeStyle = "#8b6a48"; ctx.stroke();
    ctx.beginPath(); ctx.ellipse(16, 27, 3, 2, 0, 0, Math.PI*2); fill(ctx, "#cdb999"); outline(ctx, .9);
  },
  Fish(ctx) { fishShape(ctx, 15, 12, 1, C.fish); fishShape(ctx, 17, 22, 1, C.fishDark); },
  "Smoked Fish"(ctx) {
    ctx.beginPath(); ctx.moveTo(3, 6); ctx.lineTo(29, 6); ctx.lineWidth = 1.6; ctx.strokeStyle = C.wood; ctx.stroke();
    for (const x of [9, 16, 23]) { ctx.save(); ctx.translate(x, 17); ctx.rotate(Math.PI/2); fishShape(ctx, 0, 0, .8, C.smoke); ctx.restore(); }
  },
  Brine(ctx) {
    ctx.beginPath(); ctx.moveTo(6, 12); ctx.lineTo(8, 27); ctx.lineTo(24, 27); ctx.lineTo(26, 12); ctx.closePath(); fill(ctx, C.clay); shade(ctx, 6, 12, 20, 0); outline(ctx);
    ctx.beginPath(); ctx.ellipse(16, 12, 10, 3, 0, 0, Math.PI*2); fill(ctx, C.brine); outline(ctx, 1);
    ctx.fillStyle = "rgba(255,255,255,.7)"; for (const x of [12, 17, 21]) { ctx.beginPath(); ctx.arc(x, 11.5, .8, 0, Math.PI*2); ctx.fill(); }
  },
  Salt(ctx) {
    ctx.beginPath(); ctx.moveTo(4, 26); ctx.quadraticCurveTo(16, 4, 28, 26); ctx.closePath(); fill(ctx, C.salt); shade(ctx, 4, 8, 24, 18, .12); outline(ctx);
    ctx.fillStyle = "#c9c6bd"; for (const [x,y] of [[12,20],[18,17],[21,23],[15,24]]) { ctx.beginPath(); ctx.rect(x,y,1.3,1.3); ctx.fill(); }
  },
  Ore(ctx) {
    for (const [x, y, r, s] of [[11,21,7,1],[21,20,6,2],[16,13,5.5,3]]) lump(ctx, x, y, r, C.ore, s);
    ctx.fillStyle = C.oreFleck; for (const [x,y] of [[9,20],[13,23],[21,18],[17,12],[23,22]]) { ctx.beginPath(); ctx.arc(x,y,1.1,0,Math.PI*2); ctx.fill(); }
  },
  Stone(ctx) { for (const [x, y, r, s] of [[10,22,7,1],[21,22,6.5,4],[15.5,13,6,2]]) lump(ctx, x, y, r, C.stone, s); },
  "Cut Stone"(ctx) {
    ctx.beginPath(); ctx.moveTo(5, 14); ctx.lineTo(19, 10); ctx.lineTo(28, 14); ctx.lineTo(14, 18); ctx.closePath(); fill(ctx, C.stoneLight); outline(ctx);
    ctx.beginPath(); ctx.moveTo(5, 14); ctx.lineTo(14, 18); ctx.lineTo(14, 27); ctx.lineTo(5, 23); ctx.closePath(); fill(ctx, "#9d9990"); outline(ctx);
    ctx.beginPath(); ctx.moveTo(14, 18); ctx.lineTo(28, 14); ctx.lineTo(28, 23); ctx.lineTo(14, 27); ctx.closePath(); fill(ctx, C.stone); outline(ctx);
    ctx.strokeStyle = "rgba(0,0,0,.25)"; ctx.lineWidth = .6; for (const x of [17, 20, 23, 26]) { ctx.beginPath(); ctx.moveTo(x, 18.5); ctx.lineTo(x, 25.5); ctx.stroke(); }
  },
  Clay(ctx) {
    ctx.beginPath(); ctx.moveTo(5, 24); ctx.quadraticCurveTo(6, 11, 16, 10); ctx.quadraticCurveTo(26, 11, 27, 24); ctx.quadraticCurveTo(16, 28, 5, 24); ctx.closePath();
    fill(ctx, C.clay); shade(ctx, 5, 10, 22, 18, .22); outline(ctx);
    ctx.strokeStyle = "rgba(255,230,200,.35)"; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(10, 17); ctx.quadraticCurveTo(15, 14, 21, 16); ctx.stroke();
  },
  Pottery(ctx) {
    ctx.beginPath(); ctx.moveTo(12, 4); ctx.lineTo(20, 4); ctx.lineTo(19, 8); ctx.quadraticCurveTo(28, 13, 24, 25); ctx.quadraticCurveTo(21, 29, 16, 29);
    ctx.quadraticCurveTo(11, 29, 8, 25); ctx.quadraticCurveTo(4, 13, 13, 8); ctx.closePath(); fill(ctx, "#a9653f"); shade(ctx, 4, 4, 24, 0, .22); outline(ctx);
    ctx.strokeStyle = "#e2c08f"; ctx.lineWidth = 1; for (const y of [15, 19]) { ctx.beginPath(); ctx.moveTo(7.5, y); ctx.quadraticCurveTo(16, y + 2, 24.5, y); ctx.stroke(); }
  },
  "Iron Bloom"(ctx) {
    lump(ctx, 16, 18, 11, "#4a4744", 2);
    ctx.fillStyle = "#77736d"; for (const [x,y,r] of [[11,15,2],[19,13,1.6],[20,21,2.2],[13,22,1.4]]) { ctx.beginPath(); ctx.arc(x,y,r,0,Math.PI*2); ctx.fill(); }
    ctx.fillStyle = C.ember; ctx.beginPath(); ctx.arc(16, 18, 1.2, 0, Math.PI*2); ctx.fill();
  },
  Tools(ctx) {
    ctx.save(); ctx.translate(16, 16); ctx.rotate(-.7);
    ctx.beginPath(); ctx.rect(-1.5, -12, 3, 24); fill(ctx, C.woodLight); outline(ctx, 1);
    ctx.beginPath(); ctx.moveTo(-6, -12); ctx.lineTo(6, -12); ctx.lineTo(5, -7); ctx.lineTo(-5, -7); ctx.closePath(); fill(ctx, C.iron); outline(ctx, 1);
    ctx.restore();
    ctx.save(); ctx.translate(16, 16); ctx.rotate(.7);
    ctx.beginPath(); ctx.rect(-1.3, -12, 2.6, 24); fill(ctx, C.wood); outline(ctx, 1);
    ctx.beginPath(); ctx.moveTo(1.3, -12); ctx.quadraticCurveTo(9, -10, 8, -3); ctx.lineTo(1.3, -6); ctx.closePath(); fill(ctx, "#7a7d80"); outline(ctx, 1);
    ctx.restore();
  },
};
RESOURCE_ICONS.Grain = RESOURCE_ICONS["Wheat Grain"];

// Display order: raw harvest, food, timber, crafts, stone and metal.
export const RESOURCE_ORDER = [
  "Wheat Grain", "Barley", "Rye", "Flax", "Flour", "Malt", "Bread", "Ale", "Raw Milk", "Cheese",
  "Carcasses", "Meat", "Game", "Fish", "Smoked Fish", "Brine", "Salt", "Hides", "Leather", "Wool",
  "Logs", "Firewood", "Planks", "Charcoal", "Wooden Shingles", "Wooden Goods", "Wooden Furniture",
  "Stone", "Cut Stone", "Clay", "Pottery", "Ore", "Iron Bloom", "Tools",
];
const rank = new Map(RESOURCE_ORDER.map((item, i) => [item, i]));
export const compareResources = (a, b) => (rank.get(a) ?? 1e3) - (rank.get(b) ?? 1e3) || a.localeCompare(b);

function unknown(ctx, item) {
  ctx.beginPath(); ctx.rect(6, 8, 20, 18); fill(ctx, C.woodLight); shade(ctx, 6, 8, 0, 18); outline(ctx);
  ctx.beginPath(); ctx.moveTo(6, 17); ctx.lineTo(26, 17); ctx.moveTo(16, 8); ctx.lineTo(16, 26); ctx.lineWidth = 1; ctx.strokeStyle = C.wood; ctx.stroke();
  ctx.fillStyle = INK; ctx.font = "bold 11px Georgia, serif"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
  ctx.fillText((item[0] ?? "?").toUpperCase(), 11.5, 13);
}

// Paint `item` into a context already scaled so that 32 units fill the icon.
export function paintResource(ctx, item) {
  ctx.save(); ctx.lineJoin = "round"; ctx.lineCap = "round";
  (RESOURCE_ICONS[item] ?? (c => unknown(c, item)))(ctx);
  ctx.restore();
}

// Physical stock held by finished buildings of one settlement, as the
// stock ledger counts it: output buffers only, never NPC towns or sites
// still under construction, and nothing counted twice.
export function settlementStock(village) {
  const totals = new Map();
  for (const site of village?.sites ?? []) {
    if (site.npcTown || site.construction || !site.inventory?.output) continue;
    for (const [item, n] of Object.entries(site.inventory.output)) {
      const whole = Math.floor(n);
      if (whole > 0) totals.set(item, (totals.get(item) ?? 0) + whole);
    }
  }
  return new Map([...totals].sort(([a], [b]) => compareResources(a, b)));
}
