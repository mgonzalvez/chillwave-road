# Chillwave Road

A hypnotic, browser-based 16-bit-style driving screensaver: an endless
pseudo-3D highway toward a perpetual pixel-art city, with a simulated
day/night cycle. Built from `endless_drive_build_spec_v2.md` (the spec is the
source of truth). TypeScript + Vite + Canvas 2D, all artwork generated
procedurally at runtime — no external assets, fonts, or network requests.

**Status: Phase 3 complete** (perpetual city skyline + curvature-driven
parallax; day/night lighting lands in Phase 4). See `BUILD_PLAN.md` for the
milestone plan.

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
node scripts/smoke.mjs                                          # controls smoke test
```

## Controls

- **Space** — pause / resume
- **F** — browser fullscreen (requires a user gesture)
- Move the pointer — reveals the settings panel; it auto-hides after ~3 s
- `?debug=1` URL parameter — FPS / distance / speed overlay

## Architecture

- `src/math/projection.ts` — pure pseudo-3D projection (unit-tested)
- `src/world/route.ts` — seamless looping route; markings derive from world
  distance and are continuous across the loop seam (unit-tested)
- `src/world/terrain.ts` — seeded, C1-continuous curvature + seamless
  sinusoid elevation profiles
- `src/world/features.ts` — world-position-bound roadside descriptors
- `src/render/road.ts` — row-rasterised segment strips (`fillRect` only, so
  pixel edges stay hard and crisp at any scale)
- `src/render/roadside.ts` + `src/render/sprites.ts` — depth-scaled pixel
  sprites, occluded correctly by hills
- `src/render/skyline.ts` — three parallax city layers (hills / far / mid)
  on offscreen canvases; seeded, seam-continuous curvature-driven parallax;
  window masks precomputed for the Phase 4 lighting pass
- `src/render/renderer.ts` — layer order: sky → skyline → road → roadside
- Logical resolution 384×216, integer-scaled nearest-neighbour fit; the
  canvas never renders at native display resolution.

## Deploy

`npm run build` emits static assets with a relative base, so one build works
at a domain root or a GitHub Pages subpath. For a project subpath override:

```bash
BASE_PATH=/chillwave-road/ npm run build
```

## Known limitations (Phase 3)

- No day/night cycle yet; window masks exist but windows are unlit (Phase 4).
- Lamp heads don't glow yet — they light up in Phase 4.
- Settings panel is minimal (speed + pause); the full panel lands in Phase 5.
- The 1 px yellow centre line reads "stepped" at some distances — inherent
  to pixel rasterisation; revisit if it looks noisy once the city is in.