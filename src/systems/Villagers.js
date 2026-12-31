import { FRUIT_GOODS } from "./Orchards.js";
import { assignCongregations } from "./Churches.js";
import { advanceConstruction, WORKSHOP } from "./Construction.js";
import { BUILDINGS } from "./BuildingManager.js";
import { DAYS_PER_MONTH, MONTHS_PER_YEAR } from "./Calendar.js";
import { PLACEMENT_CELL_SIZE as CELL } from "../world/grid.js";
import { hash } from "../math.js";
import { heatHouseholds, STARTER_HEAT } from "./heating.js";

const YEAR = DAYS_PER_MONTH * MONTHS_PER_YEAR;
const ADULT = 16;
const STARVATION = 21;
const PORTIONS = 24;
export const HIGH_MORALE = 85;
export const LOW_MORALE = 75;
// Morale out of 100: a home 30, a church 15, a full belly 40 and an
// evening at the tavern 15. Without a tavern adults top out at 85, just
// enough to attract newcomers; ale gives the village some slack.
const MORALE_HOME = 30;
const MORALE_SERVICE = 15;
const MORALE_FOOD = 40;
const MORALE_PER_HUNGRY_DAY = 8;
export const ENTERTAINMENT = 15;
// Adults go back to the tavern every other day. Without ale the good
// cheer fades over five days.
export const ENTERTAINMENT_FADE = 3;
const THIRSTY = ENTERTAINMENT - 2 * ENTERTAINMENT_FADE;
// One unit of ale is a barrel's worth of servings.
export const ALE_SERVINGS = 8;
// New settlers bring three months of provisions and stay through their
// first year, even while they are still sleeping in the open. Before the
// stores run out they need a hunter's lodge, a fishery or farms; they can
// starve if nothing is found.
export const SETTLER_PROVISION_DAYS = 3 * DAYS_PER_MONTH;
export const SETTLER_GRACE_DAYS = YEAR;
// Vegetables come from house gardens and are kept in the house itself.
const FOOD = [...FRUIT_GOODS,"Bread", "Fish", "Smoked Fish", "Game", "Cheese", "Meat", "Raw Milk", "Vegetables"];
const SKILLS = ["Unskilled", "Skilled", "Highly skilled"];
const TRADES = {
  "builders-workshop":"Builder",
  "timber-church":"Clerk", "stone-church":"Clerk", cathedral:"Clerk", school:"Teacher", tavern:"Innkeeper",
  "small-farmhouse":"Farmer", farmhouse:"Farmer", "small-granary":"Granary keeper", granary:"Granary keeper",
  "water-mill":"Miller", windmill:"Miller", bakery:"Baker", malthouse:"Maltster", "brew-house":"Brewer",
  barn:"Herdsman", "cow-pasture":"Cowherd", "sheep-pasture":"Shepherd", "horse-pasture":"Groom",
  dairy:"Dairy worker", butcher:"Butcher", tannery:"Tanner", weaver:"Weaver", tailor:"Tailor", forester:"Forester", "logging-camp":"Woodcutter",
  "firewood-yard":"Wood splitter", "sawyer-yard":"Sawyer", "charcoal-burner":"Charcoal burner", woodworker:"Woodworker",
  "hunters-lodge":"Hunter", fishery:"Fisher", "fish-pond":"Fisher", saltern:"Salter", "salt-house":"Salt maker",
  smokehouse:"Fish smoker", "surface-mine":"Miner", "deep-mine":"Miner", quarry:"Quarryman", "clay-pit":"Clay digger", mason:"Mason",
  "potters-workshop":"Potter", bloomery:"Smelter", blacksmith:"Blacksmith",
  "small-harbour-warehouse":"Dockworker", "harbour-warehouse":"Dockworker",
  "small-storehouse":"Storekeeper", storehouse:"Storekeeper", "trade-house":"Merchant", "market-stall":"Trader",
};
const names = {
  Male: "Edwin Godric Oswin Wulfstan Leofric Aldred Ælfric Wulfric Odo Edward Ralph Gilbert Hugh Simon Thomas William".split(" "),
  Female: "Edith Wulfhild Ælfgifu Mildred Matilda Alice Agnes Emma Joan Beatrice Margaret Eadgyth Isabel Godiva Avice Hilda".split(" "),
};
const bynames = "Atwood Croft Baker Underhill Hill Reed Ford Brook Cooper Green Wood Fletcher Miller Dale Marsh Weaver Field Shepherd".split(" ");
const choose = (list, seed, salt) => list[Math.floor(hash(seed, salt) * list.length)];
export const fullName = p => p.name + " " + p.surname;
export const isChild = p => p.age < ADULT;
export const occupation = p => p.buildTask ? "Builder" : p.work ? TRADES[p.work.type] : isChild(p) ? (p.school ? "Pupil" : "Child") : "Unassigned";
export const experience = p => p.education + (p.practice[occupation(p)] ?? 0);
export const level = p => experience(p) >= 180 ? 2 : experience(p) >= 60 ? 1 : 0;
export const skill = p => SKILLS[level(p)];
export const workRate = p => [1, 1.25, 1.5][level(p)];
export const centre = b => [(b.u0 + b.u1)/2, (b.v0 + b.v1)/2];
// Children amuse themselves; adults need ale at a staffed tavern.
export const entertainment = p => isChild(p) ? ENTERTAINMENT : Math.round(p.entertainment ?? 0);
const beds = b => BUILDINGS[b.type].beds ?? 0;
const foodUnits = b => FOOD.reduce((n, item) => n + (b.inventory.output[item] ?? 0), 0);

// The root counts as generation one. Keep records after death or departure
// so a child can still trace both branches.
export function generations(p) {
  const rows = [[p]];
  while (rows.length < 4) {
    const parents = [...new Set(rows.at(-1).flatMap(person => person.parents))];
    if (!parents.length) break;
    rows.push(parents);
  }
  return rows;
}

export class Village {
  residents = [];
  records = [];
  history = [];
  eventCount = 0;
  portions = 0;
  // Servings left in the barrel the innkeeper has broached.
  aleServings = 0;
  heatReserve = STARTER_HEAT;
  unheatedHearths = 0;
  elapsed = 0;
  revision = 0;
  nextFamily = 1;
  // Founding square (grid rectangle) and the days left before unsettled
  // newcomers will consider leaving.
  square = null;
  grace = 0;
  #yards = new Map();
  #sites;
  hasSite(site) { return this.#sites.has(site); }
  #members;
  #group(role, site) {
    this.#members ??= new Map();
    if (!this.#members.has(role)) {
      const groups = new Map();
      for (const p of this.residents) {
        const key = p[role];
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key).push(p);
      }
      this.#members.set(role, groups);
    }
    // Keep the previous public API: callers can reorder their own snapshot.
    return this.#members.get(role).get(site)?.slice() ?? [];
  }

  constructor(name, sites, seed, anchor = sites[0]) {
    this.name = name;
    this.sites = sites;
    this.seed = seed;
    [this.u,this.v] = centre(anchor);
    this.refresh();
  }

  // Two cells on the founding square for each homeless resident: where they
  // camp and where they wander to between errands.
  yard(p) {
    if (!this.square) return null;
    let spots = this.#yards.get(p.id);
    if (!spots) {
      const {u0,v0,u1} = this.square, n = Math.max(1, Math.round((u1-u0)/CELL));
      const cell = i => [u0+(i%n+.5)*CELL, v0+(Math.floor(i/n)+.5)*CELL];
      const first = Math.floor(hash(p.key,31)*n*n);
      const second = (first + 1 + Math.floor(hash(p.key,32)*(n*n-1))) % (n*n);
      spots = [cell(first), cell(second)];
      this.#yards.set(p.id, spots);
    }
    return spots;
  }

  person(gender, age, surname, family, parents = [], status = "Resident") {
    const id = this.records.length + 1;
    const key = this.seed * 10000 + id;
    const p = {
      id, key, gender, age, name:choose(names[gender],key,1), surname, family, parents, status,
      tier:"Peasant", spouse:null, children:[], home:null, school:null, work:null,
      birthday:Math.floor(hash(key,2)*YEAR), lifespan:65 + Math.floor(hash(key,3)*21),
      education:0, practice:{}, hunger:0, morale:100, entertainment:0,
    };
    const used = new Set(this.records.filter(other => other.surname === surname).map(other => other.name));
    if (used.has(p.name)) p.name = names[gender].find(name => !used.has(name)) ?? p.name;
    this.records.push(p);
    for (const parent of parents) parent.children.push(p);
    if (status === "Resident") { this.residents.push(p); this.#members = null; }
    return p;
  }

  ancestors(p, depth) {
    if (!depth) return;
    const father = this.person("Male", 64, p.surname, null, [], "Deceased");
    const mother = this.person("Female", 61, choose(bynames,p.key,9), null, [], "Deceased");
    father.spouse = mother;
    mother.spouse = father;
    p.parents = [father,mother];
    for (const parent of p.parents) {
      parent.children.push(p);
      this.ancestors(parent, depth-1);
    }
  }

  arrive(size, jobs = this.sites) {
    const family = size > 1 ? this.nextFamily++ : null;
    const surname = bynames[(this.seed + this.records.length) % bynames.length];
    const man = this.person(size === 1 && this.records.length % 2 ? "Female" : "Male",
      size > 1 ? 35 : 23, surname, family);
    this.ancestors(man, 3);
    if (family) {
      const wife = this.person("Female", 32, surname, family);
      man.spouse = wife;
      wife.spouse = man;
      this.ancestors(wife, 3);
      for (let i = 2; i < size; i++) this.person(i === 2 ? "Female" : "Male",
        i === 2 ? 10 : 6, surname, family, [man,wife]);
    }
    this.refresh();
    this.fillJobs(jobs);
    this.note(size === 1 ? fullName(man) + " arrived." : "The " + surname + " family arrived.");
  }

  note(message) {
    this.eventCount++;
    this.history.unshift(message);
    this.history.length = Math.min(6, this.history.length);
  }

  occupants(site) { return this.#group("home", site); }
  workers(site) { return this.#group("work", site); }
  congregation(site) { return this.#group("church", site); }
  pupils(site) { return this.#group("school", site); }
  get homes() { return this.sites.filter(beds); }
  // Taverns open only once built and staffed by an innkeeper.
  get taverns() { return this.sites.filter(b => b.type === "tavern" && !b.construction && b.workRate > 0); }
  get ale() { return this.taverns.reduce((n,b) => n + Math.floor(b.inventory.input.Ale ?? 0), 0); }
  get food() { return this.portions + this.sites.reduce((n,b) => n + foodUnits(b)*PORTIONS, 0); }
  get morale() {
    return Math.round(this.residents.reduce((n,p) => n + p.morale, 0) / (this.residents.length || 1));
  }

  rehouse() {
    this.#members = null;
    const homes = this.homes.sort((a,b) => beds(a)-beds(b));
    const groups = new Map();
    for (const p of this.residents) {
      const key = p.family ?? p;
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(p);
    }
    // Families get an exclusive home. Unattached adults can lodge together.
    const used = new Map();
    // A newly enlarged home belongs to its household before it can
    // be offered to a larger family on the waiting list.
    const settled = ([{home}]) => (!!home?.upgrade || BUILDINGS[home?.type]?.housingTier>=2) && homes.includes(home);
    const households = [...groups.values()].sort((a,b) =>
      Number(settled(b))-Number(settled(a)) || Number(!!b[0].family)-Number(!!a[0].family) || b.length-a.length);
    for (const group of households) {
      const fits = b => {
        const tenants = used.get(b) ?? [];
        return beds(b) >= tenants.length + group.length &&
          (!tenants.length || (!group[0].family && !tenants[0].family));
      };
      const previous = group[0].home;
      const home = homes.includes(previous) && fits(previous) ? previous : homes.find(fits);
      if (home) used.set(home, [...(used.get(home) ?? []), ...group]);
      for (const p of group) p.home = home ?? null;
    }
  }

  refresh() {
    this.rehouse();
    const sites = this.#sites = new Set(this.sites);
    assignCongregations(this);
    for (const p of this.residents) {
      if (p.work && !sites.has(p.work)) {
        p.farmTask?.cancel();
        p.buildTask?.cancel();
        p.farmPosition = p.work = null;
      }
      if (!sites.has(p.school) || !isChild(p)) p.school = null;
      p.morale = (p.home ? MORALE_HOME : 0) + (p.service ? MORALE_SERVICE : 0)
        + Math.max(0, MORALE_FOOD - p.hunger*MORALE_PER_HUNGRY_DAY) + entertainment(p);
    }
    this.staffing();
    this.revision++;
  }

  staffing() {
    this.#members = null;
    for (const b of this.sites) {
      b.workerCount = 0;
      b.workRate = 0;
    }
    for (const p of this.residents) if (p.work) {
      p.work.workerCount++;
      p.work.workRate += workRate(p);
    }
  }

  assign(p, site) {
    if (!this.residents.includes(p) || (site && !this.sites.includes(site))) return false;
    return this.#assign(p, site, false);
  }

  #assign(p, site, batch) {
    const child = isChild(p);
    if (site) {
      const def = BUILDINGS[site.type];
      if (child ? this.pupils(site).length >= def.seats : site.workerCount >= def.workerCapacity) return false;
    }
    if (child) p.school = site;
    else {
      this.learnTrade(p);
      p.farmTask?.cancel();
      p.buildTask?.cancel();
      p.farmPosition = null;
      p.work = site;
      p.lastPractice = site?.activeDays ?? 0;
    }
    if (batch) {
      site.workerCount++;
      site.workRate += workRate(p);
    } else this.staffing();
    this.revision++;
    return true;
  }

  learnTrade(p) {
    if (!p.work) return;
    const trade = occupation(p);
    const days = p.work.activeDays - p.lastPractice;
    p.practice[trade] = Math.min(180, (p.practice[trade] ?? 0) + days);
    p.lastPractice = p.work.activeDays;
  }

  fillJobs(sites = this.sites) {
    const idle = this.residents.filter(p => !isChild(p) && !p.work && !p.buildTask);
    let next = 0;
    const available = new Set(this.sites);
    for (const b of sites) {
      if (!available.has(b)) continue;
      while (next < idle.length && b.workerCount < BUILDINGS[b.type].workerCapacity) {
        this.#assign(idle[next++], b, true);
      }
      if (next === idle.length) break;
    }
    if (next) this.staffing();
  }

  eat(cursor = {index:0}) {
    if (!this.portions) {
      while (cursor.index < this.sites.length && !foodUnits(this.sites[cursor.index])) cursor.index++;
      const source = this.sites[cursor.index];
      if (!source) return false;
      source.inventory.output[FOOD.find(item => source.inventory.output[item] > 0)]--;
      this.portions = PORTIONS;
    }
    this.portions--;
    return true;
  }

  // Pour one serving at a staffed tavern, broaching a new unit of ale from
  // its cellar when the last one is empty.
  drink(taverns = this.taverns) {
    if (!taverns.length) return false;
    if (!this.aleServings) {
      const tavern = taverns.find(b => (b.inventory.input.Ale ?? 0) >= 1);
      if (!tavern) return false;
      tavern.inventory.input.Ale--;
      this.aleServings = ALE_SERVINGS;
    }
    this.aleServings--;
    return true;
  }

  remove(p, status) {
    this.#members = null;
    this.residents.splice(this.residents.indexOf(p), 1);
    p.farmTask?.cancel();
    p.buildTask?.cancel();
    p.status = status;
    p.work = p.home = p.school = null;
    this.note(fullName(p) + " " + status.toLowerCase() + ".");
  }

  migrate() {
    if (this.morale >= HIGH_MORALE || (!this.residents.length && this.food)) {
      const vacant = this.homes.find(b => !this.occupants(b).length);
      const shared = this.homes.some(b => this.occupants(b).length < beds(b) &&
        this.occupants(b).every(p => !p.family));
      if (vacant) this.arrive(beds(vacant) >= 3 ? 3 : 1);
      else if (shared) this.arrive(1);
    } else if (this.residents.length && this.morale < LOW_MORALE && !(this.grace > 0)) {
      const first = this.residents.reduce((a,b) => a.morale <= b.morale ? a : b);
      for (const p of [...this.residents]) {
        if (p === first || (first.family && p.family === first.family)) this.remove(p,"Moved away");
      }
      this.refresh();
    }
  }

  newYear() {
    if (this.morale < HIGH_MORALE) return;
    // Grown children may start a household of their own if there is space.
    const empty = this.homes.find(b => !this.occupants(b).length);
    if (empty) {
      const singles = this.residents.filter(p => !p.spouse && p.age >= 18);
      const man = singles.find(p => p.gender === "Male");
      if (man) {
        const kin = new Set(generations(man).flat());
        const wife = singles.find(p => p.gender === "Female" && !generations(p).flat().some(a => kin.has(a)));
        if (wife) {
          man.spouse = wife;
          wife.spouse = man;
          man.family = wife.family = this.nextFamily++;
          man.home = wife.home = empty;
          this.note(fullName(man) + " married " + fullName(wife) + ".");
          this.refresh();
        }
      }
    }
    for (const mother of [...this.residents]) {
      if (mother.gender !== "Female" || mother.age > 40 || !mother.home || !this.residents.includes(mother.spouse)
        || this.occupants(mother.home).length >= beds(mother.home) || mother.children.some(p => p.age < 2)) continue;
      const child = this.person(this.elapsed/YEAR % 2 ? "Female" : "Male", 0,
        mother.spouse.surname, mother.family, [mother.spouse,mother]);
      child.birthday = 0;
      this.note(fullName(child) + " was born.");
    }
    this.refresh();
  }

  nextDay(day = this.elapsed) {
    this.elapsed++;
    if (this.grace > 0) this.grace--;
    const foodCursor = {index:0};
    // Give first claim on scarce food to the hungriest residents.
    for (const p of [...this.residents].sort((a,b) => b.hunger-a.hunger)) {
      if (this.elapsed % YEAR === p.birthday) p.age++;
      if (p.age >= p.lifespan) { this.remove(p,"Died of old age"); continue; }
      p.hunger = this.eat(foodCursor) ? 0 : p.hunger+1;
      if (p.hunger >= STARVATION) { this.remove(p,"Died of starvation"); continue; }
      if (p.school && isChild(p)) p.education = Math.min(180, p.education + (p.school.workRate || .5));
      this.learnTrade(p);
    }
    const taverns = this.taverns;
    // Adults who have not been to the tavern since yesterday call in for ale.
    for (const p of this.residents) {
      if (isChild(p)) continue;
      p.entertainment = Math.max(0, (p.entertainment ?? 0) - ENTERTAINMENT_FADE);
      if (p.entertainment <= THIRSTY && this.drink(taverns)) p.entertainment = ENTERTAINMENT;
    }
    for (const p of heatHouseholds(this, day)) this.remove(p,"Died of cold exposure");
    this.refresh();
    if (this.elapsed % YEAR === 0) this.newYear();
    if (this.elapsed % DAYS_PER_MONTH === 0) this.migrate();
  }
}

export class Villagers {
  constructor(manager, towns) {
    this.manager = manager;
    this.npcTowns = towns.filter(t=>t.npc);
    this.villages = towns.filter(t=>!t.npc).map(({name, sites}, i) => {
      const village = new Village(name, sites, i+1);
      village.arrive(4);
      village.arrive(3);
      village.arrive(1);
      village.arrive(1);
      return village;
    });
    manager.fieldManager.population = this;
    const updateSite = ({detail:site}) => {
      if (site.npcTown) {
        const town = this.npcTowns.find(t=>t.name===site.npcTown);
        if (town) town.sites = town.sites.filter(b=>b!==site);
        return;
      }
      // A reserved plot blocks paths, but provides no beds, services,
      // inventory or employment until the crew hands it over.
      if (site.construction) {
        if (site.type !== WORKSHOP || !manager.projects.has(site)) return;
        let village = this.near(...centre(site));
        if (!village) {
          village = new Village("Hamlet " + site.id, [], site.id, site);
          this.villages.push(village);
        }
        if (!village.residents.length) {
          village.portions += 60;
          village.arrive(1, village.sites.filter(b=>b.type === WORKSHOP));
        }
        return;
      }
      let village = this.forSite(site);
      if (village) {
        village.sites.splice(village.sites.indexOf(site),1);
        village.refresh();
        if (!village.sites.length && !village.residents.length) this.villages.splice(this.villages.indexOf(village),1);
        return;
      }
      village = this.near(...centre(site));
      if (!village) {
        const n = site.id;
        village = new Village("Hamlet " + n, [site], n);
        this.villages.push(village);
      } else {
        village.sites.push(site);
        village.refresh();
      }
      if (!village.residents.length && beds(site)) {
        site.inventory.output.Bread = 5;
        village.arrive(beds(site) >= 3 ? 3 : 1);
      }
      village.fillJobs([site]);
    };
    manager.addEventListener("footprintchange", updateSite);
    manager.addEventListener("completed", updateSite);
  }

  // A new game's first hamlet: a family of four, a family of three and a
  // lone settler (eight people) gathered on the founding square with three
  // months' provisions. They have no buildings yet; the first ones they gain
  // join this village because they stand within reach of its centre.
  found(name, square, seed = 7001 + this.villages.length) {
    const village = new Village(name, [], seed, square);
    village.square = {u0:square.u0, v0:square.v0, u1:square.u1, v1:square.v1};
    village.grace = SETTLER_GRACE_DAYS;
    village.arrive(4);
    village.arrive(3);
    village.arrive(1);
    village.portions = village.residents.length * SETTLER_PROVISION_DAYS;
    village.note("Settlers founded " + name + ".");
    this.villages.push(village);
    return village;
  }

  near(u,v) {
    let nearest = null, distance = 16;
    for (const village of this.villages) {
      const d = Math.hypot(u-village.u,v-village.v);
      if (d < distance) { nearest = village; distance = d; }
    }
    return nearest;
  }
  forSite(b) { return this.villages.find(v => v.hasSite ? v.hasSite(b) : v.sites.includes(b)); }

  advance(tick) {
    // Split long frames at midnight so meals, deaths and changes to staffing
    // affect the next day's production even at 10×.
    while (this.manager.tick < tick) {
      const midnight = Math.floor(this.manager.tick)+1;
      this.manager.fieldManager.advance?.(Math.min(midnight,tick));
      const start = this.manager.tick;
      this.manager.advance(Math.min(midnight,tick));
      advanceConstruction(this,this.manager.tick-start);
      if (tick >= midnight) for (const village of this.villages) village.nextDay(midnight - 1);
    }
  }
}
