# Step 12 — Roads and transport

## Scope
- Distinct earth farm tracks, gravel lanes and stone paving, with natural colour variation, uneven edges, wheel ruts, damp hollows, pooled water, scattered gravel and seasonal verges.
- Ruts share route-distance noise with puddles and stop at broad common-bed junctions; their centre, width and exposure vary without moving the road itself.
- Sparse wooden waymarkers use deterministic placement and are rejected near water, buildings, fields and other roads. They are decorative, not obstacles.
- Timber bridge and ramp wear, iron fasteners on posts, stone bridge deck wear, winter frost and masonry cutwaters on internal piers. Decks and approaches retain their existing shape, elevation, connectivity and footprint.
- At detailed zoom, qualifying bulk deliveries (at least four goods, sufficiently long existing routes) show a small handcart. Four cargo styles, eight directional sprites and four wheel frames follow actual delivery routes, respect bridge display elevation and reduced motion, and share the global texture budget. Cart assets are released when unloading, hidden, culled or zoomed out. Small deliveries keep the existing carrying animation.
- No changes to road travel speed, building or field geometry, pathfinding, resource yields, stock movement, cart capacity or saved schema. There are no newly simulated vehicles, horses or traffic queues. Existing saves gain the rendering automatically.

Road details are baked into existing chunk textures rather than animated independently. At coarse and medium road LOD, the renderer retains the lighter pre-existing drawing approach; close-road details use batched paths. Seasonal road-pattern canvases are bounded to six material/winter combinations (about 0.74 MiB of RGBA backing stores); the placement-cell probe cache is also bounded.

## Verification
`node --test tests/*.test.js`: 218 passing tests, including six new road/transport regression tests. Tests cover route-distance consistency, width bounds, junction suppression, verge clearance, identical road and bridge geometry/occupancy/speeds, real delivery eligibility, deterministic cart art, bridge elevation and texture-reference release. Native canvas gallery smoke-rendered road/bridge artwork and cart directions and loads.

### Native canvas benchmark
Optional: `node tests/transport-benchmark.mjs /tmp/transport.png` (requires @napi-rs/canvas in the benchmark environment, not in production). Identical 320 x 270 world-unit viewport: 13 roads, nine bridges, three materials, alternating summer/winter, warmed caches; median of five batches of three complete paints. Parent: a7a81849d42c37691ec79c2ac8345b4834f03e2d.

| Road detail tier | Parent median | Step 12 median |
| --- | ---: | ---: |
| Coarse (0) | 14.18 ms | 14.71 ms |
| Medium (1) | 31.28 ms | 29.86 ms |
| Close (2) | 152.09 ms | 159.44 ms |

The deliberately dense, bridge-heavy native paint workload is a stress test, not a frame-rate measurement. Close-detail paint has a roughly 5% overhead in this sample after simplifying the new draw passes; timings vary with CPU load. Generating all 256 cart variants at both detailed LODs took 44.9 ms and 0.547 MiB of RGBA pixels total in this test (including variants not simultaneously retained); runtime texture reuse, the 192-key cache target and global budget limit idle retention. Actual browser FPS and device-specific frame pacing were not verified because a runnable browser executable was unavailable.
