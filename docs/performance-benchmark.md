# Atlas 2D performance baseline

## Setup

1. Run Atlas from a local HTTP server or GitHub Pages in a Chromium browser. Open DevTools, disable CPU/network throttling, and keep the same browser, viewport and device pixel ratio for every run.
2. Open the browser console and run `import('./src/performance-monitor.js')` (adjust the path if the page is hosted in a subdirectory). The panel is opt-in and does not change saves.
3. Let the scene settle for 15 seconds. Record a snapshot after 30 seconds. Repeat three times per scenario, refreshing the page between runs.
4. Keep the browser tab visible and do not move other windows over it. Record hardware, browser version, screen resolution, zoom, simulation speed, settlement size and weather.

## Scenarios

| Scenario | View | Action |
| --- | --- | --- |
| A | Empty map, far zoom | Camera stationary for 30 s |
| B | Small settlement, medium zoom | Camera stationary for 30 s |
| C | Small settlement, close zoom | Pan steadily for 30 s |
| D | Large settlement, medium zoom | Camera stationary for 30 s |
| E | Large settlement, close zoom | Pan steadily for 30 s |

Use the same saved settlements for before/after comparisons. A large settlement must be a real save, not synthetic data. Record FPS, average/p95/p99 RAF interval, long tasks, visible chunks and heap if available. Lower p95/p99 intervals are better. The browser RAF interval does **not** measure Atlas rendering CPU time.

## Next instrumentation step

Integrate an opt-in `?perf=1` flag into `src/main.js` and time the actual game loop with `performance.now()` around `calendar.advance`/`population.advance`, `renderer.updateFields`, `renderer.draw`, and the overlays (`weatherEffects`, `renderer.animate`, `clouds`, `contours`, `navigation`, field/road tools). Track total frame CPU time separately from RAF cadence. The current monitor cannot attribute time to these systems until that integration is done.

## Acceptance criteria

- Monitor off by default; gameplay and save data unchanged.
- No duplicate panels or running observers after Close.
- No errors in Chrome/Firefox/Safari when `performance.memory` or long-task observers are unavailable.
- Baseline measurements recorded on real saved settlements before making performance optimizations.
