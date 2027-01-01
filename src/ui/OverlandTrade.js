import { TRADE_POSTS, MERCHANTS, barter, valueOf } from "../systems/Trade.js";
import { stockTotal } from "../systems/ResourceEconomy.js";

const list = stock => Object.entries(stock).filter(([,n])=>n>0).map(([item,n])=>n+" "+item).join(", ");
const exchange = (sent,received) => list(sent)+" → "+list(received);

export function createOverlandTrade(el,trade,findMerchant) {
  const town=el("partner"), sell=el("export"), buy=el("import"), reserve=el("reserve");
  let post;
  const locate=el("find-merchant");
  const visitor=()=>trade.merchants.find(m=>m.post===post && m.town===town.value);
  locate.onclick=()=>{
    const merchant=visitor();
    if(merchant)findMerchant(merchant.position);
  };
  const options=(select,items,chosen)=>{
    select.replaceChildren(...items.map(item=>new Option(item,item)));
    if(items.includes(chosen))select.value=chosen;
  };
  function goods(orders={}) {
    const market=trade.markets.get(town.value);
    const find=mode=>Object.keys(orders).find(k=>orders[k].mode===mode);
    options(sell,Object.keys(market?.wants??{}),find("sell")??"Logs");
    options(buy,Object.keys(market?.stock??{}),find("buy")??"Bread");
    reserve.value=orders[sell.value]?.reserve??0;
  }
  function change() {
    const keep=Math.max(0,Math.min(+reserve.max,Math.floor(+reserve.value)));
    reserve.value=keep;
    post.trade=town.value && sell.value && buy.value ? {town:town.value,orders:{
      [sell.value]:{mode:"sell",reserve:keep},[buy.value]:{mode:"buy"}
    }} : null;
    update(post);
  }
  town.onchange=()=>{goods();change();};
  sell.onchange=buy.onchange=reserve.onchange=change;
  function update(site) {
    if(!site || !trade || !TRADE_POSTS[site.type])return;
    const spec=TRADE_POSTS[site.type], stock=site.inventory.output;
    if(post!==site){
      post=site;
      const distance=t=>Math.hypot(t.u-site.u0,t.v-site.v0);
      const partners=[...trade.towns.values()].filter(t=>{
        const market=trade.markets.get(t.name);
        return Object.keys(market.wants).length && Object.keys(market.stock).length;
      }).sort((a,b)=>distance(a)-distance(b));
      options(town,["",...partners.map(t=>t.name)],site.trade?.town);
      town.options[0].text="No trade";
      reserve.max=spec.capacity;
      goods(site.trade?.orders);
    }
    const total=stockTotal(stock);
    el("market-stock").textContent="In stock · "+total+"/"+spec.capacity+" · "+(list(stock)||"Empty");
    el("orders").hidden=!town.value;
    const status=el("journey"), quote=el("barter");
    const last=trade.log.findLast(entry=>entry.post===site.id);
    el("last-trade").textContent=last ? "Last visit · "+last.town+" · "+
      (list(last.given)?exchange(last.given,last.taken):"No exchange") : "";
    const merchant=visitor();
    locate.hidden=!merchant || !findMerchant;
    if(!town.value){
      status.textContent="Choose a town to start regular visits. Connect the entrance to its roads and assign a worker to collect exports.";
      return;
    }
    const market=trade.markets.get(town.value), partner=trade.towns.get(town.value);
    const kind=spec.merchants.at(-1), cargo=MERCHANTS[kind].cargo;
    const deal=barter(market,stock,site.trade.orders,cargo,spec.capacity-total);
    quote.textContent=deal ? "At current stock · "+exchange(deal.give,deal.take) :
      "Town wants "+Math.floor(market.wants[sell.value])+" "+sell.value+" and offers "+Math.floor(market.stock[buy.value])+" "+buy.value+
      ". Values "+valueOf(sell.value)+" / "+valueOf(buy.value)+" per unit.";
    const route=trade.route(partner,site);
    if(!route.length)status.textContent="No road connection. Run a road to the entrance and link it to "+town.value+".";
    else if(merchant)status.textContent=(merchant.kind==="cart"?"Merchant cart":"Merchant")+" · "+
      (merchant.stage==="returning"?"Returning to ":"Travelling from ")+merchant.town;
    else status.textContent="Road connected · "+cargo+" units per visit";
    if(!site.workerCount)status.textContent+=" · Assign a worker to collect exports.";
  }
  return update;
}
