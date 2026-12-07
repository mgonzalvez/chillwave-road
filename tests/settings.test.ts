import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS, sanitizeSettings } from '../src/settings';
import { loadRecords, loadSettings, saveRecords, saveSettings } from '../src/controls/storage';

class MemoryStorage implements Pick<Storage, 'getItem' | 'setItem'> {
  map = new Map<string, string>();
  getItem(k: string): string | null {
    return this.map.get(k) ?? null;
  }
  setItem(k: string, v: string): void {
    this.map.set(k, v);
  }
}

class BlockedStorage implements Pick<Storage, 'getItem' | 'setItem'> {
  getItem(): string | null {
    throw new Error('blocked');
  }
  setItem(): void {
    throw new Error('blocked');
  }
}

describe('sanitizeSettings', () => {
  it('returns defaults for garbage input', () => {
    for (const raw of [null, undefined, 42, 'nope', [], {}]) {
      expect(sanitizeSettings(raw)).toEqual(DEFAULT_SETTINGS);
    }
  });

  it('accepts valid values', () => {
    const s = sanitizeSettings({ ...DEFAULT_SETTINGS, speedMultiplier: 1.5, crt: true });
    expect(s.speedMultiplier).toBe(1.5);
    expect(s.crt).toBe(true);
  });

  it('falls back per-field on corrupt values', () => {
    const s = sanitizeSettings({
      speedMultiplier: 99, // out of range
      dayLengthMinutes: 'fast', // wrong type
      clockMode: 'warp', // not an option
      stars: 'yes', // not a bool
      detail: 'ultra', // not a preset
      targetFps: 144, // not allowed
    });
    expect(s.speedMultiplier).toBe(DEFAULT_SETTINGS.speedMultiplier);
    expect(s.dayLengthMinutes).toBe(DEFAULT_SETTINGS.dayLengthMinutes);
    expect(s.clockMode).toBe(DEFAULT_SETTINGS.clockMode);
    expect(s.stars).toBe(DEFAULT_SETTINGS.stars);
    expect(s.detail).toBe(DEFAULT_SETTINGS.detail);
    expect(s.targetFps).toBe(DEFAULT_SETTINGS.targetFps);
  });

  it('keeps good fields alongside corrupt ones', () => {
    const s = sanitizeSettings({ speedMultiplier: 0.5, clouds: false, detail: 'bogus' });
    expect(s.speedMultiplier).toBe(0.5);
    expect(s.clouds).toBe(false);
    expect(s.detail).toBe(DEFAULT_SETTINGS.detail);
  });

  it('sanitizes arcade HUD toggles (Phase 10)', () => {
    const s = sanitizeSettings({ hudSpeedo: false, hudTacho: 'no', hudMap: 1 });
    expect(s.hudSpeedo).toBe(false);
    expect(s.hudTacho).toBe(DEFAULT_SETTINGS.hudTacho);
    expect(s.hudMap).toBe(DEFAULT_SETTINGS.hudMap);
  });

  it('sanitizes camera / car colour / plate', () => {
    expect(DEFAULT_SETTINGS.camera).toBe('chase');
    expect(DEFAULT_SETTINGS.carColor).toBe('#b03a3a');
    expect(DEFAULT_SETTINGS.plateText).toBe('PNP4LYF');
    expect(sanitizeSettings({ camera: 'nope' }).camera).toBe('chase');
    expect(sanitizeSettings({ camera: 'heli' }).camera).toBe('heli');
    expect(sanitizeSettings({ carColor: '#ffffff' }).carColor).toBe(DEFAULT_SETTINGS.carColor);
    expect(sanitizeSettings({ carColor: '#4aa06a' }).carColor).toBe('#4aa06a');
    expect(sanitizeSettings({ plateText: 'pnp 4lyf extra' }).plateText).toBe('PNP 4LY');
    expect(sanitizeSettings({ plateText: '!!!' }).plateText).toBe('PNP4LYF');
    expect(sanitizeSettings({ plateText: 42 }).plateText).toBe('PNP4LYF');
  });
});

describe('storage', () => {
  it('round-trips settings', () => {
    const store = new MemoryStorage();
    saveSettings({ ...DEFAULT_SETTINGS, dayLengthMinutes: 60, stars: false }, store);
    const loaded = loadSettings(store);
    expect(loaded.dayLengthMinutes).toBe(60);
    expect(loaded.stars).toBe(false);
  });

  it('repairs corrupt stored JSON', () => {
    const store = new MemoryStorage();
    store.setItem('chillwave-road.settings.v1', '{not json');
    expect(loadSettings(store)).toEqual(DEFAULT_SETTINGS);
  });

  it('survives blocked storage without throwing', () => {
    const blocked = new BlockedStorage();
    expect(() => saveSettings(DEFAULT_SETTINGS, blocked)).not.toThrow();
    expect(loadSettings(blocked)).toEqual(DEFAULT_SETTINGS);
  });

  it('works with no storage at all', () => {
    expect(loadSettings(null)).toEqual(DEFAULT_SETTINGS);
    expect(() => saveSettings(DEFAULT_SETTINGS, null)).not.toThrow();
  });
});

describe('records storage (best lap)', () => {
  it('round-trips the best lap', () => {
    const store = new MemoryStorage();
    saveRecords({ bestLapSeconds: 42.5 }, store);
    expect(loadRecords(store)).toEqual({ bestLapSeconds: 42.5 });
  });

  it('rejects garbage, non-numbers and impossible times', () => {
    const store = new MemoryStorage();
    for (const raw of ['{not json', '{}', '{"bestLapSeconds":-3}', '{"bestLapSeconds":99999}', '{"bestLapSeconds":"fast"}']) {
      store.setItem('chillwave-road.records.v1', raw);
      expect(loadRecords(store).bestLapSeconds).toBeNull();
    }
  });

  it('survives blocked and absent storage without throwing', () => {
    const blocked = new BlockedStorage();
    expect(() => saveRecords({ bestLapSeconds: 1 }, blocked)).not.toThrow();
    expect(loadRecords(blocked).bestLapSeconds).toBeNull();
    expect(loadRecords(null).bestLapSeconds).toBeNull();
    expect(() => saveRecords({ bestLapSeconds: null }, null)).not.toThrow();
  });

  it('records survive independently of settings restore', () => {
    // "Restore defaults" rewrites settings but must not touch records.
    const store = new MemoryStorage();
    saveRecords({ bestLapSeconds: 30 }, store);
    saveSettings(DEFAULT_SETTINGS, store);
    expect(loadRecords(store).bestLapSeconds).toBe(30);
  });
});