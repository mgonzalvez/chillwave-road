/**
 * Simulated clock (spec §8.1). The day/night cycle advances independently
 * of road speed; modes: accelerated simulation, fixed phase, or system
 * local time.
 */

export type ClockMode = 'simulated' | 'fixed' | 'system';

export class SimClock {
  private _minutes: number;
  dayLengthMinutes: number;
  mode: ClockMode;

  constructor(initialMinutes = 480, dayLengthMinutes = 12, mode: ClockMode = 'simulated') {
    this._minutes = ((initialMinutes % 1440) + 1440) % 1440;
    this.dayLengthMinutes = dayLengthMinutes;
    this.mode = mode;
  }

  /** Minutes since local midnight, [0, 1440). */
  get minutes(): number {
    return this._minutes;
  }

  /** Jump to a specific minute-of-day (QA hooks, time scrubber). */
  setMinutes(minutes: number): void {
    this._minutes = ((minutes % 1440) + 1440) % 1440;
  }

  /** Advance by dt real seconds. `fixed` holds, `system` reads the clock. */
  update(dtSeconds: number): void {
    if (this.mode === 'simulated') {
      const minutesPerSecond = 1440 / (this.dayLengthMinutes * 60);
      this._minutes = (this._minutes + dtSeconds * minutesPerSecond) % 1440;
    } else if (this.mode === 'system') {
      const now = new Date();
      this._minutes = now.getHours() * 60 + now.getMinutes() + now.getSeconds() / 60;
    }
  }
}

/** "HH:MM" for debug overlays and QA. */
export function formatClock(minutes: number): string {
  const m = Math.floor(((minutes % 1440) + 1440) % 1440);
  const h = Math.floor(m / 60);
  const mm = m % 60;
  return `${String(h).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}