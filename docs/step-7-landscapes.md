# Step 7 — Terrain and landscapes

This is a rendering-only change for the PixiJS game, retaining its existing
world seed, terrain samples, field geometry, simulation, water system and
chunk/texture limits.

- Ground colour and material characteristics are sampled together using warped
  bilinear interpolation. Grass-cover stamps mix across biome boundaries rather
  than changing brush type abruptly along a tile edge.
- Directional local elevation shading complements the precomputed hillshade,
  fading near the coast without editing the elevation raster.
- Fine near-view terrain detail uses existing noise and world-space grain,
  with reduced strength in snow and worn ground. No new chunk textures or
  higher resolution allocations are required.
- Field colours vary by plot, with seeded row widths, contrast and crop sizes.
  Existing field outlines, margins, stage transitions and crop model are retained.

## Verification

```sh
node --test tests/ground-variation.test.js tests/landscape-material.test.js
node tests/landscape-benchmark.mjs
```

The focused tests cover continuous biome weights, deterministic grass and field
variation, bounded relief and snow detail, and matching overlapping chunk
texels in spring and winter. The benchmark measures material painting on a
synthetic mixed grass/woodland landscape with a stubbed Canvas and shoreline.
It is **not** an FPS or browser/GPU benchmark.

A representative local comparison before the final in-place RGB-write
refinement measured median chunk material painting times of 3.48 / 10.44 /
17.44 ms (coarse / medium / close) on the parent, versus 3.92 / 9.53 /
20.37 ms on the feature. Runs vary; the extra close-view material processing
has a measurable cost. Full browser performance and visual review are required
before merging, particularly at high zoom and during seasonal transitions.

Suggested visual acceptance checks: open grassland next to woods, chalk downs,
upland slopes and bogs; pan across chunk boundaries in spring and winter;
compare fields in plowed, growing and ripe stages at all LODs. Confirm water,
field work strips, road clearance and existing saves continue to behave normally.
