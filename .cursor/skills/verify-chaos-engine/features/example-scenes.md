# Example scenes

Six built-in scenes are available in the LOAD menu. Kinetic Cascade, Halo Garden, and Wreck Deck are free-running sandboxes. Cinder Foundry, Orbital Bloom, and Tidal Lock release their starting loads into three distinct physical machines. The machines have separate widescreen and portrait workshops. Their headers follow the active checkpoint and mark the finale. The examples share the playfield with the sandbox tools and leave the three browser saves intact.

## Sub-features

- `examples-listed` shows all six scenes in the Examples optgroup beside Your slots.
- `examples-hint` shows the selected scene’s emoji and one-line description.
- `examples-load` confirms before replacing the playfield.
- `cinder-foundry` feeds a freight elevator and wrecking ball, topples zigzag gantries, and pours a smelter into two forge chutes. Their reunited shot fires the furnace cannons and twelve charges below the brick cathedral.
- `orbital-bloom` sends guide stars from a fan and catapult through three portal pairs, two magnetic fields and a springboard. Two streams descend through the pinwheel galaxy and converge to ignite four waves of seven rockets on desktop or five on a phone.
- `tidal-lock` starts with a pulley counterweight and cable shuttle. Twin sluices turn the waterwheels and feed the mixing bed. The gravity changes to Moon and three floodgates open in sequence as 120 desktop floats or 90 phone floats and their tethered pearls rise.
- `examples-tinker` allows edits to the live machine. The normal HUD, feedback and controls return at the finale or after the first edit. Removing a working part can strand the cargo and stop the finale. When a solid part overlaps a sensor, Eraser removes the part you touched.
- `examples-resume` restores the machine, cargo, linked tools, and recorded progress from a user save.
- `examples-immutable` keeps the six options after LOAD or CLEAR and asks for a user slot when saving an example.
- `examples-slots-safe` leaves `chaos-engine-save-1..3` unchanged when an example loads.

## How to get to it (user POV)

- Open Save slot in the row above the scrolling chaos actions. Choose any of the six entries under Examples.
- Press Load example to start. If you dismissed the prompt after making a choice, press LOAD to reopen it.
- Follow the moving cargo and the active checkpoint. The scene’s completion label appears when the finale happens.
- To replay the original layout, press LOAD and confirm again. Use Eraser or sandbox tools to experiment. To save a running machine, choose Slot 1–3 and press SAVE.
- On touch devices, use [Example scenes on a phone](./example-scenes-mobile.md).

## Driving it with verify-chaos-engine

Preconditions:

- Launch the isolated instance and confirm it with `./scripts/verify-chaos-engine doctor`.
- Use a fresh Chrome profile at 1280×800. Keep the game running at its normal speed.

- **Menu.** Run `./scripts/verify-chaos-engine drive example-scenes`. Confirm six examples and three user slots, with the selected description visible in `01-menu.png`.
- **User slot.** Place a ball and save it to Slot 1. Compare the original version-1 payload after the example runs.
- **Original scenes.** Select and confirm Kinetic Cascade, Halo Garden, and Wreck Deck. Check nonempty worlds, feedback, and Earth, Moon, and Earth respectively.
- **Machines.** For each new scene, select it, dismiss the picker prompt, press LOAD, and accept. Let it run in real time. Check `<id>-confirm.png`, `-start.png`, `-mid.png` at the middle checkpoint, and `-finale.png`. The read-only `ChaosEngine.getExampleProgress()` reports eighteen or nineteen stage IDs, labels, physics times, and the finale state. Check that visible machine bounds span at least 85% of the displayed canvas. Match the observations to the cargo and the finale effects in the screenshots.
- **Repeat.** Use three separate launch, doctor, drive, and cleanup runs. All eighteen or nineteen milestones must occur in order every time. Check finale gravity, frame timing, physics-to-wall time, peak particles, assembly counts, and zero console and page errors in each `result.json`. Check `localStorage.json` for the unchanged Slot 1 and empty Slots 2–3.
- **Eraser.** Run `./scripts/verify-chaos-engine drive example-scenes-parts`. Remove two parts per machine at 1280×800 and 390×664. Check the action screenshot, the missing part, and the raw downstream observations after 25 seconds of simulation. In both layouts, also erase the west star gate where it overlaps the focus crystal and check that the crystal stays in place.
- **Mid-run save.** Run `./scripts/verify-chaos-engine drive save-load`. Pause Cinder Foundry after the upper return shaft, SAVE to Slot 2, reload the page, select Slot 2, and confirm LOAD. Verify the save is under 1.5 MB, compare the exact paused progress, resume to the explosion, and check `08-foundry-mid-save.png` through `10-foundry-resumed-finale.png` and `machine-save-state.json`. Save the finished machine, reload it, and check that the full controls remain visible in `11-foundry-finale-reloaded.png`.

## Gotchas

- The initial selection is Slot 1. SAVE while an example is selected asks you to pick a user slot.
- Choosing an example opens confirmation. Dismiss the first prompt before checking the explicit LOAD button.
- Use the normal browser loop. Do not set progress, skip confirmation, seed a slot, or add an extra push when a machine stalls.
- Orbital Bloom starts and ends on Mars. Tidal Lock starts on Earth and changes to Moon when both pearl streams reach the mixing bed.
- PR #12 machine saves resume in their original workshop. Existing v4 saves retain their original layout and recorded progress.
