import { describe, expect, it } from 'vitest';
import { createLapTracker, formatLapTime, updateLaps } from '../src/sim/laps';
import { ROAD } from '../src/config';

const L = ROAD.segmentCount * ROAD.segmentLength; // 153600

describe('lap tracking', () => {
  it('anchors crossings to the start distance (no phantom lap)', () => {
    const t = createLapTracker(L, L * 2 + 5000, null);
    expect(t.crossings).toBe(2);
    expect(t.laps).toBe(0);
    const ev = updateLaps(t, L * 2 + 5100, 0.02);
    expect(ev.crossed).toBe(false);
    expect(t.laps).toBe(0);
  });

  it('counts a lap when the seam is crossed', () => {
    const t = createLapTracker(L, 0, null);
    updateLaps(t, 1000, 20); // 20 s into lap 1
    const ev = updateLaps(t, L + 10, 0.05); // cross the seam
    expect(ev.crossed).toBe(true);
    // The crossing step's dt counts toward the finished lap; lapTime
    // restarts from zero.
    expect(ev.lastLap).toBeCloseTo(20.05, 6);
    expect(t.laps).toBe(1);
    expect(t.lapTime).toBe(0);
    expect(t.lastLap).toBeCloseTo(20.05, 6);
    expect(t.bestLap).toBeCloseTo(20.05, 6);
  });

  it('counts multiple seams skipped in one step', () => {
    const t = createLapTracker(L, 0, null);
    const ev = updateLaps(t, L * 3 + 5, 0.05);
    expect(ev.crossed).toBe(true);
    expect(t.laps).toBe(3);
  });

  it('keeps the best lap across slower laps', () => {
    const t = createLapTracker(L, 0, null);
    updateLaps(t, L + 1, 30); // 30 s lap
    updateLaps(t, L * 2 + 2, 40); // slower
    expect(t.bestLap).toBeCloseTo(30, 6);
    expect(t.lastLap).toBeCloseTo(40, 6);
    updateLaps(t, L * 3 + 3, 25); // faster
    expect(t.bestLap).toBeCloseTo(25, 6);
    expect(t.laps).toBe(3);
  });

  it('never runs lap time backwards on a negative dt', () => {
    const t = createLapTracker(L, 0, null);
    updateLaps(t, 10, 5);
    updateLaps(t, 20, -3);
    expect(t.lapTime).toBe(5);
  });

  it('formats lap times', () => {
    expect(formatLapTime(null)).toBe('--:--.--');
    expect(formatLapTime(83.456)).toBe('1:23.45');
    expect(formatLapTime(5.005)).toBe('0:05.00');
    expect(formatLapTime(0)).toBe('0:00.00');
  });
});
