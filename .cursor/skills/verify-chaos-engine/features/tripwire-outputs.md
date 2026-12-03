# Tripwire contact outputs

Tripwires can kick moving parts or activate a sandbox tool when a part crosses the beam. Contact output modes are Fire Cannon, Light Fuse, Open Hatch, Moon Switch, and Fireworks. The beam and its output persist in a user save.

## Sub-features

- `kick` is the default on selecting Tripwire. Tap the beam again to reverse the kick.
- `link` connects the beam to an existing Cannon, Bomb, or Hatch. A visible line shows the connection.
- `moon` switches the scene to Moon gravity when a part crosses.
- `fireworks` ignites a volley of five rockets when a part crosses.
- `persist` saves the link, whether it fired, and any in-flight effects.

## How to get to it (user POV)

- Select Tripwire in the object toolbar. Reselect the active button to cycle the contact output. The button shows the current mode.
- Tap two points to stretch the beam, or tap an existing beam to configure it. For Fire Cannon, Light Fuse, or Open Hatch, tap the matching tool as prompted.
- Send a ball or other moving part through the beam. An output fires once per arming. Select its mode and configure the beam again to rearm. Tap a linked beam in the default Tripwire mode to restore its kick.

## Driving it with verify-chaos-engine

Preconditions:

- Launch the isolated sandbox and require `./scripts/verify-chaos-engine doctor` to pass.
- Use the ordinary tool toolbar and save controls. Keep the scene paused while assembling the test setup.

- **User link.** Run `./scripts/verify-chaos-engine drive save-load`. Place a Cannon, select Tripwire twice to get Fire Cannon, place a beam, and tap the Cannon to bind it. Put a ball above the beam and save in Slot 3.
- **Crossing after reload.** Reload the page and confirm LOAD from Slot 3. Verify the paused scene has zero cannonballs. Resume and verify there is exactly one cannonball after the ball crosses. See `11-cannon-tripwire-armed.png`, `12-cannon-tripwire-fired.png`, and `machine-save-state.json`.
- **Other outputs.** Run `./scripts/verify-chaos-engine drive example-scenes`. Observe the cannon and fuse trips in Cinder Foundry, firework ignition in Orbital Bloom, and the Moon switch and vent hatches in Tidal Lock.

## Gotchas

- Place the destination tool before binding the beam. Erasing the destination removes the effect until you bind another tool.
- A paused scene arms the connection but cannot deliver a crossing. Static props and sensors do not fire the beam.
- Keep the two posts far enough apart for placement. After a missed target tap, choose a valid target or reselect Tripwire to start over.
