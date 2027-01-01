import { stockReport } from "../systems/ResourceEconomy.js";

export function warnings(village) {
  const alerts = [], people = village.residents.length;
  const hungry = village.residents.filter(p=>p.hunger>0);
  if (hungry.length) {
    const days = hungry.reduce((max,p)=>Math.max(max,p.hunger),0);
    alerts.push(`Starvation risk · ${hungry.length} ${hungry.length===1?"villager has":"villagers have"} missed meals. Longest without food: ${days} ${days===1?"day":"days"}.`);
  }
  const food = village.food;
  if (people && food < people*7) {
    const days = Math.floor(food/people);
    alerts.push(!food ? "Food supplies exhausted." : days===0 ? "Low food · Less than one day left." :
      `Low food · About ${days} ${days===1?"day":"days"} left.`);
  }
  if (village.unheatedHearths) alerts.push(`Unheated homes · ${village.unheatedHearths} need fuel.`);
  return alerts;
}

// Goods on a haul remain in the source until delivery. Reservations
// describe part of that stock and must never be added to it.
export function inventoryRows(village) {
  const items = new Map(stockReport(village).rows.map(row=>[row.item,{...row,input:0}]));
  for (const site of village.sites) {
    if (site.npcTown || site.construction || !site.inventory) continue;
    for (const [item,n] of Object.entries(site.inventory.input)) {
      if (!n) continue;
      if (!items.has(item)) items.set(item,{item,stock:0,reserved:0,input:0});
      items.get(item).input+=n;
    }
  }
  return [...items.values()].sort((a,b)=>a.item.localeCompare(b.item));
}

const el=id=>document.getElementById(id);
function node(tag,text,style) {
  const element=document.createElement(tag);
  element.textContent=text;
  if(style)element.className=style;
  return element;
}

export function createSettlementHud(){
  const tools=el("settlement-tools"), panel=el("settlement-report"), body=el("report-body");
  const resources=el("resource-toggle"), bell=el("event-toggle"), badge=el("event-badge");
  const seen=new WeakMap();
  let village, open=null, last="";
  function toggle(button){
    open=open===button ? null : button;
    panel.hidden=!open;
    for(const b of [resources,bell]) b.setAttribute("aria-expanded",String(open===b));
    last="";
    if(open)update(village);
  }
  function close(){
    const button=open;
    toggle(null);
    button?.focus();
  }
  for(const button of [resources,bell])button.addEventListener("click",()=>toggle(button));
  el("report-close").addEventListener("click",close);
  document.addEventListener("pointerdown",event=>{
    if(open && !panel.contains(event.target) && !tools.contains(event.target))toggle(null);
  });
  window.addEventListener("keydown",event=>{
    if(open && event.key==="Escape"){
      event.stopImmediatePropagation();
      close();
    }
  },true);

  function update(current){
    village=current;
    tools.hidden=!village;
    if(!village){if(open)toggle(null);return;}
    const alerts=warnings(village);
    const sequence=village.eventCount;
    if(open===bell)seen.set(village,sequence);
    const unread=Math.min(village.history.length,sequence-(seen.get(village)??0));
    const count=alerts.length+unread;
    badge.hidden=!count;
    if(badge.textContent!==String(count))badge.textContent=String(count);
    bell.classList.toggle("urgent",!!alerts.length);
    bell.setAttribute("aria-label",`Notifications · ${alerts.length} alerts, ${unread} unread events`);
    if(!open)return;
    const stock=open===resources;
    const rows=stock ? inventoryRows(village) : null;
    const key=JSON.stringify([village.name,village.food,village.residents.length,rows,alerts,village.history]);
    if(last===key)return;
    last=key;
    el("report-title").textContent=stock?"Resources":"Notifications";
    el("report-village").textContent=village.name;
    const content=[];
    if(stock){
      const n=village.residents.length;
      const days=n ? " · "+Math.floor(village.food/n)+" full days" : "";
      content.push(node("p",village.food+" food portions"+days,"food-cover"));
      if(rows.length){
        const table=document.createElement("table");
        for(const values of [["Goods","Stock","Reserved","In use"],...rows.map(r=>[r.item,r.stock,r.reserved,r.input])]){
          const row=table.insertRow();
          if(table.rows.length>1)row.title=values[0];
          for(const value of values)row.append(node(table.rows.length===1?"th":"td",value));
        }
        content.push(table,node("small","Stock includes reserved goods. In use shows materials already delivered to workplaces."));
      }else content.push(node("p","No goods in storage yet."));
    }else{
      for(const message of alerts)content.push(node("p",message,"village-alert"));
      content.push(node("h3","Recent events"));
      for(const message of village.history)content.push(node("p",message,"report-event"));
      if(!village.history.length)content.push(node("p","No events yet."));
    }
    body.replaceChildren(...content);
  }
  return {update};
}
