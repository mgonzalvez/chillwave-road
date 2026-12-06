# Phase 13 plan — dashboard truth, track rotation, engine sound

Findings below were verified against the code on 2026-12-05 (HEAD after the
backlog sweep). Each item lists the defect, the fix, and the gate that will
prove it.

## 1. Dashboard: position is wrong at the start, laps go stale on course switch

### Findings

- **Position reference bug.** `racePosition(travelDistance, rivals)` compares
  the *camera* distance against rival race totals, but the player's car sits
  `PLAYER_Z` (1500) ahead of the camera and the grid
  (`gridRivals`, stagger +500…+900) places rivals *behind* the nose at race
  start. Result: at lights-out the HUD reads `POS 5/5` while every rival is
  visibly behind the car, and mid-race the order flips ~1500 units late.
- **Stale lap tracker on course switch.** `applySettings` rebuilds the world
  on a course change (`initWorld`, new route length) but the lap tracker was
  created once with the *old* `route.length` and is never re-anchored (only
  mode switch sets `lapsResetPending`). After switching courses the lap
  counter counts crossings against the wrong loop length.
- **Rivals not re-gridded on course switch.** Same path: rivals keep
  mid-loop positions from the previous course instead of a clean grid.
- Lap time / best lap / lap number themselves are accurate (frame-dt
  accumulation, floor-crossing detection, persisted best) — verified by
  reading `sim/laps.ts` and its tests; no change needed beyond the anchors.

### Fixes

1. `racePosition(travelDistance + PLAYER_Z, rivals)`; `gridRivals` staggers
   relative to the nose (`startTotal + PLAYER_Z - stagger`) so the grid and
   the position counter share one reference.
2. Course-change path sets `lapsResetPending = true` (same as mode switch);
   the pending path re-anchors laps *and* re-grids rivals on the next frame
   (it already calls `reanchorLaps`, which grids).
3. `initWorld` updates `lapTracker.routeLength` (tracker becomes mutable or
   is recreated) so crossings use the live route.

### Gates

- New unit tests: start-of-race position = 1 with grid-staggered rivals;
  position flips only when a rival's total passes the nose; lap crossings
  counted against the *new* route length after a simulated course switch.
- Smoke: arcade start shows `POS 1/5` (read `__cwrHud.pos`), then drive and
  confirm position changes plausibly; existing identity captures unaffected
  (HUD is arcade-only, screensaver pixels unchanged).

## 2. Tracks never change — add rotation

### Findings

The course is fixed for the session (`settings.course`, `?course=` QA hook).
Nothing rotates: `applySettings` only rebuilds when the *user* changes the
select. The four designed circuits (SUNSET RIDGE, HAIRPIN HOLLOW, CANYON
CAROUSEL, NEON GRID) exist but a session sees one of them forever.

### Fixes

1. New setting `trackRotation: 'off' | 'auto'` (default `auto`), panel
   select "Track rotation".
2. `auto` means: **arcade** → advance to the next course on each lap
   completion (a lap boundary is the clean moment: route, map, grid and lap
   anchors all reset there); **screensaver** → advance every 2 simulated
   days so a long wander still varies.
3. Renderer gains `advanceCourse()`: cycles `COURSES`, rebuilds world,
   updates HUD map + course name, sets `lapsResetPending` (re-anchor +
   re-grid), and raises a HUD toast (`NOW ENTERING <NAME>`, ~2.5 s) in
   arcade; screensaver rotates silently.
4. Rotation mutates the in-memory course only (not the persisted user
   select) so "resume where I left off" keeps meaning the *chosen* course;
   a persisted `lastCourse` may store the rotated one for continuity —
   decide during implementation, default: persist.

### Gates

- Unit: rotation advances through the course list in order and wraps;
  screensaver timer fires at 2 sim days; arcade fires on lap crossing.
- Smoke: `?course=` still overrides; with rotation auto, a scripted lap
  crossing changes `__cwrHud` course name; identity captures (paused, fixed
  time) unaffected because rotation needs driving/time to fire.
- Manual: one arcade lap and one screensaver day-pair screenshot pair.

## 3. Engine audio: "annoying mosquito"

### Findings

`src/audio/engine.ts` is one sawtooth at 55–255 Hz through a lowpass at
300–1200 Hz, gain ≈ 0.04–0.055. A bright sawtooth with a mostly-open filter
in that register is exactly a mosquito: no sub-body, no roughness, too
thin/too high for an engine note.

### Fixes (sound-design pass, same API)

1. **Drop the register**: fundamental 42–146 Hz (`42 + r*78 + v*26`).
2. **Add body**: square sub-oscillator at half frequency (gain ≈ 0.6×) plus
   a slightly detuned second saw for chorus/roughness.
3. **Darken**: lowpass 160–580 Hz instead of 300–1200.
4. **Texture**: 26 Hz LFO modulating gain (~25% depth) for idle rumble.
5. **Level and smoothing**: master gain 0.022 + r*0.016 with slower
   attack/release time constants (no clicks); keep the pause/photo gate.
6. Keep `engineFrequency` pure and unit-tested with the new mapping; add a
   test that the sub/detune graph is built once per enable and torn down on
   disable (headless-safe: assert node counts via a stubbed AudioContext).

### Gates

- Unit: new frequency mapping monotonic + in band; graph build/teardown
  test with a stub context.
- Smoke: existing "engine audio: toggle persists" stays green; listen
  check (manual, one line in STATUS): rumble, not whistle.

## Order of work

1. Dashboard truth (bugs first — small, testable).
2. Engine sound (self-contained, no gameplay coupling).
3. Track rotation (touches settings + renderer lifecycle; needs the
   course-switch anchor fixes from item 1 to land first).

Each item lands as its own commit with its gates; identity captures and the
full sweep (vitest, smoke, endurance, audit, deploy, shiftcheck) run at the
end.
