# Chillwave Road

A hypnotic, browser-based 16-bit-style driving screensaver: an endless
pseudo-3D highway toward a perpetual pixel-art city, with a simulated
day/night cycle. Built from `endless_drive_build_spec_v2.md` (the spec is the
source of truth). TypeScript + Vite + Canvas 2D, all artwork generated
procedurally at runtime — no external assets, fonts, or network requests.

**Status: complete for now (milestone close).** Feature-complete through
Phase 13.3 (dashboard truth, engine audio, track rotation), arcade nitro,
color themes T1–T3 (chillwave / cyberpunk / neon / retro), four camera rigs
(chase / heli / trackside / drone), lane-holding autopilot, and a macOS
`.saver` screensaver build. Two drive modes: **Screensaver** (default, the
locked v2 experience) and **Arcade** (opt-in: player car, traffic with real
contact physics, rivals, laps, HUD, weather). All acceptance checks are
verified by the QA harness; see the QA table below and the full phase ledger
in [docs/STATUS.md](docs/STATUS.md). What remains is optional only (vaporwave
theme; secondary-display saver quirks — see Known limitations).

**Play it live:** <https://mgonzalvez.github.io/chillwave-road/> — no
install needed; the PWA also works offline after the first load.

## Run

```bash
npm install
npm run dev       # http://localhost:5173
npm run test      # vitest unit tests (projection, route, seeded RNG, math)
npm run build     # static output in dist/
npm run preview   # serve the built site
```

Dev-only visual verification helpers (use a cached Playwright chromium):

```bash
npm run shot -- --wait 1200 --shots 3 --interval 1500 --debug   # screenshots
npm run shot -- --query "dist=153400" --out shots/seam           # loop-seam QA frame
npm run shot -- --query "clock=fixed&time=19:15" --out shots/dusk # time-of-day QA frame
node scripts/smoke.mjs                                          # controls smoke test
```

## Controls

- **Space** — pause / resume
- **F** — browser fullscreen (requires a user gesture)
- **P** — photo mode: clean frame for screenshots (UI hidden, clock frozen)
- **S** — pin the settings panel open; **Esc** — close it (focus returns to
  the canvas); the panel's first control takes focus on open
- **Drive mode** (settings): *Screensaver* keeps the locked v2 road-only
  view; *Arcade* adds the player car. With **Manual drive** checked, arrows /
  W A D steer and throttle; otherwise an autopilot follows the lanes and
  avoids slower traffic
- **N** / **Shift** — hold for the nitro boost (arcade only): a cyan HUD
  gauge plus a bottle button in the **lower left** (kept clear of the
  settings panel); drains, refills, and cuts out if held through empty
- **Camera** (settings): Chase (default), Heli (raised racing view),
  Trackside (broadcast angle) or Drone (true overhead map view);
  **Arcade car** (settings): body colour (the drone marker is duotone —
  outline + racing stripe — so the hero reads against traffic)
- Move the pointer — reveals the settings panel; it auto-hides after ~3 s
  (stays open while the pointer is inside it)
- `?debug=1` URL parameter — FPS / distance / speed / city-shift / clock overlay
- Engine audio (settings, off by default): procedural hum tracks the car in
  arcade mode; armed on the first click/keypress per autoplay policy
- `?dist=`, `?time=`, `?clock=`, `?daylen=`, `?mode=arcade|screensaver`,
  `?course=`, `?weather=`, `?rot=off|auto`, `?theme=chillwave|cyberpunk|neon|retro`,
  `?cam=chase|heli|trackside|drone`, `?paused=1` — QA hooks
  (`paused=1` freezes the sim from frame one — the only valid baseline for
  pixel-diff identity gates; see `scripts/paused-shot.mjs`)

## Scenery (v3 Phase 7)

Roadside trees in three sizes and billboards with original pixel-font puns
(GONZ COLA — MORE PIXEL! · KERNING & SONS — TRACKING 1991 · …) plus rare
easter-egg signs referencing the portfolio (GONZHOME / LAUNCHPAD / PNPDAILY).
Trees and billboards crossfade between day and night variants with the
lighting cycle. The Road select offers four designed circuits (see gallery
below), each driving both the 3D bends and the HUD route map.

Settings (speed, day length, time mode, time-of-day scrubber, course, detail,
target fps, stars/clouds/city-lights/CRT, traffic density, drive mode, weather,
theme, track rotation) persist in localStorage and survive corrupt or blocked
storage.

Ambient traffic: 0–12 vehicles (sedan, coupe, hatch, pickup, van, semi, bus in
eight colors; default 10) with car-following and lane changes; taillights glow
at night. Density changes keep a stable subset of the same vehicles. The
`?debug=1` overlay shows a live `traffic` count.

## Reduced motion

With `prefers-reduced-motion: reduce` the scene starts still and the panel
shows an opt-in note; resuming records the choice and starts the animation.

## Architecture

- `src/math/projection.ts` — pure pseudo-3D projection (unit-tested)
- `src/world/route.ts` — seamless looping route; markings derive from world
  distance and are continuous across the loop seam (unit-tested)
- `src/world/terrain.ts` — seeded, seamless sinusoid elevation profiles
- `src/world/courses.ts` — four designed top-down loops; curvature is derived
  from the map (no RNG curvature walk), so the map IS the loop
- `src/world/traffic.ts` — ambient traffic: car-following, lane changes,
  occlusion-correct bucketing
- `src/sim/carPhysics.ts` + `src/sim/collisions.ts` — arcade player physics
  and contact resolution, pure and deterministic (unit-tested)
- `src/render/themes.ts` — color-theme keyframe sets (chillwave / cyberpunk /
  retro) sampled through the same palette machinery
- `src/world/features.ts` — world-position-bound roadside descriptors
- `src/render/road.ts` — row-rasterised segment strips (`fillRect` only, so
  pixel edges stay hard and crisp at any scale)
- `src/render/roadside.ts` + `src/render/sprites.ts` — depth-scaled pixel
  sprites, occluded correctly by hills
- `src/sim/clock.ts` — simulated / fixed / system clock; day/night cycle runs
  independently of road speed
- `src/settings.ts` + `src/controls/storage.ts` — validated settings model and
  guarded localStorage persistence
- `src/controls/settings.ts` — the full keyboard-operable settings panel
- `src/render/palette.ts` — 8 clock anchors, piecewise interpolation, midnight
  wrap; drives sky, road, ground, and skyline silhouettes
- `src/render/skyline.ts` — three parallax city layers (hills / far / mid)
  on offscreen canvases; seeded, seam-continuous curvature-driven parallax;
  window masks precomputed and blitted with the night glow factor
- `src/render/renderer.ts` — layer order: sky → skyline → road → roadside
- Logical resolution 384×216, integer-scaled nearest-neighbour fit; the
  canvas never renders at native display resolution.

## Deploy

`npm run build` emits static assets with a relative base, so one build works
at a domain root or a GitHub Pages subpath. For a project subpath override:

```bash
BASE_PATH=/chillwave-road/ npm run build
```

A GitHub Actions Pages workflow lives at `.github/workflows/pages.yml`
(build with Node 24 + `npm ci`, deploy via the `github-pages` environment).
Before shipping, verify both paths and the absence of external references:

```bash
node scripts/verify-deploy.mjs
```

## macOS screensaver

`scripts/build-saver.sh` builds **Chillwave Road** as a legacy `.saver`
bundle (the loader that still serves Aerial.saver and friends on modern
macOS) and installs it to `~/Library/Screen Savers`: a tiny Swift
`ScreenSaverView` hosts the built site in a WKWebView served through a
custom scheme handler (ES modules can't load over `file://`). The web app
owns all animation; the screensaver runs in the default screensaver mode.

```bash
npm run build && ./scripts/build-saver.sh   # rebuild + install
./build/saver-selftest "$HOME/Library/Screen Savers/ChillwaveRoad.saver" out.png
                                            # headless render proof
```

Then pick it in System Settings → Screen Saver.

**Arcade mode** is opt-in via a marker file (the engine's own store is
separate from the browser's, so this is the toggle):

```bash
SAVER="$HOME/Library/Screen Savers/ChillwaveRoad.saver"
touch "$SAVER/Contents/Resources/arcade-mode"   # on: autopilot race
rm     "$SAVER/Contents/Resources/arcade-mode"   # off: locked screensaver
```

Re-running `build-saver.sh` preserves the marker across reinstalls.

**Known limits:** the System Settings *Preview* pane may show a still frame
(the engine does not animate preview windows — `animateOneFrame` only runs
in a real saver session). **Secondary displays are unreliable on this host**
and not fixable from the bundle: the unified log shows the legacy engine
marking the saver page non-visible ~0.3 s after init on the secondary
display, after which WebKit tears down rendering resources (black). The
built-in display animates because its page keeps compositing and the 60 Hz
`__cwrTick` pump drives it regardless. For a multi-display setup, the robust
screensaver is a fullscreen browser window per display pointed at the live
site (the PWA hides its UI and runs the day/night cycle); the deprecated
legacy `.saver` API is simply not a multi-display platform.

## QA harness

| Command | What it proves |
|---|---|
| `npm test` | 247 unit tests: projection, route seams, terrain continuity, skyline parallax, palettes, themes, clock, settings sanitisation, lap tracking, route-map closure, HUD gauge math, finish-band gating, course geometry, collision invariants, nitro, track rotation |
| `node scripts/smoke.mjs` | 67 browser checks: playback/pause, panel reveal+auto-hide+pin, persistence across reload, reduced-motion opt-in, flicker-free pause, resize aspects, background-tab resume, arcade HUD content, lap counting across the seam, finish-furniture visibility, `POS 1/5` at the grid, rotation seam advance, nitro fire/drain/refill, per-theme frame differentials (cyberpunk / retro / neon), camera-rig + car
customisation gates, nitro bottle/panel overlap guard, zero console errors |
| `./scripts/gate-check.sh` | one-command screensaver identity gate: paused captures vs `shots/gatecheck-*.png` baselines (first run writes them) |
| `node scripts/endurance.mjs --minutes 3` | long-run stability: monotonic distance (no resets), flat heap, playable fps; captures start/mid/end screenshots |
| `node scripts/verify-deploy.mjs` | dist loads at root and Pages-style subpath; no external URLs in built assets |
| `node scripts/shiftcheck.mjs` | skyline parallax stays bounded and seam-continuous across the whole loop |
| `node scripts/overlap-audit.mjs` | 60 s autopilot + 60 s manual drive: no sustained player/traffic sprite interpenetration (ghosting guard) |
| `node scripts/paused-shot.mjs` | deterministic paused capture for stash-and-diff identity gates (self-checks the sim is frozen first) |

Runtime diagnostics: `window.__cwrVehicles` (vehicle screen rects),
`window.__cwrContacts` (rear/side contact state + counts),
`window.__cwrPlayerRect`, `window.__cwrLaps` (live lap tracker),
`window.__cwrHud` (drawn/kph/lap), `__cwrNitro` (charge/active/held/flame).
Full project status: [docs/STATUS.md](docs/STATUS.md).

## Gallery

| Sunrise | Midday |
|---|---|
| ![sunrise](docs/phase-sunrise.png) | ![midday](docs/phase-midday.png) |

| Night | After 12 loops + 60 day cycles |
|---|---|
| ![night](docs/phase-night.png) | ![endurance](docs/phase-morning-after-endurance.png) |

### Arcade mode (v3 Phase 9)

| Autopilot chase view | Manual drive: brake lights + lean |
|---|---|
| ![arcade cruise](docs/p-arcade-cruise.png) | ![arcade brake](docs/p-arcade-brake.png) |

Screensaver mode is byte-identical to the pre-Phase-9 build — verified by
stashing the change and diffing a paused capture across the boundary.

### Nitro (arcade)

![Nitro boost: cyan HUD gauge, lit bottle button, 230 km/h](docs/p-nitro.png)

Hold **N** / **Shift** or the bottle button: boost target is cruise ×1.3 with
rear pixel flames, a segmented cyan HUD gauge, and a DOM bottle that shows the
charge (bottom left, clear of the settings panel). Drains in ~2.6 s, refills
in ~8 s, and a bottle held through empty never auto-fires.

### Color themes

| Chillwave | Cyberpunk | Neon | Retro |
|---|---|---|---|
| ![chillwave](docs/p-theme-chillwave.png) | ![cyberpunk](docs/p-theme-cyberpunk.png) | ![neon](docs/p-theme-neon.png) | ![retro](docs/p-theme-retro.png) |

Same dusk moment, four keyframe palettes sampled through the same palette
machinery: chillwave is the default v2 look; cyberpunk is a perpetual
light-polluted night with magenta markings; neon is the synthwave grid-era
wash (indigo sky, hot-pink horizon, cyan lanes, magenta centre line);
retro is a warm 8-bit wash. The choice persists and tints the live HUD text
(dial faces bake no accent).

### Courses, rivals, weather, gauges (v3 Phase 11)

| Race: POS counter + rival name tags | Hairpin Hollow on the map |
|---|---|
| ![race](docs/p11-race.png) | ![course](docs/p11-course-hairpin.png) |

| Dashboard gauges | Fog |
|---|---|
| ![gauges](docs/p11-gauges.png) | ![fog](docs/p11-fog.png) |

Four named circuits (Sunset Sprint, Hairpin Hollow, Canyon Carousel, Neon
Grid) replace the old road profiles: each is a designed top-down loop that
drives both the 3D bends and the map. Four named rivals race you (POS n/m,
name tags, never recycled), the gauges are pre-rendered SNES-style dial
faces, and weather adds fog and rain (default clear).

### Race furniture + HUD (v3 Phase 10)

| Start/finish gantry (day) | The same seam at night |
|---|---|
| ![arcade seam day](docs/p10-arcade-seam.png) | ![arcade seam night](docs/p10-arcade-seam-night.png) |

| Driving HUD: speedo, tach, map, lap strip | |
|---|---|
| ![arcade driving](docs/p10-arcade-driving.png) | |

Checkered band + FINISH gantry at the loop seam, lap counter with persisted
best lap, toggleable speedometer / tachometer / route-map inset, and a lap
strip — all arcade-only. Screensaver mode stays byte-identical (paused
capture diffed day + night across the Phase 10 boundary).

### Camera rigs + custom car

| Trackside (broadcast) | Heli (raised) |
|---|---|
| ![trackside](docs/p-camera-trackside.png) | ![heli](docs/p-camera-heli.png) |

| Drone (overhead) |
|---|
| ![drone](docs/p-camera-drone.png) |

Four rigs: chase (the locked default), heli (camera ×2.2 for a top-down
racing view), trackside (fixed shoulder pan — the road sweeps past the
camera, very Top Gear) and drone (a true overhead view: the designed
course loop drawn as a north-up scrolling ribbon — a fixed track the cars
move along, drawn as top-down car markers oriented with the track, with the
player marker in its true lane, duotone — outline + white racing
stripe over dark glass — so the hero reads at a glance against traffic). The hero
coupe takes a body colour from the settings panel.

## Known limitations

- The 1 px yellow centre line reads "stepped" at some distances — inherent
  to pixel rasterisation; revisit if it looks noisy.
- PWA ships as manifest + generated icons + service worker (network-first
  navigations, cache-first hashed assets); install needs a secure context and
  one online load.
- The PLAN_V3 extras list is fully closed (cameras, car colour, headlights,
  rivals, weather, audio, photo mode, PWA). Prettier is deliberately skipped:
  the codebase is hand-wrapped and a formatter would churn the whole repo.