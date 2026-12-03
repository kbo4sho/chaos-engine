# Example scenes

Six built-in scenes are available in the LOAD menu. Kinetic Cascade, Halo Garden, and Wreck Deck are free-running sandboxes. The three Rube Goldberg machines start automatically after confirmation and pass a visible signal from one physical station to the next. All six examples share the playfield with ordinary sandbox tools and leave the three browser saves intact.

## Sub-features

- `examples-listed` shows all six scenes in the Examples optgroup beside Your slots.
- `examples-hint` shows the selected scene’s emoji and one-line description.
- `examples-load` confirms before replacing the playfield.
- `cinder-foundry` runs a gravity ramp, seven dominos, seesaw, conveyor, piston, elevator, wrecking pendulum, hatch, and cannon. A chain of three bombs throws the furnace tower off its deck.
- `orbital-bloom` runs a funnel, fan, orbit, portal pair, magnet, tripwire, pinwheel, trampoline, and catapult in Mars gravity. Five staggered rockets burst at different heights.
- `tidal-lock` runs a cam, parachute, spring, flipper, pulley, rail, zipline, winch, and basket. The basket catches three pearls, gravity drops to Moon, and nine balloons rise through three vents.
- `examples-immutable` keeps the six options after LOAD or CLEAR and refuses SAVE onto an example.
- `examples-slots-safe` leaves `chaos-engine-save-1..3` unchanged when an example loads.

## How to get to it (user POV)

- Open Save slot in the row above the scrolling chaos actions. Choose any of the six entries under Examples.
- Press Load example to start. If you dismissed the prompt after making a choice, press LOAD to reopen it.
- Follow the numbered stages. The active label lights up, a pulse travels along the connecting line, and the final label appears in the upper right.
- To replay a machine, press LOAD and confirm again. To save a running machine, choose Slot 1–3 and press SAVE.
- On touch devices, use [Example scenes on a phone](./example-scenes-mobile.md).

## Driving it with verify-chaos-engine

Preconditions:

- Launch the isolated instance and confirm it with `./scripts/verify-chaos-engine doctor`.
- Use a fresh Chrome profile at 1280×800. Keep the game running at its normal speed.

- **Menu.** Run `./scripts/verify-chaos-engine drive example-scenes`. Confirm six example options and three user slots, with the selected description visible in `01-menu.png`.
- **User slot.** Place a ball and save it to Slot 1. Retain the original version-1 payload to compare after the example runs.
- **Original scenes.** Select and confirm Kinetic Cascade, Halo Garden, and Wreck Deck. Check nonempty worlds, feedback, and Earth, Moon, and Earth respectively in `02-kinetic-cascade.png`, `03-halo-garden.png`, and `04-wreck-deck.png`.
- **Rube Goldberg machines.** For each new scene, select it, dismiss the picker prompt, press LOAD, and accept. Capture `<id>-confirm.png` and `<id>-start.png`. Let the machine run in real time. Capture `<id>-mid.png` after five milestones and `<id>-finale.png` after completion. The read-only `ChaosEngine.getExampleProgress()` reports the ten stage IDs, labels, physics times, and finale state.
- **Repeat.** Use three separate launch, doctor, drive, and cleanup runs so each desktop run keeps its evidence. All ten milestones must occur in the expected order in each run.
- **Results.** Check the journey’s `result.json` for the ordered stage times, finale gravity, and zero console and page errors. `localStorage.json` confirms that Slot 1 retained the same payload and Slots 2–3 stayed empty.

## Gotchas

- The default selection remains Slot 1. SAVE while an example is selected asks you to pick a user slot.
- Choosing an example automatically opens the confirmation. Dismiss that first prompt before testing the explicit LOAD button.
- Let the physics advance through its normal browser loop. Do not set station progress, skip the confirm dialog, or seed a user slot for the journey.
- Orbital Bloom starts and ends on Mars. Tidal Lock starts on Earth and changes to Moon for its finale.
