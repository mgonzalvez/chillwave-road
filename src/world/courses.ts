/**
 * Courses (Phase 11): the route is no longer a random curvature walk with a
 * map derived from it — each course is a DESIGNED closed circuit in top-down
 * space, and both the 3D road and the map come from the same loop:
 *
 *  1. waypoints → closed Catmull-Rom spline, resampled by arc length to one
 *     point per route segment;
 *  2. per-segment heading change Δθ from consecutive chords → curvature in
 *     the renderer's curve units (÷ MAP_HEADING_GAIN), soft-clipped per
 *     course and circularly smoothed so clips don't kink the integrator;
 *  3. the resampled loop (normalised) IS the map: exact closure by
 *     construction, and the shape the player races.
 *
 * The 3D bend is an impressionistic read of the circuit (tight corners are
 * clipped so the shear integrator stays sane), while the map stays honest —
 * same loop, two resolutions. Seam continuity is by construction: a closed
 * loop has no seam.
 */

import { generateElevations } from './terrain';
import { createRng } from './seededRandom';
import type { Route } from './route';
import { ROAD } from '../config';

/** Heading gain shared with the map: curve units → radians per segment. */
export const MAP_HEADING_GAIN = 0.004;

export interface CourseDef {
  id: string;
  /** Display name (settings panel, HUD map label). */
  name: string;
  /** One-line flavour for the panel. */
  tagline: string;
  /** Closed top-down loop in unit-ish space (waypoints). */
  waypoints: readonly (readonly [number, number])[];
  /** Soft clip for derived curvature (renderer curve units). */
  maxCurve: number;
  /** Elevation sinusoid amplitudes (world units). */
  hillAmps: readonly [number, number, number];
  /** Parallax sway scale (calmer for twistier courses). */
  shiftScale: number;
  /** Elevation phase seed. */
  seed: number;
}

export const COURSES: readonly CourseDef[] = [
  {
    id: 'sunset-sprint',
    name: 'Sunset Sprint',
    tagline: 'Coastal flow — long sweepers, lazy crests',
    waypoints: [
      [0.12, 0.62], [0.30, 0.82], [0.55, 0.86], [0.78, 0.74],
      [0.88, 0.52], [0.80, 0.30], [0.58, 0.22], [0.38, 0.30],
      [0.22, 0.24], [0.10, 0.40],
    ],
    maxCurve: 4,
    hillAmps: [320, 140, 50],
    shiftScale: 40,
    seed: 101,
  },
  {
    id: 'hairpin-hollow',
    name: 'Hairpin Hollow',
    tagline: 'Mountain switchbacks — two hairpins, big crests',
    waypoints: [
      [0.15, 0.85], [0.55, 0.90], [0.85, 0.78], [0.88, 0.55],
      [0.60, 0.48], [0.35, 0.52], [0.20, 0.40], [0.45, 0.30],
      [0.75, 0.26], [0.88, 0.12], [0.55, 0.06], [0.18, 0.12],
      [0.08, 0.45],
    ],
    maxCurve: 12,
    hillAmps: [560, 240, 90],
    shiftScale: 6,
    seed: 202,
  },
  {
    id: 'canyon-carousel',
    name: 'Canyon Carousel',
    tagline: 'Linked sweepers — alternating crests and dips',
    waypoints: [
      [0.15, 0.50], [0.28, 0.75], [0.48, 0.62], [0.68, 0.78],
      [0.86, 0.58], [0.72, 0.35], [0.52, 0.48], [0.32, 0.30],
    ],
    maxCurve: 6,
    hillAmps: [420, 180, 60],
    shiftScale: 10,
    seed: 303,
  },
  {
    id: 'neon-grid',
    name: 'Neon Grid',
    tagline: 'Street circuit — flat, tight, unforgiving',
    waypoints: [
      [0.18, 0.82], [0.18, 0.35], [0.40, 0.35], [0.40, 0.62],
      [0.62, 0.62], [0.62, 0.22], [0.84, 0.22], [0.84, 0.88],
      [0.50, 0.92],
    ],
    maxCurve: 7,
    hillAmps: [120, 60, 20],
    shiftScale: 24,
    seed: 404,
  },
];

export type CourseId = (typeof COURSES)[number]['id'];
export const COURSE_IDS = COURSES.map((c) => c.id);

export function courseById(id: CourseId): CourseDef {
  return COURSES.find((c) => c.id === id) ?? COURSES[0];
}

export interface CourseRoute {
  route: Route;
  /** Normalised unit-box loop, [x0,y0,…], count = segmentCount + 1,
   *  last point === first (exact closure). */
  map: { points: Float64Array; count: number };
}

/** Resample a closed Catmull-Rom spline through the waypoints by arc
 *  length into `n` evenly spaced points (last === first). */
export function resampleLoop(
  waypoints: readonly (readonly [number, number])[],
  n: number,
): Float64Array {
  const m = waypoints.length;
  const sub = 32; // spline subdivisions per waypoint span
  // Dense polyline.
  const dxs: number[] = [];
  const dys: number[] = [];
  for (let i = 0; i < m; i++) {
    const p0 = waypoints[(i - 1 + m) % m];
    const p1 = waypoints[i];
    const p2 = waypoints[(i + 1) % m];
    const p3 = waypoints[(i + 2) % m];
    for (let s = 0; s < sub; s++) {
      const t = s / sub;
      const t2 = t * t;
      const t3 = t2 * t;
      // Catmull-Rom basis.
      const x =
        0.5 *
        (2 * p1[0] +
          (-p0[0] + p2[0]) * t +
          (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 +
          (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3);
      const y =
        0.5 *
        (2 * p1[1] +
          (-p0[1] + p2[1]) * t +
          (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 +
          (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3);
      dxs.push(x);
      dys.push(y);
    }
  }
  const dense = m * sub;
  // Cumulative arc length.
  const cum = new Float64Array(dense + 1);
  for (let i = 0; i < dense; i++) {
    const j = (i + 1) % dense;
    const d = Math.hypot(dxs[j] - dxs[i], dys[j] - dys[i]);
    cum[i + 1] = cum[i] + d;
  }
  const total = cum[dense];
  // Uniform resample.
  const pts = new Float64Array((n + 1) * 2);
  let seg = 0;
  for (let i = 0; i <= n; i++) {
    const target = (i / n) * total;
    while (seg < dense - 1 && cum[seg + 1] < target) seg++;
    const span = cum[seg + 1] - cum[seg] || 1;
    const t = (target - cum[seg]) / span;
    const j = (seg + 1) % dense;
    pts[i * 2] = dxs[seg] + (dxs[j] - dxs[seg]) * t;
    pts[i * 2 + 1] = dys[seg] + (dys[j] - dys[seg]) * t;
  }
  // Exact closure.
  pts[n * 2] = pts[0];
  pts[n * 2 + 1] = pts[1];
  return pts;
}

function wrapAngle(a: number): number {
  while (a > Math.PI) a -= 2 * Math.PI;
  while (a < -Math.PI) a += 2 * Math.PI;
  return a;
}

/** Build the route + map for a course. Deterministic; no DOM. */
export function buildCourse(courseId: CourseId): CourseRoute {
  const course = courseById(courseId);
  const n = ROAD.segmentCount;
  const pts = resampleLoop(course.waypoints, n);

  // Chord headings around the loop; curvature = heading change per segment.
  const curves = new Float64Array(n);
  const headings = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    headings[i] = Math.atan2(pts[j * 2 + 1] - pts[i * 2 + 1], pts[j * 2] - pts[i * 2]);
  }
  for (let i = 0; i < n; i++) {
    const d = wrapAngle(headings[(i + 1) % n] - headings[i]);
    curves[i] = Math.max(-course.maxCurve, Math.min(course.maxCurve, d / MAP_HEADING_GAIN));
  }
  // Circular smoothing until the dx integrator stays calm: soft-clipped
  // peaks would otherwise kink at the clip onset (measured up to 2.5 rad
  // per segment on switchback courses). Capped so tight courses keep their
  // character instead of being smoothed into oblivion; the MAP (the actual
  // circuit shape) is unaffected by any of this.
  for (let pass = 0; pass < 8; pass++) {
    let maxSlope = 0;
    for (let i = 1; i < n; i++) {
      maxSlope = Math.max(maxSlope, Math.abs(curves[i] - curves[i - 1]));
    }
    const wrap = Math.abs(curves[0] - curves[n - 1]);
    if (Math.max(maxSlope, wrap) <= 0.8) break;
    const out = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      out[i] =
        0.25 * curves[(i - 1 + n) % n] + 0.5 * curves[i] + 0.25 * curves[(i + 1) % n];
    }
    curves.set(out);
  }

  const elevations = generateElevations(createRng(course.seed), n, course.hillAmps);

  // Map: normalise the resampled loop into the unit box.
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (let i = 0; i < n; i++) {
    if (pts[i * 2] < minX) minX = pts[i * 2];
    if (pts[i * 2] > maxX) maxX = pts[i * 2];
    if (pts[i * 2 + 1] < minY) minY = pts[i * 2 + 1];
    if (pts[i * 2 + 1] > maxY) maxY = pts[i * 2 + 1];
  }
  const spanX = maxX - minX > 1e-9 ? maxX - minX : 1;
  const spanY = maxY - minY > 1e-9 ? maxY - minY : 1;
  const mapPoints = new Float64Array((n + 1) * 2);
  for (let i = 0; i <= n; i++) {
    mapPoints[i * 2] = (pts[i * 2] - minX) / spanX;
    mapPoints[i * 2 + 1] = (pts[i * 2 + 1] - minY) / spanY;
  }

  return {
    route: {
      segmentCount: n,
      segmentLength: ROAD.segmentLength,
      length: n * ROAD.segmentLength,
      dashPeriod: ROAD.dashPeriod,
      curves,
      elevations,
    },
    map: { points: mapPoints, count: n + 1 },
  };
}
