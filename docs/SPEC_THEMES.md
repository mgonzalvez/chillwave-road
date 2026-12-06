# SPEC — Color themes (chillwave / cyberpunk / neon / retro / …)

Status: **spec only — not implemented.** Written against HEAD after Phase 13.
Owner decision needed on the open questions in §7 before T1 starts.

## 1. Goal

Let the player pick the world's color identity — the sky/ground/city palette
that the whole renderer derives from — without touching geometry, courses,
traffic, or the locked screensaver behaviour. Themes are pure art direction:
one setting, instant switch, persisted, QA-capturable.

Non-goals for v1:

- Per-theme car repaints or billboard content (vehicle sprite colours stay
  fixed — they are part of the game's visual identity across themes).
- Theme-aware weather logic (fog/rain keep working unchanged; the fog ladder
  is already palette-derived and follows the theme for free).
- A theme picker UI beyond one settings-panel select + `?theme=` hook.

## 2. How colour works today (grounding)

- `src/render/palette.ts` owns **eight clock anchors** (04:30 pre-dawn →
  00:00 deep night), each a full `Palette` record (17 colours + 5 numeric
  channels: star/cloud alpha, window/lamp glow, haze). `paletteAt(minutes)`
  interpolates per channel and wraps across midnight.
- Everything downstream consumes `Palette`:
  - sky gradient, ground bands, road/shoulder/rumble, lane + centre lines
    (`render/road.ts`),
  - skyline silhouettes — rebuilt whenever `skylinePaletteKey()` (quantised
    hill/farCity/facades/midWindow/midRoof) changes,
  - fog ladder (`render/fog.ts`, `buildFogLadder(palette)`, keyed
    `${skylineKey}:${weather}` so it rebuilds automatically),
  - day/night darkness ramps for sprites and the night sky.
- Fixed-colour systems that do **not** read the palette: roadside sprites
  (`createSprites()`), vehicle sprites (`buildVehicleSprites()`), HUD panel
  constants (`PANEL_BG`, `PANEL_ACCENT`, `NEEDLE` in `render/hud.ts`), DOM UI
  (`styles.css`), CRT overlay.
- `dayPalette()` is the stable midday reference used by tests.

**Consequence:** a theme is, structurally, *a replacement set of the eight
keyframes*. The interpolation machinery, the skyline rebuild throttle, and
the fog ladder all work unchanged once `paletteAt` reads from the selected
theme's keyframes.

## 3. Theme model

New module `src/render/themes.ts`:

```ts
export interface ThemeDef {
  id: string;            // 'chillwave' | 'cyberpunk' | ...
  name: string;          // panel label
  tagline: string;       // one-line flavour (panel title attr)
  /** Eight Palette anchors, same t values as the base clock. */
  keyframes: readonly Palette[];
  /** DOM/HUD accent (CSS var + HUD PANEL_ACCENT substitute). */
  accent: string;
}
export const THEMES: readonly ThemeDef[];
export const THEME_IDS: readonly string[];
export function themeById(id: string): ThemeDef;
```

`paletteAt` gains an optional keyframe source and keeps its exact current
behaviour as the default:

```ts
export function paletteAt(minutes: number, keyframes?: readonly Palette[]): Palette
```

Renderer holds `themeById(settings.theme)` and passes its keyframes on every
call (sky, skyline build, fog ladder). Theme switch = settings change:
`applySettings` stores it, `markDirty`s the HUD, and the quantised skyline
key changes on the next frame → silhouettes rebuild automatically. No reload,
no world rebuild (themes never touch geometry — the seeded world is
theme-independent).

Settings (`src/settings.ts`):

```ts
theme: ThemeId;  // default 'chillwave'
```

- `sanitizeSettings`: `enumOf('theme', THEME_IDS, 'chillwave')` — unknown or
  corrupt values fall back to the default like every other field.
- Panel: select **"Color theme"** under Course, options = theme names with
  taglines as `title` tooltips (same pattern as the Course select).
- QA hook: `?theme=<id>` (same parsing pattern as `?course=`/`?weather=`).

## 4. Theme roster (v1)

All themes keep the eight anchor **times** — only colours/numbers change, so
day/night pacing is identical everywhere and the interpolation code never
sees a new shape.

| id | name | art direction |
|---|---|---|
| `chillwave` | Chillwave | **The current palette, moved verbatim.** Pastel sunsets, teal-night city, warm lamps. Default; byte-identical guarantee (§6). |
| `cyberpunk` | Cyberpunk | Perpetual late-night mood even at noon: overcast charcoal sky, smog haze always up, magenta/cyan window glow, wet-asphalt road tints, pink rumble strips, sodium-amber → neon signage city. Low star alpha (light pollution), heavy lamp glow. |
| `neon` | Neon | Synthwave: deep indigo sky, hot-pink→cyan horizon band, giant low sun/moon colours, near-black ground with violet grid-era road, cyan lane lines, magenta centre line, skyline facades near-black with dense neon window rows. |
| `retro` | Retro | Warm 8-bit/16-bit memory: cream sky, faded teal ground, amber lamps, mustard centre line, slightly desaturated facades, generous haze — a "SNES cartridge box" wash. |
| `vaporwave` *(stretch)* | Vaporwave | Pink/teal pastels, lavender night, low-contrast everything, dreamy haze floor. |
| `noir` *(future)* | Noir | Near-monochrome with one accent (headlight amber); strongest "different game" candidate. |

Authoring rules (all themes):

1. Same eight `t` anchors; mid-transition values must stay perceptually
   plausible (the existing anchors are the calibration reference — no RGB mud
   between neighbours).
2. Numeric channels tell a story: `windowGlow`/`lampGlow` high at night,
   `hazeAlpha` per mood (cyberpunk keeps haze up all day), `starAlpha` per
   light pollution.
3. `facades` stay a 4-tuple; the skyline generator and lit-window pass
   assume it.
4. Contrast floor: road vs shoulder vs ground bands stay distinguishable at
   the 384×216 logical resolution (pixel-art legibility, not just hue
   variety).

## 5. What changes per theme (checklist)

- [x] Sky top/bottom, sun/moon, clouds, stars — palette keys, free.
- [x] Ground A/B, road, shoulder, rumble A/B, lane/centre lines — palette
  keys, free.
- [x] Hill, farCity, facades, midWindow/midRoof — palette keys; skyline
  rebuilds via the quantised key, free.
- [x] Fog ladder — `buildFogLadder(palette)`, free.
- [ ] DOM UI accent — `body[data-theme="<id>"]` sets `--accent` (and any
  theme-tinted panel chrome) in `styles.css`; the settings panel border /
  focus ring / links pick it up. Small, do in T1.
- [ ] HUD accent — `PANEL_ACCENT` becomes a constructor arg from
  `theme.accent` (speedo numerals, course-name band, toast). T3.
- [ ] CRT overlay tint — optional per theme (retro could warm it). Defer.

Explicitly unchanged: vehicle sprite colours, roadside sprite shapes/colours
(trees/lamps/billboards), courses, weather mechanics, physics, HUD layout.

## 6. Identity + QA gates

- **Default identity:** `chillwave` is the current palette moved verbatim and
  `paletteAt(minutes)` with no keyframe argument must return the identical
  object it returns today. The four `paused-shot` baselines
  (`shots/gate-baseline-*.png` protocol) must stay byte-identical after T1
  — this is the refactor-safety gate.
- **Per-theme differential smoke** (same pattern as the weather checks):
  fixed clock, paused, `?theme=<id>` vs default — horizon-band pixel diff
  over a threshold (the fog check already proves the technique).
- **Unit tests:** every theme has exactly 8 anchors with the base `t` values;
  every colour is a valid hex; `paletteAt(m, theme.keyframes)` is
  continuous at anchor times (mix at t=0/1 returns the anchor colour);
  `sanitizeSettings` falls back on unknown themes; `?theme=` parsing.
- **Gallery:** extend `scripts/screenshot.mjs` usage with a themes pass —
  each theme × {06:30, 12:00, 19:00, 00:00} into `shots/themes/` for the
  visual review before merge (labels per build, per the verification
  protocol in AGENTS.md).
- Endurance/overlap-audit are theme-agnostic (no geometry change) but run
  once with a non-default theme in T2 to prove the switch path live.

## 7. Open questions (owner decisions before T1)

1. **Roster size for v1:** chillwave + cyberpunk + neon + retro (four), or
   ship chillwave + cyberpunk + retro and hold neon? (Neon is the most
   artwork-heavy: near-black facades need the lit-window pass re-tuned.)
2. **Persist rotated/theme choice across sessions?** Recommendation: yes —
   themes are an explicit user pick (unlike track rotation, which stays
   session-local).
3. **HUD accent in v1?** Cheap (one constructor arg) but touches the arcade
   dial faces' pre-render (numerals are baked into the dial face canvases —
   accent there means re-baking per theme, ~fine at 10 Hz-free construction
   time but doubles dial-face memory per theme switch; cache by theme id).
4. **Name check:** "Chillwave" stays the default id even though the project
   is named Chillwave Road — confirms theme = project identity at default.

## 8. Phasing

| Phase | Content | Gate |
|---|---|---|
| **T1 — plumbing** | `themes.ts`, `paletteAt(minutes, keyframes?)`, chillwave verbatim, settings + panel + `?theme=`, `body[data-theme]` accent CSS, unit + identity gates | baselines byte-identical; 4 baselines + all suites green |
| **T2 — first themes** | cyberpunk + retro keyframes, themes gallery script, differential smoke, endurance with theme switch | gallery reviewed; differential smoke green |
| **T3 — polish** | neon (+ vaporwave if wanted), HUD accent (with dial-face cache per theme), docs/STATUS/AGENTS update | full sweep + gallery |

Each phase lands as its own commit. T1 is mechanical (zero art risk); T2/T3
are art passes judged from the gallery, per the "label every screenshot"
rule.

## 9. Interaction with in-flight work

- **Track rotation (Phase 13.3):** orthogonal — rotation changes *which
  course*, themes change *how it looks*. No shared state.
- **Nitro (arcade):** flame colours should read against every theme. Design
  note: flame palette (white core → yellow → orange → red tips) is theme-
  independent and high-contrast enough for all four v1 themes; no per-theme
  flame variants in v1.