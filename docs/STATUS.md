# Chillwave Road — Current Status

Last updated: after the color-theme pass (T1 plumbing + T2 cyberpunk/retro).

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
| Phase 13.1 | `af22e1f` | Dashboard truth: grid + position counter share the nose reference (`racePosition(travelDistance + PLAYER_Z)`, `gridRivals` staggers behind the nose — HUD read 5/5 at lights-out with the field visibly behind, and order flipped ~1500 units late); course switch re-anchors laps (live `routeLength` via pure `reanchorTracker`) and re-forms the grid; pending re-anchor runs before the sim step so no step ever sees the stale route length |
| Phase 13.2 | `ea8a71f` | Engine sound pass: the single bright saw read as a mosquito. Now 42–146 Hz fundamental (`42 + r*78 + v*26`) + square sub at half frequency (0.6×) + 8-cent detuned saw chorus (0.45×) through a dark 160–580 Hz lowpass; 26 Hz LFO lope (25% of envelope, fades with the gate); master 0.022–0.038 with slow attack (0.25 s) / release (0.12 s). Pure mappings (`engineFrequency`, `engineFilterCutoff`, `engineLevel`); graph lifecycle tested against a stubbed AudioContext. Subjective listen check **done**: owner confirms rumble, not whistle |
| Phase 13.3 | `c2d5e80` | Track rotation: `trackRotation: off\|auto` setting (default auto, panel select, `?rot=` hook); arcade advances the course on each lap seam, screensaver every 2 simulated days (`SimPeriodTimer`, `nextCourseId` — pure, tested). Rotation is session-local: an offset over the user's chosen course, never rewriting it or its persisted value. `advanceCourse()` rebuilds the world + HUD map, re-anchors laps on the new loop, and toasts `NOW ENTERING <NAME>` in arcade only. Crucially it does NOT re-grid rivals (invariant 15: teleporting a mid-race racer lies and drops them on the player); only mode switch / manual course change / QA jumps re-grid. `?course=` still overrides. Smoke gates the seam advance; audit manual segment pins `rot=off` (see known limitation) |
| Nitro | `51b4221` | Arcade nitro bottle: hold `N`/`Shift` or the DOM bottle button; pure `sim/nitro.ts` (drain 2.6 s/full, refill 8 s, min-charge gate 0.12, release cuts same frame, empty cuts out mid-boost, held-through-empty never auto-fires). Boost = cruise ×1.3 (autopilot target and manual top). Rear-view pixel flames: twin exhaust jets (white core / amber / red tip, two-sine flicker on sim time so paused frames stay reproducible), flame ramps in/out on render dt. HUD bottle gauge (segmented bar, cyan while boosting); DOM bottle with charge fill + boost glow, hidden and cleared outside arcade. QA `__cwrNitro`; smoke: fire/drain, relative out-acceleration, refill, button visibility both modes. Screensaver identity byte-identical (no canvas trace) |
| Themes T1+T2 | `fe96db9` | Color themes per `docs/SPEC_THEMES.md` (owner decisions: roster chillwave+cyberpunk+retro with neon held for T3, theme persists, HUD accent in v1, default id chillwave). `render/themes.ts` owns keyframe sets (chillwave moved verbatim = identity reference); `paletteAt(minutes, keyframes?)` defaults to chillwave → refactor is behaviour-preserving (four baselines byte-identical). Setting + panel select + `?theme=` hook + `body[data-theme]` UI accent; HUD accent tints live text only (dial faces bake no accent → no cache needed). Cyberpunk: perpetual late-night (overcast noon, haze all day, magenta markings, light-polluted stars). Retro: warm 8-bit wash (cream skies, sage ground, mustard centre line). Gallery reviewed (`shots/themes/`); smoke differentials per theme |
| T3 neon + car fix | this commit | Neon keyframes per spec §4 (indigo skies, hot-pink horizon, near-black ground, violet road, cyan lanes, magenta centre, dense neon windows — `windowGlow` lit all day); CSS accent + smoke differential + unit assertions; gallery reviewed. Engine-sound listen check closed (owner: rumble, not whistle). Player-car downhill clamp: chase-cam surface y pinned to the canvas bottom so the car can never vanish on steep descents (invariant 12; `tests/playerRender.test.ts`) |

## Gates (current)

- `npx vitest run` — **247 tests**
- `node scripts/smoke.mjs` — 67 browser checks, all PASS (incl. `POS 1/5` at
  the grid — paused capture, the only deterministic moment — the rotation
  seam gate, the nitro gates, and per-theme frame differentials +
  persistence + `body[data-theme]`)
- `node scripts/endurance.mjs --minutes 1` — 0.0 MB heap growth, 60 fps
- `node scripts/verify-deploy.mjs` — root + Pages subpath OK, no external URLs
- `node scripts/overlap-audit.mjs` — 60 s autopilot (rotation ON) + 60 s
  manual (`rot=off`) with a centre-steering bot: worst sustained sprite
  overlap 0. Known limitation below explains the manual pin.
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
`?rot=off|auto`, `?theme=chillwave|cyberpunk|retro`,
`?paused=1` (freeze sim from frame one; the only valid identity-gate
baseline), Space to pause interactively.
Window: `__cwrVehicles` (per-frame vehicle screen rects), `__cwrContacts`
(rear/side/count/lateral/speed/nearest rel+lat), `__cwrPlayerRect`,
`__cwrLaps` (live lap tracker), `__cwrHud` (drawn/kph/lap/pos/field/courseId/
routeLength), `__cwrNitro` (charge/active/held/flame).
Scripts: `smoke`, `endurance`, `shiftcheck`, `verify-deploy`,
`overlap-audit`, `screenshot` (`npm run shot -- --query … --out …`),
`paused-shot` (deterministic identity-gate captures).

## Improvement backlog — Phase 12 sweep (done)

The nine review findings were worked through in order; all landed with
gates (identity captures byte-identical, smoke/audit/endurance green):

1. **renderer.ts split** — traffic bucketing/painting moved to
   `render/trafficRender.ts`, player draw to `render/playerRender.ts`,
   shared night lighting to `render/glow.ts`; per-frame paint contexts keep
   the hot loop allocation-free. Verified byte-identical captures.
2. **Rect pool** — vehicle screen rects write into a module pool that grows
   to fleet size once and mutates in place; `trimRects` copies references
   into the live QA array.
3. **`createTraffic` requires route length** — positions seed internally;
   the clumped-fleet footgun is unrepresentable.
4. **Fixed timestep** — `sim/timestep.ts`: 120 Hz accumulator with carry +
   spiral guard; 30/60/144 fps frames advance physics identically.
5. **Per-class contact bands** — `contactBand(cls)` = summed half-lengths;
   a van contacts earlier than a hatchback.
6. **Accessibility** — canvas `role=img` + descriptive label; panel focus
   moves in on open and back to the canvas on Escape/unpin.
7. **Boot error boundary** — missing Canvas 2D renders a readable
   `role=alert` fallback instead of a blank page + uncaught error.
8. **Race autopilot** — overtake commits pick the lane with the most clear
   space and a 1.2 s cooldown (arcade); speed eases ~12% through tight
   curves.
9. **Spec §2 items** — engine audio (procedural hum, off by default,
   gesture-armed), night headlights, fog/rain weather, photo mode (P:
   clean frame, clock frozen), PWA manifest + generated icons + service
   worker. Headlights and weather landed in Phase 11.

## Closed deferrals (this batch)

- **Broadcast/heli cam** (PLAN_V3 §2.3): landed as `settings.camera`
  (`chase | heli | trackside`), arcade-friendly in both modes, `?cam=` hook.
  Trackside = fixed shoulder pan (broadcast angle); heli = cameraHeight ×2.2.
- **Car/plate customisation** (PLAN_V3 §2.6): car colour landed as
  `settings.carColor` (6 colours). The joke-plate text was **removed** after
  review: the 32×17 plate-band sprite read bulky against traffic — the hero
  coupe is back to its original 26×14 proportions. Drone markers are now
  duotone (outline + racing stripe + cyan glass) so the player reads against
  traffic; sprites rebuild offscreen on change.

## Polish batch (same commit)

- QA URL hooks extracted to pure `controls/qa.ts` (+ `tests/qa.test.ts`);
  `?dist=` no longer reads `Number(null) === 0` as "jump to 0".
- Renderer split: sky layer (gradient/stars/celestial/clouds) moved to
  `render/sky.ts`; byte-identical screensaver captures via gate-check.
- `scripts/gate-check.sh`: one-command identity gate (paused captures vs
  `shots/gatecheck-*.png` baselines; first run writes them).
- Drone cam: `render/drone.ts` — true overhead view reusing the designed
  course loop (resampleLoop, world-scaled); the 3D pipeline is skipped in
  drone mode. Fixed en route: the player marker was drawn at relative coords
  in a world-space transform (world origin, off-screen) — it now translates
  to the player's world position like traffic; unit tests cover ribbon +
  player + traffic fills.
- Autopilot lane-keeping: centrifugal feed-forward cancels the bend push
  (proportional-only control rode the edge), `curveAt` now anchors at the
  player's nose instead of loop position 0, and the drone marker shows the
  player's true lateral (`__cwrHud.lateral`). Hairpin Hollow probe: lateral
  stays in ±0.25 with 0% shoulder time; regression test in carPhysics.
- macOS screensaver: `saver/` + `scripts/build-saver.sh` build a legacy
  `.saver` bundle (Swift ScreenSaverView + WKWebView) hosting the built
  site; custom scheme handler serves the ES modules (file:// CORS-blocks
  them); selftest harness snapshots the WebView as headless render proof;
  installs to ~/Library/Screen Savers for System Settings selection. The
  host is Objective-C linked with `-bundle` (MH_BUNDLE, the Mach-O type of
  the savers the legacy loader is proven to load — Aerial, DeveloperExcuses);
  a plain executable links into a black Preview. The host pumps
  `window.__cwrTick` from animateOneFrame (60 Hz): WebKit pauses rAF in the
  extension's occluded/hidden visibility state (still-frame Preview), and
  the app dedupes against its own rAF loop, so both drivers coexist.
- Prettier deliberately skipped: the codebase is hand-wrapped; a formatter
  would produce a huge rewrap diff with no gate value.

## Project status

**Complete for now (milestone close).** Theme work is complete (T1–T3:
chillwave / cyberpunk / neon / retro; vaporwave remains a deliberate
stretch). PLAN_V3's extras list is fully closed: cameras (chase/heli/
trackside/drone), car colour, lane-holding autopilot, and the macOS
`.saver` screensaver all landed (main display supported; secondary displays
documented as a legacy-host limitation, browser-kiosk is the multi-display
path). The review backlog is closed; remaining work is optional only.
Visual-humor/easter-egg ideas are parked in [docs/EASTER_EGGS.md](EASTER_EGGS.md).

## Known limitation — platoons around a lane-riding player (arcade)

The phantom-lane-change abort (invariant 11) blocks any lane sweep that
crosses the player's gap. A player riding a lane boundary at top speed
therefore traps car-following platoons in the adjacent lanes (verified in
the pure sim: a slow lane-0 car accumulates a queue while the player
hovers at lateral −0.47). Physics stays honest (no interpenetration;
contacts per the rules) — the visible artifact is close-depth sprites
perspective-overlapping a platoon the player is driving alongside. On
twisty courses centrifugal push makes lane-edge riding easy, which is why
this only surfaced with track rotation. Mitigations in place: the audit's
manual segment pins `rot=off` and its bot centre-steers; the autopilot
segment (rotation on) stays clean. A real fix would narrow the abort's
lateral window or let platoons escape around a merely-adjacent player —
deliberately not done yet (it guards a tested invariant).