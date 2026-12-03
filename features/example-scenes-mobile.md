# Example scenes on a phone

All six examples and the three user slots load from the visible save cluster by tap. The Rube Goldberg machines rearrange their equipment onto portrait playfields with the same physical handoffs and finale as the desktop scenes.

## Sub-features

- `mobile-save-cluster` keeps the slot picker, SAVE, and LOAD on screen above the chaos actions.
- `mobile-tap-example` opens the confirmation on picker change and loads the scene with a tap on Load example.
- `mobile-machine-layout` keeps each machine, its cargo route, and the finale visible in the portrait playfield.
- `mobile-slots-safe` preserves the user save while all six examples run, then loads the user’s saved scene by tap.

## How to get to it (user POV)

- Open the Save slot picker above the scrolling chaos actions and choose an entry under Examples.
- Tap Load example. The one-line scene description is below the picker.
- For the three Rube Goldberg scenes, follow the active checkpoint and moving cargo. The upper-right label changes when the finale fires.
- On a short phone, the object and chaos tool strips start collapsed during a machine run. Tap OBJECTS or CHAOS to reopen them. The normal controls return at the finale or after the first edit. The save row stays available.
- Select Slot 1–3 and use SAVE or LOAD for a user scene.

## Driving it with verify-chaos-engine

Preconditions:

- `./scripts/verify-chaos-engine doctor` reports the isolated verification URL.
- Use a fresh Chrome profile. The journey covers iPhone 13, Pixel 5, and the iPhone touch profile at 390×664. Pointer actions use `page.tap` or `touchscreen.tap`.

- **Picker visibility.** Run `./scripts/verify-chaos-engine drive example-scenes-mobile`. Confirm the picker, SAVE, and LOAD are in the viewport before any scrolling.
- **User slot.** Tap Ball, tap the playfield, and tap SAVE in Slot 1. Compare that payload with the one present after all the example runs.
- **Original scenes.** Select Kinetic Cascade, Halo Garden, and Wreck Deck. Tap Load example and check the loaded feedback, object count, and gravity.
- **Machines.** Select Cinder Foundry, Orbital Bloom, and Tidal Lock. Tap Load example and follow each machine to its finale. Check the fully visible portrait canvas, nine ordered milestones at the midpoint, then all eighteen or nineteen milestones in order and the final gravity. Check screenshots named `<device>-<id>-confirm.png`, `-start.png`, `-mid.png`, and `-finale.png`.
- **Eraser.** Run `./scripts/verify-chaos-engine drive example-scenes-parts`. At 390×664 tap OBJECTS, tap Eraser, then tap the named part. Check the stopped downstream cargo and the resulting observations.
- **Short screen tools.** At 390×664, confirm both tool strips return automatically after each finale. Then close and reopen both strips with the OBJECTS and CHAOS toggles, and check that SAVE and LOAD remain visible.
- **First edit.** At 390×664, reload Cinder Foundry, open OBJECTS, select Ball, and tap the playfield. Confirm a ball appears and the normal toolbar, chaos actions, and load feedback return before the finale. Pause, save the edit to Slot 2, reload and check the full controls again.
- **User reload.** Select Slot 1, tap LOAD, and tap Load game. The original ball and slot payload are still available.
- **Frame timing.** Run `./scripts/verify-chaos-engine drive example-scenes-performance` for the same live tap-to-finale path without intervening screenshots. Every machine must reach a mean of at least 55 FPS in each of the four profiles, including desktop, and stay within the physics-to-wall time bounds.
- **Results.** Read `result.json` for all three touch layouts, the milestone times, peak particles, frame timing, and zero console and page errors.

## Gotchas

- `page.select` stands in for the native picker. The next action on a phone is a tap on the confirmation opened by the change.
- Check control visibility first. Scrolling the controls into view before the check can hide a layout bug.
- The 390×664 profile has less vertical room than the regular iPhone 13 profile. Inspect both the stage labels and the actual finale in its screenshots.
