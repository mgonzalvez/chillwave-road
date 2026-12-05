/**
 * Road row-tiling invariants (regression guard for the sprite-wipe bug).
 *
 * The Phase 7 sprite wipe happened because every segment clamped its top
 * row to the horizon, so nearer segments repainted rows belonging to
 * farther geometry (and its sprites). These invariants fail loudly if that
 * ever regresses:
 *
 *  1. Ranges chain exactly: each drawn segment's top equals the previous
 *     drawn segment's rowEnd (degenerate segments carry their own rowStart).
 *  2. The first range never starts above the horizon line.
 *  3. rowEnd is monotonic non-decreasing far→near and reaches the screen
 *     bottom exactly.
 */
import { describe, expect, it } from 'vitest';
import { computeFrames, segmentRowRange, type SegmentFrame } from '../src/render/road';
import { createRoute } from '../src/world/route';
import { createProjectionParams } from '../src/math/projection';
import { PROJECTION, ROAD, ROAD_PROFILES } from '../src/config';

const params = createProjectionParams(384, 216, {
  fieldOfView: PROJECTION.fieldOfView,
  cameraHeight: PROJECTION.cameraHeight,
  roadHalfWidth: PROJECTION.roadHalfWidth,
  horizonFraction: PROJECTION.horizonFraction,
});

function framesFor(profile: keyof typeof ROAD_PROFILES, camZ: number): SegmentFrame[] {
  const prof = ROAD_PROFILES[profile];
  const route = createRoute({
    seed: 1992,
    segmentCount: ROAD.segmentCount,
    segmentLength: ROAD.segmentLength,
    dashPeriod: ROAD.dashPeriod,
    maxCurve: prof.maxCurve,
    hillAmps: prof.hillAmps,
  });
  const out: SegmentFrame[] = [];
  computeFrames(
    {
      camZ,
      camY: PROJECTION.cameraHeight,
      route,
      params,
      drawDistance: ROAD.drawDistance,
      nearClip: PROJECTION.nearClip,
      features: Array.from({ length: route.segmentCount }, () => []),
    },
    out,
  );
  return out;
}

function checkTiling(profile: keyof typeof ROAD_PROFILES, camZ: number): void {
  const frames = framesFor(profile, camZ);
  let prevEnd = params.horizonY + 1;
  let prevRowEnd = -1;
  let first = true;
  let lastRowEnd = -1;

  for (let k = frames.length - 1; k >= 0; k--) {
    const f = frames[k];
    const range = segmentRowRange(f, params, prevEnd);
    if (!range) {
      prevEnd = Math.round(f.yF); // degenerate segment: chain its own start
      continue;
    }
    if (first) {
      // Extension toward the horizon is allowed, never above it.
      expect(range.top).toBeGreaterThanOrEqual(params.horizonY + 1);
      expect(range.top).toBeLessThanOrEqual(Math.round(f.yF));
      first = false;
    } else {
      // Exact chaining: no upward overwrite, no gap.
      expect(range.top).toBe(prevEnd);
    }
    expect(range.rowEnd).toBeGreaterThan(range.top);
    expect(range.rowEnd).toBeGreaterThanOrEqual(prevRowEnd);
    prevEnd = range.rowEnd;
    prevRowEnd = range.rowEnd;
    lastRowEnd = range.rowEnd;
  }

  expect(lastRowEnd).toBe(params.height); // bottom row always covered
}

describe('road row tiling', () => {
  for (const profile of ['straight', 'gentle-winding', 'curvy'] as const) {
    for (const camZ of [0, 1, 7300, 20000, 51500, 100000, 153599]) {
      it(`chains exactly for ${profile} at camZ=${camZ}`, () => {
        checkTiling(profile, camZ);
      });
    }
  }
});