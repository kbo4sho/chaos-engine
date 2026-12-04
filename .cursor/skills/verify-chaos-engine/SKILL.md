---
name: verify-chaos-engine
description: Verify Chaos Engine, the Rapier2D physics sandbox web UI served by node server.js, by launching an isolated local instance and driving real browser clicks. Use when proving save/load, object spawn, chaos actions, gravity, or sandbox controls — not as a substitute for Vitest.
---

# Verify Chaos Engine

Chaos Engine is a single-page Rapier2D sandbox (`index.html`, `engine/`, and `save-codec.js`) served by `node server.js`. Players tap the canvas, pick tools from `#toolbar`, fire chaos actions from `#chaos-bar`, change gravity from `#gravity-panel`, and persist scenes with SAVE / LOAD into `localStorage` keys `chaos-engine-save-1..3`.

This skill is for the next agent. Drive the live page the way a player does. Vitest in `__tests__/` is not proof that the UI works.

Read `features/README.md` (repo root) or [features/README.md](features/README.md) before a run. The save/load journey is the default proof.

## Launch

Default verification port is **13003**. Production / casual play uses 3003. Do not attach to a server you did not start. Port 3003 is often already occupied by a leftover `node server.js`; leave it alone.

From the repo root:

```bash
./scripts/verify-chaos-engine launch
```

That command:

1. Refuses if `artifacts/verify-chaos-engine/.run/state.json` already names a live PID.
2. Starts `CHAOS_PORT=13003 node server.js` from this checkout (or a `main` snapshot — see below).
3. Writes PID, process start identity, port, URL, serve root, git revision, and log path to `artifacts/verify-chaos-engine/.run/state.json`.
4. Waits until the log contains `CHAOS ENGINE server running at` **and** `GET /` returns HTML that includes `CHAOS ENGINE` plus a `#game` canvas, **and** `GET /save-codec.js` is 200.

Ready means the page is usable, not only that a TCP port answers.

To compare the broken baseline, launch main's static files on **13004** without touching the branch server:

```bash
./scripts/verify-chaos-engine launch --origin main
```

`--origin main` copies `git show main:index.html` and `git show main:save-codec.js` into `artifacts/verify-chaos-engine/.run/main-snapshot/` and serves them with this branch's `server.js` so `CHAOS_PORT` isolation still works. That port helper is verification scaffolding, not the save fix.

Teardown is `./scripts/verify-chaos-engine cleanup`. It kills only the PID recorded in state, removes the snapshot and Chrome profile, and **keeps** `artifacts/verify-chaos-engine/<run-id>/`.

Manual equivalent if the helper is unavailable:

```bash
mkdir -p artifacts/verify-chaos-engine
CHAOS_PORT=13003 node server.js > artifacts/verify-chaos-engine/server.log 2>&1 &
# ready when the log shows: 🔥 CHAOS ENGINE server running at http://0.0.0.0:13003
# and curl -sf http://127.0.0.1:13003/ | grep -q 'id="game"'
```

## Doctor

Read-only. Run this first whenever anything looks off.

```bash
./scripts/verify-chaos-engine doctor
```

Doctor must answer yes to all of:

- A state file exists and its PID is still alive.
- That PID's command line exactly names this run's Node executable and absolute `server.js`, and its process start time matches the recorded identity. Legacy state without a start identity is rejected.
- The recorded port is listening and owned by that PID (all owners from `lsof`, or `ss -ltnp` on Linux).
- `GET $URL/` is 200, contains `CHAOS ENGINE`, `id="game"`, `id="btn-save"`, and `<script src="save-codec.js">`.
- `GET $URL/save-codec.js` is 200 and its SHA-256 matches the file on disk at the recorded serve root.
- Recorded `revision` matches `git rev-parse HEAD` for `--origin branch`. For `--origin main`, served `index.html` / `save-codec.js` match `git show main:…`.

If any check fails, stop. Do not drive a foreign or stale instance.

## Drive

Harness: **puppeteer-core** + system Chrome (`/usr/bin/google-chrome` on Linux, `/Applications/Google Chrome.app/Contents/MacOS/Google Chrome` on macOS). Set `CHAOS_CHROME` for another executable. Recipe lives in `scripts/lib/chaos-verify-drive.mjs`. Each drive gets a new profile beneath the launch’s profile directory. Isolated Chrome profile: `/tmp/chaos-verify-chrome-<run-id>` (created by launch/drive, removed by cleanup).

```bash
./scripts/verify-chaos-engine drive save-load
```

Drive a mapped feature only after doctor passes. Also drive `ui-layout` on every change. `example-scenes-mobile` emulates `KnownDevices['iPhone 13']`, `KnownDevices['Pixel 5']`, and a 390×664 iPhone touch viewport, then uses `page.tap` / `touchscreen.tap` only.

Optional puzzle-course probes enable their documented feature flags through the puzzle page URL before using its real course shortcut. The offline-workshop probe opts in using the documented browser preference in an isolated profile. It uses a loopback proxy on port 3011 to disconnect the origin and verify the cached Rapier runtime and WebGL2 world renderer.

Use the real selectors from this repo:

| Control | Selector / handle |
| --- | --- |
| Playfield | `#game` |
| Object count | `#obj-count` |
| Planet label | `#planet-name` |
| Gravity | `#gravity-panel .planet-btn[data-name="Moon"]` (also Mars, Jupiter, Space, Earth) |
| Tool | `[data-tool="ball"]` (also `block`, `ramp`, `eraser`, …) |
| Chaos action | `#btn-explode`, `#btn-rain`, `#btn-pause`, `#btn-clear`, `#btn-timewarp`, … |
| Slow-motion toggle | `#toolbar [data-tool="slomo"]` |
| Slot | `#save-slot` (`aria-label="Save slot"`) — user values `1`–`3`, examples `example:kinetic-cascade`, `example:halo-garden`, `example:wreck-deck`, `example:cinder-foundry`, `example:orbital-bloom`, `example:tidal-lock` |
| Save cluster | `#save-cluster` — slot, hint, SAVE, LOAD. Stays out of `#chaos-actions` |
| Slot hint | `#save-slot-hint` |
| Save / Load | `#btn-save`, `#btn-load` |
| Confirm dialog | `#save-confirm`, `#save-accept`, `#save-cancel` |
| Feedback | `#save-feedback` (`role="status"`) |
| Lesson start | `window.ChaosEngine.loadLesson(config)` — there is **no** toolbar button |

Spawn is a tap, not a drag: `mousedown` and `mouseup` on the same canvas point. A drag is a slingshot.

Lessons are a host API (`window.ChaosEngine`, version `1.1.0-lesson-api`). `loadLesson` calls the same clear path as CLEAR, then writes `lessonState.config = config`. If `config` contains functions (`setup`, `onTick`), SAVE must still write `chaos-engine-save-<slot>` and must **not** show `FREE BROWSER STORAGE`. After reload + LOAD, the restored scene is the **lesson** scene, not balls placed before `loadLesson`.

Do not call `serializeGameState`, `restoreGameState`, or `localStorage.setItem` to make the journey pass. Reading `localStorage` and `ChaosEngine.getState()` after the player actions is observation, not a setter.

The example-scene journeys observe `ChaosEngine.getExampleProgress()` after a real LOAD. The progress API is read-only. Follow each machine’s cargo, parallel routes and physical reconvergence. Capture confirmation, start, midpoint and finale screenshots for each machine. The desktop journey compares the visible machine bounds with the displayed canvas and requires at least 85% width at 1280×800. The parts journey checks that real Eraser actions stop the raw downstream observations on desktop and phone. It also removes the west star gate at the point where it overlaps the focus crystal and verifies that the crystal remains. The driver samples requestAnimationFrame from the accepted LOAD to the first finale frame and records the frame intervals, physics-to-wall ratio, assembly counts and particle peaks in result.json. The performance journey requires at least 55 mean FPS for every machine in each profile. The drive also fails if the physics clock falls too far behind, a checkpoint or finale is missing, or the page reports errors. The browser journeys fail on page or console errors. Keep three independent desktop drives for determinism proof. The save/load journey also proves a real pause, Slot 2 save, page reload, and resumed Cinder Foundry finale. The mid-run Cinder Foundry save must be under 1.5 MB. The short touch journey also checks that the normal sandbox controls return at each finale and after placing a ball mid-run.

## Evidence

Proof directory (survives cleanup):

```
artifacts/verify-chaos-engine/<run-id>/
  01-start.png
  02-scene-built.png
  03-lesson-started.png
  04-after-save.png
  05-after-reload.png
  06-load-confirm.png
  07-after-load.png
  console.log
  localStorage.json
  page-state.json
  result.json
```

Key screenshots are also copied to `/opt/cursor/artifacts/` for PR / handover review.

Proof standards:

- Exercise the real user path: tool click, canvas tap, SAVE, full page reload, LOAD, `#save-accept`.
- Capture the action and the resulting state, not only the last frame.
- Check the side effect: `localStorage['chaos-engine-save-1']` is a version-1 payload with `graph` + `checksum` after SAVE, and still present after reload.
- `#save-feedback` after SAVE must contain `SAVED TO SLOT` and must not contain `FREE BROWSER STORAGE` or `ALLOW SITE DATA` on the fixed branch.
- After LOAD, `#save-feedback` contains `LOADED SLOT`, `#obj-count` is non-zero, and `ChaosEngine.getState().lessonId` is the lesson you started (or the lesson objects are visible if the host API is missing on main).
- Mocks are not used. This app has no network save backend.

A run that skips the lesson because it is “hard to reach” is incomplete. The lesson host API is reachable from any loaded page.

## Cleanup

```bash
./scripts/verify-chaos-engine cleanup
```

Kills only the PID in `artifacts/verify-chaos-engine/.run/state.json`. Removes `.run/state.json`, `.run/main-snapshot/`, and `/tmp/chaos-verify-chrome-<run-id>`. Does **not** delete `artifacts/verify-chaos-engine/<run-id>/`. After cleanup, confirm those evidence files still exist.

Never `pkill -f server.js` or free port 3003.

## Helpers

All helpers are executable. Invoke them from the repo root.

| Command | What it does |
| --- | --- |
| `./scripts/verify-chaos-engine launch` | Isolated branch server on 13003 |
| `./scripts/verify-chaos-engine launch --origin main` | Isolated main snapshot on 13004 |
| `./scripts/verify-chaos-engine doctor` | Read-only health + build identity |
| `./scripts/verify-chaos-engine drive save-load` | Browser journey for [features/save-load.md](../../features/save-load.md) |
| `./scripts/verify-chaos-engine drive world-renderer` | [World renderer](features/world-renderer.md), DPR, continued play through context loss, restoration and forced Canvas |
| `./scripts/verify-chaos-engine drive spawn-objects` | Tap Ball, drag to launch Block and read motion |
| `./scripts/verify-chaos-engine drive chaos-actions` | Explode a populated scene, rain objects, pause and resume, and capture frame motion for both slow-motion controls |
| `./scripts/verify-chaos-engine drive gravity` | Check all planets and measure Moon and Earth fall rates |
| `./scripts/verify-chaos-engine drive sandbox-controls` | Clear, load/end a hosted lesson and verify the world and HUD pixels in the SNAP download |
| `./scripts/verify-chaos-engine drive example-scenes` | Six LOAD examples, all three machine finales, and slot isolation in [Example scenes](features/example-scenes.md) |
| `./scripts/verify-chaos-engine drive example-scenes-mobile` | iPhone 13, Pixel 5 and 390×664 touch journeys for [Example scenes on a phone](features/example-scenes-mobile.md) |
| `./scripts/verify-chaos-engine drive example-scenes-parts` | [Example parts](features/example-scenes.md), two Eraser cuts per machine on desktop and touch |
| `./scripts/verify-chaos-engine drive example-scenes-performance` | [Example performance](features/example-scenes-mobile.md), uninterrupted frame sampling across all four layouts |
| `./scripts/verify-chaos-engine drive puzzle-campaign` | [Full campaign](features/puzzle-campaign.md), all 520 repairs, chapter progress, rail orientation and portable replay |
| `./scripts/verify-chaos-engine drive tool-press` | [Tool-aware press](features/tool-press.md), selected tool pairs, accurate shared geometry and standalone cargo replays |
| `./scripts/verify-chaos-engine drive tool-lessons` | [Guided lessons](features/tool-lessons.md), 95 mixed lessons, shared repairs, all-tool practice and frame stepping |
| `./scripts/verify-chaos-engine drive double-exposures` | [Double exposures](features/double-exposures.md). Play twelve machines with two adjustable tools and two timed shutter marks. |
| `./scripts/verify-chaos-engine drive shutter-sheets` | [Player shutter puzzles](features/shutter-sheets.md). Use a recorded run to set two marks for someone else to match. |
| `./scripts/verify-chaos-engine drive path-reader` | [Inspect a recorded path](features/path-reader.md), mobile taps, repeated visits, keyboard landmarks and offline replay |
| `./scripts/verify-chaos-engine drive experiment-exchange` | [Discovery setups in the sandbox](features/experiment-exchange.md), measured native exposures, slot continuation and exact return links |
| `./scripts/verify-chaos-engine drive match-cards` | [Three-round match cards](features/match-cards.md), all 24 scored rounds, eight returns and offline card exchange |
| `./scripts/verify-chaos-engine drive offline-races` | [Offline friend races](features/offline-races.md). Play and return a work-order race between disconnected devices. |
| `./scripts/verify-chaos-engine drive replay-clips` | [Replay GIFs](features/replay-clips.md), cancellation, local download and offline decoding |
| `./scripts/verify-chaos-engine drive phone-bench` | [Phone bench](features/phone-bench.md), no-scroll touch repairs and quarter-speed measured misses |
| `./scripts/verify-chaos-engine drive friend-races` | [Friend challenges](features/friend-races.md), 24 cross-browser invitations and returned race films |
| `./scripts/verify-chaos-engine drive discovery` | [Change one thing](features/discovery.md), compare 24 teaching rigs, inspect recorded gear and charge changes, and solve all 24 fresh machines |
| `./scripts/verify-chaos-engine drive attempt-film` | [Expanded bench and comparison film](features/attempt-film.md), zoom, aligned trials, one-frame stepping and independent parcel motion |
| `./scripts/verify-chaos-engine drive spare-study` | [Remove a spare](features/spare-study.md), in-context predictions, retention of partner spares, measured outcomes and offline comparison |
| `./scripts/verify-chaos-engine drive fault-desk` | [Fault desk](features/fault-desk.md), eighteen physical service repairs, instrument readings, best results and offline cases |
| `./scripts/verify-chaos-engine drive grand-relays` | [Grand relays](features/grand-relays.md), twenty coupled cargo routes, load-specific logs, timestamp inspection, saved setups and offline handoffs |
| `./scripts/verify-chaos-engine drive test-bay` | [Commission a production line](features/test-bay.md), twenty-four shared calibrations, seventy-two test loads, film and offline approvals |
| `./scripts/verify-chaos-engine drive field-course` | [Field stations](features/field-course.md), polarity pairs, impulses, gyro and lift, saved collision intervals, ordered dispatch and offline replay |
| `./scripts/verify-chaos-engine drive assembly-course` | [Three-part repairs](features/assembly-course.md), working and idle fittings, two-bin crossover, progressive hints, sharing, sandbox and offline |
| `./scripts/verify-chaos-engine drive operator-room` | [Operate a machine](features/operator-room.md), thirty timed shifts, exact cue sheets, earned records and portable offline runs |
| `./scripts/verify-chaos-engine drive repair-coach` | [Inspect a missed repair](features/repair-coach.md), measured misses, working-path overlays, selective hints and offline support |
| `./scripts/verify-chaos-engine drive flight-course` | [Flight school](features/flight-course.md), seven carried or contact tools, timed delivery, sandbox mid-flight save and offline replay |
| `./scripts/verify-chaos-engine drive design-bench` | [Build a machine](features/design-bench.md), six editable kits, captured targets, shared hardware, restored sandbox and offline replay |
| `./scripts/verify-chaos-engine drive prediction-lab` | [Predict a run](features/prediction-lab.md), physical comparisons, mastery persistence and offline forecasts |
| `./scripts/verify-chaos-engine drive sorting-course` | [Sorting room](features/sorting-course.md), actual size clearance, two independent receipts, saved sorting tools and offline delivery |
| `./scripts/verify-chaos-engine drive puzzle-library` | [Puzzle library](features/puzzle-library.md), guided first entry, route resumption, search, filters and course entry |
| `./scripts/verify-chaos-engine drive work-orders` | [Work orders](features/work-orders.md), 24 one- and two-spare deliveries, separate records and shareable setups |
| `./scripts/verify-chaos-engine drive drive-course` | [Power transmissions](features/drive-course.md), six lab experiments, signed entry, timed delivery, saved shafts and offline replay |
| `./scripts/verify-chaos-engine drive paired-repairs` | [Two-part repairs](features/paired-repairs.md), single-fit trials, two installed parts, reload and offline delivery |
| `./scripts/verify-chaos-engine drive rigging-course` | [Cable rigs](features/rigging-course.md), two-body constraints, break inspection, saved rig and offline delivery |
| `./scripts/verify-chaos-engine drive clockwork-course` | [Clockwork and cargo](features/clockwork-course.md), moving solids, seven mechanical experiments, signal delivery and saved assemblies |
| `./scripts/verify-chaos-engine drive tool-course` | [Powered course](features/tool-course.md), all eight experiments, contact inspection, saved sandbox delivery and offline replay |
| `./scripts/verify-chaos-engine drive one-part-missing` | [Puzzle shelf](features/one-part-missing.md), named One Part Missing header link on desktop and phone, public directory and legacy level links, real repairs, replay, workshop links and sandbox save/load |
| `./scripts/verify-chaos-engine drive ui-layout` | Standard 390 / 1280 layout proof for [features/ui-layout.md](../../features/ui-layout.md) |
| `./scripts/verify-chaos-engine drive dino` | [Dino](features/dino.md), three types, save/load and CLEAR on desktop and 390px touch |
| `./scripts/verify-chaos-engine drive car-rocket` | [Car](features/car.md) and [Rocket](features/rocket.md), three types each, save/load and CLEAR on desktop and 390px touch |
| `./scripts/verify-chaos-engine drive deflect` | Touch and desktop quarter-turn travel proof for [features/deflect.md](features/deflect.md) |
| `./scripts/verify-chaos-engine drive unfinished-repairs` | [Resume an unfinished repair](features/unfinished-repairs.md), durable partial fittings, undo, local privacy and multi-tab recovery |
| `./scripts/verify-chaos-engine drive tool-notebook` | [Your tool notebook](features/tool-notebook.md), actual fitting activity, personalized practice and replayable contacts |
| `./scripts/verify-chaos-engine drive qualification-course` | [Cross training and qualification finals](features/qualification-course.md), 20 numbered repairs, all 54 compound fittings and the three-spare finals |
| `./scripts/verify-chaos-engine drive phone-startup` | [First repair on a phone](features/phone-startup.md), cold touch startup, font loading, on-demand films and the machine press worker |
| `./scripts/verify-chaos-engine drive repair-transfer` | [Move repairs to another device](features/repair-transfer.md), a verified personal notebook, unfinished fitting history and safe merges |
| `./scripts/verify-chaos-engine drive pair-training` | [Practice two tools together](features/pair-training.md), verified three-machine practice courses for every tool, exact contact predictions and offline files |
| `./scripts/verify-chaos-engine drive machine-diagram` | [Read machine diagram](features/machine-diagram.md), a keyboard and touch release diagram, actual receiver rules and a frame-accurate opening clock |
| `./scripts/verify-chaos-engine drive offline-workshop` | [Keep the workshop offline](features/offline-workshop.md), a complete optional offline edition, verified replacements, and a cold offline Cinder Foundry run |
| `./scripts/verify-chaos-engine drive compound-designer` | [Design a multi-part machine](features/compound-designer.md), 120 editable working machines, selectable missing stations and certified custom repairs across all 54 tools |
| `./scripts/verify-chaos-engine drive drawing-exchange` | [Exchange working drawings](features/drawing-exchange.md), portable unfinished designs, independent film review and reversible adoption across browsers |
| `./scripts/verify-chaos-engine drive release-trials` | [Inspect the design press trials](features/release-trials.md), seven physical release positions, fourteen films and concrete counterexamples for rejected drawings |
| `./scripts/verify-chaos-engine drive repair-celebration` | [Repair celebration](features/repair-celebration.md), the centered repair signal on the workbench and Fault Desk |
| `./scripts/verify-chaos-engine cleanup` | Tear down this run; keep evidence |

Drive needs `puppeteer-core` (devDependency) and system Chrome. If the module is missing: `npm install`.

### Platform and ownership checks

Node, Bash, `ps`, `curl`, and either `lsof` (macOS/Linux) or `ss` (Linux) are required. SHA-256 uses Node's crypto implementation; `/proc` and GNU hashing tools are not required. PID checks reject zombies and malformed PIDs. Cleanup refuses mismatched command/start identities and keeps their state file rather than signaling another process. Old state files without `processStartedAt` require manual identity review; do not simply remove a live run's state.

Run `npm run test:verify` on both platforms when changing these helpers. It creates only its own temporary fixture server, checks actual port ownership, tests foreign-checkout/port/start-identity rejection and cleanup refusal, and verifies file/stdin hashing. Keep browser journeys as separate runs (cleanup between them), so each run's `result.json` and screenshots survive without overwriting another journey's evidence.

Shared paths and port rules live in `scripts/lib/chaos-verify-common.sh`. The browser recipe is `scripts/lib/chaos-verify-drive.mjs`.

## Feature map

- [features/README.md](../../features/README.md) — index, baseline, conventions
- [save-load](../../features/save-load.md) — default proof, including a mid-machine reload
- [example-scenes](../../features/example-scenes.md)
- [example-scenes-mobile](../../features/example-scenes-mobile.md) — iPhone 13 (`hasTouch`) and Pixel 5, tap not click
- [ui-layout](../../features/ui-layout.md) — **standard**; run on every change
- [spawn-objects](../../features/spawn-objects.md)
- [dino](../../features/dino.md)
- [car](../../features/car.md)
- [rocket](../../features/rocket.md)
- [chaos-actions](../../features/chaos-actions.md)
- [gravity](../../features/gravity.md)
- [sandbox-controls](../../features/sandbox-controls.md)

Keep the map honest with `/maintain-verification-skill` as the app changes.

- [Deflect](features/deflect.md) — toolbar button after Clutch; instantaneous clockwise travel turn on touch and desktop.

The browser harness uses Chrome’s default sandbox. Keep it enabled.

- [Trim](features/trim.md) — toolbar button immediately after Deflect; one-shot spin removal while preserving travel. Run `./scripts/verify-chaos-engine drive trim` for touch and desktop proof.

- [Bank](features/bank.md) — final toolbar button after Trim; local-axis travel reflection. Run `./scripts/verify-chaos-engine drive bank` for real touch and desktop proof. Prior tools retain relative-order checks as new tools append.
