import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS, sanitizeSettings } from '../src/settings';
import { loadSettings, saveSettings } from '../src/controls/storage';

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