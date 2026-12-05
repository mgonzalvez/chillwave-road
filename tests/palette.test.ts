import { describe, expect, it } from 'vitest';
import { dayPalette, paletteAt, skylinePaletteKey } from '../src/render/palette';

describe('paletteAt', () => {
  it('reproduces each keyframe at its anchor time', () => {
    const anchors: [number, string, number][] = [
      [270, '#0e1830', 0.45], // pre-dawn skyTop / stars
      [360, '#4a3f6b', 0.08], // sunrise skyTop
      [720, '#6aaed4', 0], // midday skyTop / no stars
      [1140, '#383d6c', 0.12], // sunset skyTop
      [1260, '#0a1226', 0.8], // night skyTop
      [1440, '#060b18', 1], // deep night
    ];
    for (const [t, skyTop, starAlpha] of anchors) {
      const p = paletteAt(t);
      expect(p.skyTop).toBe(skyTop);
      expect(p.starAlpha).toBeCloseTo(starAlpha, 6);
    }
  });

  it('is continuous across the midnight wrap', () => {
    const before = paletteAt(1439.5);
    const after = paletteAt(0.5);
    const wrap = paletteAt(1440.5);
    // 1440.5 must equal 0.5 (same clock time).
    expect(skylinePaletteKey(wrap)).toBe(skylinePaletteKey(after));
    // And the step across the wrap is no bigger than an interior step.
    const step = Math.abs(
      parseInt(after.skyTop.slice(1, 3), 16) - parseInt(before.skyTop.slice(1, 3), 16),
    );
    const interior = Math.abs(
      parseInt(paletteAt(720).skyTop.slice(1, 3), 16) -
        parseInt(paletteAt(721).skyTop.slice(1, 3), 16),
    );
    expect(step).toBeLessThanOrEqual(interior + 2);
  });

  it('keeps glow alphas within [0, 1] everywhere', () => {
    for (let m = 0; m < 1440; m += 7) {
      const p = paletteAt(m);
      for (const a of [p.starAlpha, p.cloudAlpha, p.windowGlow, p.lampGlow, p.hazeAlpha]) {
        expect(a).toBeGreaterThanOrEqual(0);
        expect(a).toBeLessThanOrEqual(1);
      }
    }
  });

  it('windows glow at night and stay dark at midday', () => {
    expect(paletteAt(0).windowGlow).toBe(1);
    expect(paletteAt(1260).windowGlow).toBeGreaterThan(0.85);
    expect(paletteAt(720).windowGlow).toBe(0);
    expect(paletteAt(1020).windowGlow).toBe(0); // golden hour still unlit
    expect(paletteAt(1140).windowGlow).toBeGreaterThan(0.4); // sunset ramping on
  });

  it('interpolates monotonically through the dusk ramp', () => {
    let prev = -1;
    for (let m = 1080; m <= 1260; m += 10) {
      const g = paletteAt(m).windowGlow;
      expect(g).toBeGreaterThanOrEqual(prev - 1e-9);
      prev = g;
    }
  });

  it('dayPalette equals the midday anchor', () => {
    expect(skylinePaletteKey(dayPalette())).toBe(skylinePaletteKey(paletteAt(720)));
  });

  it('produces valid hex colors for every field at every time', () => {
    const hex = /^#[0-9a-f]{6}$/;
    for (let m = 0; m < 1440; m += 13) {
      const p = paletteAt(m);
      for (const c of [p.skyTop, p.skyBottom, p.road, p.hill, p.farCity, p.midWindow, p.midRoof, ...p.facades]) {
        expect(c).toMatch(hex);
      }
    }
  });
});