# Chillwave Road — Agent Guidelines

## Project overview

A hypnotic browser screensaver: pseudo-3D SNES-era highway toward a
perpetual pixel-art city with a full day/night cycle. TypeScript + Vite +
Canvas 2D, all art procedural at runtime (no external assets, fonts, or
network requests). Static site, GitHub Pages ready (relative Vite base).

Specs: `endless_drive_build_spec_v2.md` (v2 locked decisions) and
`PLAN_V3.md` (arcade addendum: mode split, traffic, cars, HUD). Build
history and milestone status: `BUILD_PLAN.md` / `PLAN_V3.md`.
Acceptance mapping: `docs/ACCEPTANCE.md`.

## Commands

```bash
npm run dev                      # http://localhost:5173
npm run build                    # tsc --noEmit + vite build → dist/
npm run test                     # vitest
node scripts/smoke.mjs           # 67 browser checks (needs a build)
node scripts/gate-check.sh       # one-command screensaver identity gate
node scripts/endurance.mjs --minutes 3
node scripts/verify-deploy.mjs   # root + subpath + no external URLs
node scripts/shiftcheck.mjs      # parallax bounds/seam
node scripts/paused-shot.mjs --query "clock=fixed&time=12:00&dist=100000" --out shots/x.png
                                 # deterministic paused capture (identity gates)
```

QA URL hooks: `?debug=1`, `?dist=`, `?time=`, `?clock=`, `?daylen=`,
`?mode=arcade|screensaver`, `?course=<id>`, `?weather=clear|fog|rain`,
`?rot=off|auto`, `?theme=chillwave|cyberpunk|neon|retro`,
`?cam=chase|heli|trackside|drone`, `?paused=1`. Arcade
nitro: hold `N`/`Shift` or the `#nitro-btn` bottle (arcade only; the
screensaver has no bottle and its pixels carry zero trace of it).

## Architecture invariants (do not break)

1. **Row tiling**: `segmentRowRange` chains `prevEnd` far→near; only the
   farthest segment may extend up to the horizon. Every segment painting
   from the horizon downward would repaint rows (and sprites) belonging to
   farther geometry. Guarded by `tests/roadTiling.test.ts`.
2. **Painter order**: per segment, far→near: `paintSegmentRows` then
   `paintSegmentSprites`. Sprites must never be drawn before nearer
   segments' ground bands.
3. **Seeded world**: all randomness via `createRng(seed)`; scenery uses a
   separate seed so posts/lamps layout is stable across feature additions.
4. **Seam continuity**: route length is a multiple of marking periods;
   curvature/elevation are C1/seamless by construction (tested).
5. **No per-frame allocation**: frames go into a reused scratch array;
   sprites are pre-rendered offscreen canvases.
6. **Screensaver mode is the default** and must stay visually identical to
   v2's locked decisions; arcade features are opt-in. Verify with the
   stash-and-diff protocol: build with and without the change, capture
   `paused=1` at a fixed clock and distance, require a byte-identical PNG.
   (`?dist=` only sets the *initial* position; unpaused captures differ by
   real-time advance and are useless as identity baselines.)
7. **Traffic interleaving**: vehicles are bucketed per segment and drawn
   inside the same far→near pass (after that segment's rows/sprites), so hill
   occlusion and depth ordering stay correct. Traffic sim is pure and
   collision-free by invariant (tested).
8. **Traffic presence**: seeds spread across the whole loop (0.02–0.98), the
   recycle pass also catches vehicles *too far ahead* (>1.15× the draw window,
   sub-pixel anyway), and distant sprites clamp to a 2px minimum (LOD) so the
   road never empties long before the draw distance. Fleet is 12; the density
   setting slices it. Smoke asserts ≥3 vehicles drawn after a drive.
9. **Sprite anatomy**: every car is rear-view pixel art with chamfered corners,
   a vertical paint ramp (sheen → mid → skirt from the body colour), gradient
   glass with a reflection streak, bumper + plate, arched wheels with hubs,
   and class personality (spoiler, bed cavity, door split, rails). World size
   = sprite pixels × per-class scale so pixels stay square; night variants
   darken the body and light the taillights (player included). Screen width
   scales with `halfW` (the road's horizontal projection scale) for traffic
   AND player — deriving traffic width from `halfH` made every traffic car
   1.78× narrower than the player at equal depth. Sizes are lane-realistic
   (sedan 280 units in a 470-unit lane ≈ 60% fill); the player matches a
   sedan's footprint with its own design.
10. **Player-car physics are pure** (`src/sim/carPhysics.ts`): renderer owns
   state, app owns manual input, module owns rules. Autopilot matches a
   *close* leader's speed only (<2200 units); lane-change triggers compare
   leader speed against **cruise**, not current speed — matching speed at
   range deadlocks the blocked test and the car never changes lanes.
11. **Bump physics** (`src/sim/collisions.ts`): rear contact = rear band AND
   mostly inside the player's lane band (speed clamps to the leader, brake
   lights stay lit); everything else with lateral overlap is a side scrape.
   The side push-out is **continuous** (SIDE_PUSH_RATE, rate-limited per
   frame) so steering into a car nudges you clear in ~0.2 s and keeps pushing
   you out — a cooldown-gated nudge let the player ghost through for the rest
   of the cooldown. The 0.6 s cooldown gates only the speed penalty + bump
   impulse. Traffic sees the player as a phantom leader (`updateTraffic`
   opts) and brakes or changes lane instead of stacking. Arcade mode drives
   the world with the player car: `app.ts` advances travelDistance by
   `renderer.playerSpeed`. STEER_RATE is 0.9 lateral/s: a tap changes lane,
   holding does not pin the car to the shoulder. QA: `window.__cwrContacts`
   (rear/side/count/lateral/speed/nearest rel+lat, mutated in place).
12. **Chase cam**: camera pans 80% of the player's lateral offset
   (`camX = lateral * roadHalfWidth * 0.8` into `paintSegmentRows`); the
   sprite keeps the remaining 20%. PLAYER_Z must project the car above the
   canvas bottom: surface y = horizonY + (cameraDepth / PLAYER_Z) * halfH,
   **clamped to `height − 18`** so steep descents (and the heli rig) never
   push the car off-screen or behind the nitro gauge. Camera rigs
   (`settings.camera`): chase (locked default), heli (cameraHeight ×2.2),
   trackside (fixed `0.9 × roadHalfWidth` pan replacing the chase pan),
   drone (orthogonal top-down renderer in `render/drone.ts` — the 3D
   pipeline is skipped entirely).
13. **Arcade furniture is arcade-only**: the finish band (`finishOn` frame
   flag), gantry, laps and HUD are gated on `settings.mode === 'arcade'`;
   screensaver frames must carry zero trace of them (identity gate). The
   gate baseline must be a `?paused=1` capture via `scripts/paused-shot.mjs`
   (it self-checks the sim is frozen): a Space-key pause lets the sim run
   ~1 s first and produces a timing-dependent, invalid baseline.
14. **HUD budget**: the cluster lives on one offscreen canvas rebuilt at
   ~10 Hz (or when dirty) and blitted once per frame; HUD state objects are
   reused scratch (no per-frame allocation). Dial faces (bezel/ticks/
   numerals/redline) are pre-rendered once; only needles + digits repaint.
15. **Fleet unification**: ambient traffic and rivals live in one array
   (`renderer.fleet`) so the hard collision pass and phantom-leader logic
   apply to rivals unchanged; screensaver fleet is ambient-only. Rivals are
   never recycled (teleporting a racer lies about the race).
16. **Leaders are nose-relative**: autopilot "traffic ahead" samples from
   `camZ + PLAYER_Z`, never `camZ`. A car between camera and nose matched by
   the player while matching the player back spirals both speeds to zero
   (observed 4 kph crawl at race start; smoke gates the regression).
17. **Courses own the geometry**: routes come from designed top-down loops
   (`world/courses.ts`); curvature is derived (clipped + adaptive smoothing)
   and the map IS the loop. There is no RNG curvature walk anymore; the
   pre-Phase-11 pixel baseline is superseded.
18. **The centreline is sampled by DEPTH, not by row**: `rowCenterX(f, u, …)`
    takes u = depth fraction (0 = near edge); `xOffN`/`xOffF` are the near/far
    edge offsets. Row-t sampling broke twice: it ran the interpolation
    backwards (per-segment sawtooth = zigzag on courses) and it ignored the
    nearClip clamp on frame 0 (bottom-row pop at non-zero camera fractions).
    Markings are drawn as ribbons (each column connects to the previous row's
    centre) so steep diagonals stay connected. Guard: `tests/roadGeometry.test.ts`
    (per-row deviation vs the true windowed integrator + no sign flips).
19. **One chase-cam convention everywhere**: `camX` (80% of player lateral)
    enters road rows, traffic, gantry and player as `-(x + camX)`, lane
    offsets at full screen scale. Traffic once lacked the term: nearby cars
    sat up to ~130px off the road and contacts no longer lined up with the
    player sprite ("cars pass through the player").
20. **Track rotation is session-local and never re-grids**: the rotation
    offset advances the *effective* course over the user's choice without
    rewriting it; `advanceCourse()` re-anchors laps on the new loop but
    leaves rivals racing (invariant 15 — teleporting a mid-race racer lies
    and drops them on the player). Only mode switches, manual course
    changes and QA `?dist=` jumps re-grid. The overlap audit's manual
    segment pins `rot=off`: twisty courses pin a top-speed manual car to
    the shoulder next to platoons the phantom-lane abort keeps bunched
    (see STATUS known limitation); the autopilot segment keeps rotation on.

## Verification protocol (learned the hard way — Phase 7 sprite wipe)

A one-line clamp applied to *every* road segment made nearer segments
repaint all rows, wiping every roadside sprite and causing flickering rows
and flattened curves. Screenshots I inspected still showed a correct scene
because I checked the wrong crops/frames. Rules that prevent a repeat:

1. **Assert content, not draw calls.** `drawImage` being called says nothing
   about pixels. Smoke tests sample the live canvas (`getImageData`) for
   expected colors (see the tree-canopy content check). `tests/paintprobe.test.ts`
   runs the real painter against a stub ctx across profiles/distances.
2. **Unit-test the invariants, not just the happy path.** Any change to
   row/segment geometry must keep `tests/roadTiling.test.ts` green
   (exact chaining, horizon floor, monotonic rowEnd, bottom coverage).
3. **Label every screenshot with the build it came from.** Unlabeled shots
   from different builds caused misattribution during the diagnosis. Name
   them `shots/<phase>-<desc>-<dist>.png` or regenerate fresh per check.
4. **On a visual regression, bisect builds, not memories.** Rebuild the
   previous commit and diff screenshots before reasoning about code.
5. **After fixing a visual artifact, re-inspect the WHOLE frame**, not just
   the region that motivated the fix (the sprite wipe was visible in the
   same screenshot that showed the fixed horizon).
6. **Clamp/constraint edits are per-instance by default.** If a constraint
   should apply to one instance (e.g. the farthest segment), say so in code
   and test both the applied and non-applied cases.

## Conventions

- Vanilla TS + Vite; no runtime dependencies; no external CDNs.
- `.npmrc` pins `registry.npmjs.org` (machine default mirror breaks CI).
- Relative Vite base (`./`) so one build works at root and Pages subpath.
- Logical resolution 384×216; never render at native display resolution.
- Personal project: commits under mgonzalvez@gmail.com only.