import { LIVESTOCK } from "./Livestock.js";

// Milk from the cattle pastures. The barn's herdsman milks every healthy
// mature cow morning and evening and carries the pails back to the barn,
// where the milk waits for the dairy or for villagers to drink it.
// A cow gives a quarter of a churn a day, so four cows fill one churn:
// a day's food for 24 villagers, or half of one cheese batch.
export const MILK = "Raw Milk";
export const MILK_PER_COW = .25;
const BARN_CAPACITY = 60;
const COW = LIVESTOCK["cow-pasture"];
const held = site => Object.values(site.inventory.output).reduce((n,x) => n + x, 0);

// Cows that are short of feed dry off until they recover.
export function milkingCows(field, tick) {
  if (field?.pastureType !== "cow-pasture" || field.npcTown || field.hungry) return 0;
  return (field.herd ?? []).filter(cow => tick - cow.born >= COW.mature && !(cow.hunger > 0)).length;
}

const churns = n => Number.isInteger(n) ? String(n) : n.toFixed(2).replace(/0$/,"");

// Settle the milk produced between `start` and `end` for one settlement's
// pastures. Only a staffed barn collects it, and nothing is made when no
// barn has room: fresh milk that cannot be kept is lost.
export function milkHerds(plots, sites, start, end, capacity = BARN_CAPACITY) {
  const barns = sites.filter(b => b.type === "barn" && !b.construction && !b.npcTown && b.inventory && b.workRate > 0);
  const days = Math.max(0, end - start);
  let milk = 0;
  for (const field of plots) {
    if (field.pastureType !== "cow-pasture") continue;
    const cows = milkingCows(field, end);
    if (!field.herd?.length) delete field.milkStatus;
    else if (!barns.length) field.milkStatus = "Assign a herdsman to a barn to milk the cattle.";
    else if (!cows) field.milkStatus = field.hungry ? "Feed shortage. The cows have dried off." : "No mature cows in milk yet.";
    else field.milkStatus = cows + (cows === 1 ? " cow" : " cows") + " in milk · " + churns(cows * MILK_PER_COW) + " churns of milk a day to the barn.";
    if (barns.length) milk += cows * MILK_PER_COW * days;
  }
  if (!(milk > 0)) return 0;
  // Pour into the barn with the most free space.
  const barn = barns.reduce((a,b) => capacity - held(b) > capacity - held(a) ? b : a);
  barn.milkPail = (barn.milkPail ?? 0) + milk;
  const whole = Math.floor(barn.milkPail + 1e-9);
  if (!whole) return 0;
  barn.milkPail = Math.max(0, barn.milkPail - whole);
  const stored = Math.max(0, Math.min(whole, Math.floor(capacity - held(barn))));
  if (stored) barn.inventory.output[MILK] = (barn.inventory.output[MILK] ?? 0) + stored;
  if (stored < whole) {
    for (const field of plots) if (field.pastureType === "cow-pasture" && milkingCows(field, end))
      field.milkStatus = "Barn full. Milk is going sour; build a dairy or more storage.";
  }
  return stored;
}
