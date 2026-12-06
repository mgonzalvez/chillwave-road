# Chillwave Road — Current Status

Last updated: after the Phase 11 pass (rivals, courses, weather, gauges).

## What this is

A self-contained 16-bit-style driving screensaver: pseudo-3D highway toward a
perpetual pixel-art city. TypeScript + Vite + Canvas 2D, zero runtime deps,
all art procedural. Logical resolution 384×216, integer-scaled
nearest-neighbour. Two modes:

- **Screensaver (default)** — the locked v2 experience: road-only camera,
  perpetual city, calm cruise, day/night cycle, settings, CRT overlay.
  Verified byte-identical across mode-gated feature commits (stash-and-diff
  protocol, see AGENTS.md).
- **Arcade (opt-in)** — player car with chase camera, manual drive (arrows /
  W A D) or autopilot, traffic with real contact physics.

## Phase ledger

| Phase | Commit | Delivered |
|---|---|---|
| 1 | `9a6008b` | Projection, seamless route, row-raster renderer, app shell, debug overlay, screenshots |
| 2 | `fd57b57` | C1 curvature + sinusoid terrain, two-pass renderer, posts/lamps, `?dist=` |
| 3 | `eb818c2` | Three parallax skyline layers, curvature-driven shift, `shiftcheck` |
| 4 | `e0aaef9` | Simulated day/night: 8 clock anchors, sun/moon/stars/clouds/haze, lit windows |
| 5 | `03d26f4` | Settings panel, validated + guarded storage, reduced-motion opt-in, CRT |
| 6 | `a5ac210` | Acceptance doc, endurance + deploy verify, Pages workflow, gallery |
| 7 | `3c8edeb` | Bitmap font, billboards (puns + easter eggs), trees, curvy profile |
| hotfix | `9862fb1`, `0e6a666` | Sprite-wipe regression fix + guardrail tests |
| 8 | `93676de`…`0566885` | Traffic sim (7 classes × 8 colours, day/night), car-following, occlusion-correct interleaving, presence fixes |
| 9 | `3bb2fe7` | Player car: pure physics, chase camera, lean frames, brake lights, autopilot/manual |
| restyle | `60f6a5c` | Rear-view sprite anatomy for every class + night variants; traffic presence (spread seeds, far-ahead recycle, LOD clamp, fleet 12) |
| bump | `8236783`, `0c34927` | Contact resolution (rear clamp, side scrapes), traffic phantom-leader, arcade world speed = player, width parity (`halfW`), lane-realistic sizes |
| hardening | `cc2d7f1` | Depth-ordered player draw, in-flight lane-change abort, wider autopilot abort window, faster side push-out, overlap-audit script |
| Phase 10 | `61556ac` | Start/finish: checkered band + FINISH gantry at the seam; laps: pure tracker, lap counter + persisted best lap; HUD: speedometer, tachometer (fake gearbox), top-down route map, lap strip — all arcade-only, 10 Hz offscreen rebuild; settings: three HUD toggles (hidden outside arcade), `?mode=`/`?paused=1` QA hooks, records storage; paused-shot capture harness with frozen-sim self-check |

| Phase 11 fixes | this commit | Projection unification: chase-cam camX now enters traffic/gantry/player (cars were off-road and contacts misaligned); centreline sampled by depth (reversed-interpolation sawtooth + frame-0 clamp pop fixed); markings as connected ribbons; course curvature clips + city-sway scales retuned; roadGeometry invariant tests |
| Phase 11 | `1cf6264`…HEAD | Collision hardening (hard pairwise resolution, no ghosting); courses (4 named designed circuits replace road profiles; map = designed loop); rivals + position counter + name tags (fix: leader-match deadlock from camZ-relative sampling); authentic pre-rendered dial faces; weather fog/rain; night headlight pools; v3 acceptance doc |

## Gates (current)

- `npx vitest run` — **206 tests**
- `node scripts/smoke.mjs` — 39 browser checks, all PASS
- `node scripts/endurance.mjs --minutes 1` — 0.0 MB heap growth, 60 fps
- `node scripts/verify-deploy.mjs` — root + Pages subpath OK, no external URLs
- `node scripts/overlap-audit.mjs` — 60 s autopilot + 60 s manual with steer
  taps: worst sustained sprite overlap 0 (transient scrape clips ≤0.3 during
  deliberate side contact, cleared by the push-out)
- **Screensaver identity** — arcade furniture (finish band, gantry, HUD,
  rivals, chase cam) leaves zero trace in screensaver mode (smoke asserts
  `__cwrHud.drawn === false`). The pre-Phase-11 pixel baseline is superseded
  by the course refactor (default road shape differs by design); weather
  defaults to `clear`, so default pixels still match the pre-weather build.
  Capture protocol: `node scripts/paused-shot.mjs --query … --out …`
  (self-checks the sim is frozen; Space-key baselines are invalid; the
  harness picks a random port per run because a stale preview server on a
  fixed port once produced a phantom regression). When a gate fails,
  re-capture both sides back-to-back on fresh servers before blaming the
  code. Current baselines: `shots/gate-baseline-*.png` (captured twice,
  byte-identical).

## Collision model (summary)

`src/sim/collisions.ts`, pure and deterministic:

- Player sits `PLAYER_Z` (1500) ahead of the camera; depth and lateral offset
  are compared against combined half-widths × 0.85 forgiveness.
- **Rear lead** = within `CONTACT_LONG` (460) ahead *and* mostly inside the
  player's lane band: speed clamps to the leader's, brake lights stay lit,
  one bump impulse per 0.6 s cooldown.
- **Side scrape** = any lateral overlap: continuous rate-limited push-out
  (2.2 lane-fractions/s) so overlap clears in ~0.2 s and keeps clearing while
  you steer in; speed penalty + bump on the cooldown only.
- Traffic sees the player as a phantom leader (`updateTraffic` opts): brakes,
  changes lane away, never treats the player's lane as clear, and **aborts a
  lane change already in flight** when the player occupies the gap.
- The player is painted inside the far→near depth loop at its own bucket, so
  vehicles closer than the chase distance occlude it (no top-draw ghosting).
- `dt` is clamped to 0.05 s app-side, so a frame can never skip the contact
  band at top speed (max closing × dt ≈ 312 < 460).

## Race furniture + HUD (summary, Phase 10)

All arcade-gated; screensaver rendering carries no trace of it (identity
gate above):

- **Finish band** (`render/road.ts`): `finishOn` flag on the seam segment
  (segIdx 0) only when `finishLine` is on; the checker is painted inside the
  existing row loop over every marking, cell rows anchored to world distance
  (no shimmer). Tiling invariants untouched (tested).
- **Gantry** (`render/gantry.ts`): pre-rendered 96×34 sprite (posts, FINISH
  beam, checkered edge), drawn at the seam frame's near edge, before that
  bucket's traffic so cars pass under the banner.
- **Laps** (`sim/laps.ts`): pure tracker; crossing = floor(travelDistance /
  routeLength) increment; multi-skip counted; best lap persisted separately
  from settings (`chillwave-road.records.v1`) so Restore defaults can't wipe
  it. Mode switch re-anchors the session (laps restart, best survives).
- **HUD** (`render/hud.ts`): one offscreen canvas rebuilt at ~10 Hz (or on
  dirty), blitted once per frame; no per-frame allocation. Speedo (0–240,
  full scale = manual top speed), tacho (6-gear fake box, redline ticks),
  map (`world/routeMap.ts`: heading-integrated polyline, residual gap spread
  linearly so the circuit closes exactly — tested), lap strip.
- **QA**: `window.__cwrLaps` / `__cwrHud`, `?mode=`, `?paused=1`,
  `scripts/paused-shot.mjs` (self-checks the sim is frozen before capture —
  a Space-key baseline silently invalidates identity gates).

## QA hooks

URL: `?debug=1`, `?dist=N`, `?time=HH:MM`, `?clock=simulated|fixed|system`,
`?daylen=N`, `?mode=arcade|screensaver`, `?course=<id>`, `?weather=clear|fog|rain`,
`?paused=1` (freeze sim from frame one; the only valid identity-gate
baseline), Space to pause interactively.
Window: `__cwrVehicles` (per-frame vehicle screen rects), `__cwrContacts`
(rear/side/count/lateral/speed/nearest rel+lat), `__cwrPlayerRect`,
`__cwrLaps` (live lap tracker), `__cwrHud` (drawn/kph/lap).
Scripts: `smoke`, `endurance`, `shiftcheck`, `verify-deploy`,
`overlap-audit`, `screenshot` (`npm run shot -- --query … --out …`),
`paused-shot` (deterministic identity-gate captures).

## Improvement backlog (review findings, not yet done)

1. **`renderer.ts` is the largest module (~700 lines)** — scene assembly,
   traffic bucketing/painting, player draw and settings application all live
   there. Split into `scene.ts` / `trafficRender.ts` / `playerRender.ts` when
   the next feature forces a touch; not worth churning now.
2. **`lastVehiclePositions` allocates per vehicle per frame.** Endurance shows
   0.0 MB growth (young-gen collection), but a reused pool of rects is free.
3. **`createTraffic` leaves `pos` in [0,1)** until `seedPositions()` runs —
   documented, but a caller that forgets gets a clumped fleet. Consider
   requiring the route length at construction.
4. **No fixed-timestep substepping.** Safe today via the 0.05 s dt clamp; if
   physics ever needs sub-frame resolution (e.g. finer contact bands), add a
   120 Hz accumulator in the renderer sim block.
5. **Rear contact uses a fixed 460-unit band** rather than per-class vehicle
   lengths; a pickup and a van share one contact range.
6. **Accessibility**: the canvas has no `aria-label`; the settings panel traps
   no focus order beyond native tab order. Cheap wins before any public launch.
7. **No boot error boundary**: a missing Canvas 2D context throws at boot with
   a blank page; a one-line fallback message would degrade gracefully.
8. **Autopilot is conservative** (matches cruise, changes lane around slow
   leaders). Deliberate for a screensaver; arcade "race" behaviour (overtake
   attacks, speed selection per curve) belongs with Phase 11 rivals.
9. **Deferred spec §2 items**: engine audio (highest user value, deferred per
   decision 2), night headlights, fog/rain weather, broadcast/heli cam,
   photo mode, car/plate customisation, PWA manifest.

## Open phases

None committed. Phase 12 candidates (in rough order of value):

- renderer.ts split (backlog #1) — Phase 11 touched it twice; the touch is
  overdue, not avoided.
- Audio (spec §2.4), photo mode, car/plate customisation, PWA manifest.
- Autopilot "race" behaviour (backlog #8): rivals now exist; overtake
  attacks / per-curve speed selection still ahead.
- Per-class contact bands (backlog #5) now trivial with VEHICLE_WORLD_L.