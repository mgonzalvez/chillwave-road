import { describe, expect, it } from 'vitest';
import { buildRouteMap, mapPointAt } from '../src/world/routeMap';
import { createRoute, type Route } from '../src/world/route';
import { DEFAULTS, ROAD, ROAD_PROFILES, type RoadProfile } from '../src/config';

function routeFor(profile: RoadProfile): Route {
  const p = ROAD_PROFILES[profile];
  return createRoute({
    seed: DEFAULTS.worldSeed,
    segmentCount: ROAD.segmentCount,
    segmentLength: ROAD.segmentLength,
    dashPeriod: ROAD.dashPeriod,
    maxCurve: p.maxCurve,
    hillAmps: p.hillAmps,
  });
}

describe('route map', () => {
  for (const profile of ['straight', 'gentle-winding', 'curvy'] as const) {
    it(`closes and stays in the unit box (${profile})`, () => {
      const route = routeFor(profile);
      const map = buildRouteMap(route);
      expect(map.count).toBe(route.segmentCount + 1);
      // Exact closure: last point === first point.
      expect(map.points[(map.count - 1) * 2]).toBe(map.points[0]);
      expect(map.points[(map.count - 1) * 2 + 1]).toBe(map.points[1]);
      for (let i = 0; i < map.count; i++) {
        const x = map.points[i * 2];
        const y = map.points[i * 2 + 1];
        expect(x).toBeGreaterThanOrEqual(0);
        expect(x).toBeLessThanOrEqual(1);
        expect(y).toBeGreaterThanOrEqual(0);
        expect(y).toBeLessThanOrEqual(1);
      }
      // Not degenerate: the polyline has real extent on both axes.
      let minX = 1;
      let maxX = 0;
      let minY = 1;
      let maxY = 0;
      for (let i = 0; i < map.count; i++) {
        minX = Math.min(minX, map.points[i * 2]);
        maxX = Math.max(maxX, map.points[i * 2]);
        minY = Math.min(minY, map.points[i * 2 + 1]);
        maxY = Math.max(maxY, map.points[i * 2 + 1]);
      }
      expect(maxX - minX).toBeGreaterThan(0.2);
      expect(maxY - minY).toBeGreaterThan(0.2);
    });
  }

  it('is deterministic for the same route', () => {
    const route = routeFor('gentle-winding');
    const a = buildRouteMap(route);
    const b = buildRouteMap(route);
    expect(a.points).toEqual(b.points);
  });

  it('mapPointAt wraps like the route', () => {
    const route = routeFor('gentle-winding');
    const map = buildRouteMap(route);
    const at = (pos: number) => mapPointAt(map, route, pos);
    expect(at(0)).toEqual(at(route.length));
    expect(at(-1)).toEqual(at(route.length - 1));
    const p = at(route.segmentLength * 100);
    expect(p.x).toBeGreaterThanOrEqual(0);
    expect(p.x).toBeLessThanOrEqual(1);
  });
});
