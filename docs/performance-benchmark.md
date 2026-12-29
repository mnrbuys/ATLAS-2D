# Atlas 2D performance baseline

Serve the repository root with `python3 -m http.server 8765 --bind 127.0.0.1` and open [the diagnostics view](../index.html?perf=1). Ordinary play leaves the monitor and timers off. **Close** removes the panel. Reload without the flag to stop all instrumentation.

Use **Reset** after changing scenes. **Record 30 s** starts a clean sample and downloads JSON at the end. Keep the tab visible. Switching tabs or resetting cancels the recording. **Export JSON** and **Copy** collect the current window immediately. Reports include camera coordinates and counts, without save data or names.

## Repeatable comparisons

Use the same device, browser version, viewport, device scale, weather and game speed. Repeat three times. Compare median results and check the worst frames.

- With the server running and Playwright and its Chromium browser installed, run `ATLAS_RUNS=3 node tests/browser-benchmark.cjs`. The default is one pass. Each pass uses fresh browser contexts at 1440 × 900 and DPR 1. The harness waits for initial streaming, allows 15 seconds to settle, then records 30 seconds. It checks the overview, stationary Winchester at 2×, and automatic rightward pans at 4× over Winchester and Dorset. It verifies movement and writes JSON and screenshots to `benchmark-results/`. These are pre-founding camera tests. They do not exercise a growing settlement.
- For simulation comparisons, load the same small and large saves separately. Let each settle for 15 seconds and record 30 seconds stationary at 2×, then another 30 seconds panning at 4×. Reload before each trial. Preserve the original saves. Check population, running state and speed in each export.
- Run `node tests/terrain-benchmark.mjs` in three separate processes for the cold CPU baseline. It separates local raster decoding from the terrain constructor. Peak RSS covers the whole Node process. It excludes Pixi, the browser and GPU allocations.
- Run `node --test tests/performance-stats.test.js` for deterministic checks. The browser workflow also supports manual dispatch.

## Reading the panel

The graph shows the most recent 150 game animation-frame intervals, with guides at 16.7 and 33.3 ms. Red marks intervals of at least 50 ms. FPS describes callback cadence, not GPU throughput. Each series retains up to 7,200 observations. Long tasks are browser-wide events since reset when supported.

CPU timings are elapsed main-thread time per invocation. The map measurement includes the nested terrain and building measurements. Do not sum these with their parent. The villagers simulation measurement includes production and construction. Zoom, running state, weather, memory and scene counts are point-in-time values.

Active and cached counts include seasonal layers. Estimated terrain memory counts a single RGBA copy of each chunk texture. It excludes atlas, sprite, GPU staging and mipmap costs. JS heap is browser-dependent. Buildings are renderer entries within the camera bounds and people are visible sprite anchors, including historic walkers. Overlap may obscure them.

For scripted inspection use `atlasBenchmark.reset()` and `atlasBenchmark.read()` while the panel is open. The existing `atlasPerformanceTimings.getTimings()` and `resetTimings()` APIs remain available.

## Initial cold-build measurements

Three fresh Linux Node 24.24.0 processes using the terrain code at commit `60af05d` and the local Atlas elevation and habitat rasters, 6,400,000 samples each.

| Run | Read and decode | Terrain construction | Peak process RSS |
| --- | ---: | ---: | ---: |
| 1 | 310 ms | 22.14 s | 784.8 MiB |
| 2 | 189 ms | 22.02 s | 789.4 MiB |
| 3 | 190 ms | 20.44 s | 782.7 MiB |

Terrain construction dominated the two measured stages. Profile drainage, relief and biome generation individually before choosing which work to move off the main thread. These figures are specific to this environment and provide no browser FPS measurement.
