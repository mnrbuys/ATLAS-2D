import { homes } from "./Housing.js";
import { DAYS_PER_MONTH, MONTHS, MONTHS_PER_YEAR } from './Calendar.js';

export const FIREWOOD = 'Firewood';
export const CHARCOAL = 'Charcoal';
export const HEAT_PER_FIREWOOD = 12;
// Charcoal burns hotter and longer than split wood, so one unit lasts twice
// as long in a hearth. It still costs more wood: 2 logs make 2 charcoal
// (48 heat) against 8 firewood (96 heat), so firewood stays the cheap fuel.
export const HEAT_PER_CHARCOAL = 24;
// Burn firewood first and keep charcoal for the bloomery and smithy unless
// the settlement has run out of firewood.
export const FUELS = Object.freeze([[FIREWOOD, HEAT_PER_FIREWOOD], [CHARCOAL, HEAT_PER_CHARCOAL]]);
export const STARTER_HEAT = 24 * HEAT_PER_FIREWOOD;
export const COLD_LIMIT = 21;

export function heatingDemand(day) {
  const month = Math.floor(Math.max(0, day) / DAYS_PER_MONTH) % MONTHS_PER_YEAR;
  const season = MONTHS[month].season;
  return season === 'winter' ? 6 : season === 'summer' ? 1 : 2;
}

// Take one unit of the preferred fuel available anywhere in the settlement.
function burnFuel(village) {
  for (const [item, heat] of FUELS) {
    const source = village.sites.find(b => !b.construction && !b.npcTown && (b.inventory?.output?.[item] ?? 0) >= 1);
    if (source) {
      source.inventory.output[item]--;
      return heat;
    }
  }
  return 0;
}

// One hearth per occupied home; unhoused residents share a campfire.
// Give scarce fuel to the coldest households first, regardless of site order.
export function heatHouseholds(village, day) {
  const base = heatingDemand(day);
  const households = new Map();
  for (const resident of village.residents) {
    const key = resident.home ?? null;
    if (!households.has(key)) households.set(key, []);
    households.get(key).push(resident);
  }
  const cold = residents => Math.max(...residents.map(p => p.coldDays ?? 0));
  let reserve = village.heatReserve ?? STARTER_HEAT;
  let unheated = 0;
  const exposed = [];
  for (const residents of [...households.values()].sort((a,b) => cold(b)-cold(a))) {
    const home=homes[residents[0].home?.type];
    const demand=base===6 && home ? home.winterHeat : base;
    if (reserve < demand) reserve += burnFuel(village);
    const heated = reserve >= demand;
    if (heated) reserve -= demand;
    else unheated++;
    for (const p of residents) {
      const previous = p.coldDays ?? 0;
      p.coldDays = heated ? Math.max(0, previous-2) : base === 6 ? previous+1 : Math.max(0, previous-1);
      if (p.coldDays >= COLD_LIMIT) exposed.push(p);
    }
  }
  village.heatReserve = reserve;
  if (unheated && base === 6 && (!village.unheatedHearths || day % 7 === 0)) {
    village.note(`${unheated} ${unheated === 1 ? 'hearth needs' : 'hearths need'} firewood or charcoal. Prolonged cold can be fatal.`);
  }
  village.unheatedHearths = unheated;
  return exposed;
}
