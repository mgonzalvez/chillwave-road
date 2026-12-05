import { describe, expect, it } from 'vitest';
import { clamp, lerp, smoothstep, wrapMod } from '../src/math/interpolation';

describe('clamp', () => {
  it('bounds values', () => {
    expect(clamp(-1, 0, 1)).toBe(0);
    expect(clamp(0.5, 0, 1)).toBe(0.5);
    expect(clamp(2, 0, 1)).toBe(1);
  });
});

describe('lerp', () => {
  it('interpolates endpoints exactly', () => {
    expect(lerp(10, 20, 0)).toBe(10);
    expect(lerp(10, 20, 1)).toBe(20);
    expect(lerp(10, 20, 0.5)).toBe(15);
  });
});

describe('smoothstep', () => {
  it('eases between 0 and 1 and clamps outside', () => {
    expect(smoothstep(0)).toBe(0);
    expect(smoothstep(1)).toBe(1);
    expect(smoothstep(0.5)).toBe(0.5);
    expect(smoothstep(-1)).toBe(0);
    expect(smoothstep(2)).toBe(1);
  });
});

describe('wrapMod', () => {
  it('always returns a value in [0, m)', () => {
    for (const v of [-10, -1, 0, 1, 9, 10, 11, -25]) {
      const r = wrapMod(v, 10);
      expect(r).toBeGreaterThanOrEqual(0);
      expect(r).toBeLessThan(10);
    }
    expect(wrapMod(-1, 10)).toBe(9);
    expect(wrapMod(0, 10)).toBe(0);
  });
});