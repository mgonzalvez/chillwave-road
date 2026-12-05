import { describe, expect, it } from 'vitest';
import { SimClock, formatClock } from '../src/sim/clock';

describe('SimClock', () => {
  it('advances proportionally to day length in simulated mode', () => {
    const c = new SimClock(0, 12, 'simulated');
    c.update(60); // 60 s of a 12-minute day = 1/12 of a day
    expect(c.minutes).toBeCloseTo(120, 6);
    const c2 = new SimClock(0, 60, 'simulated');
    c2.update(60);
    expect(c2.minutes).toBeCloseTo(24, 6);
  });

  it('does not advance in fixed mode', () => {
    const c = new SimClock(720, 12, 'fixed');
    for (let i = 0; i < 100; i++) c.update(1);
    expect(c.minutes).toBe(720);
  });

  it('reads local time in system mode', () => {
    const c = new SimClock(0, 12, 'system');
    c.update(0.016);
    const now = new Date();
    const expected = now.getHours() * 60 + now.getMinutes();
    expect(Math.floor(c.minutes)).toBe(expected);
  });

  it('wraps at midnight', () => {
    const c = new SimClock(1439, 12, 'simulated');
    c.update(1); // 1 s of a 12-min day = 2 min of sim time
    expect(c.minutes).toBeCloseTo(1, 6);
  });

  it('normalises constructor input', () => {
    expect(new SimClock(1500).minutes).toBe(60);
    expect(new SimClock(-60).minutes).toBe(1380);
  });
});

describe('formatClock', () => {
  it('formats minutes as HH:MM and wraps', () => {
    expect(formatClock(0)).toBe('00:00');
    expect(formatClock(1439)).toBe('23:59');
    expect(formatClock(1500)).toBe('01:00');
    expect(formatClock(725.9)).toBe('12:05');
  });
});