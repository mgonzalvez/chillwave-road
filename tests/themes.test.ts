import { describe, expect, it } from 'vitest';
import { CHILLWAVE, THEMES, THEME_IDS, themeById } from '../src/render/themes';
import { dayPalette, paletteAt } from '../src/render/palette';
import { DEFAULT_SETTINGS, sanitizeSettings } from '../src/settings';

const BASE_T = [270, 360, 540, 720, 1020, 1140, 1260, 1440];
const HEX = /^#[0-9a-f]{6}$/i;
const COLOR_KEYS = [
  'skyTop', 'skyBottom', 'groundA', 'groundB', 'road', 'shoulder',
  'rumbleA', 'rumbleB', 'laneLine', 'centerLine', 'hill', 'farCity',
  'midWindow', 'midRoof', 'sun', 'moon', 'cloud',
] as const;

describe('color themes', () => {
  it('every theme ships the eight base anchors with valid colours', () => {
    expect(THEME_IDS).toContain('chillwave');
    expect(new Set(THEME_IDS).size).toBe(THEME_IDS.length);
    for (const t of THEMES) {
      expect(t.keyframes.map((k) => k.t), t.id).toEqual(BASE_T);
      expect(t.accent, t.id).toMatch(HEX);
      for (const k of t.keyframes) {
        for (const key of COLOR_KEYS) {
          expect(k[key], `${t.id} @${k.t} ${key}`).toMatch(HEX);
        }
        expect(k.facades, `${t.id} @${k.t}`).toHaveLength(4);
        for (const f of k.facades) expect(f).toMatch(HEX);
      }
    }
  });

  it('chillwave is the identity reference: default paletteAt is unchanged', () => {
    expect(CHILLWAVE).toBe(themeById('chillwave').keyframes);
    for (const m of [0, 269.5, 270, 360, 540, 719.9, 720, 1020, 1140, 1260, 1439.5, 1440]) {
      expect(paletteAt(m)).toEqual(paletteAt(m, CHILLWAVE));
    }
    // The original midday anchor, verbatim.
    expect(paletteAt(720).skyTop).toBe('#6aaed4');
    expect(dayPalette().skyTop).toBe('#6aaed4');
  });

  it('anchor times are exact: sampling at t returns the anchor colour', () => {
    for (const t of THEMES) {
      for (const k of t.keyframes) {
        const p = paletteAt(k.t === 1440 ? 1440 : k.t, t.keyframes);
        expect(p.skyTop, `${t.id} @${k.t}`).toBe(k.skyTop);
        expect(p.facades, `${t.id} @${k.t}`).toEqual(k.facades);
      }
    }
  });

  it('themes actually differ from each other', () => {
    const noon = (id: string) => paletteAt(720, themeById(id).keyframes);
    expect(noon('cyberpunk').skyTop).not.toBe(noon('chillwave').skyTop);
    expect(noon('retro').skyBottom).not.toBe(noon('chillwave').skyBottom);
    expect(noon('cyberpunk').hazeAlpha).toBeGreaterThan(noon('chillwave').hazeAlpha);
    // Cyberpunk keeps lamps/windows lit through midday (perpetual night mood).
    expect(noon('cyberpunk').lampGlow).toBeGreaterThan(0);
    expect(noon('chillwave').lampGlow).toBe(0);
    // Neon: synthwave signature — cyan lanes vs magenta centre, city never dark.
    expect(noon('neon').laneLine).toBe('#4cf6ff');
    expect(noon('neon').centerLine).toBe('#ff3ed4');
    expect(noon('neon').windowGlow).toBeGreaterThan(0);
    expect(noon('neon').skyTop).not.toBe(noon('chillwave').skyTop);
  });

  it('sanitize falls back on unknown themes; default is chillwave', () => {
    expect(DEFAULT_SETTINGS.theme).toBe('chillwave');
    expect(sanitizeSettings({ theme: 'nope' }).theme).toBe('chillwave');
    expect(sanitizeSettings({ theme: 'cyberpunk' }).theme).toBe('cyberpunk');
    expect(sanitizeSettings({}).theme).toBe('chillwave');
  });
});