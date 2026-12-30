// Worship capacity is separate from school seats and goods storage.
export const churches = {
  "timber-church": {tier:1, name:"Timber Church", width:4, height:6, places:24, upgradeTo:"stone-church"},
  "stone-church": {tier:2, name:"Stone Church", width:4, height:6, places:48,
    materials:{"Cut Stone":12,Planks:6,"Wooden Shingles":8},
    renovation:{"Cut Stone":10,"Wooden Shingles":6}},
  cathedral: {tier:3, name:"Cathedral", width:8, height:12, places:120,
    materials:{"Cut Stone":32,Planks:12,"Wooden Shingles":16,"Wooden Furniture":6}},
};
export const churchCatalog = Object.entries(churches).map(([id,{name,width,height}])=>
  [id,name,"civic",width,height,"church","Worship"]);
export const isChurch = type => Object.hasOwn(churches,type);

// Each resident takes one place at the nearest church with room. Stable
// resident and site order break ties, including after restoring a village.
export function assignCongregations(village) {
  const open=[];
  for(const site of village.sites){
    if(!isChurch(site.type) || site.construction || site.npcTown)continue;
    open.push({site,left:churches[site.type].places,u:(site.u0+site.u1)/2,v:(site.v0+site.v1)/2});
  }
  for(const p of village.residents){
    const u=p.home?(p.home.u0+p.home.u1)/2:village.u;
    const v=p.home?(p.home.v0+p.home.v1)/2:village.v;
    let nearest=null, best=Infinity;
    for(const option of open){
      if(!option.left)continue;
      const distance=(option.u-u)**2+(option.v-v)**2;
      if(distance<best){nearest=option;best=distance;}
    }
    if(nearest)nearest.left--;
    p.church=nearest?.site ?? null;
    p.service=!!p.church;
  }
}
