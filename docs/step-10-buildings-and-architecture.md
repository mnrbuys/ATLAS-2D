# Step 10 — Buildings and architecture

This is a visual refinement of the existing isometric medieval building
painters, rather than a replacement of the PixiJS layer or settlement model.
Building sizes, costs, rotation, entrances, worker assignments, production,
animation origins and seasonal overlays retain their existing semantics.

## Artwork

- Regional stone, plaster, timber and roof palettes are derived deterministically
  from British map location, elevation, habitat and moisture. The four art
  profiles (lowland, east, west and upland) are stylised visual variation,
  not a reconstruction of historical geology or regional building practices.
- More varied masonry, damp lower courses, restrained lichen, plank texture,
  patches of repaired roofing, layered thatch, timber braces and pegs, shutters
  and hinge detail. Bespoke churches, farms and workshops retain their silhouettes.
- Roofed construction sites now show six visual milestones: setting out and
  excavating, laying foundations, initial walls or frames, raised framing and
  infill, enclosed shell and rafters, and partial roof covering/scaffold.
  These are based on completion percentage, not new costs or tasks. Open
  extraction sites and waterfront works retain their existing construction logic.
- New completed player buildings gain optional completion-date metadata:
  fresh (first year), lived-in (years 1–5) and weathered (5+ years).
  Weathering is cosmetic, not damage, upkeep or a production penalty.
  Existing saves lacking the field and pre-existing settlements use a stable
  lived-in grade. Version-one saves remain valid.
- Texture keys include the bounded region/damp/age style and visual construction
  milestone. Artwork is deterministic and cached within the existing texture
  budget; weathering changes only at age boundaries of visible buildings.
  Mid/coarse LODs omit micro-details. No new per-frame Canvas layer or animation.

## Verification

```sh
node --test tests/*.test.js
# Optional native raster benchmark (requires @napi-rs/canvas on test machine):
node tests/architecture-benchmark.mjs /tmp/atlas-architecture-preview.png
```

206 unit/regression tests passed, including seven new tests for geographical
profiles, age boundaries, material scoping, original construction phases,
artwork dimensions and anchors, six distinct construction visuals (including
snow and diagonal placement) and legacy/new save round trips.

Native Canvas smoke check: 294 real raster paints across 14 representative
building types, all three LODs, completed artwork and six construction
milestones with alternating rotations, snow and diagonal placement. The visual
contact sheet was also inspected.

### Native raster benchmark

Sequential runs on the same test machine; each time is the median of three
warm batches of 56 newly painted surfaces (14 types, one finished surface and
three comparable stages, with a mix of regions, snow, rotations). Each surface
is rasterised and sampled, without Pixi uploads or simulation. Equivalent
RGBA canvas allocation volume is reported, not peak resident texture memory.

| LOD | Parent warm (ms) | Step 10 warm (ms) | Change | RGBA per batch |
|---|---:|---:|---:|---:|
| 0 (fine) | 167.9 | 181.4 | +8.0% | 10.82 MiB |
| 1 | 102.3 | 80.2 | −21.6% | 2.67 MiB |
| 2 (coarse) | 28.4 | 22.8 | −19.7% | 0.68 MiB |

The high-detail uncached paint cost increases modestly; medium/coarse batches
were faster in this sample and allocated the same canvas bytes. Timing is
machine-dependent and not a claim about browser FPS. The six milestones create
additional cache variants, but existing coordinated budget/eviction still
applies. Full browser/Pixi gameplay FPS and long-duration memory regression
were not measured here: the installed Chromium wrapper had no browser binary.
