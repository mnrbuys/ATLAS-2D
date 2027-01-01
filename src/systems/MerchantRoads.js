import { unproject, PLACEMENT_CELL_SIZE as CELL } from "../world/grid.js";
import { ROAD_SURFACES } from "../world/roads.js";
import { routeQueue } from "../world/route-queue.js";
import { entranceSegment } from "./BuildingManager.js";

const distance = (a,b) => Math.hypot(a[0]-b[0], a[1]-b[1]);
const key = p => p.map(n=>Math.round(n*1e6)).join(",");
const interpolate = (a,b,t) => a.map((n,i)=>n+(b[i]-n)*t);

function nearest(edge, p) {
  const {a,b} = edge, x=b[0]-a[0], y=b[1]-a[1];
  const t=((p[0]-a[0])*x+(p[1]-a[1])*y)/(x*x+y*y);
  return interpolate(a,b,Math.max(0,Math.min(1,t)));
}

// Sections on the old road aren't split when a new lane joins mid-section.
// Insert junctions on both centrelines, including overlapping road ends.
function join(e,f) {
  const [x,y]=e.a, [u,v]=f.a;
  const dx=e.b[0]-x, dy=e.b[1]-y, du=f.b[0]-u, dv=f.b[1]-v;
  const det=dx*dv-dy*du;
  if (Math.abs(det)<1e-10) {
    for (const p of [e.a,e.b]) if(distance(nearest(f,p),p)<1e-7) f.points.push(p);
    for (const p of [f.a,f.b]) if(distance(nearest(e,p),p)<1e-7) e.points.push(p);
    return;
  }
  const t=((u-x)*dv-(v-y)*du)/det, s=((u-x)*dy-(v-y)*dx)/det;
  if(t< -1e-8 || t>1+1e-8 || s< -1e-8 || s>1+1e-8)return;
  const p=interpolate(e.a,e.b,t);
  e.points.push(p);
  f.points.push(p);
}

function network(sections) {
  const bins=new Map(), edges=[];
  function* nearby(a,b,pad=0) {
    for(let x=Math.floor((Math.min(a[0],b[0])-pad)/4); x<=Math.floor((Math.max(a[0],b[0])+pad)/4); x++)
      for(let y=Math.floor((Math.min(a[1],b[1])-pad)/4); y<=Math.floor((Math.max(a[1],b[1])+pad)/4); y++)
        yield x+","+y;
  }
  for(const section of sections) {
    const path=section.points.map(p=>unproject(...p));
    const speed=ROAD_SURFACES[section.road.surface].villagerSpeed;
    for(let i=1;i<path.length;i++){
      const a=path[i-1], b=path[i];
      if(distance(a,b)<1e-7)continue;
      const edge={a,b,speed,points:[a,b]}, seen=new Set();
      for(const k of nearby(a,b)){
        if(!bins.has(k))bins.set(k,[]);
        const bin=bins.get(k);
        for(const other of bin)if(!seen.has(other)){join(edge,other);seen.add(other);}
        bin.push(edge);
      }
      edges.push(edge);
    }
  }
  const nodes=new Map();
  function node(point){
    const id=key(point);
    if(!nodes.has(id))nodes.set(id,{point,links:[]});
    return nodes.get(id);
  }
  for(const edge of edges){
    edge.nodes=edge.points.sort((p,q)=>distance(edge.a,p)-distance(edge.a,q)).map(node);
    for(let i=1;i<edge.nodes.length;i++){
      const a=edge.nodes[i-1], b=edge.nodes[i];
      if(a===b)continue;
      const cost=distance(a.point,b.point)/edge.speed;
      a.links.push([b,cost,edge.speed]);
      b.links.push([a,cost,edge.speed]);
    }
  }
  function access(target){
    const door=!Array.isArray(target) && entranceSegment(target);
    const p=door?door.mid:target;
    let limit=door?CELL*2:CELL*.51, best;
    for(const k of nearby(p,p,limit))for(const edge of bins.get(k)??[]){
      const point=nearest(edge,p), d=distance(point,p);
      if(d>limit || (door && point.reduce((n,x,i)=>n+(x-p[i])*door.out[i],0)<0))continue;
      limit=d;
      best={point,edge};
    }
    return best;
  }
  return (from,to)=>{
    const start=access(from), end=access(to);
    if(!start||!end)return [];
    const {push,pop,heap}=routeQueue(), costs=new Map(), previous=new Map();
    function visit(n,cost,parent,speed){
      if(cost >= (costs.get(n)??Infinity))return;
      costs.set(n,cost);
      previous.set(n,{parent,speed});
      push(n,cost);
    }
    const goal={point:end.point}, ends=new Set(end.edge.nodes);
    if(start.edge===end.edge)visit(goal,distance(start.point,end.point)/start.edge.speed,null,start.edge.speed);
    for(const n of start.edge.nodes)visit(n,distance(start.point,n.point)/start.edge.speed,null,start.edge.speed);
    while(heap.length){
      const [n,cost]=pop();
      if(cost!==costs.get(n))continue;
      if(n===goal){
        const path=[], speeds=[];
        for(let cur=n;cur;cur=previous.get(cur).parent){
          path.push(cur.point);
          speeds.push(previous.get(cur).speed);
        }
        path.push(start.point);
        path.reverse();
        // Keep leg speeds alongside the route without changing point coordinates.
        path.speeds=speeds.reverse();
        return path;
      }
      if(ends.has(n))visit(goal,cost+distance(n.point,end.point)/end.edge.speed,n,end.edge.speed);
      for(const [next,length,speed] of n.links)visit(next,cost+length,n,speed);
    }
    return [];
  };
}

export function merchantRoads(manager){
  let route;
  function path(from,to){
    route??=network(manager.sections);
    return route(from,to);
  }
  path.revision=0;
  function invalidate(){route=null;path.revision++;}
  manager.addEventListener("roadplaced",invalidate);
  manager.addEventListener("roaddemolished",invalidate);
  return path;
}
