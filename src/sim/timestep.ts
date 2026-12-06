/**
 * Fixed-timestep simulation stepper (backlog #4).
 *
 * Physics (traffic AI, player car, contact resolution) integrates at a
 * fixed 120 Hz step regardless of render rate, so a 30 fps frame and a
 * 144 fps frame advance the sim identically per wall-clock second and
 * contact bands can never be tunnelled by a long frame. The carry is kept
 * between frames; a spiral guard drops the backlog after a stall instead
 * of freezing the sim.
 */

export const SIM_STEP = 1 / 120;
/** Cap substeps per frame: a stalled tab must not freeze the sim on catch-up. */
export const MAX_SUBSTEPS = 6;
/** dt above this is a stall, not a frame (matches MAX_DELTA_SECONDS usage). */
const STALL_DT = 0.25;

export interface Stepper {
  /** Consume dt, return how many fixed steps to run this frame. */
  advance(dt: number): number;
  reset(): void;
}

export function createStepper(
  step = SIM_STEP,
  maxSteps = MAX_SUBSTEPS,
): Stepper {
  let acc = 0;
  return {
    advance(dt: number): number {
      acc += Math.min(Math.max(dt, 0), STALL_DT);
      let n = 0;
      while (acc >= step && n < maxSteps) {
        acc -= step;
        n++;
      }
      if (acc >= step) acc = 0; // spiral guard
      return n;
    },
    reset(): void {
      acc = 0;
    },
  };
}
