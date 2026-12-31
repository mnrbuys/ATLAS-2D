import { clearCurrent, paintCurrent } from "./river-surface.js";
import { clamp, hash, mix } from "../math.js";

// Sample once when the visible area changes. Animation only advances phases,
// without running channel searches or noise functions for every frame.
export function collectWaterMotion([left, top, right, bottom], waterways, bridgeAt) {
  const points = [], sample = {};
  // Thin a fixed world grid on larger screens. Changing its pitch on zoom
  // would cause every glint in the viewport to jump to a different position.
  const spacing = 6;
  // Thin the wind grid deterministically. The extra narrow-stream
  // samples below and the separate foam pass keep their full density.
  const density = .5 * Math.min(1, 1900 * spacing * spacing / ((right - left) * (bottom - top)));
  const clear = (x, y) => waterways.waterDistance(x, y) < -.35 && !bridgeAt(x, y);
  function add(x, y, phase, seed, stream = false) {
    waterways.sampleSurface(x, y, sample, true);
    if (sample.edge > -1 || bridgeAt(x, y)) return;
    const {channel, fresh, edge, tide} = sample;
    const influence = sample.flowStrength ?? 0;
    if (stream && !channel) return;
    const depth = -edge;
    const plume = !channel && influence > .12 && seed < influence;
    if (channel || plume) {
      const radius = influence ? sample.flowRadius : sample.radius;
      if (!(radius > 0)) return;
      // Fast threads in the centre, slower water at the shallows and banks.
      const current = Math.sqrt(clamp(depth / radius, 0, 1));
      let travel = (5 + 12 * current) * clamp(radius / 6, .48, 1);
      const length = Math.min(depth * 1.45, 4 + seed * 5);
      const width = Math.min(depth * .61, length * .44);
      const dx = influence ? sample.flowDx : sample.dx, dy = influence ? sample.flowDy : sample.dy;
      const tidal = influence ? sample.flowTide : sample.tidal;
      const contraction = influence ? sample.flowContraction : (sample.contraction ?? 1);
      if (!clearCurrent(waterways, bridgeAt, x, y, dx, dy, travel / 2 + length, width)) {
        // A shorter glint stays visible on tight bends without crossing a
        // bank or bridge. Do not carry the old long wake through dry ground.
        travel *= .48;
        if (!clearCurrent(waterways, bridgeAt, x, y, dx, dy, travel / 2 + length, width)) return;
      }
      // Narrowing water accelerates. Broadening water slows at the outlet.
      const velocity = (1.3 + 5.6 * current) * contraction * (.92 + seed * .16) * (plume ? .42+.58*influence : 1);
      points.push({x, y, dx, dy, vx:dx*travel, vy:dy*travel, length, width,
        speed:velocity / travel, phase, alpha:(.26 + current * .15)*(plume ? influence : 1), seed, depth, tide:tidal});
      return;
    }
    const shore = depth < 16;
    const marsh = sample.marsh ?? 0;
    const swell = fresh ? .32 : mix(1, .46, tide)*(1-.56*marsh);
    let nx = .16, ny = -.98;
    if (shore) {
      // Positive distance points towards dry ground. Rotate the crest
      // tangent to the local bank and send the wash towards it.
      nx = waterways.waterDistance(x + 1, y) - waterways.waterDistance(x - 1, y);
      ny = waterways.waterDistance(x, y + 1) - waterways.waterDistance(x, y - 1);
      const magnitude = Math.hypot(nx, ny);
      if (!magnitude) return;
      nx /= magnitude;
      ny /= magnitude;
    }
    const dx = -ny;
    const dy = nx;
    const travel = Math.min(depth * .78, (3 + seed * 5) * swell);
    const vx = nx * travel;
    const vy = ny * travel;
    const length = Math.min(depth * .76, (.9 + seed * 3.4) * (.5 + .6 * swell));
    const speed = (.23 + seed * .18) * (.55 + swell * .6);
    const alpha = (shore ? .44 : .24) * (.3 + swell * .7);
    // Keep the whole stroke under the deck and within the channel at bends.
    const reachX = .5 * vx + length * dx, reachY = .5 * vy + length * dy;
    if (!clear(x - reachX, y - reachY) || !clear(x + reachX, y + reachY)) return;
    if (!clear(x + vx * .5 - dx * length, y + vy * .5 - dy * length)
      || !clear(x - vx * .5 + dx * length, y - vy * .5 + dy * length)) return;
    points.push({x, y, dx, dy, vx, vy, length, speed, phase, alpha, seed, depth,
      tide: 0, tidalShore: shore && !fresh ? tide : 0, swash: shore && !fresh && tide < .72 && marsh < .55 && (sample.rock ?? 0)<.55});
  }
  for (let row = Math.floor(top / spacing) - 1; row <= Math.ceil(bottom / spacing); row++) {
    for (let col = Math.floor(left / spacing) - 1; col <= Math.ceil(right / spacing); col++) {
      if (density < 1 && hash(col, row, 252) > density) continue;
      const x = (col + hash(col, row, 246)) * spacing;
      const y = (row + hash(col, row, 247)) * spacing;
      add(x, y, hash(col, row, 248), hash(col, row, 249));
    }
  }
  // A broad wind grid can miss a winding headwater completely.
  for (const {index, points: ribbon} of waterways.reachesIn([left, top, right, bottom])) {
    for (let i = 1; i < ribbon.length; i += 2) {
      const {x, y, width} = ribbon[i];
      if (width >= 4 || x < left - 10 || x > right + 10 || y < top - 10 || y > bottom + 10) continue;
      add(x, y, hash(index, i, 250), hash(index, i, 251), true);
    }
  }
  return points;
}

// Integrate a reversing tidal current so a change of direction doesn't snap
// a ripple back to its origin. Inland streams always move downstream.
export function waterPhase(seconds, {phase, tide, speed}, tidalElapsed = Math.sin(seconds * .18) / .18) {
  const elapsed = mix(seconds, tidalElapsed, tide);
  const cycles = elapsed * speed + phase;
  return cycles - Math.floor(cycles);
}

export function drawWaterMotion(context, points, seconds, weather) {
  const rain = weather && ["shower", "rain", "storm"].includes(weather.type) ? weather.strength : 0;
  const storm = weather?.type === "storm" ? rain : 0;
  context.strokeStyle = "#dafff4";
  context.lineWidth = .41 + storm * .16;
  const tidalSine = Math.sin(seconds * .18), tidalElapsed = tidalSine / .18;
  const tidalLevel = .18 + .18 * tidalSine;
  for (const p of points) {
    const progress = waterPhase(seconds, p, tidalElapsed);
    const crest = Math.sin(Math.PI * progress);
    const x = p.x + (progress - .5) * p.vx, y = p.y + (progress - .5) * p.vy;
    const breakUp=p.swash ? crest**.7 * (.55+.45*progress) : crest**2;
    // Tidal swash waxes and recedes inside the pre-cleared wet envelope.
    const tidalWash=1-(p.tidalShore??0)*tidalLevel;
    context.globalAlpha = Math.min(1, p.alpha * breakUp * tidalWash * (1 + storm * .54));
    if (p.width) {
      // Flow divides at the rock, spreads into a wake, then diffuses.
      const drift = p.splay ? p.splay * crest : 0;
      paintCurrent(context, x - p.dy * drift, y + p.dx * drift, p.dx, p.dy,
        p.length * (.69 + .31 * progress), p.width * (.55 + .45 * crest), p.seed, p.foam);
    } else {
      const length = p.length * (.45 + crest * .55);
      context.beginPath();
      context.moveTo(x - p.dx * length, y - p.dy * length);
      context.quadraticCurveTo(x + p.dy * .66, y - p.dx * .66, x + p.dx * length, y + p.dy * length);
      context.stroke();
    }
    if (!p.foam && rain > 0 && p.seed < rain * .66 && p.depth > 2.2) {
      const age = (seconds * (.81 + p.seed) + p.phase) % 1;
      const r = .18 + age * 1.72;
      context.globalAlpha = rain * (1 - age) * .45;
      context.beginPath();
      context.ellipse(p.x, p.y, r, r * .48, 0, 0, Math.PI * 2);
      context.stroke();
    }
  }
  context.globalAlpha = 1;
}
