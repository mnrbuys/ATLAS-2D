import { clamp, fade } from "../math.js";

// Signed turn between the incoming and outgoing segments. Positive turns
// deposit sediment on the left (the inner bend); negative turns on the right.
// Work in the final world-space meander, not the unwarped drainage grid.
export function bendAt(previous, point, next) {
  const ax=point.x-previous.x, ay=point.y-previous.y;
  const bx=next.x-point.x, by=next.y-point.y;
  const a=Math.hypot(ax,ay), b=Math.hypot(bx,by);
  if (!a || !b) return 0;
  return clamp((ax*by-ay*bx)/(a*b)*2.4,-1,1);
}

// Pack one signed bend/side cue for the bank and underwater point bar.
// Neutral is 128; dark/eroding outside, pale/deposited on the inside.
export function bankProfile(bend, cross, radius) {
  return Math.round(128+127*clamp(bend*cross/Math.max(1,radius),-1,1));
}
export function riverBankWidth(profile = 128, noise = 0) {
  return clamp(5.2 + (profile-128)/127*3.4 + noise*3.2,2.1,9.4);
}

// Only the visible current fades into a receiving basin. Water occupancy,
// depth classes and construction rules continue using the signed water union.
export function mouthCurrentWeight(basin, river, radius) {
  if (basin >= 0) return river <= 0 ? 1 : 0;
  const reach=Math.max(5,radius*1.5);
  const beyond=fade(clamp(1-Math.max(0,river)/reach,0,1));
  const dispersion=fade(clamp(1-Math.max(0,river-basin)/(reach*2.5),0,1));
  return beyond*dispersion;
}

// Inputs are hydrologically connected, wet reach samples. Weight by local
// immersion and channel size so the main stem steers a smaller tributary.
export function currentWeight(edge,radius) {
  return Math.sqrt(Math.max(1,radius))*fade(clamp((-edge+.5)/(radius+.5),0,1));
}

// Slightly wider sandy shores and tidal flats, narrower rock shelves.
// This changes the material envelope, never the signed shoreline.
export function beachWidth(rock,marsh,tide,irregularity) {
  const sand=Math.max(0,1-rock-marsh);
  return clamp(.51 + sand*.20 - rock*.19 + marsh*(.34+.15*tide) + irregularity*.19,.29,1.16);
}

// Shade the inside bar progressively; the deep thread and outside scour
// remain dark. A point bar does not change the navigational depth class.
export function bendShoal(shoal,profile) {
  const bend=(profile-128)/127;
  return clamp(shoal+Math.max(0,bend)*.26*(1-shoal)-Math.max(0,-bend)*.18*shoal,0,1);
}
