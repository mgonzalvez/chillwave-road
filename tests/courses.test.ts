import { describe, expect, it } from 'vitest';
import {
  COURSE_IDS,
  COURSES,
  buildCourse,
  courseById,
  resampleLoop,
} from '../src/world/courses';
import { ROAD } from '../src/config';

describe('course circuits', () => {
  it('every course map closes exactly and fills the unit box', () => {
    for (const id of COURSE_IDS) {
      const { map, route } = buildCourse(id);
      expect(map.count).toBe(route.segmentCount + 1);
      expect(map.points[(map.count - 1) * 2]).toBe(map.points[0]);
      expect(map.points[(map.count - 1) * 2 + 1]).toBe(map.points[1]);
      let minX = 1;
      let maxX = 0;
      let minY = 1;
      let maxY = 0;
      for (let i = 0; i < map.count; i++) {
        const x = map.points[i * 2];
        const y = map.points[i * 2 + 1];
        expect(x).toBeGreaterThanOrEqual(0);
        expect(x).toBeLessThanOrEqual(1);
        expect(y).toBeGreaterThanOrEqual(0);
        expect(y).toBeLessThanOrEqual(1);
        minX = Math.min(minX, x);
        maxX = Math.max(maxX, x);
        minY = Math.min(minY, y);
        maxY = Math.max(maxY, y);
      }
      // Real circuit extent on both axes (not a sliver/oval degenerate).
      expect(maxX - minX, `${id} width`).toBeGreaterThan(0.3);
      expect(maxY - minY, `${id} height`).toBeGreaterThan(0.3);
    }
  });

  it('courses are visually distinct from each other', () => {
    // Normalised bboxes are all 1×1 by construction; distinctness lives in
    // the RAW loop shape: aspect ratio and total winding (Σ|Δθ|).
    const sig = (id: string): [number, number] => {
      const pts = resampleLoop(courseById(id).waypoints, 256);
      let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
      for (let i = 0; i < 256; i++) {
        minX = Math.min(minX, pts[i * 2]);
        maxX = Math.max(maxX, pts[i * 2]);
        minY = Math.min(minY, pts[i * 2 + 1]);
        maxY = Math.max(maxY, pts[i * 2 + 1]);
      }
      const aspect = (maxX - minX) / (maxY - minY);
      let winding = 0;
      for (let i = 0; i < 256; i++) {
        const j = (i + 1) % 256;
        const k = (i + 2) % 256;
        const h1 = Math.atan2(pts[i * 2 + 1] - pts[(i - 1 + 256) % 256 * 2 + 1], pts[i * 2] - pts[(i - 1 + 256) % 256 * 2]);
        const h2 = Math.atan2(pts[k * 2 + 1] - pts[j * 2 + 1], pts[k * 2] - pts[j * 2]);
        let d = h2 - h1;
        while (d > Math.PI) d -= 2 * Math.PI;
        while (d < -Math.PI) d += 2 * Math.PI;
        winding += Math.abs(d);
      }
      return [aspect, winding];
    };
    const a = sig('sunset-sprint');
    const b = sig('neon-grid');
    const c = sig('hairpin-hollow');
    const d = sig('canyon-carousel');
    for (const [x, y] of [[a, b], [a, c], [a, d], [b, c], [b, d], [c, d]] as const) {
      // Aspect OR winding must differ between any pair. Measured signatures
      // (aspect / winding in π): sprint 1.22/2.70, neon 0.92/4.24, hairpin
      // 0.97/4.14, carousel 1.48/4.15 — the guard catches an accidental
      // "two courses became the same shape" regression; true visual
      // distinction is the screenshot gate, not this number.
      const distinct =
        Math.abs(x[0] - y[0]) > 0.04 || Math.abs(x[1] - y[1]) > 0.06;
      expect(distinct, `courses too similar`).toBe(true);
    }
  });

  it('is deterministic per course', () => {
    for (const id of COURSE_IDS) {
      const a = buildCourse(id);
      const b = buildCourse(id);
      expect(Array.from(a.route.curves)).toEqual(Array.from(b.route.curves));
      expect(Array.from(a.route.elevations)).toEqual(Array.from(b.route.elevations));
      expect(Array.from(a.map.points)).toEqual(Array.from(b.map.points));
    }
  });

  it('keeps the loop length a multiple of marking periods', () => {
    for (const id of COURSE_IDS) {
      const { route } = buildCourse(id);
      expect(route.length).toBe(ROAD.segmentCount * ROAD.segmentLength);
      expect(route.length % route.dashPeriod).toBe(0);
      expect(route.length % (route.dashPeriod * 2)).toBe(0);
    }
  });

  it('resamples the spline at uniform arc length with exact closure', () => {
    const pts = resampleLoop(courseById('canyon-carousel').waypoints, 128);
    const n = 128;
    let minD = Infinity;
    let maxD = 0;
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % (n + 1);
      const d = Math.hypot(pts[j * 2] - pts[i * 2], pts[j * 2 + 1] - pts[i * 2 + 1]);
      minD = Math.min(minD, d);
      maxD = Math.max(maxD, d);
    }
    // Uniform resample: consecutive steps vary by at most a few percent.
    expect(maxD / minD).toBeLessThan(1.2);
    expect(pts[n * 2]).toBe(pts[0]);
    expect(pts[n * 2 + 1]).toBe(pts[1]);
  });

  it('course metadata is complete and unique', () => {
    const ids = new Set<string>();
    for (const c of COURSES) {
      expect(c.name.length).toBeGreaterThan(3);
      expect(c.tagline.length).toBeGreaterThan(5);
      expect(c.waypoints.length).toBeGreaterThanOrEqual(6);
      expect(c.maxCurve).toBeGreaterThan(0);
      expect(ids.has(c.id)).toBe(false);
      ids.add(c.id);
    }
    expect(ids.size).toBe(COURSES.length);
  });
});
