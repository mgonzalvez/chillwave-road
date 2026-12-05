/**
 * Seamless procedural terrain: road curvature and elevation profiles.
 *
 * Curves: node-based with smoothstep easing between nodes. The first and
 * last nodes are pinned to 0 (with a forced ease-out at the tail), so the
 * profile is C1-continuous across the loop seam — no kinks when the route
 * wraps (spec §6.4).
 *
 * Elevation: sums of integer-frequency sinusoids over the loop, which are
 * by construction perfectly seamless and smooth (spec §6.4: rolling hills,
 * no impossible cliffs).
 *
 * All randomness is seeded (spec §6.1).
 */

import { lerp, smoothstep } from '../math/interpolation';
import type { Rng } from './seededRandom';

const TAU = Math.PI * 2;

/**
 * Curvature per segment. Gentle by construction: node targets are bounded by
 * maxCurve and spacing is wide, so bends stay long and lazy (spec §6.4).
 */
export function generateCurves(rng: Rng, segmentCount: number, maxCurve: number): Float64Array {
  // Node list: value 0 at both ends, gentle targets between.
  const nodes: { pos: number; value: number }[] = [{ pos: 0, value: 0 }];
  let pos = rng.int(90, 170);
  while (pos < segmentCount - 220) {
    const value = rng.next() < 0.35 ? 0 : rng.range(-maxCurve, maxCurve);
    nodes.push({ pos, value });
    pos += rng.int(90, 210);
  }
  nodes.push({ pos: segmentCount, value: 0 });

  const valueAt = (i: number): number => {
    // Two-pointer walk (nodes are sorted by pos).
    let a = 0;
    while (a + 1 < nodes.length - 1 && nodes[a + 1].pos <= i) a++;
    const na = nodes[a];
    const nb = nodes[a + 1];
    if (i >= nb.pos) return nb.value;
    const t = smoothstep((i - na.pos) / (nb.pos - na.pos));
    return lerp(na.value, nb.value, t);
  };

  const curves = new Float64Array(segmentCount);
  for (let i = 0; i < segmentCount; i++) curves[i] = valueAt(i);

  // Force a clean ease back to zero over the final stretch so the seam
  // joins value 0 to value 0 with zero slope.
  const tailStart = Math.max(1, segmentCount - 90);
  const tailValue = curves[tailStart];
  for (let i = tailStart; i < segmentCount; i++) {
    const t = smoothstep((i - tailStart) / (segmentCount - tailStart));
    curves[i] = tailValue * (1 - t);
  }
  curves[0] = 0;
  return curves;
}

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