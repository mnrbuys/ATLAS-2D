import { project } from "../world/grid.js";

// Flat sites (pastures, ponds, salt pans) are painted at ground level, so a
// hedge never needs to sort against them.
const FLAT = new Set(["pasture","cow-pasture","sheep-pasture","horse-pasture","fish-pond","saltern"]);
export const isFlatSite = site => FLAT.has(site.type);

// How far a building's painted art can reach beyond its footprint on screen:
// eaves and props to the sides, roofs, towers and sails above.
const ART = {left:8, right:12, up:60, down:6};
// A hedge sprite's own art around its ground line (see makeHedgePieces).
const HEDGE = {left:3, right:3.5, up:6, down:2.5};
const EPS = .01;

const corners = s => s.poly ?? [[s.u0,s.v0],[s.u1,s.v0],[s.u1,s.v1],[s.u0,s.v1]];
// Same convention as BuildingRenderer: diagonal sites sort by their front-most corner.
export const siteDepth = s => (s.poly ? Math.max(...s.poly.map(([u,v])=>u+v)) : s.u1+s.v1)*100;

function footprint(s) {
  const pts = corners(s).map(([u,v])=>project(u,v));
  let x0=Infinity,x1=-Infinity,y0=Infinity,y1=-Infinity;
  for (const [x,y] of pts) {x0=Math.min(x0,x);x1=Math.max(x1,x);y0=Math.min(y0,y);y1=Math.max(y1,y);}
  return {pts,x0,x1,y0,y1};
}
// Screen span of the (convex) footprint at column x: [back edge y, front edge y].
function spanAt(pts,x) {
  let lo=Infinity,hi=-Infinity;
  for (let i=0;i<pts.length;i++) {
    const [ax,ay]=pts[i],[bx,by]=pts[(i+1)%pts.length];
    if (x<Math.min(ax,bx)-1e-9 || x>Math.max(ax,bx)+1e-9) continue;
    const ys = Math.abs(bx-ax)<1e-9 ? [ay,by] : [ay+(by-ay)*(x-ax)/(bx-ax)];
    for (const y of ys) {lo=Math.min(lo,y);hi=Math.max(hi,y);}
  }
  return [lo,hi];
}
// Whether the building's art can overlap the hedge sprite at all.
function overlaps(f,p,q) {
  const hx0=Math.min(p[0],q[0])-HEDGE.left, hx1=Math.max(p[0],q[0])+HEDGE.right;
  const hy0=Math.min(p[1],q[1])-HEDGE.up, hy1=Math.max(p[1],q[1])+HEDGE.down;
  return hx1>=f.x0-ART.left && hx0<=f.x1+ART.right && hy1>=f.y0-ART.up && hy0<=f.y1+ART.down;
}
// +1 when the piece's ground line lies in front of the footprint on screen,
// -1 when behind it, 0 when undecided. Each sample is compared with the
// footprint at the same screen column (clamped to the footprint's width),
// which works for diagonal polygons as well as rectangles.
function side(f,p,q) {
  let front=0,back=0;
  for (const t of [.1,.3,.5,.7,.9]) {
    const x=p[0]+(q[0]-p[0])*t, y=p[1]+(q[1]-p[1])*t;
    const [lo,hi]=spanAt(f.pts,Math.max(f.x0,Math.min(f.x1,x)));
    const ahead=y>=hi-EPS, behind=y<=lo+EPS;
    if (ahead&&!behind) front++;
    else if (behind&&!ahead) back++;
  }
  return front>back ? 1 : back>front ? -1 : 0;
}

// Depth for a short hedge piece from a to b (map u,v), in the same units as
// building zIndex. It sorts by its own front-most point, then is lifted above
// any building it stands in front of and kept below any building that stands
// in front of it. Only buildings whose art can overlap the piece on screen
// count, and the relation is judged against the real footprint outline.
// If the constraints conflict, the piece stays behind: a hedge hidden by a
// roof reads correctly, a hedge painted across a roof does not.
export function hedgeDepth(a,b,buildings){
  const at=t=>[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t];
  let depth=-Infinity;
  for (const [u,v] of [at(.08),at(.5),at(.92)]) depth=Math.max(depth,(u+v)*100);
  const p=project(...a), q=project(...b);
  let lo=-Infinity,hi=Infinity;
  for (const s of buildings) {
    if (FLAT.has(s.type)) continue;
    const f=footprint(s);
    if (!overlaps(f,p,q)) continue;
    const relation=side(f,p,q), d=siteDepth(s);
    if (relation>0) lo=Math.max(lo,d+.002);
    else if (relation<0) hi=Math.min(hi,d-.002);
  }
  return Math.min(Math.max(depth,lo),hi);
}

// Fractions along a->b (map u,v) where a hedge piece should be cut so that no
// piece straddles a nearby building: wherever its screen column passes a
// footprint corner, the front/behind relation can change.
export function hedgeCuts(a,b,buildings){
  const p=project(...a), q=project(...b), dx=q[0]-p[0];
  if (Math.abs(dx)<1e-6) return [];
  const cuts=[];
  for (const s of buildings) {
    if (FLAT.has(s.type)) continue;
    const f=footprint(s);
    if (!overlaps(f,p,q)) continue;
    for (const [x] of f.pts) {
      const t=(x-p[0])/dx;
      if (t>1e-3 && t<1-1e-3) cuts.push(t);
    }
  }
  return cuts.sort((x,y)=>x-y).filter((t,i,all)=>i===0||t-all[i-1]>1e-6);
}

// Merge extra cut fractions into a side's regular cuts. Cuts inside a gateway
// are dropped so no gate is ever split, and cuts within 0.05 tiles of an
// existing one are dropped so no sliver pieces are made.
export function mergeHedgeCuts(cuts,extra,openings,tiles) {
  const merged=[...cuts];
  for(const t of extra) {
    if(!(t>0&&t<1)||openings.some(([s,e])=>t>s&&t<e))continue;
    if((1-t)*tiles<=.05||merged.some(c=>Math.abs(c-t)*tiles<=.05))continue;
    merged.push(t);
  }
  return merged.sort((x,y)=>x-y);
}
// A sloping hedge has one sprite depth but its ground line varies across
// the screen. Compare the walker's feet with that line at the walker's x.
// Use the actual sorted depth so nearby buildings still influence both.
export function walkerHedgeDepth(x,y,base,segments) {
  let front=-Infinity, back=Infinity;
  for (const {start:[ax,ay],end:[bx,by],sprite} of segments) {
    if (x<Math.min(ax,bx)-1 || x>Math.max(ax,bx)+1) continue;
    const t=ax===bx ? .5 : Math.max(0,Math.min(1,(x-ax)/(bx-ax)));
    const gap=y-(ay+(by-ay)*t);
    if (Math.abs(gap)>6) continue;
    if (gap>=0) front=Math.max(front,sprite.zIndex+.0001);
    else back=Math.min(back,sprite.zIndex-.0001);
  }
  return Math.max(front,Math.min(base,back));
}
