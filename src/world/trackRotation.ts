/**
 * Track rotation (Phase 13.3). Pure rules only — the renderer owns the
 * triggers (lap crossing in arcade, simulated-day count in screensaver).
 *
 * Rotation is session-local: it advances *from* the user's chosen course
 * but never rewrites that choice, so the settings panel stays truthful and
 * every session starts on the selected course.
 */

import { COURSE_IDS, type CourseId } from './courses';

/** Rotation modes: 'off' locks the session to the chosen course. */
export type TrackRotation = 'off' | 'auto';

/** The next course in the rotation cycle (wraps at the end). */
export function nextCourseId(current: CourseId): CourseId {
  const i = COURSE_IDS.indexOf(current);
  return COURSE_IDS[(i + 1) % COURSE_IDS.length];
}

/**
 * Accumulates simulated minutes and fires once per period. The caller
 * supplies deltas already wrapped into [0, 1440) (a midnight wrap adds
 * 1440 to the delta). A huge jump (e.g. a system-clock resync) fires once
 * and discards the surplus — a screensaver should advance one track, not
 * five.
 */
export class SimPeriodTimer {
  private accum = 0;

  constructor(private readonly periodMinutes: number) {}

  /** Add elapsed simulated minutes; true when the period elapsed. */
  add(deltaMinutes: number): boolean {
    this.accum += Math.max(0, deltaMinutes);
    if (this.accum >= this.periodMinutes) {
      this.accum %= this.periodMinutes;
      return true;
    }
    return false;
  }

  /** Clear the accumulation (manual course change). */
  reset(): void {
    this.accum = 0;
  }
}