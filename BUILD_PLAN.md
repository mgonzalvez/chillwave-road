# Chillwave Road — Build Plan

Spec: `endless_drive_build_spec_v2.md` (source of truth). Built clean-room from the spec alone; no external reference implementations.

## 0. Locked constraints (guard against drift)

1. **Road-only camera** — no car, cockpit, HUD gauges, or dashboards. The settings panel is the only UI, and it auto-hides.
2. **Perpetual city** — skyline visible in every phase, never arrived at, never swapped.
3. **Calm cruise** — default speed 1.0× is slow; gentle bends only; no shake/strobe.
4. **Static browser app** — TS + Vite + Canvas 2D, GitHub Pages subpath-ready, zero runtime deps/CDNs/telemetry.

Priority order for tradeoffs (from spec §2): road motion → skyline → lighting → performance → settings/extras.

## 1. Scaffold (day 0)

- `package.json` with `dev`, `build`, `test`, `preview` scripts; Vitest for tests.
- Commit a `.npmrc` with `registry=https://registry.npmjs.org` (portfolio SOP — the machine's default registry breaks CI).
- `tsconfig.json` (strict), `vite.config.ts` with `base: process.env.BASE_PATH || './'` (relative base works for both `/` and Pages subpath per portfolio conventions).
- `index.html` (minimal shell + `<canvas>`), `src/styles.css` (dark bg, no scrollbars, optional CRT overlay via CSS, off by default).
- Git init, remote `mgonzalvez/chillwave-road` (name TBD), identity mgonzalvez@gmail.com.

## 2. Module architecture (matches spec §12, kept flat/small)

```
src/
  main.ts            — bootstrap, error guard, ?debug=1 hook
  app.ts             — owns state, RAF loop, dt clamp (≤50ms), visibility pause
  config.ts          — DEFAULTS (spec §17) + typed Settings shape
  math/interpolation.ts — lerp, easing, clamp, palette color lerp (avoid RGB mud)
  math/projection.ts  — project(worldX, worldY, worldZ) → screen x,y,w  (pure, testable)
  world/seededRandom.ts — mulberry32/PRNG (seed 1992)
  world/route.ts       — segment list {length, curve, hill, roadside}, seamless loop,
                         seeded generation with curve/slope continuity constraints
  world/features.ts    — world-position feature descriptors (lamps, posts, trees, signs)
  render/renderer.ts   — layer order: sky → hills → city → road → roadside → effects
  render/sky.ts        — sun/moon arcs, stars, clouds, haze
  render/skyline.ts    — 3 procedural city depth layers rendered to offscreen canvases,
                         rebuilt only on resize/settings change; window-light masks per phase
  render/road.ts       — segment-strip renderer (far→near), lane dashes, shoulders, rumble
  render/roadside.ts   — projected sprites with depth scaling + horizon clipping
  render/palette.ts    — 8 keyframe phase palettes + piecewise interpolation (pure, testable)
  render/sprites.ts    — procedural pixel sprites (lamps, signs, trees) → offscreen canvases
  controls/settings.ts — panel DOM, keyboard (F/Space/S/Esc), pointer-reveal + 3s auto-hide
  controls/storage.ts  — localStorage load/save with corrupt-value fallback to defaults
  debug/overlay.ts     — ?debug=1 FPS/frame-time/segments/distance/clock/seed
tests/
  projection.test.ts, route.test.ts, clock.test.ts, seededRandom.test.ts, storage.test.ts, palette.test.ts
```

Key invariants encoded in code (and tests):
- All randomness seeded; **no `Math.random()` at runtime**.
- Scene position = `travelDistance % routeLength` (no accumulating pixel offsets).
- All proportions come from `config.ts` constants.
- Logical canvas 384×216, nearest-neighbor scaled, `imageSmoothingEnabled=false`; letterbox fit.

## 3. Milestones (build in order, test each before advancing)

### Phase 1 — Projection PoC ✅ DONE (2026-12-05)
- Pure `project()` function; distance-indexed segment strips; 4-lane road, shoulders, rumble strips, dashed lane lines derived from **world distance**, double-yellow center, solid edge lines.
- Flat-color sky/ground; speed slider (0.25–2.0×) + pause in an auto-hiding panel; `?debug=1` overlay; integer-scale letterboxed pixel-perfect fit.
- Key decision: row-rasterised `fillRect` rendering instead of canvas paths — zero AA seams, hard pixel edges (first path-based attempt showed AA seam lines; replaced).
- Verification: 27 unit tests pass (monotonic perspective, 1/z falloff, 70–90% near-edge width, seam-continuous markings, seeded RNG); 8-check Playwright smoke test passes (advance/pause/resume/panel reveal+auto-hide/slider/no errors); screenshots at multiple times confirm motion and stable perspective at 60 fps.
- **Gate passed:** perspective reads correctly.

### Phase 2 — Curves, hills and roadside depth ✅ DONE (2026-12-05)
- Seamless terrain: node-based curvature with smoothstep easing (C1 at the loop seam, forced ease-out tail) + integer-frequency sinusoid elevation (seamless by construction). Seeded, deterministic, amplitude-bounded (long lazy bends, rolling hills only).
- Classic dx/curve integrator for lateral offset accumulation; elevation stored at segment boundaries so adjacent segments tile scanlines without gap rows on hills (first attempt used per-segment constant elevation → sky-gap "comb" at the horizon; fixed by boundary interpolation).
- Two-pass renderer: `computeFrames` (near→far, reusable scratch, zero per-frame allocation) → `paintSegmentRows` + `paintSegmentSprites` (far→near, correct hill occlusion).
- Roadside: seeded delineator posts (both sides, occasional skipped pairs for calm stretches) and alternating highway lamps; nearest-neighbour pixel sprites scaled by depth, skipped under 2 px.
- Added `?dist=` QA hook for seam/hill screenshots.
- Verification: 42 unit tests pass (terrain seam C1 continuity, amplitude/slope bounds, elevation wrap, surface projection); smoke test still 8/8; screenshots at mid-run and at the loop seam (dist=153400) show continuous road, gentle bend, stable horizon; 3-frame motion check shows smooth progression with no popping.
- **Gate passed:** coherent scaling, lane continuity, seam-free travel.

### Phase 3 — Perpetual city + parallax ✅ DONE (2026-12-05)
- Three depth layers on offscreen canvases (built once, seeded): hazy hills (0.25× parallax), far-city silhouette (0.55×), mid-city with window grids + 4 hand-authored landmark kinds (spire, dome, twins, antennaFarm) at 1.0×.
- Parallax driven by a windowed curvature average (camera yaw), NOT travel distance — city stays forever distant; seam-continuous (window wraps); `cityShift` exposed in the debug overlay and verified numerically via `scripts/shiftcheck.mjs` (≈±14 px at mid-curve, ≈0 on straights, continuous across the loop seam).
- Window masks precomputed (white pixels on lightable cells) for Phase 4 lighting; day render uses darker glass detail instead.
- Pure, unit-tested layout generators (buildings/landmarks/hills/parallax) so tests run headless without DOM.
- Two scale corrections caught by the screenshot gate: first city was 84 px tall (roadside-wall look) → rescaled to a ~23 px silhouette band per spec §5 (36–53% of frame); first parallax factor (9 px/unit) produced a ~3 px dead sway → raised to 40.
- Verification: 52 unit tests pass; smoke 8/8; screenshots at mid-curve and at the loop seam show a continuous, correctly-proportioned skyline.
- **Gate passed:** skyline reads as distant, never slides like a banner, never grows toward arrival.

### Phase 4 — Day/night cycle ✅ DONE (2026-12-05)
- 8 clock anchors (04:30→00:00) with piecewise per-channel interpolation and clean midnight wrap (times before the first anchor interpolate from the previous day's 00:00 anchor); `paletteAt()` is pure and unit-tested (anchor reproduction, wrap continuity, alpha bounds, monotonic dusk ramp).
- Sky is now a top→horizon gradient; sun/moon on gentle arcs as palette-tinted pixel discs with horizon fade; static seeded star field (no twinkle); seeded cloud banks with independent slow drift and per-phase tint; horizon haze band at sunrise/sunset.
- Simulated clock (`src/sim/clock.ts`): simulated / fixed / system modes; advances independently of road speed; QA hooks `?time=`, `?clock=`, `?daylen=`.
- Skyline silhouettes rebuild only when the quantised palette key changes (throttled, no per-frame rasterisation); window glow = pre-tinted mask blit scaled by `windowGlow`; lamp heads get depth-scaled amber core + halo via `lampGlow`.
- Screenshot-gate fixes: window lit-ratio 55%→38% + glow ×0.85 (first night looked like a cheese-grater); lamp halo was unscaled (fixed 6×6) → distant lamps rendered as amber blobs at the vanishing point, now scales with sprite height.
- Verification: 65 unit tests; smoke 8/8; screenshots at 04:45/06:00/12:00/17:30/19:15/21:30/00:30 all read correctly (sunrise violet-coral, golden haze, sunset indigo-orange, night lit windows, deep-night star density).
- **Gate passed:** dusk/dawn are gradual wow-moments with no popping; city stays legible at every phase.

### Phase 5 — Screensaver polish ✅ DONE (2026-12-05)
- Full settings panel (spec §10): speed 0.25–2.0×, day length 3/6/12/24/60 min, time mode (accelerated / fixed / system), time-of-day scrubber, road profile (mostly straight / gentle winding), detail low/medium/high, target fps 30/60, stars/clouds/city-lights/CRT toggles, pause/fullscreen/restore-defaults. Keyboard-operable with focus styles; S pins, Esc closes; pointer-in-panel suppresses auto-hide.
- Persistence via `controls/storage.ts` with per-field sanitisation (corrupt or blocked storage falls back to defaults, never bricks the app); settings object is replaced (not mutated) so renderer change-detection works — caught by the fps/detail probe when detail presets silently failed to apply.
- `prefers-reduced-motion` → still scene on load + opt-in note in panel; resuming records `motionAllowed` and clears the note.
- Detail presets drive draw distance / star & cloud counts / haze; target-fps gate caps rendering without throttling simulation (verified 60 → ~30 fps, segments 240 → 120).
- CRT overlay is CSS-only (scanlines + vignette), off by default.
- Verification: 74 unit tests (settings sanitisation, storage round-trip/corruption/blocked, road-profile elevation invariance); smoke suite extended to 19 checks incl. persistence-across-reload and reduced-motion opt-in; panel + CRT screenshots inspected.
- **Gate passed:** distraction-free playback with a complete, accessible, persistent settings surface.

### Phase 6 — QA + packaging ✅ DONE (2026-12-05)
- Acceptance checklists (spec §14/§17) mapped item-by-item in `docs/ACCEPTANCE.md` with evidence pointers; manual-only items (OS-level fullscreen gesture, literal 30-min single watch) called out honestly with one-command harnesses.
- QA harness: `scripts/smoke.mjs` extended to 23 checks (pixel-identical paused frames = no flicker, 4:3/ultrawide aspect fit, background-tab resume delta); `scripts/endurance.mjs` (accelerated long-run: 3 min and 10 min @2× = ~12 and ~39 loops, 60/200 day-cycles; monotonic distance, 0.0 MB heap growth, 60 fps); `scripts/verify-deploy.mjs` (root + Pages-style subpath loads clean, zero external URLs in dist); `scripts/shiftcheck.mjs` (parallax bounded/seam-continuous).
- GitHub Actions Pages workflow added (`.github/workflows/pages.yml`, portfolio CI conventions: Node 24, `npm ci`, `workflow_dispatch`, `github-pages` environment).
- Docs: `docs/ACCEPTANCE.md`, phase gallery in README (sunrise/midday/night/post-endurance), deploy + QA-harness sections. Demo GIF dropped: no GIF encoder exists on this machine (Playwright's cached ffmpeg is a minimal webm build) — screenshots serve instead.
- Verification: 74 unit tests; smoke 23/23; deploy verify 5/5; endurance runs green including the 10-minute run (6.0M units).
- **Gate passed:** definition of done met — static dist loads at root and subpath, no console errors, locked guardrails hold.

## 4. Key risks & mitigations

| Risk | Mitigation |
|---|---|
| Perspective looks like "flat triangle + scrolling texture" | Distance-indexed strips, per-segment projected widths; gate Phase 1 on visual correctness |
| City slides/grows on curves | Parallax from curve accumulation only; city anchored near vanishing point |
| Palette transitions look muddy | Piecewise interpolation + eyeball every transition; precomputed tables if needed |
| Procedural flicker (rerolled details) | Everything seeded & spatially stable; no per-frame RNG |
| Scope creep (traffic, HUD, car) | Locked-constraints list at top of README; spec §15 non-goals are release-blocking |
| Machine npm registry breaking installs | Committed project `.npmrc` → `registry.npmjs.org`; run `scripts/check-registry.sh` before push |
| Implementation drift from spec | Every milestone cites its spec section; acceptance checklists (§14/§17) run before declaring done |

## 5. Definition of done

- All §17 locked guardrails pass in-browser + §14 automated tests green.
- `npm run build` → static `dist/` working at root and subpath, no console errors, no network dependencies.
- 30-min run: no reset/seam/teleport, no memory creep.
- README documents commands, shortcuts, known limitations.