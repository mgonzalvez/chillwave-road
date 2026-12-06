# Chillwave Road — Build Plan v3 (Arcade Addendum)

Supersedes/extends `endless_drive_build_spec_v2.md` for new features only.
v2's four locked decisions stay TRUE in **screensaver mode** (default); v3
features live in **arcade mode** (settings toggle). Scenery upgrades (trees,
billboards, curvier road, traffic) benefit both modes.

## 0. How the conflict with v2 is resolved

v2 locked: road-only camera, no HUD, calm cruise, no gameplay. v3 asks for a
chase car, gauges, a map, traffic, laps. Resolution:

- `settings.mode: 'screensaver' | 'arcade'` (default `screensaver`).
- Screensaver mode renders exactly as today (plus new scenery).
- Arcade mode adds: player car (chase cam), traffic, HUD toggles, lap logic.
- v2 §9 already allowed distant billboards, tree clusters and optional
  ambient traffic as a toggle — so those are v2-legal in both modes.

## 1. Requested features → design

### 1.1 Traffic: cars, trucks, distinct silhouettes, color variants
- **Sprite factory** (`render/vehicles.ts`): pixel-art vehicle sprites
  generated at init into offscreen canvases. Classes with clearly distinct
  silhouettes at 384×216: sedan, coupe (low/wedge), hatchback, pickup,
  van/box, semi truck (cab+trailer), bus. Each class × 8-color palette
  (pre-rendered palette swaps, no runtime tinting).
- Night variants: headlight glow + taillight pixels (ties into existing
  `palette.windowGlow/lampGlow` lighting).
- **Traffic AI** (`world/traffic.ts`): seeded density setting (0–8 vehicles);
  each has class, color, lane, cruise speed; deterministic overtake logic
  (lane change when a slower vehicle is within gap); positions advance at own
  speed and wrap with the loop. No collisions in v3 (spec §15 spirit);
  vehicles never intersect the player (simple lane arbitration).
- Rendered inside the existing far→near segment pass (same depth scaling and
  hill occlusion as roadside sprites).

### 1.2 Player car chase view + arcade physics
- **Physics** (`sim/carPhysics.ts`, pure + unit-tested): throttle/brake/steer
  inputs → speed with accel curve, drag, brake decel; steering → lateral
  offset scaled by speed; centrifugal push `curvature × speed² × grip`;
  grip loss clamped so the curvy preset stays stable.
- **Chase camera**: player sprite pinned near bottom centre with steering
  frames (lean left/straight/right) + brake-light frame; camera centerX
  partially follows lateral offset; curves push the car outward and it
  counter-steers (visual only).
- **Autopilot default** (screensaver spirit): auto throttle, curve-aware
  steering, traffic-following lane choice. Optional `manual drive` setting
  enables arrows/WASD. **Open question Q1.**

### 1.3 Start & finish line
- Checkered band across the road at segment 0 + a start gantry sprite.
- Lap detection when `travelDistance` crosses the loop boundary (arcade only):
  lap counter, lap time, best lap (persisted like settings).

### 1.4 Billboards: punny fake products + easter eggs
- Billboard sprite = posts + panel + **3×5 bitmap pixel font** (new, needed
  for puns and HUD digits too). Panel color/layout variants.
- Punny product list (original, no trademarks), e.g.:
  GONZ COLA — now 20% more pixel · PnP MOTORS — print, prototype, postpone ·
  KERNING & SONS — tracking since 1991 · LOREM IPSUM — filler that fills ·
  16-BIT ENERGY · DIAL-UP & TOWNS — 56k towing · CHEAP GREY — now with less
  blue · TOFU MOTOR OIL — bean efficient · HYPERLOOP BUS — arrives eventually
- **Easter eggs**: rare 1-in-N panels with special art (a pixel cat tower at
  night, a billboard that says HELLO FROM PHASE 3, portfolio references like
  GONZHOME / LAUNCHPAD / PNPDAILY as "sponsors"). **Open question Q5.**

### 1.5 Trees of various sizes
- Three tree sprite sizes (pixel trunk + stepped canopy), seeded clusters on
  shoulders beyond posts/lamps; keeps v2's calm rhythm (cluster density low).

### 1.6 Even curvier road option
- New profile `curvy` (alpine): maxCurve ~6–8 and larger hill amps, still
  eased/clamped for stability; tested for seam continuity + slope bounds.
- Settings road select gains the third option.

### 1.7 HUD options: speedometer, tachometer, map, etc.
- Canvas-drawn SNES-style cluster, each independently toggleable:
  - **Speedometer**: analog needle (0–240) or digital readout.
  - **Tachometer**: needle from pseudo-RPM (speed + fake gear steps for feel).
  - **Map**: top-down route polyline precomputed by integrating heading
    around the loop; car dot + start-line marker; inset corner.
  - **Lap/position**: lap counter + best lap (arcade); position only if
    rivals exist (backlog §3.3).
- Hidden entirely in screensaver mode.

## 2. Suggested extras for "Top Gear on SNES" feel (prioritised)

1. **Night headlights** (player + traffic): light cones/glow sprites — biggest
   visual win, reuses existing lighting. [high]
2. **Rival racers + position counter**: 3–5 named AI rivals with distinct
   cars; classic Top Gear structure. [high, medium cost]
3. **Broadcast/heli cam mode**: side-on cinematic camera — very Top Gear.
   [medium]
4. **Optional audio**: procedural engine hum (WebAudio osc, pitch from RPM)
   + brake skids; chiptune "radio" optional; all off by default. [medium]
5. **Weather toggle**: clear / fog / rain streaks — fog pairs beautifully
   with the existing haze band. [medium]
6. **Player car + plate customisation**: class/color pick, joke plates
   ("PnP 4LYF"). [low]
7. **Speed-line / FOV kick at 2×+**: subtle, only in arcade mode. [low]
8. **Photo mode**: hide UI + freeze time-of-day for screenshots. [low]

## 3. Architecture impact

```text
new/changed modules:
  sim/carPhysics.ts        — pure arcade physics + autopilot (testable)
  world/traffic.ts         — seeded traffic AI (testable)
  world/font.ts            — 3×5 bitmap font (puns, HUD digits)
  render/vehicles.ts       — sprite factory + painter (traffic, player)
  render/hud.ts            — gauges, map, laps (arcade only)
  render/sprites.ts        — + trees, billboards, gantry, checkered line
  world/features.ts        — + tree clusters, billboard placements, easter eggs
  config.ts                — + curvy profile, traffic density, HUD toggles
  settings.ts              — + mode, manual drive, HUD toggles, traffic density
  controls/settings.ts     — mode section, HUD section, new road option
  renderer.ts              — mode branch: chase cam + vehicle pass + HUD pass
```

Performance rules carried over: sprite atlases pre-rendered at init, no
per-frame allocation, traffic capped by draw distance, HUD redrawn only on
value change (throttled ~10 Hz).

## 4. v3 milestones (same gate discipline as v2)

- **Phase 7 — Scenery ✅ DONE (2026-12-05)**: trees (3 sizes, day/night crossfade),
  billboards with 3×5 bitmap font (12 generic puns + 5 easter eggs incl.
  portfolio references), curvy (alpine) road profile with per-profile
  parallax scale. Gate: puns legible at mid-distance (min billboard size
  10 px), trees read at distance, curvy sweeps visibly stronger than gentle;
  screenshot gate also caught and fixed a pre-existing transparent-row black
  horizon band (sky fill regressed in the Phase 5 rewrite) and far-billboard
  smudges. 83 unit tests; smoke 23/23; deploy verify OK.
- **Phase 8 — Traffic ✅ DONE (2026-12-05)**: 7 rear-view pixel classes
  (sedan/coupe/hatch/pickup/van/semi/bus) × 8 colors × day/night variants,
  pre-rendered at init; seeded traffic sim (car-following, lane arbitration,
  smooth lane lerps) in `world/traffic.ts`; drawn interleaved in the far→near
  segment pass via per-segment buckets; night taillight glow; density
  setting 0–8 (stable subset on change). Gate: distinct silhouettes + colors
  in screenshots, taillights at night, 131 tests (incl. no-collision and
  smooth-lane invariants), 2-min endurance green with traffic on.
  Screenshot note: gate frames must use a distance where seeded vehicles are
  actually ahead (dist=100000), not dist=20000 where all four sit behind.
- **Phase 9 — Player car**: physics, chase cam, steering frames, autopilot,
  manual toggle. Gate: physics unit tests; chase view stable on curvy preset.
- **Phase 10 — Race furniture ✅ DONE (2026-12-05)**: checkered start/finish
  band + FINISH gantry at the loop seam; pure lap tracker (lap counter, lap
  time, best lap persisted in its own storage key); arcade HUD (speedometer,
  fake-gearbox tachometer, heading-integrated route map with car dot + start
  marker, lap strip) rebuilt at ~10 Hz into one offscreen canvas; three HUD
  toggles in the settings panel (hidden outside arcade); `?mode=` / `?paused=1`
  QA hooks; `scripts/paused-shot.mjs` deterministic capture harness with a
  frozen-sim self-check. Gate: 180 tests (laps, map closure, gauge math,
  finish-band gating); smoke 32/32 (HUD content + lap-across-seam + finish
  furniture as differential pixel checks); endurance/shiftcheck/deploy/overlap
  green; screensaver byte-identical to the pre-Phase-10 build, paused captures
  day + night. Lesson recorded: a Space-key pause leaves a timing-dependent
  head start and broke an earlier baseline — identity gates must use `paused=1`.
- **Phase 11 — Rivals + extras ✅ DONE (2026-12-05)**: 4 named rivals
  (VOLT/NOVA/RUST/EKO, signature cars + paces) on a staggered grid with a
  monotonic race total and POS n/m counter; rivals are never recycled and
  share the hardened collision pass. Fixed the leader-match deadlock
  (autopilot sampled leaders from camZ instead of the player's nose, so a
  car between camera and nose spiraled both speeds to zero). Also shipped
  in this pass: courses (4 named designed circuits replacing road profiles,
  map = designed loop), authentic pre-rendered dial faces, weather
  (fog/rain), night headlight pools, v3 acceptance doc. 198 tests; smoke
  38/38; endurance/shiftcheck/deploy/overlap-audit green.

Tests per phase: physics determinism/stability, traffic determinism + lane
arbitration, sprite bounds, font glyph coverage, map polyline closure, HUD
needle mapping, settings sanitisation for new fields.

## 5. Risks

| Risk | Mitigation |
|---|---|
| Vehicle sprites unreadable at 384×216 | Design at 2× then downsample-nearest; screenshot gate per class |
| Traffic + sprites drop fps | Cap active vehicles by detail preset; atlas blits only |
| Curvy preset destabilises physics | Grip clamp + slope/curvature bounds unit-tested before ship |
| Mode split doubles test surface | Screensaver mode regression = pixel-diff gate (Phase 10) |
| Feature creep vs calm identity | Screensaver stays default; arcade is opt-in |

## 6. Decisions (answered 2026-12-05)

1. **Drive model**: autopilot default + manual drive toggle. ✅
2. **Audio**: backlog (not v3 core). ✅
3. **Rivals/positions**: in scope for v3 now. ✅
4. **Default mode**: screensaver, with a switch to arcade (auto-driven chase
   view + HUD). ✅
5. **Easter eggs**: mostly generic puns, with a few portfolio references
   (GONZHOME / LAUNCHPAD / PNPDAILY as billboard "sponsors"). ✅