# Step 11 — Characters, livestock and field labour

## Characters and livestock

- Revised hand-drawn side/three-quarter figures retain the original ground
  anchor, adult world height (4.16 units), sprite depth and child height
  multiplier. The villager inspector uses the same artwork.
- Finite clothing profiles distinguish farmers (straw hats and work aprons),
  herders, artisans, food workers, fishers, traders, clerks and children.
  Colours, hair, skin tones, seams, cuffs, belts and leather goods vary
  deterministically. These are stylised medieval-inspired clothes.
- Eight walking poses articulate knees and elbows with opposing gait and a
  planted foot. Ploughing, sowing, sickle harvesting, hammering, garden work
  and carrying use hand-attached tools and poses. Named supply tasks now
  resolve to the appropriate walking or carrying art instead of generating
  arbitrary action texture keys. Reduced motion freezes the pose.
- Villager textures are painted directly at the target resolution (3, 8,
  16 or 32 pixels high, previously 3, 6, 9 or 12). At close zoom the 32px
  texture retains considerably more detail without changing world size.
  There is no extra per-frame painting; variants are cached with a 768-item
  idle eviction target and the coordinated texture budget.
- Cattle and sheep have more varied coats, face/ear/horn detail and a
  four-beat leg cycle, plus head-down grazing, alert and resting poses.
  The original age scale, pasture clearance, feeder path and husbandry
  simulation remain. Coarse views retain one pose and existing herd limits.
  Horse husbandry is not reintroduced.
- Livestock share a finite set of texture variants keyed by species,
  growth, coat, markings, pose, detail tier and frost. The field renderer
  tracks assets in the same global texture budget as buildings, terrain
  and characters. It releases references on zoom changes, demolition
  and culling (512-item idle eviction target).

## Requested field improvements

The crop/soil artwork extends closer to the *existing* hedge, not beyond
the designated plot. The maximum crop-stamp inset is reduced from 0.16 to
0.065 world tiles (59%); the maximum feathered soil fringe from 0.17 to
0.075 (56%). Row ends, grassy verges and turning strips are narrower.
Original geometries, hedge and gate locations, pathing, worked cells,
fertility, yields and placement constraints are unchanged.

Unskilled farmers now work at half the former nominal rate, in placement
cells per simulation day:

| Pass | Previous | Step 11 |
|---|---:|---:|
| Ploughing | 4 | 2 |
| Sowing | 6 | 3 |
| Harvesting | 4 | 2 |

The existing 1.25× and 1.5× skill bonuses remain. Walking, deliveries,
crop calendar, sowing/harvest windows, farm staffing capacities and
yield calculations are unchanged. Roughly twice the hands-on labour is
needed to cultivate the same land; actual seasonal throughput also
depends on skill, distance to fields/storage and available days.
More workers, farms or smaller fields may be required to finish in time.
The field inspector shows the base cells/day per farmer during each pass.

There is no save schema change. Existing saves retain field geometry,
crop and livestock state and use the new rates when field work resumes.

## Verification

```sh
node --test tests/*.test.js
# Optional native raster benchmark, requires @napi-rs/canvas:
node tests/character-benchmark.mjs /tmp/atlas-characters-preview.png
```

212 tests passed (six new tests, with two seasonal farming fixtures
updated for the longer duration). Tests cover bounded occupational and
haulage style keys, pose differences, preserved anchors and deterministic
art, livestock clearance, texture sharing and reference releases during
zoom/culling/demolition, unchanged field geometry and hedge gates, and
one/two-worker field throughput for every pass.

1,672 native raster smoke checks passed. Visual contact sheets against
the parent were inspected, including field textures composited with
the hedges. On the shaped ripe-field fixture, the nearest sampled moving
crop ground anchor moved from 0.160 to 0.072 map tiles from the boundary;
10 of 77 anchors (versus 0 of 60 previously) were within 0.12 tiles. The
spacing and map representation remain deterministic.

### Native Canvas benchmark

The runs are sequential on the same test machine; timings are the median
of three batches after warmup. Villager batches rasterise distinct sprite
requests (12 at coarse LOD; 104 at the two fine LODs). Herd batches comprise
the same four 40-animal pastures; the native fixture shares art keys
within/across herds just as the renderer does. Crop batches are five crop
stages of the same 2 × 1.5 shaped tile field. These are native CPU raster
measurements, not Pixi upload or browser frame timings.

| Batch | Parent (ms) | Step 11 (ms) | Parent RGBA MiB | Step 11 RGBA MiB |
|---|---:|---:|---:|---:|
| Villagers LOD 0 | 3.7 | 0.4 | <0.001 | <0.001 |
| Villagers LOD 1 | 3.5 | 0.5 | 0.001 | 0.002 |
| Villagers LOD 2 | 83.4 | 18.2 | 0.061 | 0.193 |
| Villagers LOD 3 (fine) | 83.9 | 22.0 | 0.108 | 0.771 |
| Herd LOD 0 (fine) | 114.2 | 66.9 | 2.703 | 2.359 |
| Herd LOD 1 | 61.9 | 35.4 | 0.676 | 0.590 |
| Herd LOD 2 | 6.6 | 2.8 | 0.022 | 0.015 |
| Crop LOD 0 (fine) | 72.7 | 46.0 | 2.159 | 2.159 |
| Crop LOD 1 | 11.1 | 7.5 | 0.176 | 0.176 |
| Crop LOD 2 | 10.6 | 7.1 | 0.064 | 0.064 |

The larger villager textures increase per-variant RGBA allocation but skip
the old temporary portrait canvas and resampling; shared cache eviction
limits idle retention. Herd fine/mid batches painted 448 shared variants
instead of 480 private frames despite adding poses; coarse 45 vs 64.
Allocation is total distinct batch output, not peak resident GPU memory.
Crop timings varied across repetitions; the denser cultivated edge may
increase artwork cost on some devices. Real FPS, GPU uploads and prolonged
memory behaviour still need testing in a complete browser, which could not
be launched here (the installed Chromium wrapper had no executable).
