# Chaos Engine capacity benchmark

Run from the repository root with Node.js, Chrome, and the repository dependencies installed. Set `CHAOS_CHROME` if Chrome is in a custom location. To reproduce these results, use a clean checkout at head revision `3722f65` with the local `origin/main` ref at `3c143aa`. Run the two builds sequentially on the same machine with other benchmark and verification runs idle.

```sh
node scripts/bench-capacity.mjs --build main --runs 3 --summary bench/results/before-main.summary.json
node scripts/bench-capacity.mjs --build head --runs 3 --summary bench/results/after-head.summary.json
node scripts/bench-table.mjs
```

The harness serves the local `origin/main` snapshot or the current checkout on loopback. The summary records the actual revision and marks a modified checkout with `-dirty`. Each run uses a fresh Chrome context, a seeded workload, and the same 1280 × 800 viewport. Timestamped frame samples and failure details go to the ignored `bench/raw/` directory.

Each scene spawns equal numbers of ordinary balls and blocks. The blocks start as full physical bodies and fracture naturally during play. Dense grids use the sandbox's resize primitive, and the summary records `bodyScale` per scenario. The harness triggers EXPLODE every 240 ms when frames are available. Fracture differs by solver, so the live-body column reports the median measured population for each build. The sandbox's explosion emitter replenishes the requested particle target. Even a zero target can have effects from spawning, impacts, and explosions.

Both pacing modes warm up for at least 250 ms and four frames, then measure for at least 800 ms and eight frames. Runs with zero physics steps, timeouts, browser errors, or incomplete initial spawns are invalid. The summary reports medians across valid runs, taking each run's frame median and p95 separately. A scenario is valid only if all three runs are valid. CPU frame time includes benchmark particle replenishment. Render time measures CPU drawing and submission. World draws count only WebGL world batches. Canvas has no comparable count.

## Vsync results

Each cell shows **main → head**. A dash indicates an invalid scenario or an uninstrumented metric. See the [main summary](results/before-main.summary.json) and [head summary](results/after-head.summary.json) for workload details, validity, peak live particles, and uncapped results.

<!-- bench-table:start -->
| Spawned bodies | Particle target | Vsync FPS | CPU frame med / p95 (ms) | Physics step (ms) | Render (ms) | World draws | Live bodies | Steps/s |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 80 | 0 | 39.11 → 59.86 | 5.3 / 24.93 → 2.55 / 3.77 | 1 → 1 | 3.8 → 0.4 | — → 5 | 125 → 120.5 | 39.11 → 59.86 |
| 80 | 10,000 | 36.25 → 59.83 | 7.45 / 29.75 → 3.2 / 4 | 0.85 → 1.05 | 6.05 → 0.4 | — → 5 | 122 → 172 | 36.25 → 59.83 |
| 80 | 50,000 | 14.59 → 59.76 | 31.8 / 85.83 → 4 / 5.43 | 0.95 → 1.2 | 30.75 → 0.4 | — → 5 | 91.5 → 160.5 | 14.59 → 59.76 |
| 500 | 0 | 5.85 → 59.89 | 38.45 / 106.86 → 2.4 / 4.12 | 7.15 → 1.2 | 28.45 → 0.7 | — → 5 | 721.5 → 750.5 | 5.85 → 59.89 |
| 500 | 10,000 | 5.5 → 59.93 | 54.85 / 158.43 → 2.3 / 3.76 | 9.15 → 1 | 44.5 → 0.7 | — → 5 | 790.5 → 543 | 5.5 → 59.93 |
| 500 | 50,000 | 5.34 → 59.9 | 51.8 / 166.63 → 4.25 / 6.09 | 6.3 → 1.2 | 44.55 → 0.7 | — → 5 | 556 → 649 | 5.34 → 59.9 |
| 1,000 | 0 | 0.9 → 59.72 | 1,113.45 / 1,872.3 → 3.95 / 6.86 | 30.1 → 2.5 | 1,063.4 → 0.6 | — → 5 | 2,433 → 1,437 | 0.9 → 59.72 |
| 1,000 | 10,000 | 0.92 → 59.72 | 1,054.5 / 1,851.88 → 4.6 / 6.6 | 27.85 → 2.9 | 1,007.7 → 0.6 | — → 5 | 2,375.5 → 1,622.5 | 0.92 → 59.72 |
| 1,000 | 50,000 | 0.64 → 59.79 | 1,160.75 / 2,744.6 → 5.55 / 8.25 | 37.95 → 2.4 | 1,099.4 → 0.7 | — → 5 | 2,530.5 → 1,417.5 | 0.64 → 59.79 |
| 2,000 | 0 | — → 57.22 | — → 9.25 / 20.25 | — → 6.85 | — → 1 | — → 5 | — → 3,034 | — → 57.22 |
| 2,000 | 10,000 | — → 58.24 | — → 10 / 18.19 | — → 8.2 | — → 0.8 | — → 5 | — → 3,393 | — → 58.24 |
| 2,000 | 50,000 | — → 58.37 | — → 11.9 / 17.76 | — → 8.4 | — → 0.8 | — → 5 | — → 3,846.5 | — → 58.37 |
| 4,000 | 0 | — → 39.67 | — → 24.25 / 34.78 | — → 20.2 | — → 1.3 | — → 5 | — → 6,878 | — → 39.67 |
| 4,000 | 10,000 | — → 38.68 | — → 24.9 / 34.13 | — → 20.8 | — → 1.45 | — → 5 | — → 6,720.5 | — → 38.68 |
| 4,000 | 50,000 | — → 39.18 | — → 24.35 / 33.99 | — → 19.35 | — → 1.3 | — → 5 | — → 6,793 | — → 39.18 |
<!-- bench-table:end -->

Across both pacing modes, head recorded 90 valid trials out of 90. Main recorded 54 valid trials and 36 timeouts. Every main trial at 2,000 or 4,000 seeded bodies timed out. Neither summary recorded a zero-step run.

With Vsync, head held about 59.8 FPS through 1,000 seeded bodies across all particle targets. At 2,000 seeded bodies it reached 57.22–58.37 FPS with roughly 3,000–3,850 live bodies. At 4,000 seeded bodies it reached 38.68–39.67 FPS with roughly 6,700–6,900 live bodies.

The particle target is a refill threshold. Collision effects can drive peak live particles well above it, and head caps the pool. Main updates once per animation frame, while head uses a fixed simulation tick and drops overdue ticks under load. Compare actual live bodies, peak live particles, and steps per second alongside FPS. The seeded workload represents the same starting scene and scheduled actions, with each build evolving its own world.

One Part Missing solves authored repairs and replays on Matter.js. The sandbox opens an editable Rapier scene, and native flight, field, grand relay, qualification, and experiment handoffs have known timing or measurement differences that are accepted for now. The capacity matrix measures the main sandbox.
