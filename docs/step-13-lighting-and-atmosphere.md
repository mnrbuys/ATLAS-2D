# Step 13 — Lighting and atmosphere

The map stays in daylight. Shadow direction is fixed and there is no day/night cycle. Existing weather fronts, inventory, production, pathfinding, calendar rules and saves are unchanged.

- Detailed buildings use layered amber firelight, moving embers and a small pool of reflected light at visible forge, kiln and oven openings. Firelight follows the existing building depth group and animation budget. It does not indicate production status.
- Building shadows follow the base of the structure and soften away from its walls. Low clouds carry a displaced shadow in the same direction.
- Mist gathers on moist low ground and near rivers, lakes and the coast. The terrain mask fades out towards the overview. A single padded quarter-resolution image and three small reusable mist textures allow drift and short pans without resampling the terrain.
- Seasonal wind and mist blend across month boundaries. Rain, showers, storms and snow use distinct sky colours and three depth layers of precipitation. The existing canvas batches particles into at most three paths per paint. No lightning flashes are added.
- The soft sky canvas uses at most one backing pixel per CSS pixel and targets 20 Hz at rest. Camera movement updates it immediately. Paused and reduced-motion views retain still effects and accept weather and camera changes.

## Verification

Run `node --test tests/*.test.js`. All 226 tests passed on Node 24.24.0. The architecture benchmark also smoke-tested 294 native Canvas building variants.

Run `node tests/atmosphere-benchmark.mjs` with `@napi-rs/canvas` available. An optional PNG path writes the three overlays on a plain background. This fixture uses a 960 × 540 viewport, DPR 1, zoom 2 and uniformly damp low terrain close to a stream. It forces 50 ms frame intervals, warms up with 35 paints per scene, and reports the median of five batches of 12 paints. To compare with parent 74aa7d1, copy the benchmark and the new atmosphere helper into the parent checkout. Its renderers ignore the additional arguments.

| Native overlay paint | Step 12 | Step 13 |
| --- | ---: | ---: |
| Clear summer | 4.07 ms | 2.77 ms |
| Summer storm | 12.02 ms | 5.18 ms |
| Winter snow | 6.51 ms | 9.20 ms |

Dense snow includes the strongest fog and costs more per paint in this run. Timings vary with load and exclude Pixi, browser compositing and the simulation. Browser FPS was not measured. For in-game checks, use the same camera and save, compare the cloud and weather phases in the performance report, and inspect oven orientation, camera movement, pause and reduced motion.
