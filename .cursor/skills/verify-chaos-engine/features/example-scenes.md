# Example scenes

Six built-in scenes are available in the LOAD menu. Kinetic Cascade, Halo Garden, and Wreck Deck are free-running sandboxes. Cinder Foundry, Orbital Bloom, and Tidal Lock start from a gravity drop. Watch the same cargo travel between parts, or watch one moving body strike the next. The numbered labels follow the live chain. All six examples share the playfield with the sandbox tools and leave the three browser saves intact.

## Sub-features

- `examples-listed` shows all six scenes in the Examples optgroup beside Your slots.
- `examples-hint` shows the selected scene’s emoji and one-line description.
- `examples-load` confirms before replacing the playfield.
- `cinder-foundry` rolls ore into seven dominos. The last domino knocks a second ball onto a seesaw and conveyor. The return chute feeds a cannon tripwire. The shot crosses the fuse tripwire and a three-charge blast scatters the furnace tower.
- `orbital-bloom` sends a marble through a funnel and paired portals in Mars gravity. A trampoline and a tripwire launch it into a pinwheel. The magnetic field and return chute guide it to the ignition beam, which fires the five rockets in the launch rack.
- `tidal-lock` swings a pendulum into a resting pearl. The pearl travels down the sluice, back over the spillway and belt, then through a funnel to two tripwires. The first selects Moon, the second opens three hatches, and the pearl lands in the basket as nine balloons rise.
- `examples-tinker` allows edits to the live machine. Removing a working part can strand the cargo and stop the finale.
- `examples-resume` restores the machine, cargo, linked tools, and recorded progress from a user save.
- `examples-immutable` keeps the six options after LOAD or CLEAR and asks for a user slot when saving an example.
- `examples-slots-safe` leaves `chaos-engine-save-1..3` unchanged when an example loads.

## How to get to it (user POV)

- Open Save slot in the row above the scrolling chaos actions. Choose any of the six entries under Examples.
- Press Load example to start. If you dismissed the prompt after making a choice, press LOAD to reopen it.
- Follow the moving cargo and the numbered labels. The next checkpoint lights up and the scene’s completion label appears when the finale happens.
- To replay the original layout, press LOAD and confirm again. Use Eraser or sandbox tools to experiment. To save a running machine, choose Slot 1–3 and press SAVE.
- On touch devices, use [Example scenes on a phone](./example-scenes-mobile.md).

## Driving it with verify-chaos-engine

Preconditions:

- Launch the isolated instance and confirm it with `./scripts/verify-chaos-engine doctor`.
- Use a fresh Chrome profile at 1280×800. Keep the game running at its normal speed.

- **Menu.** Run `./scripts/verify-chaos-engine drive example-scenes`. Confirm six examples and three user slots, with the selected description visible in `01-menu.png`.
- **User slot.** Place a ball and save it to Slot 1. Compare the original version-1 payload after the example runs.
- **Original scenes.** Select and confirm Kinetic Cascade, Halo Garden, and Wreck Deck. Check nonempty worlds, feedback, and Earth, Moon, and Earth respectively.
- **Machines.** For each new scene, select it, dismiss the picker prompt, press LOAD, and accept. Let it run in real time. Check `<id>-confirm.png`, `-start.png`, `-mid.png` after five observations, and `-finale.png`. The read-only `ChaosEngine.getExampleProgress()` reports ten stage IDs, labels, physics times, and the finale state. Match the observations to the cargo and the finale effects in the screenshots.
- **Repeat.** Use three separate launch, doctor, drive, and cleanup runs. All ten milestones must occur in order every time. Check finale gravity and zero console and page errors in each `result.json`. Check `localStorage.json` for the unchanged Slot 1 and empty Slots 2–3.
- **Mid-run save.** Run `./scripts/verify-chaos-engine drive save-load`. Pause Cinder Foundry after the return chute, SAVE to Slot 2, reload the page, select Slot 2, and confirm LOAD. Compare the exact paused progress, resume to the explosion, and check `08-foundry-mid-save.png` through `10-foundry-resumed-finale.png` and `machine-save-state.json`.

## Gotchas

- The initial selection is Slot 1. SAVE while an example is selected asks you to pick a user slot.
- Choosing an example opens confirmation. Dismiss the first prompt before checking the explicit LOAD button.
- Use the normal browser loop. Do not set progress, skip confirmation, seed a slot, or add an extra push when a machine stalls.
- Orbital Bloom starts and ends on Mars. Tidal Lock starts on Earth and changes to Moon when the pearl crosses the lunar switch.
- Saves made with the earlier standalone-station versions of these examples load as editable sandbox snapshots with their original canvas size.
