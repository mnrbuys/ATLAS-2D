// Up to 60 seconds at 120 Hz. Preserve stalls, including those over 1 s.
export class Samples {
  constructor(limit=7200){ this.limit=limit; this.clear(); }
  clear(){ this.values=[]; this.cursor=0; }
  add(ms){
    if(!Number.isFinite(ms)||ms<0)return;
    this.values[this.cursor]=ms;
    this.cursor=(this.cursor+1)%this.limit;
  }
  recent(n){
    const a=this.values;
    if(a.length<this.limit)return a.slice(-n);
    const start=(this.cursor+this.limit-Math.min(n,this.limit))%this.limit;
    return start<this.cursor?a.slice(start,this.cursor):a.slice(start).concat(a.slice(0,this.cursor));
  }
  summary(){
    const a=this.values.slice().sort((x,y)=>x-y);
    const samples=a.length;
    const percentile=p=>a[Math.ceil(samples*p)-1]??0;
    return {samples,averageMs:samples?a.reduce((x,y)=>x+y,0)/samples:0,
      p95Ms:percentile(.95),p99Ms:percentile(.99),worstMs:a.at(-1)??0,
      over33ms:a.filter(x=>x>1000/30).length,atLeast50ms:a.filter(x=>x>=50).length};
  }
}

export function chunkStats(manager){
  let active=0,cached=0,bytes=0;
  const groups=[manager.layers,...Array.from(manager.seasons.values(),s=>s.layers)];
  for(const layers of groups)for(const layer of layers){
    active+=layer.active.size;
    cached+=layer.inactive.size;
    for(const sprites of [layer.active,layer.inactive])for(const sprite of sprites.values()){
      const source=sprite.texture.source;
      bytes+=source.pixelWidth*source.pixelHeight*4;
    }
  }
  return {active,cached,terrainMiB:bytes/1048576};
}
