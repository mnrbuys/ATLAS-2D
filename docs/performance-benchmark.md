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

## Step 2 terrain and streaming

The CPU profile put distance transforms first. These now initialise cells in the forward scan, and signed lake distances reuse the wet-distance buffer. Drainage precomputes neighbour offsets. Hillshade retains a rolling window of horizontal sums instead of two full scratch rasters per scale.

Three fresh processes using the same Linux Node 24.24.0 setup and local rasters produced the following measurements.

| Run | Read and decode | Terrain construction | Peak process RSS |
| --- | ---: | ---: | ---: |
| 1 | 653 ms | 12.95 s | 413.3 MiB |
| 2 | 176 ms | 13.36 s | 415.0 MiB |
| 3 | 408 ms | 14.70 s | 413.2 MiB |

Median construction time decreased 39% and median peak RSS decreased 47% from Step 1. Startup still runs synchronously. All 15 public typed arrays matched Step 1 byte for byte by SHA-256 in all three runs. To repeat, run the same benchmark script on each revision with `node tests/terrain-benchmark.mjs --fingerprint` and compare all lines after the timing JSON. Use identical assets and runtime.

The base and seasonal layers share a 5 ms soft budget per draw. Base terrain gets first priority. One synchronous paint can exceed the budget. Cache hits and fallback display continue after it expires. Use `node --test tests/chunk-streaming.test.js` for simulated clock checks. For a browser comparison, repeat the pan scenarios above and inspect slow frames, time to fill the viewport and seasonal catch-up after stopping. The CPU results do not measure these effects.

## Step 3 texture memory

The diagnostics panel and JSON report estimate one RGBA copy for tracked terrain chunks, atlas and realm overlays, buildings and walkers. Terrain MiB is a subset of this total. These estimates exclude other graphics, GPU overhead, duplicate CPU copies and JS objects.

The renderer targets 192 MiB by default. Devices reporting at most 4 GiB of RAM, or at most four logical processors when memory is unknown, use 96 MiB, 75% linear chunk resolution and a 1.5 device pixel ratio cap. Missing both hints preserves normal quality. These are initial tuning values. The renderer evicts least recently released textures first and allows the active scene to exceed the target. Up to four detached chunk sprites and zero-sized canvases are retained for reuse.

Repeat the same pan and zoom path and return to the same scene after each pass. Compare textureMiB, textureCount and idleTextures after streaming settles. Persistent growth across repeated passes warrants investigation. peakTextureMiB and textureEvictions accumulate over the renderer lifetime, including before a sample reset. Check building previews and snow transitions as well as seasonal fades.

Run `node --test tests/texture-budget.test.js` for deterministic checks. With a synthetic 4 MiB target and 1 MiB textures, 1,000 steps across two layers produced 1,996 evictions, six sprite and six canvas creations, and zero tracked bytes after invalidation. These are mock allocation counts. Actual browser memory, image quality and frame times require device testing.

## Step 4 game loop and rendering

Camera controls and chunk streaming still run on display frames. The foreground simulation accumulates elapsed time until at least 1/30 second is available and advances once with that whole interval. Slow frames retain their elapsed time. Pausing or changing speed settles any remainder at its original speed. Hidden time is excluded. Routine inspector refreshes run at up to 10 Hz, with immediate refresh for input and scene changes.

The renderer combines map, walker and building changes into one Pixi submission. The scene report includes cumulative renders and simulation tick. Compare end minus start renders with the display interval count. The Pixi render timing is nested in the animation phase. The FPS figure measures browser frame callbacks, including idle frames.

Run `node --test tests/frame-schedule.test.js`. A simulated minute at 120 Hz with no input schedules 1,800 simulation advances and 600 routine inspector checks over 7,200 callbacks. At normal speed this advances 20 calendar days. These are scheduled counts, not measured FPS or CPU savings.

The browser benchmark now includes a fifth scene at Winchester with speed zero. After settling, the calendar should stay fixed and the renderer should allow at most one incidental redraw during the sample. For gameplay validation, use the same founded save at 1× and 10×, pause while inspecting villagers, edit a field and resume. Check worker movement, calendar progression, camera responsiveness, monthly autosaves and weather. Repeat at both 60 Hz and high refresh rates where available.

## Step 5 settlement simulation

Run `node --test tests/settlement.test.js` for route ordering, invalidation, NPC scheduling, household membership, staffing, supply contention and accelerated time. The 90-day regression compares nine snapshots against d196b6b with 60 initial residents and 64 buildings. It uses direct inventory transfers. The separate delivery test uses a short mock path.

Run `node tests/settlement-benchmark.mjs` with the same script on each revision. One warmup and five timed passes with 1,000 residents and 1,000 taverns gave these medians on Linux Node 24.24.0.

| Operation | Step 4 | Step 5 |
| --- | ---: | ---: |
| Fill 1,000 jobs | 17.56 ms | 0.24 ms |
| 50,000 building point queries | 70.26 ms | 2.11 ms |
| 50,000 workplace membership queries | 162.72 ms | 2.30 ms |
| 10 supply passes with no ale available | 126.08 ms | 7.51 ms |

This deliberately stresses repeated lookups. Actual settlement CPU time depends on routes, production mix and stock availability. The benchmark excludes browser rendering.

Initial decorative town routes share up to six search slices per update, each yielding after 128 frontier removals. Only decorative walkers outside the padded view defer movement, catching up every fourth simulation update or when the camera or path network changes. Real work and deliveries stay synchronous. Building routes share up to 1,024 cached pairs, with reverse arrays allocated on first use. Test a large founded save at 1× and 10× while panning into a historic town. Compare villager timings and slow frames, check that routes finish while stationary, and demolish a road during an active delivery.
