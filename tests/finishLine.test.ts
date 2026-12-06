/**
 * Finish-band gating tests (v3 Phase 10).
 *
 * The checkered band + gantry are ARCADE-only furniture: screensaver frames
 * must carry no finish flag so their pixels stay identical to v2 (AGENTS
 * invariant 6). These tests pin both sides of the gate.
 */
import { describe, expect, it } from 'vitest';
import { computeFrames, type SegmentFrame } from '../src/render/road';
import { createRoute } from '../src/world/route';
import { createFeatures } from '../src/world/features';
import { createRng } from '../src/world/seededRandom';
import { createProjectionParams } from '../src/math/projection';
import { DEFAULTS, FEATURES, PROJECTION, ROAD, TERRAIN } from '../src/config';

const params = createProjectionParams(384, 216, {
  fieldOfView: PROJECTION.fieldOfView,
  cameraHeight: PROJECTION.cameraHeight,
  roadHalfWidth: PROJECTION.roadHalfWidth,
  horizonFraction: PROJECTION.horizonFraction,
});

const route = createRoute({
  seed: DEFAULTS.worldSeed,
  segmentCount: ROAD.segmentCount,
  segmentLength: ROAD.segmentLength,
  dashPeriod: ROAD.dashPeriod,
  maxCurve: TERRAIN.maxCurve,
  hillAmps: TERRAIN.hillAmps,
});

const features = createFeatures(
  createRng(DEFAULTS.worldSeed + 1),
  route,
  {
    postSpacing: FEATURES.postSpacing,
    postSkipChance: FEATURES.postSkipChance,
    lampSpacingMin: FEATURES.lampSpacingMin,
    lampSpacingMax: FEATURES.lampSpacingMax,
  },
  DEFAULTS.worldSeed + 5,
);

function frames(camZ: number, finishLine: boolean | undefined): SegmentFrame[] {
  const out: SegmentFrame[] = [];
  computeFrames(
    {
      camZ,
      camY: PROJECTION.cameraHeight,
      route,
      params,
      drawDistance: ROAD.drawDistance,
      nearClip: PROJECTION.nearClip,
      features,
      finishLine,
    },
    out,
  );
  return out;
}

describe('finish band flag', () => {
  it('is off everywhere in screensaver mode (flag undefined or false)', () => {
    for (const flag of [undefined, false]) {
      for (const camZ of [0, 5000, route.length - 100, route.length + 3000]) {
        const fs = frames(camZ, flag);
        expect(fs.length).toBeGreaterThan(0);
        for (const f of fs) expect(f.finishOn).toBe(false);
      }
    }
  });

  it('marks exactly the seam segment when enabled', () => {
    for (const camZ of [0, 1000, route.length - 2000, route.length - 100, route.length + 1000]) {
      const fs = frames(camZ, true);
      const flagged = fs.filter((f) => f.finishOn);
      if (flagged.length === 0) {
        // Seam outside the draw window: nothing flagged, which is correct.
        continue;
      }
      expect(flagged.length).toBe(1);
      expect(flagged[0].segIdx).toBe(0);
    }
  });

  it('finds the seam segment when the camera straddles it', () => {
    // Camera 2000 units before the seam: segment 0 is ~7 segments ahead.
    const fs = frames(route.length - 2000, true);
    const flagged = fs.filter((f) => f.finishOn);
    expect(flagged.length).toBe(1);
    expect(flagged[0].segIdx).toBe(0);
    // And it is ONE of the visible frames, not appended after the loop.
    expect(fs.some((f) => f.segIdx === 0)).toBe(true);
  });

  it('row ranges are unaffected by the band (tiling invariants hold)', () => {
    // The band only adds fillRects inside existing rows; the row ranges
    // must be identical with the flag on vs off.
    const camZ = route.length - 2000;
    const a = frames(camZ, false);
    const b = frames(camZ, true);
    expect(a.length).toBe(b.length);
    for (let i = 0; i < a.length; i++) {
      expect(a[i].yN).toBe(b[i].yN);
      expect(a[i].yF).toBe(b[i].yF);
      expect(a[i].dashOn).toBe(b[i].dashOn);
      expect(a[i].shade).toBe(b[i].shade);
    }
  });
});
