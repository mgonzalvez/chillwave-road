import { describe, expect, it } from 'vitest';
import { computeFrames, type SegmentFrame } from '../src/render/road';
import { paintSegmentSprites } from '../src/render/roadside';
import { createFeatures } from '../src/world/features';
import { createRoute } from '../src/world/route';
import { createRng } from '../src/world/seededRandom';
import { createProjectionParams } from '../src/math/projection';
import { ROAD, ROAD_PROFILES, PROJECTION } from '../src/config';

function stubCanvas(w: number, h: number) {
  return { width: w, height: h } as unknown as HTMLCanvasElement;
}

function stubCtx() {
  const calls: { img: HTMLCanvasElement; w: number; h: number; x: number; y: number }[] = [];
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

describe('painter probe', () => {
  it('blits posts, trees and billboards for visible segments', () => {
    const route = createRoute({
      seed: 1992,
      segmentCount: ROAD.segmentCount,
      segmentLength: ROAD.segmentLength,
      dashPeriod: ROAD.dashPeriod,
      maxCurve: ROAD_PROFILES['gentle-winding'].maxCurve,
      hillAmps: ROAD_PROFILES['gentle-winding'].hillAmps,
    });
    const features = createFeatures(
      createRng(1993),
      route,
      { postSpacing: 20, postSkipChance: 0.15, lampSpacingMin: 90, lampSpacingMax: 150 },
      1997,
    );
    const nonEmpty = features.flat().length;
    expect(nonEmpty).toBeGreaterThan(0);

    const sprites = {
      post: stubCanvas(3, 12),
      lamp: stubCanvas(9, 26),
      sun: stubCanvas(9, 9),
      moon: stubCanvas(8, 8),
      trees: [0, 1, 2].map(() => ({ day: stubCanvas(12, 16), night: stubCanvas(12, 16) })),
      billboards: Array.from({ length: 17 }, () => ({ day: stubCanvas(40, 25), night: stubCanvas(40, 25) })),
    };

    const params = createProjectionParams(384, 216, {
      fieldOfView: PROJECTION.fieldOfView,
      cameraHeight: PROJECTION.cameraHeight,
      roadHalfWidth: PROJECTION.roadHalfWidth,
      horizonFraction: PROJECTION.horizonFraction,
    });

    const frames: SegmentFrame[] = [];
    const n = computeFrames(
      {
        camZ: 20000,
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

    const bySize = new Map<string, number>();
    for (const c of calls) {
      const key = `${c.img.width}x${c.img.height}`;
      bySize.set(key, (bySize.get(key) ?? 0) + 1);
    }
    console.log('frames:', n, 'drawImage calls:', calls.length, 'by sprite size:', Object.fromEntries(bySize));
    console.log('POSTS:', JSON.stringify(calls.filter((c) => c.img.width === 3)));
    console.log('TREES:', JSON.stringify(calls.filter((c) => c.img.width === 12).slice(0, 4)));
    expect(calls.length).toBeGreaterThan(0);
    // posts are 3x12 sprites
    expect(bySize.get('3x12') ?? 0).toBeGreaterThan(0);
  });
});
