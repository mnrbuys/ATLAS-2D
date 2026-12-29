import { PLACEMENT_CELL_SIZE } from "../world/grid.js";

// The cultivated edge is visual only. Keep a thin, irregular verge beside
// the existing boundary instead of the old one-to-two-cell bare strip.
// Caps retain a usable centre even for narrow or angled fields.
export const FIELD_EDGE = Object.freeze({
  feather:.075, planted:.065, furrow:.042, verge:PLACEMENT_CELL_SIZE*.28,
});
export const cropInset = span => Math.min(FIELD_EDGE.planted,span*.25);
export const soilFringe = (width,height) => Math.min(FIELD_EDGE.feather,width*.29,height*.29);
