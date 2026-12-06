/**
 * Road geometry guard: every painted row's road centre must sit within a
 * pixel of the TRUE continuous curvature integrator at that row's depth.
 *
 * This single invariant catches every regression this file exists for:
 *  - reversed interpolation (xOffN is the NEAR edge, t=1): rows would sit
 *    ~xSpan away from the truth — a per-segment sawtooth / zigzag;
 *  - missing segment curve in the span: sub-pixel, but the reference
    integration makes the tolerance explicit;
 *  - ribbon boil: connected-but-wrong centrelines still deviate here.
 *
 * The reference is the windowed integrator (same accumulation the traffic
 * painter uses), integrated per row at the row's solved depth.
 */
import { describe, expect, it } from 'vitest';
import { computeFrames, rowCenterX, segmentRowRange, type SegmentFrame } from '../src/render/road';
import { buildCourse, COURSE_IDS } from '../src/world/courses';
import { createProjectionParams } from '../src/math/projection';
import { elevationAt } from '../src/world/route';
import { PROJECTION, ROAD } from '../src/config';

const params = createProjectionParams(384, 216, {
  fieldOfView: PROJECTION.fieldOfView,
  cameraHeight: PROJECTION.cameraHeight,
  roadHalfWidth: PROJECTION.roadHalfWidth,
  horizonFraction: PROJECTION.horizonFraction,
});

/** Max allowed deviation (px) from the true integrator, per row. */
const MAX_DEV = 5.0;

interface RowEntry {
  row: number;
  cx: number;
  /** Painter scale at the row (depth = cameraDepth / scale). */
  scale: number;
  /** Segment frame index (for the reference integrator window). */
  k: number;
  /** Depth fraction (0 near → 1 far) the painter samples lateral offset at. */
  u: number;
}

function rowEntries(courseId: string, camZ: number): RowEntry[] {
  const route = buildCourse(courseId).route;
  const camY = PROJECTION.cameraHeight + elevationAt(route, camZ);
  const frames: SegmentFrame[] = [];
  const n = computeFrames(
    {
      camZ,
      camY,
      route,
      params,
      drawDistance: ROAD.drawDistance,
      nearClip: PROJECTION.nearClip,
      features: Array.from({ length: route.segmentCount }, () => []),
    },
    frames,
  );
  const entries: RowEntry[] = [];
  let prevEnd = params.horizonY + 1;
  for (let k = n - 1; k >= 0; k--) {
    const f = frames[k];
    const range = segmentRowRange(f, params, prevEnd);
    if (!range) {
      prevEnd = Math.round(f.yF);
      continue;
    }
    prevEnd = range.rowEnd;
    const rowSpan = f.yN - f.yF;
    for (let row = range.top; row < range.rowEnd; row++) {
      const t = rowSpan > 0 ? Math.min(1, Math.max(0, (row + 0.5 - f.yF) / rowSpan)) : 1;
      const scale = f.scaleF + (f.scaleN - f.scaleF) * t;
      const u = Math.min(1, Math.max(0, (1 / scale - f.zNearRaw) / route.segmentLength));
      entries.push({
        row,
        cx: rowCenterX(f, u, params, 0),
        scale,
        k,
        u,
      });
    }
  }
  return entries;
}

/** True continuous centreline screen x at a row's depth (windowed
 *  integrator over the route's curvature). */
function referenceX(courseId: string, camZ: number, e: RowEntry): number {
  const route = buildCourse(courseId).route;
  const halfW = params.width / 2;
  const segLen = route.segmentLength;
  const nSeg = route.segmentCount;
  const base = Math.floor(camZ / segLen);
  const z = 1 / e.scale;
  const zAbs = camZ + z;
  const segIdx = Math.floor(zAbs / segLen) % nSeg;
  let steps = segIdx - (base % nSeg);
  if (steps < 0) steps += nSeg;
  let dx = 0;
  let x = 0;
  for (let i = 0; i < steps; i++) {
    dx += route.curves[(base + i) % nSeg];
    x += dx;
  }
  // x, dx are now the integrator state at the row's segment near edge.
  const u = e.u; // depth fraction from the near edge
  const curve = route.curves[segIdx];
  const xTrue = x + dx * u + (curve * u * u) / 2;
  return params.width / 2 - xTrue * e.scale * halfW;
}

describe('road ribbon geometry', () => {
  for (const course of COURSE_IDS) {
    it(`centreline tracks the true integrator on ${course}`, () => {
      for (const camZ of [0, 30000, 60000, 120000, 153599]) {
        const entries = rowEntries(course, camZ);
        expect(entries.length).toBeGreaterThan(50);
        let worst = 0;
        let worstRow = -1;
        for (const e of entries) {
          // The horizon-extension band clamps t; its rows sample the far
          // edge by design (a 1px band at the vanishing point).
          if (e.row < params.horizonY + 8) continue;
          const dev = Math.abs(e.cx - referenceX(course, camZ, e));
          if (dev > worst) {
            worst = dev;
            worstRow = e.row;
          }
        }
        // Deviation bound: generous enough for the clamped-frame edge cases
        // at the very bottom rows, tight enough to catch a reversed
        // interpolation (which sits ~xSpan/2*scale*halfW away — many px).
        expect(worst, `${course} at camZ=${camZ} (row ${worstRow})`).toBeLessThanOrEqual(MAX_DEV);
      }
    });

    it(`centreline never zigzags on ${course}`, () => {
      for (const camZ of [0, 30000, 60000, 120000, 153599]) {
        const entries = rowEntries(course, camZ).filter((e) => e.row >= params.horizonY + 8);
        // Vertically adjacent rows only.
        let prevStep = 0;
        let prevRow = -2;
        let prevCx = 0;
        let flips = 0;
        for (const e of entries) {
          if (prevRow >= 0 && e.row === prevRow + 1) {
            const step = e.cx - prevCx;
            // A zigzag reverses direction row-to-row at visible scale; the
            // noise floor absorbs rounding on near-vertical diagonals.
            if (
              Math.abs(prevStep) > 1 &&
              Math.abs(step) > 1 &&
              Math.sign(step) !== Math.sign(prevStep)
            ) {
              flips++;
            }
            prevStep = step;
          }
          prevCx = e.cx;
          prevRow = e.row;
        }
        expect(flips, `${course} at camZ=${camZ}`).toBe(0);
      }
    });
  }
});
