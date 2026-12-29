# Step 9 — Forests and vegetation

This rendering-only refinement retains the existing terrain, world seed,
biome classifier, game economy, save schema and PixiJS chunk/season layers.
It does not model forestry growth or change resource production.

- Woodland cover is sampled continuously across world-tile biome centres
  and warped by existing world-space noise. The same weighted habitat
  sample mixes woodland species through adjoining stands. Clumps, gaps and
  age cohorts break the former regular cover; exposed moor, bog, high
  mountains and open fen have stricter tree limits.
- Lowland woods include ash and holly alongside oak, beech, birch, willow,
  alder, rowan and Scots pine. Ash crowns are open, pine has broken
  horizontal shelves and holly has a smaller dark evergreen crown.
- Species-specific gold, copper and red autumn foliage, spring leaf flush,
  seasonal flowers/berries, winter bare branches (with narrow branch shadows) and frosted evergreens all
  share stable stem positions, size and artwork seeds.
- Static, small fern/bracken, bilberry, spring bluebell and deadwood patches
  occupy woodland gaps and ecotones. They use existing scatter candidates
  (no new per-frame animation or texture layer); medium detail paints a
  simplified silhouette, and the coarsest tier omits the tiny floor plants.
- Roads, cleared fields, buildings, signed water clearance and coastal
  buffers continue to constrain placement. Overlapping chunk paint uses
  the same deterministic candidate positions at every tier and season.
- Foliage artwork uses nine light grades, fewer redundant leaf marks,
  normalized seasonal cache keys, a 48 MiB RGBA canvas-cache limit and a
  bounded 128-entry leaf-patch cache. Depth-sorted foliage textures now
  use the same shared texture budget as chunks and other Pixi assets;
  unused seasonal sprite references are released.

## Verification

```sh
node --test tests/*.test.js
node tests/woodland-benchmark.mjs
```

199 tests passed (nine new). Fixtures cover continuous woodland transitions,
glades, habitat species, stable placement across LODs, seasons and overlapping
chunks, clearance, seasonal palettes, bounded caches and shared texture
ownership/releases.

The geographic CPU benchmark loads the real terrain and water data, selects
representative nearby woodland and open habitats, and processes the same
512 × 256 world-unit scene on the parent and feature. It asserts that the
candidate placement is identical across LOD and seasonal layers on each
revision. Locations and populations intentionally change from the parent.
Timing measures CPU placement and Canvas call submission with no-op Canvas,
not actual GPU rendering or FPS. The first sample includes cache generation;
warm figures are the median of three subsequent samples.

| Scene | Parent close cold ms | Feature close cold ms | Parent close warm ms | Feature close warm ms | Trees before → after |
|---|---:|---:|---:|---:|---:|
| Lowland woodland | 92.36 | 51.46 | 2.81 | 3.28 | 211 → 205 |
| Woodland edge | 51.62 | 16.43 | 2.20 | 2.36 | 210 → 189 |
| Pinewood | 116.29 | 26.92 | 4.50 | 5.21 | 933 → 924 |
| Wet woodland | 33.24 | 15.66 | 0.74 | 0.66 | 69 → 69 |
| Fen | 19.34 | 6.62 | 2.41 | 2.37 | 9 → 0 |
| Moor | 50.12 | 12.43 | 2.37 | 2.27 | 51 → 11 |

These are representative base-season timings, not guaranteed frame times.
Cold artwork submission improved in this run; detailed warm pinewood and
lowland painting carries additional CPU work. Seasonal cache generation
still costs time, particularly at high density. All six habitat scenes
completed, and the feature foliage-canvas cache stayed below its 48 MiB
estimated RGBA limit during the benchmark.

For actual static Canvas 2D previews (requires the optional
`@napi-rs/canvas` Node package available on the local machine):

```sh
ATLAS_NATIVE_CANVAS=1 ATLAS_WOODLAND_PREVIEW_DIR=/tmp/atlas-woodland \
  node tests/woodland-benchmark.mjs
# Limit the optional preview run to particular scenes:
ATLAS_NATIVE_CANVAS=1 ATLAS_WOODLAND_SCENES=lowland-wood,pinewood \
  ATLAS_WOODLAND_PREVIEW_DIR=/tmp/atlas-woodland node tests/woodland-benchmark.mjs
```

Native Canvas renders were inspected in representative forest/edge,
pinewood and seasonal views. This is not an end-to-end browser test.
Chromium's launcher was present, but its executable was unavailable in
the development environment. Live PixiJS visual QA, frame-rate benchmarks,
long-running GPU memory checks, and inspection of settlement depth
occlusion in-browser remain outstanding.
