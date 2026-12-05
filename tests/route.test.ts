import { describe, expect, it } from 'vitest';
import {
  createRoute,
  elevationAt,
  groundShadePhase,
  isDashOn,
  scenePosition,
  segmentIndexAt,
} from '../src/world/route';
import { ROAD, TERRAIN, DEFAULTS } from '../src/config';

const route = createRoute({
  seed: DEFAULTS.worldSeed,
  segmentCount: ROAD.segmentCount,
  segmentLength: ROAD.segmentLength,
  dashPeriod: ROAD.dashPeriod,
  maxCurve: TERRAIN.maxCurve,
  hillAmps: TERRAIN.hillAmps,
});

describe('createRoute', () => {
  it('loop length is an exact multiple of every marking period', () => {
    // Required for seam-continuous markings (dash + ground shading).
    expect(route.length % route.dashPeriod).toBe(0);
    expect(route.length % (route.dashPeriod * 2)).toBe(0);
  });

  it('has the configured segment count and length', () => {
    expect(route.segmentCount).toBe(512);
    expect(route.length).toBe(512 * 300);
  });
});

describe('scenePosition', () => {
  it('stays within [0, routeLength) for any travel distance', () => {
    for (const d of [0, 1, 299, 153599, 153600, 153601, 1e6, 1e9 + 7, -1, -153601]) {
      const p = scenePosition(d, route);
      expect(p).toBeGreaterThanOrEqual(0);
      expect(p).toBeLessThan(route.length);
    }
  });

  it('repeats exactly every loop', () => {
    expect(scenePosition(5000, route)).toBe(scenePosition(5000 + route.length, route));
  });
});

describe('segmentIndexAt', () => {
  it('maps positions to segment indices consistently', () => {
    expect(segmentIndexAt(0, route)).toBe(0);
    expect(segmentIndexAt(299, route)).toBe(0);
    expect(segmentIndexAt(300, route)).toBe(1);
    expect(segmentIndexAt(route.length - 1, route)).toBe(route.segmentCount - 1);
    expect(segmentIndexAt(route.length, route)).toBe(0); // wrapped
  });
});

describe('elevationAt', () => {
  it('wraps seamlessly around the loop', () => {
    const a = elevationAt(route, 123);
    const b = elevationAt(route, route.length + 123);
    const c = elevationAt(route, route.length * 3 + 123);
    expect(a).toBeCloseTo(b, 9);
    expect(a).toBeCloseTo(c, 9);
  });

  it('interpolates linearly within a segment', () => {
    const i = 5;
    const z0 = i * route.segmentLength;
    const zm = z0 + route.segmentLength / 2;
    const expected =
      (route.elevations[i] + route.elevations[i + 1]) / 2;
    expect(elevationAt(route, zm)).toBeCloseTo(expected, 9);
  });
});

describe('marking continuity across the loop seam', () => {
  it('dash phase is identical on both sides of the seam', () => {
    // A world Z just past the seam end must agree with the same phase
    // computed one loop earlier / later.
    for (const z of [0, 100, 1200, 2399, 2401, 150000]) {
      expect(isDashOn(z + route.length, route)).toBe(isDashOn(z, route));
      expect(isDashOn(z - route.length, route)).toBe(isDashOn(z, route));
    }
  });

  it('dash transitions are evenly spaced across the seam', () => {
    // Walk across the wrap point and collect flip positions; consecutive
    // flips must be exactly dashPeriod apart (one dash + one gap per cycle,
    // no skipped or doubled transitions at the loop boundary).
    const flips: number[] = [];
    let prev = isDashOn(route.length - 5000, route);
    for (let z = route.length - 5000; z < route.length + 5000; z += 1) {
      const phase = isDashOn(z, route);
      if (phase !== prev) flips.push(z);
      prev = phase;
    }
    expect(flips.length).toBeGreaterThan(1);
    for (let i = 1; i < flips.length; i++) {
      expect(flips[i] - flips[i - 1]).toBe(route.dashPeriod);
    }
  });

  it('ground shading alternates on the longer period and wraps cleanly', () => {
    expect(groundShadePhase(0, route)).toBe(groundShadePhase(route.length, route));
    expect(groundShadePhase(0, route)).not.toBe(groundShadePhase(route.dashPeriod * 2, route));
  });
});