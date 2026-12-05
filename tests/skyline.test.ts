import { describe, expect, it } from 'vitest';
import {
  cellHash,
  computeCurvatureShift,
  generateCityLayout,
  generateHillProfile,
  SKYLINE_PATTERN_WIDTH,
} from '../src/render/skyline';
import { createRng } from '../src/world/seededRandom';
import { createRoute } from '../src/world/route';
import { DEFAULTS, ROAD, TERRAIN } from '../src/config';

const route = createRoute({
  seed: DEFAULTS.worldSeed,
  segmentCount: ROAD.segmentCount,
  segmentLength: ROAD.segmentLength,
  dashPeriod: ROAD.dashPeriod,
  maxCurve: TERRAIN.maxCurve,
  hillAmps: TERRAIN.hillAmps,
});

describe('generateCityLayout', () => {
  const opts = { minH: 18, maxH: 64, minW: 10, maxW: 26, landmarks: 4 };

  it('is deterministic and seed-sensitive', () => {
    const a = generateCityLayout(createRng(5), SKYLINE_PATTERN_WIDTH, 84, opts);
    const b = generateCityLayout(createRng(5), SKYLINE_PATTERN_WIDTH, 84, opts);
    const c = generateCityLayout(createRng(6), SKYLINE_PATTERN_WIDTH, 84, opts);
    expect(a.buildings).toEqual(b.buildings);
    expect(a.buildings).not.toEqual(c.buildings);
  });

  it('keeps buildings within width and height bounds', () => {
    const l = generateCityLayout(createRng(DEFAULTS.worldSeed), SKYLINE_PATTERN_WIDTH, 84, opts);
    expect(l.buildings.length).toBeGreaterThan(10);
    for (const b of l.buildings) {
      expect(b.x).toBeGreaterThanOrEqual(0);
      expect(b.x).toBeLessThan(SKYLINE_PATTERN_WIDTH);
      expect(b.w).toBeGreaterThanOrEqual(opts.minW);
      expect(b.h).toBeLessThanOrEqual(84 - 12);
      expect(b.h).toBeGreaterThanOrEqual(opts.minH);
    }
  });

  it('places the requested landmarks inside the pattern', () => {
    const l = generateCityLayout(createRng(DEFAULTS.worldSeed), SKYLINE_PATTERN_WIDTH, 84, opts);
    expect(l.landmarks.length).toBe(4);
    const kinds = new Set(l.landmarks.map((m) => m.kind));
    expect(kinds.size).toBeGreaterThan(1);
    for (const m of l.landmarks) {
      expect(m.x).toBeGreaterThanOrEqual(0);
      expect(m.x).toBeLessThan(SKYLINE_PATTERN_WIDTH);
    }
  });
});

describe('cellHash', () => {
  it('is stable for the same inputs and varies across cells', () => {
    expect(cellHash(123, 2, 3)).toBe(cellHash(123, 2, 3));
    const seen = new Set<number>();
    for (let c = 0; c < 8; c++) for (let r = 0; r < 8; r++) seen.add(cellHash(123, c, r));
    expect(seen.size).toBeGreaterThan(20); // not degenerate
  });
});

describe('generateHillProfile', () => {
  it('is seamless: the wrap step matches interior steps', () => {
    const p = generateHillProfile(createRng(9), 768);
    let maxInterior = 0;
    for (let i = 1; i < p.length; i++) maxInterior = Math.max(maxInterior, Math.abs(p[i] - p[i - 1]));
    const seamStep = Math.abs(p[0] - p[p.length - 1]);
    expect(seamStep).toBeLessThanOrEqual(maxInterior + 1e-9);
  });

  it('stays low and positive', () => {
    const p = generateHillProfile(createRng(9), 768);
    for (let i = 0; i < p.length; i++) {
      expect(p[i]).toBeGreaterThan(0);
      expect(p[i]).toBeLessThan(24);
    }
  });
});

describe('computeCurvatureShift', () => {
  it('is zero for a perfectly straight route', () => {
    const flat = new Float64Array(ROAD.segmentCount);
    const shift = computeCurvatureShift(flat, 60, 9);
    for (let i = 0; i < shift.length; i++) expect(Math.abs(shift[i])).toBe(0);
  });

  it('stays bounded by pxPerCurve * maxCurve', () => {
    const shift = computeCurvatureShift(route.curves, 60, 9);
    const bound = 9 * TERRAIN.maxCurve + 1e-6;
    for (let i = 0; i < shift.length; i++) {
      expect(Math.abs(shift[i])).toBeLessThanOrEqual(bound);
    }
  });

  it('is seam-continuous: the wrap step is no larger than interior steps', () => {
    const shift = computeCurvatureShift(route.curves, 60, 9);
    let maxInterior = 0;
    for (let i = 1; i < shift.length; i++) {
      maxInterior = Math.max(maxInterior, Math.abs(shift[i] - shift[i - 1]));
    }
    const seamStep = Math.abs(shift[0] - shift[shift.length - 1]);
    expect(seamStep).toBeLessThanOrEqual(maxInterior + 1e-9);
  });

  it('actually responds to curvature (not identically zero on the real route)', () => {
    const shift = computeCurvatureShift(route.curves, 60, 9);
    let maxAbs = 0;
    for (let i = 0; i < shift.length; i++) maxAbs = Math.max(maxAbs, Math.abs(shift[i]));
    expect(maxAbs).toBeGreaterThan(1);
  });
});