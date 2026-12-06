import { describe, expect, it } from 'vitest';
import { engineFrequency } from '../src/audio/engine';

describe('engineFrequency', () => {
  it('rises with rpm and speed, clamped to sane bounds', () => {
    expect(engineFrequency(0, 0)).toBe(55);
    expect(engineFrequency(1, 1)).toBe(55 + 160 + 40);
    expect(engineFrequency(-5, -5)).toBe(55);
    expect(engineFrequency(9, 9)).toBeCloseTo(255, 6);
    let prev = -Infinity;
    for (let i = 0; i <= 10; i++) {
      const f = engineFrequency(i / 10, i / 10);
      expect(f).toBeGreaterThan(prev);
      prev = f;
    }
  });
});
