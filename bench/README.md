# Chaos Engine capacity benchmark

Run from the repository root on Brick with macOS Chrome.

```sh
export PATH=/opt/homebrew/bin:$PATH PLAYWRIGHT_BROWSERS_PATH=/tmp/pw-browsers
node scripts/bench-capacity.mjs --build main --runs 3
node scripts/bench-capacity.mjs --build main --runs 3 --bodies 4000
node scripts/bench-capacity.mjs --build head --runs 3
```

The baseline exports local `origin/main` at `3c143aad51f3c6850f9474de637b0897a9f5db9f`, including its static assets, into a temporary directory inside the checkout. The working-tree run serves the current files. Both bind only to loopback port 8791 and use separate Chrome contexts. Results include the Chrome version, Metal renderer, index hash, errors, timeouts and individual samples. New runs write timestamped results. The retained three-run reports are [main](results/before-main.json), [Phase 1](results/after-phase1.json), [Phase 1b](results/after-phase1b.json) and [Phase 2](results/after-phase2.json).

Each scene uses the sandbox ball and block spawn functions, actual walls, Earth gravity and recurring EXPLODE impulses. Benchmark blocks use the existing fragment flag to hold the body count steady. Bodies in scenes of 500 and above use the resize primitive at 20% scale. The 4,000-body grid uses narrower rows and bodies to fit within the same walls. The standalone 4,000-body baseline supersedes those six rows from the original run, whose bottom rows crossed the floor. The harness replenishes the requested load through the explosion particle emitter and applies the same independent explosion schedule in each scene. A zero-particle workload can still emit particles from spawning, collisions and recurring explosions.

Each sample uses eight warmup frames and 30 measured animation frames, with a 20-second wall-time limit. Frame timing includes particle replenishment, simulation and drawing commands. rAF intervals and effective FPS also include rendering and presentation delays. Render timing measures CPU time from the start of world drawing through the end of overlay drawing. GPU execution is asynchronous. The harness does not force a readback. `physicsMSPerStep` takes the median of each run’s total `Engine.update` time divided by its step count. Phase 1b also records `physicsStepMedianMS`, the median of each run’s stepped-frame medians, and `nonRenderJSMedianMS`, which includes gameplay hooks outside `Engine.update` and particle updates and excludes drawing and benchmark-only particle replenishment.

Main takes one physics step per render. Phase 1 can catch up with multiple fixed ticks after a long frame. Phase 1b caps the live sandbox at one 60 Hz tick per frame and drops overdue ticks. Compare physics step rate alongside FPS, since a Canvas-bound scene advances less simulated time per second and per measured sample in Phase 1b.

## Phase 2 results

Three-run medians at the 50,000-particle target with vsync on the M4 Pro. The previous reports used the same seed, viewport and 30-frame measurement window.

| Bodies | Main FPS | Phase 1b FPS | Phase 2 FPS | Phase 1b render ms | Phase 2 render ms | Peak world draws |
|---:|---:|---:|---:|---:|---:|---:|
| 80 | 14.64 | 60.00 | 60.00 | 6.25 | 0.40 | 5 |
| 500 | 5.98 | 58.06 | 60.00 | 11.20 | 0.60 | 5 |
| 1,000 | timeout | 35.29 | 60.00 | 21.75 | 0.70 | 5 |
| 2,000 | timeout | 13.24 | 60.00 | 69.75 | 1.00 | 5 |
| 4,000 | timeout | 5.13 | 60.00 | 158.40 | 1.50 | 5 |

At 2,000 bodies, median CPU render time fell from 69.75 to 1.00 ms per frame (69.8×). The simulation advanced 60.00 ticks per second at 2,000 bodies and 60.00 at 4,000. Across all 90 samples the largest GPU world submission count was 5 per frame. All 90 samples completed with their requested body populations and zero browser errors or timeouts. The render column measures CPU submission and overlay work. Effective FPS includes presentation.

## Phase 1 results

Chrome 158 reported the Apple M4 Pro Metal renderer in both pacing modes. Main completed 43 of 90 samples and Phase 1 completed 72. Both reported zero browser errors. Phase 1 completed every sample through 2,000 bodies and reached 65,536 live particles. Each 4,000-body run spawned its full population but reached only one to eight of the 30 measured frames before timing out.

Under vsync, 80 bodies with a 50,000-particle target went from 14.64 to 60.00 FPS. At the same particle target, 500 bodies went from 5.98 to 24.00 FPS. Phase 1 ran 2,000 bodies at 2.58 FPS, with a 92.37 ms mean step time across the median run and 75.50 ms of Canvas drawing per frame.

## Phase 1b physics

Chrome CPU profiles put about 90% of the 2,000-body and 96% of the 4,000-body Phase 1 physics time under Rapier's WASM step. Reducing hard CCD removed the largest spike. With CCD restricted, broad-phase tree updates and contact detection dominated the remaining cost. In JavaScript, per-contact combo audio was the largest effects cost.

Scenes of 500 or more parts use one solver iteration and a single hard CCD substep. Hard CCD handles exceptional launches that travel far relative to the size of a body, while small fast parts can use short speculative contacts. The force-driven speed cap scales with the smallest parts' width in crowds to keep their travel near one body width per tick. The 180 px/tick command clamp and restitution rules are shared with ordinary scenes. Tests of extra contact skin produced more candidate pairs and slower dense steps, so the integration uses Rapier's default skin and native sleep thresholds. Imported machines retain their solver settings.

The sandbox pools collision starts and limits spark, combo, sound, and dust work in crowds. It samples plain ball and fragment contacts while keeping tool, wall, intact block and lesson contacts. Spatial queries narrow local blasts, fans, magnets, conveyor forces and touch targeting. The body list remains cached by topology, and the solver synchronizes body transforms once per step.

### Results at a 50,000-particle target with vsync

| Bodies | Phase 1 mean step (ms) | Phase 1b mean step (ms) | Phase 1b median step (ms) | Phase 1b other JS (ms/frame) | Phase 1b Canvas (ms/frame) | Phase 1b FPS |
|---:|---:|---:|---:|---:|---:|---:|
| 500 | 4.43 | 1.05 | 1.00 | 1.70 | 11.20 | 58.06 |
| 1,000 | 18.96 | 1.79 | 1.70 | 1.75 | 21.75 | 35.29 |
| 2,000 | 92.37 | 3.38 | 3.00 | 1.90 | 69.75 | 13.24 |
| 4,000 | 393.04† | 7.09 | 7.15 | 2.70 | 158.40 | 5.13 |

† Phase 1 timed out at 4,000 bodies in the three-run matrix. A separate profiled sample used a 65-second cap and completed all 30 measured frames.

Phase 1b completed all 90 samples with zero timeouts or browser errors. At 2,000 bodies the scenario medians ranged from 3.00 to 3.50 ms, and at 4,000 they ranged from 6.75 to 7.60 ms. Every body was still awake at the end of the dense samples. No body center finished more than 40 px outside the arena. At 4,000 bodies Canvas drawing and presentation still dominate the frame.

## Runtime scope

The sandbox uses the npm `@dimforge/rapier2d-compat` 0.19.3 browser build under `vendor/`. It embeds its WASM bytes and includes its Apache 2.0 license. The vendored build uses the supported initialization argument and includes a transform reader that fills reusable JavaScript storage. Rapier's underlying WASM getters still use temporary vectors internally. The workshop offline edition caches the engine, world renderer, particle pool and Rapier bundle.

One Part Missing uses Matter.js 0.20.0 for its authored puzzles, reference solutions and replays. A machine handed off to the sandbox becomes an editable Rapier scene. The original version 1 sandbox saves retain their body IDs and constraint references at load. The 520-repair campaign passed on its authored solver. Native flight, field, grand relay, qualification, and experiment handoffs still have timing or measurement discrepancies.

The default world renderer uses WebGL2. Open the sandbox with `?renderer=canvas` for the original Canvas path on the same physics engine. Device loss automatically switches to Canvas until the GPU resources are restored. Both modes share the physics world and the input canvas.

The GPU draws a grid and heatmap, trail sprites, a batch of shapes and segments, a batch of impact effects, and the live particle pool. Empty batches skip their submission. Polygon fans use filled triangles and analytic outer edge strokes. Sparks and trails upload the active prefixes of the SoA fields directly. Body and effect staging buffers grow geometrically and retain their storage between frames. The blend mode combines translucent material with additive light. Impact speed controls a 120 ms squash and hit flash. Simultaneous spawn flashes share a brightness budget.

The upper canvas retains authored vehicle, dinosaur and machine art, tool annotations and HUD text. SNAP composites both layers at world backing resolution. `window.__chaosRenderStats` reports the active renderer, current GPU draw calls, submitted instances and live particles. The draw-call count includes the background. The instance count excludes the background triangle. Canvas sprite and HUD calls are outside these counters.

## Render state for WebGL2

`ChaosEngine.getRenderState()` returns a reusable view of `bodies`, `particles`, and `trails`. Read the view after the current update and upload the active prefix of each array.

- `bodies.count` selects the body prefix. Float32 fields `x`, `y`, `halfX`, `halfY`, `sizeX`, and `sizeY` are in pixels. For a circle, `halfX` is the radius. `angle` is in radians. `vx`, `vy`, and `spin` are per 60 Hz tick.
- `bodies.shape` is an unsigned byte. Codes 1 through 4 represent circle, rectangle, polygon, and compound. Polygon and compound extents describe their local bounds. Detailed geometry and sprite styling still come from the sandbox's body data.
- `bodies.color` is a packed unsigned 32-bit `0xRRGGBBAA` value. `bodies.flags` uses bits 1 for static, 2 for sleeping, and 4 for sensor.
- `particles.length` and `trails.length` select the pool prefixes. Both expose typed arrays for `x`, `y`, `vx`, `vy`, `life`, `size`, `spin`, `alpha`, `style`, and packed `color`. `life` is in seconds.

Call the getter each frame to see buffer growth. Body and particle removals can move the last active entry into the vacated slot.
