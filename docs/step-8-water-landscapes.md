# Step 8 — Rivers, lakes and coastlines

This is a visual refinement of the existing PixiJS water and terrain pipeline.
It uses the existing drainage network, shoreline mask, elevation survey,
chunk caches and ambient rendering layer, without changing the simulation,
save schema or construction and navigational water geometry.

- Connected river reaches blend their visible currents at confluences.
  At wet endpoints, river jets taper into the receiving lake or estuary;
  unrelated reaches do not steer each other.
- Curved riverbanks have narrower, darker outside bends and wider, pale
  sediment deposits on inside bends. Underwater shoals and bank decorations
  follow the same deterministic profile across chunk boundaries.
- Coasts distinguish sandy beaches, rock and marsh. Irregular wet-sand
  margins, broken high-water ridges and clustered shoreline detail replace
  a more uniform border.
- Current glints, shallow-water swash and sheltered lake ripples use the
  existing water animation budget. Tidal motion reverses continuously
  without moving the underlying shoreline.
- Large surveyed drops (15 m or greater) can receive a stylised cascade
  with a broken lip, running sheets and plunge foam, within the existing
  rapids renderer. These are visual approximations of estimated reach
  drops rather than verified waterfall locations or hydraulic calculations.
  Bridge clearance and submerged footprints constrain the effects.

## Verification

```sh
node --test tests/*.test.js
node tests/water-landscape-benchmark.mjs
```

All 190 Node tests passed, including seven new water-landscape tests for
confluences, unrelated reaches, mouth dispersion, bank profiles, chunk
overlap, tides and bridge-safe cascades.

The real-map CPU benchmark loads the existing geographic rasters, generates
the world and surveys the rivers, then runs the ground paint and visual
current collection on six representative 512 × 256 world-unit scenes.
Canvas draw submission is stubbed; these are **not browser frame times**.
The identical signed-water-distance SHA-256 fingerprint before and after
was `d7307b96b77a38f77f96398af4f55900dd648901d0c8a08cd15d9ed9671c270d`.
The survey still identified 800 rapid sites and 103 estimated drops of at
least 15 m (the latter are candidates, not a count of rendered waterfalls).

A representative parent run compared with the final feature run yielded
the following timings (ms; four measured iterations after warm-up, upper
median). Measurements varied between runs, so treat them as indicative.

| Scene | Parent paint | Feature paint | Parent collect | Feature collect |
|---|---:|---:|---:|---:|
| Dorset coast | 34.30 | 48.09 | 2.04 | 4.10 |
| Southampton Water | 29.40 | 45.30 | 2.07 | 3.36 |
| Woodland valley | 25.75 | 34.11 | 0.61 | 0.97 |
| Loch Lomond | 26.17 | 30.45 | 2.12 | 2.67 |
| Thames mouth | 25.80 | 31.43 | 1.04 | 1.74 |
| Steep rapid | 36.63 | 40.25 | 1.87 | 3.53 |

The increased material and current work carries a CPU cost; no performance
improvement or frame-rate target is claimed. The new bank profile is a
reused byte-per-pixel scratch field, not a separately cached texture.

A full Chromium smoke test was attempted but the browser executable was
not installed in the test environment. Live PixiJS visual QA and browser
FPS benchmarking remain outstanding. Suggested acceptance checks: zoom
and pan across Dorset and Southampton coastlines, river junctions at
Woodland Valley, Loch Lomond and the Thames mouth; inspect animation,
shoreline continuity, tides, cascades, docks and bridges at each LOD.
