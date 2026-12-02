# Chaos Engine capacity benchmark

Run from the repository root with Node.js and Chrome installed. Set `CHAOS_CHROME` if Chrome is in a custom location. Run the two builds sequentially on the same machine.

```sh
node scripts/bench-capacity.mjs --build main --runs 3 --summary bench/results/before-main.summary.json
node scripts/bench-capacity.mjs --build head --runs 3 --summary bench/results/after-head.summary.json
node scripts/bench-table.mjs
```

The harness serves the local `origin/main` snapshot or the current checkout on loopback. The summary records the actual revision and marks a modified checkout with `-dirty`. Each run uses a fresh Chrome context, a seeded workload, and the same 1280 × 800 viewport. Timestamped frame samples and failure details go to the ignored `bench/raw/` directory.

Each scene spawns equal numbers of ordinary balls and blocks. Dense grids use the sandbox's resize primitive, with the scale reported per scenario. Real EXPLODE impulses run every 240 ms when frames are available. Blocks can fracture, so the live-body column reports the measured population. The sandbox's explosion emitter replenishes the requested particle target. Even a zero target can have effects from spawning, impacts, and explosions.

Both pacing modes warm up for at least 250 ms and four frames, then measure for at least 800 ms and eight frames. Runs with zero physics steps, timeouts, browser errors, or incomplete initial spawns are invalid. The summary reports medians across valid runs, taking each run's frame median and p95 separately. The table requires all three runs to be valid. CPU frame time includes benchmark particle replenishment. Render time measures CPU drawing and submission. World draws count only WebGL world batches. Canvas has no comparable count.

## Vsync results

Each cell shows **main → head**. A dash indicates an invalid scenario or an uninstrumented metric. See the [main summary](results/before-main.summary.json) and [head summary](results/after-head.summary.json) for workload details, validity, peak live particles, and uncapped results. The head summary is provisional until regenerated on the committed tree.

<!-- bench-table:start -->
| Spawned bodies | Particle target | Vsync FPS | CPU frame med / p95 (ms) | Physics step (ms) | Render (ms) | World draws | Live bodies | Steps/s |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 80 | 0 | 42.84 → 59.91 | 4.7 / 24.2 → 3.1 / 4.17 | 1.1 → 1.3 | 3.5 → 0.4 | — → 5 | 127 → 128.5 | 42.84 → 59.91 |
| 80 | 10,000 | 36.23 → 59.88 | 7.5 / 29.2 → 3.2 / 4 | 0.9 → 1.15 | 6.1 → 0.4 | — → 5 | 122 → 172 | 36.23 → 59.88 |
| 80 | 50,000 | 13.98 → 59.9 | 32.7 / 86.83 → 3.4 / 4.8 | 0.95 → 1 | 31.65 → 0.35 | — → 5 | 91.5 → 166 | 13.98 → 59.9 |
| 500 | 0 | 6 → 59.93 | 36 / 91.81 → 2.95 / 5.28 | 7.15 → 1.4 | 26.5 → 0.9 | — → 5 | 721.5 → 745 | 6 → 59.93 |
| 500 | 10,000 | 6.1 → 59.98 | 57.1 / 360.68 → 2.6 / 4.3 | 8.8 → 1.1 | 45.55 → 0.7 | — → 5 | 790.5 → 543 | 6.1 → 59.98 |
| 500 | 50,000 | 4.93 → 59.9 | 47.85 / 131.5 → 3.7 / 5.33 | 1.85 → 1.1 | 45.4 → 0.6 | — → 5 | 500 → 588.5 | 4.93 → 59.9 |
| 1,000 | 0 | 1.07 → 59.72 | 884.5 / 1,453.64 → 3.4 / 5.83 | 23.4 → 2.1 | 841.85 → 0.6 | — → 5 | 2,097.5 → 1,278 | 1.07 → 59.72 |
| 1,000 | 10,000 | 0.47 → 59.78 | 2,157.8 / 3,721.11 → 5.15 / 6.63 | 44.1 → 3.35 | 2,093.45 → 0.6 | — → 5 | 2,780.5 → 1,890 | 0.47 → 59.78 |
| 1,000 | 50,000 | 0.58 → 59.94 | 1,585.7 / 2,969.46 → 5.8 / 7.73 | 33.75 → 2.8 | 1,533.45 → 0.6 | — → 5 | 2,705.5 → 1,599 | 0.58 → 59.94 |
| 2,000 | 0 | — → 58.09 | — → 9.2 / 18.59 | — → 7.3 | — → 0.8 | — → 5 | — → 3,390 | — → 58.09 |
| 2,000 | 10,000 | — → 59.34 | — → 8.5 / 15.26 | — → 6.65 | — → 0.7 | — → 5 | — → 3,392 | — → 59.34 |
| 2,000 | 50,000 | — → 59.02 | — → 11.7 / 17.05 | — → 7.75 | — → 0.7 | — → 5 | — → 3,849.5 | — → 59.02 |
| 4,000 | 0 | — → 40.99 | — → 21.8 / 35.32 | — → 17.9 | — → 1.3 | — → 5 | — → 6,007 | — → 40.99 |
| 4,000 | 10,000 | — → 43.72 | — → 20.9 / 30.88 | — → 17.1 | — → 1.1 | — → 5 | — → 6,228 | — → 43.72 |
| 4,000 | 50,000 | — → 43.32 | — → 21.7 / 31.55 | — → 16.7 | — → 1.2 | — → 5 | — → 6,623 | — → 43.32 |
<!-- bench-table:end -->

Head completed all 90 trials. Main completed 54, with all 36 trials at 2,000 or 4,000 seeded bodies timing out. Every completed trial stepped physics. The 50,000-particle target reached 59.02 FPS at 2,000 seeded bodies and 43.32 FPS at 4,000 seeded bodies on head. The baseline shared the machine with some local verification runs.

Fracturing, collision effects, and simulation steps per wall second differ between solvers. The particle target is a refill threshold. Collision effects can drive peak live particles well above it, and head caps the pool. Main updates once per animation frame, while head uses a fixed simulation tick and drops overdue ticks under load. Compare actual live bodies, peak live particles, and steps per second alongside FPS. The seeded workload represents the same starting scene and scheduled actions, with each build evolving its own world.

One Part Missing solves authored repairs and replays on Matter.js. The sandbox opens an editable Rapier scene, and native flight, field, grand relay, qualification, and experiment handoffs have known timing or measurement differences. The capacity matrix measures the main sandbox.
