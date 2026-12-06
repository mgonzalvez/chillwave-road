/**
 * Seamless procedural terrain: road curvature and elevation profiles.
 *
 * Elevation: sums of integer-frequency sinusoids over the loop, which are
 * by construction perfectly seamless and smooth (spec §6.4: rolling hills,
 * no impossible cliffs).
 *
 * All randomness is seeded (spec §6.1).
 */

import type { Rng } from './seededRandom';

const TAU = Math.PI * 2;

/**
 * Elevation per segment (world units above the datum). Integer-frequency
 * sinusoids over the loop length → seamless by construction.
 */
export function generateElevations(
  rng: Rng,
  segmentCount: number,
  amps: readonly [number, number, number],
): Float64Array {
  const freqs: [number, number, number] = [rng.int(1, 2), rng.int(3, 5), rng.int(6, 9)];
  const phases = [rng.range(0, TAU), rng.range(0, TAU), rng.range(0, TAU)];
  const elevations = new Float64Array(segmentCount);
  for (let i = 0; i < segmentCount; i++) {
    const u = (i / segmentCount) * TAU;
    elevations[i] =
      amps[0] * Math.sin(freqs[0] * u + phases[0]) +
      amps[1] * Math.sin(freqs[1] * u + phases[1]) +
      amps[2] * Math.sin(freqs[2] * u + phases[2]);
  }
  return elevations;
}