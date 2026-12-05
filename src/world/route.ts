/**
 * The looping route. Phase 2 adds seamless curvature and elevation profiles
 * (see world/terrain.ts). Invariants:
 *
 *  - travelDistance is monotonically increasing; scene position is
 *    travelDistance % routeLength (no accumulating pixel offsets).
 *  - routeLength is an exact multiple of the marking periods, so lane dashes
 *    and ground shading are continuous across the loop seam (tested).
 *  - curves/elevations are C1-continuous across the seam (tested).
 */

import { wrapMod } from '../math/interpolation';
import { generateCurves, generateElevations } from './terrain';
import { createRng } from './seededRandom';

export interface Route {
  segmentCount: number;
  segmentLength: number;
  /** Total world length of one loop. */
  length: number;
  /** World units per dash (and per gap); full on/off cycle is 2× this. */
  dashPeriod: number;
  /** Curvature per segment (world lateral units added to dx each segment). */
  curves: Float64Array;
  /** Elevation per segment, world units above the datum. */
  elevations: Float64Array;
}

export interface RouteOptions {
  seed: number;
  segmentCount: number;
  segmentLength: number;
  dashPeriod: number;
  maxCurve: number;
  hillAmps: readonly [number, number, number];
}

export function createRoute(o: RouteOptions): Route {
  const rng = createRng(o.seed);
  return {
    segmentCount: o.segmentCount,
    segmentLength: o.segmentLength,
    dashPeriod: o.dashPeriod,
    length: o.segmentCount * o.segmentLength,
    curves: generateCurves(rng, o.segmentCount, o.maxCurve),
    elevations: generateElevations(rng, o.segmentCount, o.hillAmps),
  };
}

/** Camera / scene position within the loop, in [0, route.length). */
export function scenePosition(travelDistance: number, route: Route): number {
  return wrapMod(travelDistance, route.length);
}

/** Index of the segment containing a position within the loop. */
export function segmentIndexAt(position: number, route: Route): number {
  return Math.floor(wrapMod(position, route.length) / route.segmentLength);
}

/**
 * Lane-dash phase for a world Z coordinate: true while a dash is drawn.
 * Continuous across the loop seam because route.length % dashPeriod === 0
 * (enforced by createRoute's callers + tests).
 */
export function isDashOn(worldZ: number, route: Route): boolean {
  return Math.floor(worldZ / route.dashPeriod) % 2 === 0;
}

/** Subtle two-tone ground shading, alternating on a longer period than dashes. */
export function groundShadePhase(worldZ: number, route: Route): number {
  return Math.floor(worldZ / (route.dashPeriod * 2)) % 2;
}

/** Interpolated road elevation at a loop position. */
export function elevationAt(route: Route, z: number): number {
  const pos = wrapMod(z, route.length);
  const i = Math.floor(pos / route.segmentLength);
  const t = (pos - i * route.segmentLength) / route.segmentLength;
  const a = route.elevations[i];
  const b = route.elevations[(i + 1) % route.segmentCount];
  return a + (b - a) * t;
}