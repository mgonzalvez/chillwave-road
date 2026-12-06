import { describe, expect, it } from 'vitest';
import { gearFor, needleAngle, speedToKph } from '../src/render/hud';
import { HUD, SPEED } from '../src/config';

describe('HUD gauge math', () => {
  it('maps speed to km/h monotonically, full scale at manual top speed', () => {
    expect(speedToKph(0)).toBe(0);
    expect(speedToKph(-100)).toBe(0); // clamped, never negative
    const top = SPEED.baseUnitsPerSecond * 1.25; // MANUAL_TOP_MULTIPLIER
    expect(speedToKph(top)).toBeCloseTo(HUD.maxKph, 6);
    expect(speedToKph(1000)).toBeLessThan(speedToKph(2000));
    expect(speedToKph(2000)).toBeLessThan(speedToKph(3000));
  });

  it('cruise speed reads a plausible highway figure', () => {
    const kph = speedToKph(SPEED.baseUnitsPerSecond);
    expect(kph).toBeGreaterThan(150);
    expect(kph).toBeLessThan(HUD.maxKph);
  });

  it('gearFor spans the dial in equal bands', () => {
    expect(gearFor(0)).toEqual({ gear: 1, rpm: 0.15 });
    const span = HUD.maxKph / HUD.gears;
    expect(gearFor(span - 0.001).gear).toBe(1);
    expect(gearFor(span).gear).toBe(2);
    expect(gearFor(HUD.maxKph).gear).toBe(HUD.gears); // clamped, never over
    expect(gearFor(9999).gear).toBe(HUD.gears);
  });

  it('rpm stays in [0.15, 1] and sweeps within each gear', () => {
    for (let kph = 0; kph <= HUD.maxKph; kph += 1.7) {
      const { rpm } = gearFor(kph);
      expect(rpm).toBeGreaterThanOrEqual(0.15);
      expect(rpm).toBeLessThanOrEqual(1.0001);
    }
    // Monotonic within a gear band.
    const span = HUD.maxKph / HUD.gears;
    let prev = -1;
    for (let k = 0; k < span; k += 0.5) {
      const { rpm } = gearFor(k);
      expect(rpm).toBeGreaterThan(prev);
      prev = rpm;
    }
  });

  it('needleAngle sweeps 270° from 135° and clamps', () => {
    const deg = (rad: number) => (rad * 180) / Math.PI;
    expect(deg(needleAngle(0))).toBeCloseTo(135, 9);
    expect(deg(needleAngle(1))).toBeCloseTo(405, 9);
    expect(deg(needleAngle(0.5))).toBeCloseTo(270, 9);
    expect(deg(needleAngle(-5))).toBeCloseTo(135, 9);
    expect(deg(needleAngle(9))).toBeCloseTo(405, 9);
  });
});
