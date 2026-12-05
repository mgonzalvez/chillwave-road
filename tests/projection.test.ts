import { describe, expect, it } from 'vitest';
import {
  cameraDepthFromFov,
  createProjectionParams,
  projectDepth,
  projectOffsetX,
  projectSurface,
  type ProjectionParams,
} from '../src/math/projection';
import { PROJECTION } from '../src/config';

const params: ProjectionParams = createProjectionParams(384, 216, {
  fieldOfView: PROJECTION.fieldOfView,
  cameraHeight: PROJECTION.cameraHeight,
  roadHalfWidth: PROJECTION.roadHalfWidth,
  horizonFraction: PROJECTION.horizonFraction,
});

describe('cameraDepthFromFov', () => {
  it('gives 1.0 for a 90 degree field of view', () => {
    expect(cameraDepthFromFov(90)).toBeCloseTo(1, 10);
  });

  it('decreases as fov widens', () => {
    expect(cameraDepthFromFov(120)).toBeLessThan(cameraDepthFromFov(60));
  });
});

describe('projectDepth', () => {
  it('places the vanishing point at the configured horizon', () => {
    expect(params.horizonY).toBe(Math.round(216 * 0.49));
    const far = projectDepth(1e9, params);
    expect(far.y).toBeCloseTo(params.horizonY, 3);
    expect(far.halfWidth).toBeLessThan(0.001); // sub-pixel at extreme depth
  });

  it('has strictly monotonic perspective: walking near → far, the road rises and narrows', () => {
    const zs = [100, 300, 1000, 3000, 10000, 30000, 60000]; // near → far
    let prevY = Infinity;
    let prevW = Infinity;
    for (const z of zs) {
      const p = projectDepth(z, params);
      expect(p.y).toBeLessThan(prevY); // farther = higher on screen (smaller y)
      expect(p.halfWidth).toBeLessThan(prevW); // farther = narrower
      prevY = p.y;
      prevW = p.halfWidth;
    }
  });

  it('falls off as 1/z: (y - horizon) * z is constant', () => {
    const c1 = (projectDepth(500, params).y - params.horizonY) * 500;
    const c2 = (projectDepth(5000, params).y - params.horizonY) * 5000;
    const c3 = (projectDepth(50000, params).y - params.horizonY) * 50000;
    expect(c1).toBeCloseTo(c2, 6);
    expect(c2).toBeCloseTo(c3, 6);
  });

  it('makes the near road edge span a sensible fraction of the viewport', () => {
    // The road at the bottom of the screen should occupy 70–90% of width
    // (spec §5). Solve for the z where the road reaches the screen bottom.
    const { height, horizonY, cameraDepth, cameraHeight, width } = params;
    const zBottom = (cameraDepth * cameraHeight * (height / 2)) / (height - horizonY);
    const p = projectDepth(zBottom, params);
    const fraction = (2 * p.halfWidth) / width;
    expect(fraction).toBeGreaterThan(0.7);
    expect(fraction).toBeLessThan(0.9);
  });

  it('rejects non-positive depth', () => {
    expect(() => projectDepth(0, params)).toThrow(RangeError);
    expect(() => projectDepth(-10, params)).toThrow(RangeError);
  });
});

describe('projectSurface', () => {
  it('matches projectDepth on the flat datum (worldY = 0, camY = cameraHeight)', () => {
    const flat = projectSurface(2000, 0, params.cameraHeight, params);
    const depth = projectDepth(2000, params);
    expect(flat.scale).toBe(depth.scale);
    expect(flat.y).toBeCloseTo(depth.y, 9);
  });

  it('projects higher terrain higher on screen (smaller y)', () => {
    const low = projectSurface(2000, 0, params.cameraHeight + 300, params);
    const high = projectSurface(2000, 300, params.cameraHeight + 300, params);
    expect(high.y).toBeLessThan(low.y);
  });

  it('rejects non-positive depth', () => {
    expect(() => projectSurface(0, 0, 1, params)).toThrow(RangeError);
  });
});

describe('projectOffsetX', () => {
  it('keeps the centerline at centerX at every depth', () => {
    expect(projectOffsetX(0, 1000, 192, params)).toBe(192);
    expect(projectOffsetX(0, 50000, 192, params)).toBe(192);
  });

  it('scales lateral offsets by 1/z around centerX', () => {
    const near = projectOffsetX(1000, 1000, 192, params);
    const far = projectOffsetX(1000, 2000, 192, params);
    expect(near - 192).toBeCloseTo((far - 192) * 2, 9);
  });
});