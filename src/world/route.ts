/**
 * The looping route. Phase 1: a flat, uniform segment loop (curves/hills
 * arrive in Phase 2). The important invariants established now:
 *
 *  - travelDistance is monotonically increasing; scene position is
 *    travelDistance % routeLength (no accumulating pixel offsets).
 *  - routeLength is an exact multiple of the marking periods, so lane dashes
 *    and ground shading are continuous across the loop seam (tested).
 */

import { wrapMod } from '../math/interpolation';

export interface Route {
  segmentCount: number;
  segmentLength: number;
  /** Total world length of one loop. */
  length: number;
  /** World units per dash (and per gap); full on/off cycle is 2× this. */
  dashPeriod: number;
}

export function createRoute(segmentCount: number, segmentLength: number, dashPeriod: number): Route {
  return { segmentCount, segmentLength, dashPeriod, length: segmentCount * segmentLength };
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