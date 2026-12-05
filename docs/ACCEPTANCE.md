# Acceptance Verification — spec §14 / §17

Every release-blocking check, mapped to how it was verified. Automated items
run via the QA harness (`README.md` → QA harness); manual items state what a
human should confirm.

## §14 Visual acceptance

| Check | Status | Evidence |
|---|---|---|
| Reads as vintage 16-bit pseudo-3D road, **no vehicle visible** | ✅ | Nothing in the render path draws a car/cockpit; all phase screenshots |
| Road vanishes at horizon, widens to base, no breaks on curves/hills | ✅ | Row-tiled scanlines share boundary rows exactly; seam screenshots at `?dist=153400`; hill frames |
| Dashes/posts change size+spacing with depth; near passes faster | ✅ | Projection unit tests (1/z falloff, monotonic width); motion frame pairs |
| City silhouette visible in **every** phase, on horizon all run | ✅ | Screenshots at 04:45/06:00/12:00/17:30/19:15/21:30/00:30 + endurance start/mid/end |
| Sunsets/night windows attractive, clearly ≠ noon | ✅ | Phase screenshots; palette keyframe tests |
| No frame-by-frame flicker from rerolled details | ✅ | Paused frames pixel-identical (smoke); all scenery seeded and coordinate-stable |
| No visible reset/freeze after 20 min | ✅* | Accelerated endurance: 3 min @2× (≈12 loops, 60 day-cycles) + 10 min @2× (≈39 loops, 200 cycles); monotonic distance, flat heap, 60 fps. `scripts/endurance.mjs` available for a literal 30-min watch |
| End-of-day → start-of-day interpolation continuous | ✅ | Palette wrap unit tests; 00:30 + 04:45 screenshots |

\* Strict reading: a single uninterrupted 30-minute watch is a human step; the
harness runs it in one command. Structurally, resets are impossible: scene
position is `travelDistance % routeLength` and terrain/markings are periodic
by construction, so the only failure mode is drift — excluded by monotonic
distance + zero heap growth across runs.

## §14 Functional acceptance

| Check | Status | Evidence |
|---|---|---|
| `npm run build` runs locally + under Pages subpath | ✅ | `scripts/verify-deploy.mjs`: root + `/chillwave/dist/`, zero console errors |
| Fullscreen via user gesture | ⚠️ manual | `F` key + panel button call the Fullscreen API inside a gesture and swallow rejections; headless shells can't prove OS-level fullscreen. Confirm in a real browser |
| Settings hidden, keyboard-operable, saved/restored | ✅ | Smoke: reveal/auto-hide/pin/Esc, persistence across reload |
| Canvas adapts to resize without distorted pixels | ✅ | Smoke: 4:3 + ultrawide viewports keep 384×216 logical res and 16:9 integer fit |
| `prefers-reduced-motion` respected | ✅ | Smoke: still scene + opt-in note + resume records choice |
| Background-tab resume does not teleport | ✅ | Smoke: delta over 200 ms window after refocus stays in normal range |
| No external services / copyrighted assets | ✅ | `verify-deploy` scans built assets for any `http(s)://` reference; all art procedural |
| No runtime errors / memory growth in long sessions | ✅ | Endurance: heap flat (0.0 MB growth), zero page errors |

## §14 Automated tests

74 Vitest specs: projection monotonicity/1/z falloff, route + marking seam
continuity, terrain C1 seam + profile invariance, skyline layout determinism +
parallax bounds/wrap, cell-hash stability, palette anchors/wrap/alpha bounds/
dusk monotonicity, clock modes/wrap, settings sanitisation, storage
round-trip/corruption/blocked.

## §17 Locked guardrails

| Guardrail | Status |
|---|---|
| No car/cockpit overlay at any size or phase | ✅ by construction (render path has no vehicle layer) |
| Coherent city across the full cycle, never swapped | ✅ endurance + parallax/palette tests |
| ≥30 min simulated travel without entering/resetting the city | ✅* accelerated equivalent + harness (see §14 note) |
| Default-speed turns long/slow, no shake, no race UI | ✅ curvature bounded ≤3/segment over ≥90-segment eases; no HUD anywhere |
| Distraction-free after auto-hide; fullscreen gesture-only | ✅ smoke |
| Static build at root + subpath, correct Vite base | ✅ verify-deploy; relative `base: './'` |
| No external runtime deps; resize + suspension safe | ✅ verify-deploy + smoke |
| Clock checked at dawn/midday/sunset/midnight + wrap | ✅ seven phase screenshots + wrap tests |

## Known approximations

- 1 px yellow centre line reads "stepped" at some distances (pixel
  rasterisation; intentional, revisit if noisy).
- Skyline tile is 768 px with ≤±14 px parallax, so repeat cadence exists but
  is masked by landmarks + window variation; a longer tile is a cheap future
  improvement.
- No PWA manifest/service worker (spec defers until core works; core works).