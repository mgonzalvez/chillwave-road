/**
 * Lap tracking (v3 Phase 10, arcade mode). Pure and deterministic: the
 * renderer owns the tracker instance, this module owns the rules.
 *
 * A lap completes when the monotonic travelDistance crosses a multiple of
 * the route length (the loop seam — the same place the checkered band and
 * gantry sit). Because travelDistance never decreases, crossing detection
 * is a plain floor() comparison; a huge dt can skip several seams at once
 * and every skip is counted (tested).
 */

export interface LapTracker {
  routeLength: number;
  /** Laps completed this session (mode switches reset it). */
  laps: number;
  /** Seconds elapsed in the current lap. */
  lapTime: number;
  /** Duration of the most recent completed lap, seconds. */
  lastLap: number | null;
  /** Best lap of all time, seconds (persisted across sessions). */
  bestLap: number | null;
  /** floor(travelDistance / routeLength) at the last update. */
  crossings: number;
}

export interface LapEvent {
  crossed: boolean;
  lastLap: number | null;
}

/**
 * Create a tracker anchored at the current position: `startDistance` sets
 * the crossing baseline so resuming mid-lap never fires a phantom crossing.
 */
export function createLapTracker(
  routeLength: number,
  startDistance: number,
  bestLap: number | null,
): LapTracker {
  return {
    routeLength,
    laps: 0,
    lapTime: 0,
    lastLap: null,
    bestLap,
    crossings: Math.floor(startDistance / routeLength),
  };
}

/**
 * Advance the tracker. `dt` is already clamped app-side; a negative dt is
 * ignored (lap time never runs backwards). Returns whether the seam was
 * crossed this step and the completed lap's duration.
 */
export function updateLaps(tracker: LapTracker, travelDistance: number, dt: number): LapEvent {
  tracker.lapTime += Math.max(0, dt);
  const crossings = Math.floor(travelDistance / tracker.routeLength);
  let crossed = false;
  let lastLap: number | null = null;
  if (crossings > tracker.crossings) {
    crossed = true;
    lastLap = tracker.lapTime;
    tracker.lastLap = lastLap;
    tracker.laps += crossings - tracker.crossings;
    tracker.lapTime = 0;
    if (tracker.bestLap === null || lastLap < tracker.bestLap) {
      tracker.bestLap = lastLap;
    }
  }
  tracker.crossings = crossings;
  return { crossed, lastLap };
}

/** "m:ss.cc" for lap times; a stable placeholder for "no time yet". */
export function formatLapTime(seconds: number | null): string {
  if (seconds === null || !Number.isFinite(seconds) || seconds < 0) return '--:--.--';
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  const cs = Math.floor((seconds * 100) % 100);
  const pad = (n: number): string => String(n).padStart(2, '0');
  return `${m}:${pad(s)}.${pad(cs)}`;
}
