# World renderer

The sandbox draws ordinary bodies, particles and impact effects with WebGL2. The player uses the same playfield and tools on either renderer.

## Sub-features

- Device-resolution world drawing follows the playfield through viewport changes.
- WebGL context loss switches live play to Canvas. Restoration resumes GPU drawing with the existing bodies.
- Opening the sandbox with `?renderer=canvas` selects the original drawing path.

## How to get to it (user POV)

Open the sandbox, select Ball and tap the playfield. Use SNAP to download the world and its overlays in one PNG.

## Driving it with verify-chaos-engine

Run `./scripts/verify-chaos-engine drive world-renderer` on a machine with WebGL2. The journey drops a ball at 2× device resolution, simulates device loss, places a second ball, restores the context and then drops a ball on a fresh forced-Canvas page. The evidence includes screenshots of all four stages and observed renderer statistics.

## Gotchas

`#game` receives all input. The GPU canvas below it ignores pointer events. Draw-call statistics count GPU world submissions. Bespoke sprites and HUD drawing use the overlay.
