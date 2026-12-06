/**
 * Painter regression guard (sprite-wipe bug class).
 *
 * Runs the real painter headlessly with a stub context across distances and
 * road profiles and asserts that visible roadside features produce
 * on-screen blits. Catches "draws happen but nothing is visible"
 * regressions that unit math alone cannot.
 */
import { describe, expect, it } from 'vitest';
import { computeFrames, type SegmentFrame } from '../src/render/road';
import { paintSegmentSprites } from '../src/render/roadside';
import { createFeatures } from '../src/world/features';
import { buildCourse } from '../src/world/courses';
import { createRng } from '../src/world/seededRandom';
import { createProjectionParams } from '../src/math/projection';
import { PROJECTION, ROAD } from '../src/config';
import { COURSE_IDS } from '../src/world/courses';

function stubCanvas(w: number, h: number) {
  return { width: w, height: h } as unknown as HTMLCanvasElement;
}

function stubCtx() {
  const calls: { img: HTMLCanvasElement; x: number; y: number; w: number; h: number }[] = [];
  const ctx = {
    fillStyle: '',
    globalAlpha: 1,
    fillRect: () => {},
    drawImage: (img: HTMLCanvasElement, x: number, y: number, w: number, h: number) => {
      calls.push({ img, x, y, w, h });
    },
  };
  return { ctx: ctx as unknown as CanvasRenderingContext2D, calls };
}

const params = createProjectionParams(384, 216, {
  fieldOfView: PROJECTION.fieldOfView,
  cameraHeight: PROJECTION.cameraHeight,
  roadHalfWidth: PROJECTION.roadHalfWidth,
  horizonFraction: PROJECTION.horizonFraction,
});

const sprites = {
  post: stubCanvas(3, 12),
  lamp: stubCanvas(9, 26),
  sun: stubCanvas(9, 9),
  moon: stubCanvas(8, 8),
  trees: [0, 1, 2].map(() => ({ day: stubCanvas(12, 16), night: stubCanvas(12, 16) })),
  billboards: Array.from({ length: 17 }, () => ({ day: stubCanvas(40, 25), night: stubCanvas(40, 25) })),
};

describe('painter probe', () => {
  for (const course of COURSE_IDS) {
    for (const camZ of [0, 7300, 20000, 51500, 100000, 153599]) {
      it(`blits visible roadside features for ${course} at camZ=${camZ}`, () => {
        const route = buildCourse(course).route;
        const features = createFeatures(
          createRng(1993),
          route,
          { postSpacing: 20, postSkipChance: 0.15, lampSpacingMin: 90, lampSpacingMax: 150 },
          1997,
        );

        const frames: SegmentFrame[] = [];
        const n = computeFrames(
          {
            camZ,
            camY: PROJECTION.cameraHeight,
            route,
            params,
            drawDistance: ROAD.drawDistance,
            nearClip: PROJECTION.nearClip,
            features,
          },
          frames,
        );

        const { ctx, calls } = stubCtx();
        for (let k = 0; k < n; k++) paintSegmentSprites(ctx, params, sprites, frames[k], 0, 0);

        const onScreen = calls.filter((c) => c.x > -20 && c.x < 400 && c.y > -20 && c.y < 240);
        expect(onScreen.length, `no on-screen sprite blits at ${course}/${camZ}`).toBeGreaterThan(0);
      });
    }
  }
});