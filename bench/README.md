# Chaos Engine capacity benchmark

Run from the repository root on Brick with macOS Chrome.

```sh
export PATH=/opt/homebrew/bin:$PATH PLAYWRIGHT_BROWSERS_PATH=/tmp/pw-browsers
node scripts/bench-capacity.mjs --build main --runs 3
node scripts/bench-capacity.mjs --build main --runs 3 --bodies 4000
node scripts/bench-capacity.mjs --build head --runs 3
```

The baseline exports local `origin/main` at `3c143aad51f3c6850f9474de637b0897a9f5db9f`, including its static assets, into a temporary directory inside the checkout. The working-tree run serves the current files. Both bind only to loopback port 8791 and use separate Chrome contexts. Results include the Chrome version, Metal renderer, index hash, errors, timeouts and individual samples. The canonical three-run results are `results/before-main.json` and `results/after-phase1.json`.

Each scene uses the sandbox ball and block spawn functions, actual walls, Earth gravity and recurring EXPLODE impulses. Benchmark blocks use the existing fragment flag to hold the body count steady. Bodies in scenes of 500 and above use the resize primitive at 20% scale. The 4,000-body grid uses narrower rows and bodies to fit within the same walls. The standalone 4,000-body baseline supersedes those six rows from the original run, whose bottom rows crossed the floor. The harness replenishes the requested load through the explosion particle emitter and applies the same independent explosion schedule in each scene. A zero-particle workload can still emit particles from spawning, collisions and recurring explosions.

Each sample uses eight warmup frames and 30 measured animation frames. Frame work includes replenishing particles, simulation and Canvas drawing commands. It does not force a synchronous GPU readback. rAF intervals and effective FPS include rendering and presentation delays. Physics timing covers the backend update call, and render timing covers the Canvas drawing block. Main takes one physics step per render, so compare its step rate alongside its FPS. Phase 1 runs fixed simulation ticks against elapsed time and bounds catch-up when rendering falls behind. Counts and timings are aggregated as the median of completed runs. The per-step column takes the median of each run’s update time divided by its step count. Runs have a 20-second wall-time limit.

## Phase 1 results

Chrome 158 reported the Apple M4 Pro Metal renderer in both pacing modes. Main completed 43 of 90 samples and Phase 1 completed 72. Both reported zero browser errors. Phase 1 completed every sample through 2,000 bodies and reached 65,536 live particles. Each 4,000-body run spawned its full population but reached only one to eight of the 30 measured frames before timing out.

Under vsync, 80 bodies with a 50,000-particle target went from 14.64 to 60.00 FPS. At the same particle target, 500 bodies went from 5.98 to 24.00 FPS. Phase 1 ran 2,000 bodies at 2.58 FPS, with a median 92.37 ms per physics step and 75.50 ms of Canvas drawing per frame. Both the physics workload and drawing cost exceed the 60 FPS frame budget at that density.

## Runtime scope

The sandbox uses the npm `@dimforge/rapier2d-compat` 0.19.3 browser build under `vendor/`. It embeds its WASM bytes and includes its Apache 2.0 license. The vendored build uses the supported initialization argument and includes a transform reader that fills reusable JavaScript storage. Rapier's underlying WASM getters still use temporary vectors internally. The workshop offline edition caches the engine, particle pool and Rapier bundle.

One Part Missing uses Matter.js 0.20.0 for its authored puzzles, reference solutions and replays. A machine handed off to the sandbox becomes an editable Rapier scene. The original version 1 sandbox saves retain their body IDs and constraint references at load. The 520-repair campaign passed on its authored solver. Native flight, field, grand relay, qualification, and experiment handoffs still have timing or measurement discrepancies.

Phase 1 uses Canvas 2D for body sprites, trails, particles, and gameplay overlays. Crowded scenes draw motion trails and speed glow for a stable subset of bodies. Physics and body drawing still cover the whole scene.

`ChaosEngine.getRenderState()` exposes the body array count, transforms, velocities, full extents, shape codes, flags, and packed RGBA colors. Shape codes 1 through 4 represent circles, rectangles, polygons, and compounds. The particle and afterimage pools expose their current length and typed arrays. A body count increase can grow the body buffers, and removal can move the last instance into the removed slot.
