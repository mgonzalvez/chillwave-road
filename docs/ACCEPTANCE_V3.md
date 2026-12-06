# Chillwave Road — v3 Acceptance (Arcade Addendum)

Maps every PLAN_V3 feature to the gate that proves it. Updated at the end of
Phase 11; supersedes the v2 acceptance doc for v3 features (the v2 doc still
governs the screensaver-era invariants it lists).

## Locked v2 decisions (still true)

| Decision | Gate |
|---|---|
| Road-only camera in screensaver (no player car, no HUD) | smoke: `screensaver: HUD hidden`; renderer gates every arcade block on `settings.mode` |
| Calm cruise, no gameplay by default | default settings: screensaver mode, speed multiplier 1 |
| Day/night cycle independent of speed | `tests/clock.test.ts`; endurance across day boundaries |
| Integer-scaled pixel art, 384×216 logical | smoke resize checks; `image-rendering: pixelated` |
| No external assets / network requests | `verify-deploy.mjs` (no external URLs in dist) |

## v3 features

| Feature | Implementation | Gate |
|---|---|---|
| Traffic cars, distinct silhouettes, day/night | `render/vehicles.ts`, `world/traffic.ts` | Phase 8; smoke traffic presence; `tests/traffic*.test.ts` |
| Occlusion-correct traffic interleaving | bucketed per segment in the far→near pass | `tests/roadTiling.test.ts`; smoke |
| Player car physics + chase cam + lean/brake frames | `sim/carPhysics.ts`, renderer | Phase 9; `tests/carPhysics.test.ts` |
| Autopilot + manual drive | `sim/carPhysics.ts`, app input | `tests/carPhysics.test.ts`; overlap-audit manual leg |
| Contact physics (rear clamp, side push-out, phantom leader) | `sim/collisions.ts`, `world/traffic.ts` | `tests/collisions.test.ts` |
| **Hard collision resolution (no ghosting)** | `world/traffic.ts` `resolveHardOverlaps`: pairwise clamp + sweep abort + player-as-virtual-vehicle, iterated to quiescence | `tests/trafficCollision.test.ts` (4000-step invariant sims × 3 seeds); overlap-audit |
| Bitmap font + billboards + trees + easter eggs | `world/font.ts`, `world/billboardContent.ts`, `world/features.ts` | Phase 7; `tests/scenery.test.ts`; smoke tree content check |
| Curvier road | superseded by **courses** (below) | — |
| Start/finish band + gantry | `render/road.ts` finish flag, `render/gantry.ts` | smoke differential finish-furniture check |
| Laps + persisted best lap | `sim/laps.ts`, `controls/storage.ts` records key | `tests/laps.test.ts`; smoke lap-across-seam |
| **Courses (named designed circuits)** | `world/courses.ts`: waypoint loops → curvature + map | `tests/courses.test.ts` (closure, bounds, distinctness, uniform resample); per-course screenshots |
| **Rivals + position counter** | `world/rivals.ts`; HUD POS n/m; name tags | `tests/rivals.test.ts`; smoke position/name-tag checks |
| **Authentic gauges** | `render/hud.ts` pre-rendered dial faces + tapered needles | screenshot review (p11-gauges); `tests/hud.test.ts` gauge math |
| **Weather (fog / rain)** | `render/fog.ts` depth ladder + rain field | smoke differential weather checks; screenshots |
| **Headlights** | renderer headlight pools (traffic + player, night) | screenshot review (p11-headlights-*) |
| HUD: speedo / tacho / map / lap strip, toggleable | `render/hud.ts`, settings toggles | smoke HUD content + toggle persistence |
| Settings, persistence, reduced motion, CRT | `settings.ts`, `controls/*` | Phase 5 smoke; `tests/settings.test.ts` |

## Process gates (every phase)

- `npx vitest run` — unit + invariant tests (198 at Phase 11).
- `node scripts/smoke.mjs` — browser checks incl. differential content probes
  (assert pixels, not draw calls — AGENTS verification protocol).
- `node scripts/endurance.mjs` — heap/fps/distance monotonicity.
- `node scripts/verify-deploy.mjs`, `shiftcheck.mjs`, `overlap-audit.mjs`.
- Screensaver identity: arcade furniture must leave zero trace in screensaver
  mode. **Note:** the Phase 11 course refactor supersedes the pre-Phase-11
  curvature baseline (the default course's road shape differs from the old
  `gentle-winding` preset by design); the invariant now enforced is
  "screensaver carries no arcade elements" plus per-course / per-weather
  render checks. Weather defaults to `clear`, so default-setting pixels still
  match the pre-weather build exactly.

## Known limitations

- 3D bends are an impressionistic read of each circuit (tight corners are
  clipped so the shear integrator stays calm); the map shows the true shape.
- Speedometer digital readout exceeds full scale above 1× cruise
  (manual top at 2× = 480 km/h): needle pins, digits stay honest.
- Headlight pools are flat quads, not volumetric cones — pixel-art idiom.
