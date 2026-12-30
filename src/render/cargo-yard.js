import { hash } from "../math.js";
import { barrel, line, mix, oval, poly, sackPile, shadow, up } from "./brewing-art.js";

const forms = new Map([
  ["Logs","L"], ["Planks","P"], ["Wooden Shingles","P"],
  ["Wheat Grain","S"], ["Barley","S"], ["Salt","S"], ["Flour","S"], ["Malt","S"],
  ["Wool","S"], ["Flax","S"], ["Charcoal","S"], ["Ale","B"], ["Brine","B"], ["Smoked Fish","B"],
]);

// A compact description doubles as the texture key. Reserve one stack for
// each kind present, then apportion the remaining stacks by quantity.
export function cargoLayout(stock, capacity, large) {
  const counts = new Map();
  let total = 0;
  for (const [item,n] of Object.entries(stock)) {
    if (!(n>0)) continue;
    const form = forms.get(item) ?? "C";
    counts.set(form,(counts.get(form)??0)+n);
    total += n;
  }
  const slots = large ? 24 : 12;
  const target = Math.min(slots,Math.max(counts.size,Math.ceil(total*slots/capacity)));
  const groups = [...counts].sort(([a],[b])=>a.localeCompare(b)).map(([form,n])=>({form,n,piles:1}));
  for (let i=groups.length; i<target; i++) {
    const next = groups.reduce((a,b)=>a.n/(a.piles+1)>=b.n/(b.piles+1) ? a : b);
    next.piles++;
  }
  return groups.map(g=>g.form.repeat(g.piles)).join("");
}

export function yardFloor({c,quad,point,seed,lod,frozen}) {
  poly(c,quad(.025,.04,.975,.975),frozen?"#d7dedd":"#927a54");
  poly(c,quad(.05,.065,.95,.95),frozen?"#e3e7e6":"#af9368");
  if (lod===2) return;
  for (let i=0;i<95;i++) {
    const p=point(.05+.9*hash(seed,i,30),.45+.5*hash(seed,i,31));
    oval(c,p,.15+.29*hash(seed,i,32),.12,i%2?"#604e3829":"#fff3c92e");
  }
  for (const s of [.455,.545]) line(c,point(s,.48),point(s,.975),"#60493455",.34);
  // Planked loading apron at the doors.
  poly(c,quad(.22,.42,.78,.54),frozen?"#becbca":"#836040");
  for (let i=0;i<=12;i++) {
    const s=.22+.56*i/12;
    line(c,point(s,.42),point(s,.54),"#422e2466",.12);
  }
}

// Lash sawn boards into flat bundles. Round logs show their cut ends and bark.
function timber(k,s,t,large,logs) {
  const {c,point,lod}=k, w=large ? .057:.084;
  const step=large ? .024:.032;
  const front = point(s+w,t)[1]>=point(s-w,t)[1] ? w : -w;
  const near = point(s,t+step)[1]>=point(s,t-step)[1] ? step : -step;
  for (let row=0;row<(logs?4:5);row++) {
    const count=logs?4-row:4;
    for (let i=0;i<count;i++) {
      const v=t+near*(i-(count-1)/2),z=.31+row*(logs ? .58:.41);
      const a=up(point(s-front,v),z),b=up(point(s+front,v),z);
      line(c,a,b,logs?"#4c3020":"#96643a",logs ? .83:.66);
      line(c,up(a,.16),up(b,.16),logs?"#8e603c":"#ca995e",.3);
      if (logs) {
        oval(c,b,.34,.37,"#d3a36c");
        if(lod===0) oval(c,b,.17,.2,"#a06d43");
      } else line(c,up(b,-.18),up(b,.2),"#ebc687",.5);
    }
  }
  if (!logs && lod<2) for (const f of [-.55,.55]) {
    const a=point(s+f*w,t-near*1.9),b=point(s+f*w,t+near*1.9);
    line(c,up(a,2.11),up(b,2.11),"#51422f",.2);
    line(c,up(b,2.11),b,"#51422f",.2);
  }
}

function derrick({c,point,lod}) {
  const foot=point(.91,.49),top=up(foot,8),tip=up(point(.74,.69),9.1);
  line(c,foot,up(foot,10.6),"#5c4028",.31);
  poly(c,[up(foot,10.6),up(foot,9.3),up(point(.79,.49),9.7)],"#a34b2e");
  line(c,up(foot,9.3),tip,"#5a432c",.14);
  shadow(c,foot,1.3,.55);
  line(c,foot,top,"#493320",.72);
  line(c,up(foot,2.8),mix(top,tip,.67),"#63452a",.38);
  line(c,top,tip,"#644527",.58);
  line(c,up(top,.19),up(tip,.19),"#b08b57",.17);
  if (lod<2) {
    line(c,tip,up(tip,-5),"#4d3928",.13);
    oval(c,tip,.35,.35,"#372f28");
    oval(c,up(tip,-5),.25,.33,"#392d24");
  }
}

const distantColour = {L:"#56351f",P:"#d19b60",S:"#d3b789",C:"#92613a",B:"#6d4934"};

export function yardCargo(k,items,layout,large,cratePile) {
  const {c,point,seed,lod}=k;
  const add=(s,t,draw)=>items.push({y:point(s,t)[1],draw});
  add(.91,.49,()=>derrick(k));
  // Rails stop short of the cart lane. Sort with the shed and loads so the
  // back fence stays behind them as the player rotates the building.
  for (const side of [-1,1]) {
    const s=.5+.46*side;
    for (let i=0;i<4;i++) {
      const t=.43+i*.18,a=point(s,t);
      if(i<3) add(s,t+.09,()=>line(c,up(a,.8),up(point(s,t+.18),.8),"#67492d",.24));
      add(s,t,()=>{
        line(c,a,up(a,1.24),"#503723",.43);
        oval(c,up(a,1.24),.23,.12,"#b18d60");
      });
    }
  }
  const columns=large?[.12,.24,.36,.64,.76,.88]:[.145,.325,.675,.855];
  for (let i=0;i<layout.length;i++) {
    const s=columns[i%columns.length],t=(large ? .588 : .606)+Math.floor(i/columns.length)*(large ? .102 : .143);
    const p=point(s,t),form=layout[i];
    add(s,t,()=>{
      if (lod===2) {
        oval(c,p,2,1,"#392d2280");
        oval(c,up(p,1),1.85,1.05,distantColour[form]);
        return;
      }
      shadow(c,p,2.1,.84);
      if (form==="L" || form==="P") timber(k,s,t,large,form==="L");
      else if (form==="S") {
        sackPile(c,[p[0]-.67,p[1]-.23],seed+i,9);
        sackPile(c,[p[0]+.63,p[1]+.29],seed+i+19,lod===0?12:6);
      }
      else if (form==="B") {
        for (const dx of [-.78,.78]) barrel(c,[p[0]+dx,p[1]],1.65,.68);
        barrel(c,up(p,1.4),1.38,.59);
      } else {
        cratePile(k,[p[0]-.8,p[1]-.4]);
        cratePile(k,[p[0]+.2,p[1]+.55]);
      }
    });
  }
}
