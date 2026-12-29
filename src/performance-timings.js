// Opt-in CPU phase timings. Call beginFrame(), measure(name, callback), endFrame().
// The game loop must explicitly call these functions; importing alone does not profile it.
const active = new URLSearchParams(location.search).get('perf') === '1';
const phases = new Map();
let frameStart = 0;
const MAX = 300;
function record(name, ms) {
  if (!Number.isFinite(ms) || ms < 0) return;
  let list = phases.get(name);
  if (!list) { list = []; phases.set(name, list); }
  list.push(ms);
  if (list.length > MAX) list.shift();
}
export function beginFrame() { if (active && !document.hidden) frameStart = performance.now(); }
export function measure(name, callback) {
  if (!active) return callback();
  const start = performance.now();
  try { return callback(); }
  finally { record(name, performance.now() - start); }
}
export function endFrame() {
  if (active && frameStart) { record('Total frame CPU', performance.now() - frameStart); frameStart = 0; }
}
export function getTimings() {
  return [...phases].map(([name, list]) => {
    const sorted = [...list].sort((a,b) => a-b);
    const mean = sorted.reduce((a,b) => a+b,0) / sorted.length;
    return {name, averageMs:mean, p95Ms:sorted[Math.max(0,Math.ceil(sorted.length*.95)-1)], samples:sorted.length};
  });
}
export function resetTimings() { phases.clear(); frameStart = 0; }
if (active) {
  window.addEventListener('visibilitychange', () => resetTimings());
  // Read-only diagnostic API, available for the performance HUD and console.
  globalThis.atlasPerformanceTimings = {getTimings, resetTimings};
}
