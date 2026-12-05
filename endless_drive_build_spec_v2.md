# ENDLESS DRIVE — Coding Agent Build Specification

**Version:** 2.0 — Confirmed Creative Direction  
**Project type:** Self-contained, browser-based animated screensaver  
**Audience:** Local coding agent (e.g., Qwen3.8 working through Pi/Codex-compatible harness)  
**Status:** Implementation-ready; four core creative decisions approved and locked.

## 1. Product vision

Build a beautiful, hypnotic, endlessly animated 16-bit-style driving screensaver. The viewer appears to be traveling forward along a multi-lane highway toward a distant, sprawling pixel-art city. The scenery cycles naturally through dawn, daylight, golden hour, sunset, deep night, and sunrise. The road curves and gently undulates, lights and roadside details pass by, and the combination of scale, parallax, and rhythmic road markings creates a convincing illusion of speed.

The inspirational reference is the visual language of early-1990s SNES road racers such as *Top Gear*—NOT an asset-for-asset reproduction. Create all original artwork, layout, signage, names, and graphics. No ripped sprites, music, logos, or game code.

**Core experience:** Launch page → one click for fullscreen (optional) → watch endlessly. No gameplay, racing, crashes, timers, rankings, achievements, or obligatory interaction.

**Success in one sentence:** At a glance it should look like a lost, beautifully polished 16-bit road-racing game's attract mode, but function as a calm, infinitely looping digital window.

## 2. Confirmed product decisions (NON-NEGOTIABLE)

The following decisions supersede any contradictory wording elsewhere in this document:

1. **Road-only camera.** Fixed, low camera behind the roadway with no visible vehicle, dashboard, steering wheel, rearview mirror, or driver avatar. No car toggle is needed for v1. The road and horizon are the composition.
2. **Perpetual city skyline.** A beautiful fictional city remains visible on the horizon at all times (dawn, noon, dusk, and night). Never arrive at, enter, pass through, or replace the city. No biome rotation, countryside chapter, mountain destination, or world-tour mode. Modest roadside suburban/urban details are acceptable, but the visual identity remains an infinite approach to the city.
3. **Relaxed, hypnotic cruising.** Smooth forward movement, long gentle curves, restrained scenery cadence and quiet atmospheric transitions. Default pacing must not suggest a racing challenge. No camera shake, rapid strobing, sudden hard turns or high-speed overtaking. Adjustable speed may exist, but the default is calm.
4. **Static browser screensaver.** Runs in a normal browser tab and browser fullscreen, built using TypeScript, Vite and Canvas 2D, deployable to GitHub Pages including project subpaths. Do not write a native macOS `.saver`, Windows `.scr`, Electron app or backend server. Browser Fullscreen API requires a user gesture; don't misrepresent a browser tab as an OS-installed screensaver.

**Priority order when tradeoffs arise:** believable road movement → attractive consistent city skyline → seamless time-of-day lighting → smooth performance → settings and extra details. Resist feature creep; keep the screen contemplative.

## 3. Platform and constraints

- Deliver as a static site deployable to GitHub Pages (and optionally any ordinary web server).
- Use **TypeScript, Vite, HTML5 Canvas 2D, CSS**. Avoid React, Three.js, Phaser, WebGL, external CDNs, and runtime server dependencies unless a demonstrable need emerges.
- Make it work offline after static files are loaded; optionally supply a PWA manifest and service worker **only after** the core product works.
- Desktop-first; sensible sizing on tablets/phones. Support 16:9, 16:10, ultrawide, and 4:3 viewports.
- Target steady 60 fps on a modern laptop and provide 30 fps / reduced-effects fallback for older hardware. Do not render a full pixel-resolution canvas at native display resolution.
- Use a logical low-resolution offscreen canvas (default **384×216**) scaled to the visible canvas using nearest-neighbor sampling and `imageSmoothingEnabled=false` to retain pixel edges. Letterbox or intelligently crop to preserve composed proportions. Expose alternate internal resolutions (320×180 and 480×270) as quality presets if inexpensive.
- No analytics, cookies, accounts, network requests, paid libraries, advertisements, or telemetry.
- No sound by default; audio remains out of scope for v1.
- Respect `prefers-reduced-motion`: show a still scene or very gentle, limited movement on initial load, with an explicit opt-in to full animation.

## 4. Reference aesthetics and visual identity

### Must feel like
- Early-1990s console pixel graphics: bold road geometry, clearly stepped pixels, limited-but-rich color palettes, carefully placed highlights and shadow blocks.
- A long open roadway rushing toward the horizon, with distant skyline always visually important.
- High readability at screen distance: strong silhouettes and color separation, not noisy modern photo-realism.
- Smooth, atmospheric palette transitions through a 24-hour simulated cycle.

### Must not look like
- 3D low-poly driving games, ray-traced scenes, modern photorealistic highways, or a generic scrolling starfield.
- Any visible foreground car, cockpit, hood, dashboard, or driver model. This is a strictly road-only camera.
- A driving game HUD, speedometer, fuel gauge, position indicator, map, racing opponents or lap timer.
- A repetitive conveyor belt of identical tiles with no apparent depth.

### Suggested original motifs
- Central skyline with towers, antennas, apartment blocks and occasional distinctive landmark shapes.
- Occasional overpasses, roadside lights, distant billboards and exits, all original.
- Distinctly different window-light patterns after dusk; subtle, non-flashing neon signs.
- Subtle natural silhouettes (low distant hills or roadside trees) can frame the city, but never obscure or replace its constant skyline.

## 5. Screen composition

At a 16:9 logical viewport:
- Sky: approximately top 0–48% of height, with sun/moon, cloud banks and subtle haze.
- Distant mountain/city silhouette: around 36–53% of height, overlapping the horizon.
- Road vanishing point: near `(0.5 * width, 0.49 * height)`; shift slightly during curves.
- Road: from horizon to beyond bottom edge, widening sharply toward the viewer. Its near edge may occupy 70–90% of viewport width depending on road profile.
- Roadside terrain: fills both sides from horizon to bottom.
- Unobtrusive overlays: no UI during normal playback. Settings emerge when pointer moves or keyboard shortcut is used; auto-hide after inactivity.

All proportions must be editable via configuration constants. Compose the scene for the effective viewport rather than stretching all graphics independently.

## 6. Main animation architecture

Use **pseudo-3D road projection**, not a 3D engine. The key is that distant pieces are small, close pieces are large, and visible longitudinal progression is continuous.

### 6.1 World representation
- Define a deterministic looping route as a series of road segments, each with `length`, `curve`, `hill`, `terrain`, `roadsideStyle`, and optional features.
- Segments are continuous across loop boundaries. Procedural route generation must avoid sudden changes in curve, slope, color or roadside density.
- Maintain a monotonically increasing `travelDistance` in world units. Obtain fractional scene position with modulo road length; avoid accumulating imprecise integer pixel offsets.
- Use seeded random generation for reproducible scenery and persistent landmarks. Do not call unseeded random each frame.
- Keep the camera fixed and let world geometry advance toward it. Never require keyboard driving controls.

### 6.2 Road projection
- Implement an OutRun/Top Gear-style projected road using distance-indexed strips or projected segments.
- For each frame, determine the visible forward road segments from `travelDistance` through a configurable draw distance.
- Project segment points to the low-resolution screen using a coherent depth/perspective transform. Curve offsets and elevation must affect each successive point and be smoothly interpolated.
- Draw road bands from farthest to nearest so near elements occlude far elements; correct projected vertical order to avoid cracks and spikes on hills.
- Generate road polygons, shoulders, grass/ground bands, center/edge lines and alternating dashed markings according to world distance, not elapsed frames.
- Ensure lane markings change width and spacing with perspective. Avoid the failure mode of constant-size dashes or a flat triangle with texture scrolling.
- Use distance-based shading or alternate tones sparingly; strong alternating red/white rumble strips are optional and should not visually dominate.
- Clamp slopes/curvature to maintain a stable vanishing point and prevent edge popping.

### 6.3 Speed illusion
- Default virtual speed should feel **gently flowing and meditative** rather than rushed; tune by visual cadence, not a literal km/h number. The passing lane dashes should establish movement without creating a frantic race sensation.
- Slider range: 0.25× to 2.0× default speed; pause available. Default is 1.0× calm cruise, not maximum motion. At 2.0× preserve curvature limits and avoid visual discomfort.
- Speed controls motion of road geometry, feature passage, and nearby parallax; it **must not** alter the 24-hour cycle rate unless an explicit setting requests it.
- Near-ground markings and roadside posts should move faster and scale faster than distant skyline; background clouds have independent slow drift.
- Avoid camera shake, heavy bloom, high-frequency flashing, aggressive zoom, or simulated motion blur by default.

### 6.4 Curves and hills
- Mostly straight roads with long gentle bends. Avoid sharp or dramatic turns entirely in the default route profile.
- Curve frequency and amplitude deliberately low enough that the skyline remains recognizable.
- Small rolling hills may periodically hide/reveal distant roadway; no impossible cliffs or road discontinuities.
- Smooth changes using cubic interpolation or easing; test procedural seam continuity.

## 7. Skyline and multilayer parallax

Create an **original, continuously visible pixel-art city skyline** in multiple depth layers. City is always the destination illusion, never an actual reachable place:
1. Hazy far hills and extremely distant structures (minimal horizontal parallax).
2. Dense far-city silhouette (distinct shapes, hazy contrast).
3. Mid-city buildings with windows, roofs, antenna details and different heights.
4. Closer perimeter trees, signs, light poles and roadside structures (strong parallax).

Requirements:
- Create deterministic building silhouettes programmatically, with optional hand-authored landmark definitions made of pixels/rectangles/polygons.
- Vary building height, roof type, window grid, facade colors, antennas, and neon sign shapes.
- Add several recognizable repeating landmarks, but prevent obvious repetition by using a long skyline pattern and seeded variation.
- Window lights should turn on gradually around dusk and dim around dawn; random patterns stay stable in space and time, rather than flickering frame-by-frame.
- Skyline should feel far away; do not grow the entire city continuously as though reaching it in 20 seconds. Slow horizon parallax is the goal.
- **Required city continuity:** forever approaching the same fictional metropolis. Its position remains coherent, its landmark silhouettes do not switch abruptly, and it never expands until the viewer enters it. Subtle slow changes in window patterns, cloud cover, landmark framing and atmospheric visibility provide variety without changing destinations.
- Align skyline positions with curve/camera yaw gently rather than sliding the horizon unnaturally.

## 8. Sky, lighting, and day/night cycle

### 8.1 Cycle
Default simulated day length: **12 real-world minutes**, adjustable to 3, 6, 12, 24, 60 minutes; allow a fixed clock phase and optional real local clock sync.

Define continuous key phases, with interpolated transitions:
- 04:30 pre-dawn: navy sky, faint stars, early light at horizon.
- 06:00 sunrise: violet-to-coral gradient, warm rim light.
- 09:00 morning: soft blue sky, long shadows.
- 12:00 midday: azure sky, crisp saturated road and greenery.
- 17:00 golden hour: orange haze, warm building edges.
- 19:00 sunset: pink/orange near horizon, indigo above.
- 21:00 night: midnight blues, warm windows and road lighting.
- 00:00 deep night: stars, moon and strongest building-light contrast.

These are *art-direction clock anchors*, not astronomical calculations. Interpolate colors in a way that avoids jarring RGB muddiness; piecewise interpolation or precomputed perceptual palettes is acceptable. No hard cuts.

### 8.2 Celestial features
- Sun/moon follow gentle, plausible arcs in sky and fade when below horizon.
- Pixel-art clouds move subtly relative to sky and fade/change tint according to time.
- Stars become visible only after dusk; limit to low-density static seeded points with extremely subtle twinkle (or no twinkle).
- Optional thin haze near skyline at sunrise/sunset.
- Avoid realistic lens flare, particle storms, constant blinking or flash effects.

### 8.3 Lighting response
- Road surface, ground, buildings, clouds and sky each adapt with the simulated time.
- At night: readable road with dark blue/gray highlights; warm amber highway lamps and pixel windows, but no opaque dark filter hiding detail.
- Night lighting may use pre-rendered glow sprites or low-resolution soft gradients, used sparingly to preserve crisp pixels.
- Dusk/dawn transitions are a key wow moment: have visible, gradual window illumination and color change without popping.

## 9. Roadside features and environmental variation

- Roadside posts, low barriers, occasional lamps, road signs, billboards, tree clusters and overpasses generated from world-position feature descriptors.
- Project features based on their distance and lateral offset from road center; scale with depth and clip correctly against terrain.
- Do not spawn new positions every frame or allow objects to pop in unexpectedly.
- Distribute features with intentional rhythm: calm empty stretches interspersed with interesting roadside details.
- Optional background traffic is **not part of v1**; if added later it must be a toggle and far from camera to preserve screensaver calm.
- Roadside ground can blend subtly between planted medians, small tree clusters, urban-edge barriers, and streetlamps, without changing to a countryside/desert/mountain biome. Night colors come from the lighting cycle, not random road-theme changes.

## 10. Controls and settings

During playback show no permanently visible interface. Mouse movement reveals a restrained settings button or small overlay that automatically fades after ~3 seconds of no interaction. Keyboard shortcuts:
- `F`: toggle fullscreen using Fullscreen API (user gesture required).
- `Space`: pause/resume.
- `S`: settings panel.
- `Esc`: close settings / exit browser-managed fullscreen.

Settings panel (accessible and keyboard operable):
- Speed: 0.25×–2.0×.
- Day length: 3, 6, 12, 24, 60 minutes.
- Time mode: accelerated cycle / fixed time / sync to system local time.
- Time-of-day scrubber for previewing phases.
- Road: mostly straight / gentle winding (default). No extreme bends preset in v1.
- Visual detail: low / medium / high; target frame rate 30 / 60.
- Sky and atmosphere: stars, clouds, city lights (each independently enabled).
- Pixel presentation: crisp nearest-neighbor; optional soft-CRT shader-like overlay implemented in CSS (off by default).
- Pause / fullscreen / restore defaults.
- Persist non-sensitive preferences in `localStorage`; app must work if storage is blocked.

Avoid burdening initial launch with dialogs. Ensure settings panel is invisible for screenshots and presentation use.

## 11. Rendering loop and performance

Architecture: initialize assets/seed → resize observer → fixed-timestep simulation or dt-clamped update → layer draws (sky → far hills → city → distant roadside → road/ground → near roadside → optionally effects/UI).

- `requestAnimationFrame` with `deltaTime` capped to e.g. 50 ms after returning from a background tab. Never jump the road forward after tab resumes.
- Use offscreen canvases for relatively static patterns: city layers, stars, clouds, building/window masks and signs. Rebuild only on configuration changes or resolution changes.
- Limit per-frame allocations, avoid high-frequency DOM changes, reuse pooled feature objects and preallocated road segment arrays.
- Device pixel ratio: let CSS/display canvas scale without multiplying entire procedural raster resolution by DPR; deliberate pixel-art output is important.
- Clamp memory usage and avoid huge texture atlases.
- Pause or dramatically throttle animation when `document.hidden`, restore gracefully.
- Provide a debug overlay behind URL parameter `?debug=1` with FPS, frame time, projected segment count, virtual distance, time phase, world seed, and current render resolution.
- Performance targets: roughly 60 fps on a modern laptop at 1080p fullscreen; 30 fps stable in low mode on older integrated graphics (targets, not guarantees).

## 12. Suggested source tree

```text
endless-drive/
  index.html
  package.json
  tsconfig.json
  vite.config.ts
  README.md
  src/
    main.ts
    app.ts
    styles.css
    config.ts
    math/interpolation.ts
    math/projection.ts
    world/route.ts
    world/seededRandom.ts
    world/features.ts
    render/renderer.ts
    render/road.ts
    render/sky.ts
    render/skyline.ts
    render/roadside.ts
    render/palette.ts
    render/sprites.ts
    controls/settings.ts
    controls/storage.ts
    debug/overlay.ts
  tests/
    projection.test.ts
    route.test.ts
    clock.test.ts
    seededRandom.test.ts
```

The tree is illustrative. Modules should stay small enough for a local coding agent to build, reason about and test separately.

## 13. Implementation milestones — build in this order

### Phase 1 — Projection proof of concept
Deliver a working app with a convincingly projected infinite four-lane highway, dashed lane lines, shoulders, horizon and speed setting. Plain color sky and ground are enough. Must animate smoothly and loop without popping. **Do not proceed until perspective reads correctly.**

### Phase 2 — Curves, hills and roadside depth
Add gentle procedural curves/rolling hills and projected roadside posts. Validate coherent scaling, lane continuity and seam-free travel.

### Phase 3 — City skyline and parallax
Add original procedural skyline with at least three distinct depth layers, detailed blocky pixel architecture, stable windows and landmarks. Do not let skyline slide like a flat banner during curves.

### Phase 4 — Full simulated day/night
Add palette tables and interpolation for all eight time anchors, sun/moon, stars, clouds, gradual window lighting, optional road lamps. Verify transitions at several times and at the wrap from night to morning.

### Phase 5 — Screensaver polish and settings
Fullscreen, hidden controls, settings persistence, resize handling, reduced motion, performance presets, debug stats, pause/resume, clean responsive UI.

### Phase 6 — Quality pass and packaging
Automated tests, visual comparison snapshots, README, build verification, GitHub Pages deployment instructions and optional screenshot/demo GIF. Keep implementation free of direct copyrighted game assets.

**Agent rule:** At each phase, run the app and test it. Report what works, what is approximate and any compromises. Do not silently skip criteria or substitute an unrelated 3D driving template.

## 14. Acceptance tests

### Visual acceptance
- [ ] View instantly reads as vintage 16-bit pseudo-3D road driving **without any vehicle visible**.
- [ ] Road vanishes correctly at horizon, expands toward screen base and never shows broken/jagged discontinuities during curves or hills.
- [ ] Road dashes and posts change apparent size and spacing with depth; near objects pass faster than distant ones.
- [ ] A recognizable city silhouette is visible in every time phase and remains on the horizon for the entire run.
- [ ] Sunsets and nighttime windows are attractive and clearly different from noon.
- [ ] No frame-by-frame flickering from rerolled procedural details.
- [ ] After 20 minutes, neither scenery nor animation visibly resets or freezes.
- [ ] End-of-day to start-of-day interpolation is continuous.

### Functional acceptance
- [ ] Static `npm run build` output runs locally and under a GitHub Pages subpath.
- [ ] Fullscreen works when activated by a click/key gesture; normal browser Fullscreen restrictions are respected.
- [ ] Settings can be hidden, keyboard-operated, and saved/restored.
- [ ] Canvas adapts to window resize without distorted pixels.
- [ ] `prefers-reduced-motion` respected.
- [ ] Background-tab resume does not teleport the road.
- [ ] No reliance on external services or copyrighted sprite/music files.
- [ ] No runtime errors or substantial memory growth during long sessions.

### Automated tests
- [ ] Deterministic seeded route generation and repeatable landmark positions.
- [ ] Continuity across route loop boundary (centerline, curve, elevation).
- [ ] Monotonic perspective scaling with decreasing distance.
- [ ] Time interpolation works across midnight and phase wrap.
- [ ] Settings parsing safely handles corrupt stored values.

## 15. Non-goals for first release

- Actual driving controls, physics, opponents, collision detection, lap times, traffic simulation or an RPG/economy system.
- Real 3D engine, asset marketplace or photorealistic effects.
- Any game music reproduction, commercially sourced sprites, or lifted assets.
- Operating-system-specific native `.scr` / `.saver` binary. This release is a **browser screensaver**, not a native system screensaver.
- Online multiplayer, achievements or accounts.

## 16. Coding agent kickoff prompt

> Implement **Endless Drive** from the attached specification as a complete, polished, lightweight TypeScript + Vite + Canvas 2D static web app. Start with Phase 1 and complete milestones sequentially. The primary challenge is the pseudo-3D perspective road and authentic pixel-art presentation; do not create a generic CSS scrolling background or 3D game. Respect four locked choices: strictly road-only view without a car, forever-distant city skyline, relaxed/hypnotic cruising, and GitHub Pages-ready browser fullscreen. Draw entirely original assets. Maintain deterministic continuous world movement, a layered pixel-art city skyline, and a smoothly interpolated day/night cycle. Prioritize excellent visual motion and reliable performance over adding features. Run the project and appropriate tests during development. Do not claim a feature is complete unless it works. Document all commands needed to run, build and deploy to GitHub Pages. Preserve a clean architecture accessible to a local coding model with limited context.

## 17. Locked acceptance checklist and implementation guardrails

These are **release-blocking** tests in addition to Section 14’s general acceptance tests:

- [ ] On first launch there is **no car or cockpit overlay**, at any screen size or any moment in the day/night cycle.
- [ ] A coherent city silhouette is present across the entire 12-minute simulated cycle and is never hidden by a cut to another environment.
- [ ] Run at least 30 minutes of simulated road travel: never enter, pass, or suddenly reset the city; landmarks and skyline layers do not visibly teleport at a route seam.
- [ ] At default speed, turns stay long and slow, with minimal horizon drift and absolutely no camera shake, race UI or surprise high-speed sequences.
- [ ] Browser playback is distraction-free after controls auto-hide. Browser fullscreen can be requested by a user click/keypress; no OS-screensaver behavior is promised.
- [ ] `npm run build` produces static assets. Verify both root path (`/`) and GitHub Pages-style project subpath (`/endless-drive/`) with correct Vite `base` handling or a documented environment-specific build setting.
- [ ] Verify no external runtime image, font, code, audio, or API dependency. Reload and confirm the rendered scene behaves correctly after resizing and background-tab suspension.
- [ ] Simulate the clock manually at dawn, midday, sunset, midnight, and transition across day wrap. The city remains legible and lighting transitions smoothly.

### Suggested default configuration

```ts
export const DEFAULTS = {
  worldSeed: 1992,
  camera: 'road-only',           // no visible car / cockpit
  destination: 'perpetual-city', // skyline remains distant forever
  mood: 'calm-cruise',
  speedMultiplier: 1,
  roadProfile: 'gentle-winding',
  dayLengthMinutes: 12,
  clockMode: 'simulated',
  fullscreenOnLoad: false,     // browser requires user gesture
  showUIByDefault: false,
  targetFPS: 60,
  logicalWidth: 384,
  logicalHeight: 216,
  enableAudio: false,
} as const;
```

### Build and deployment handoff

1. Scaffold: `npm create vite@latest endless-drive -- --template vanilla-ts` (or create equivalent minimal scaffold).
2. Implement and test each milestone; keep all assets original and local.
3. Provide `npm install`, `npm run dev`, `npm run test`, and `npm run build` scripts (introduce Vitest if needed).
4. Provide `vite.config.ts` with a configurable `base`, e.g. `base: process.env.BASE_PATH || '/'`. Document `BASE_PATH=/endless-drive/ npm run build` for project Pages; use `/` for a dedicated custom domain.
5. Ship `dist/`, `README.md`, source, testing notes, keyboard shortcuts and a short list of known limitations. Include GitHub Actions deployment workflow as an optional convenience, using GitHub Pages permissions and artifact upload.
6. **Definition of done:** `dist/index.html` plus local JS/CSS load from both deployment paths, no console errors, and all locked acceptance checks above pass.

## 18. Final coding agent kickoff prompt (copy/paste)

> Build **Endless Drive v2** as a complete, polished, self-contained TypeScript + Vite + Canvas 2D browser screensaver, using this specification as the source of truth. The four design decisions are locked: **(1) road-only fixed camera with no car, (2) perpetual distant city skyline visible throughout all phases, (3) calm, hypnotic cruising with subtle gentle road bends, and (4) browser tab/fullscreen deployment on GitHub Pages, not native screensaver software**. Implement true SNES-era-inspired pseudo-3D road projection, original pixel-art skyline layers, stable seeded scenery, and a beautiful continuously interpolated day/night cycle. Do not substitute CSS parallax-only motion or a 3D engine. Proceed through the six milestones in order; run the app and its tests at every milestone, fix defects before moving on, and do not claim completion unless the tests pass. Keep source modules readable and implementation steps manageable for a local coding model. Deliver working code, tests, README, build and Pages deployment instructions, and a concise report of any unmet criteria.
