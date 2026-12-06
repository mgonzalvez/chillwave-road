/**
 * Top-down route map for the arcade HUD (v3 Phase 10). Pure geometry:
 * integrates a heading around the loop (the same curvature profile the 3D
 * renderer uses), then FORCES closure by distributing the residual gap
 * linearly across all points — the integrated heading of a stylised route
 * does not generally return to the start, and the map must be a closed
 * circuit (tested).
 *
 * Output is normalised into the unit box; the HUD scales it into its inset
 * panel. No canvas access here, so closure/bounds are unit-testable.
 */

import { wrapMod } from '../math/interpolation';
import type { Route } from './route';

/**
 * Heading gain: route curvature units → radians per segment. Calibrated so
 * the gentle profile bends gently (total winding ≈ ±1 rad) and curvy reads
 * as a loopy alpine circuit without self-intersecting chaos.
 */
export const MAP_HEADING_GAIN = 0.004;

export interface RouteMap {
  /**
   * Closed polyline in the unit box as [x0, y0, x1, y1, …]. There are
   * `count` points and points[count - 1] === points[0] exactly (closure).
   */
  points: Float64Array;
  count: number;
}

export function buildRouteMap(route: Route): RouteMap {
  const n = route.segmentCount;
  const xs = new Float64Array(n + 1);
  const ys = new Float64Array(n + 1);

  let heading = 0;
  let x = 0;
  let y = 0;
  for (let i = 0; i < n; i++) {
    heading += route.curves[i] * MAP_HEADING_GAIN;
    x += Math.sin(heading) * route.segmentLength;
    y += Math.cos(heading) * route.segmentLength;
    xs[i + 1] = x;
    ys[i + 1] = y;
  }

  // Force closure: the residual gap (last → first) is spread linearly so
  // the shape keeps its bends but the circuit joins exactly.
  const gx = -x;
  const gy = -y;
  for (let i = 1; i <= n; i++) {
    const f = i / n;
    xs[i] += gx * f;
    ys[i] += gy * f;
  }
  xs[0] = 0;
  ys[0] = 0;

  // Normalise into [0, 1] on both axes (guard degenerate spans).
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (let i = 0; i <= n; i++) {
    if (xs[i] < minX) minX = xs[i];
    if (xs[i] > maxX) maxX = xs[i];
    if (ys[i] < minY) minY = ys[i];
    if (ys[i] > maxY) maxY = ys[i];
  }
  const spanX = maxX - minX > 1e-9 ? maxX - minX : 1;
  const spanY = maxY - minY > 1e-9 ? maxY - minY : 1;

  const points = new Float64Array((n + 1) * 2);
  for (let i = 0; i <= n; i++) {
    points[i * 2] = (xs[i] - minX) / spanX;
    points[i * 2 + 1] = (ys[i] - minY) / spanY;
  }
  return { points, count: n + 1 };
}

/**
 * Map coordinate for a loop position: the polyline point of the segment
 * containing `pos`. Wraps like the route itself.
 */
export function mapPointAt(
  map: RouteMap,
  route: Route,
  pos: number,
): { x: number; y: number } {
  const i =
    Math.floor(wrapMod(pos, route.length) / route.segmentLength) % route.segmentCount;
  return { x: map.points[i * 2], y: map.points[i * 2 + 1] };
}
