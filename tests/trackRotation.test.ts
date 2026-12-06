import { describe, expect, it } from 'vitest';
import { nextCourseId, SimPeriodTimer } from '../src/world/trackRotation';
import { COURSE_IDS } from '../src/world/courses';

describe('track rotation', () => {
  it('nextCourseId walks the course list in order and wraps', () => {
    for (let i = 0; i < COURSE_IDS.length; i++) {
      expect(nextCourseId(COURSE_IDS[i])).toBe(COURSE_IDS[(i + 1) % COURSE_IDS.length]);
    }
    // A full cycle returns to the start.
    let id = COURSE_IDS[0];
    for (let i = 0; i < COURSE_IDS.length; i++) id = nextCourseId(id);
    expect(id).toBe(COURSE_IDS[0]);
  });

  it('SimPeriodTimer fires exactly once per period', () => {
    const t = new SimPeriodTimer(2880); // 2 simulated days
    expect(t.add(1440)).toBe(false); // one day: not yet
    expect(t.add(1439)).toBe(false);
    expect(t.add(1)).toBe(true); // 2880 total: fire
    expect(t.add(10)).toBe(false); // accumulation cleared on fire
  });

  it('SimPeriodTimer ignores negative deltas and fires once on huge jumps', () => {
    const t = new SimPeriodTimer(100);
    expect(t.add(-50)).toBe(false);
    expect(t.add(150)).toBe(true);
    // A system-clock resync of many periods must advance one track, not five.
    expect(t.add(1000)).toBe(true);
    // Surplus was discarded: accum is back at 50, so 49 more is still short.
    expect(t.add(49)).toBe(false);
  });

  it('reset clears the accumulation', () => {
    const t = new SimPeriodTimer(100);
    t.add(99);
    t.reset();
    expect(t.add(50)).toBe(false);
    expect(t.add(50)).toBe(true);
  });
});