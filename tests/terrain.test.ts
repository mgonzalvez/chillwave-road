import { describe, expect, it } from 'vitest';
import { generateElevations } from '../src/world/terrain';
import { createRng } from '../src/world/seededRandom';
import { DEFAULTS, ROAD } from '../src/config';
import { COURSE_IDS, buildCourse, courseById } from '../src/world/courses';

const N = ROAD.segmentCount;
const AMPS: [number, number, number] = [320, 140, 50];

describe('generateElevations', () => {
  it('is deterministic and seed-sensitive', () => {
    const a = generateElevations(createRng(7), N, AMPS);
    const b = generateElevations(createRng(7), N, AMPS);
    const c = generateElevations(createRng(8), N, AMPS);
    expect(Array.from(a)).toEqual(Array.from(b));
    expect(Array.from(a)).not.toEqual(Array.from(c));
  });

  it('stays within the summed amplitude bound', () => {
    const y = generateElevations(createRng(DEFAULTS.worldSeed), N, AMPS);
    const bound = AMPS[0] + AMPS[1] + AMPS[2];
    for (let i = 0; i < N; i++) {
      expect(Math.abs(y[i])).toBeLessThanOrEqual(bound + 1e-9);
    }
  });

  it('is seamless: the wrap step is no bigger than interior steps', () => {
    const y = generateElevations(createRng(DEFAULTS.worldSeed), N, AMPS);
    let maxInterior = 0;
    for (let i = 1; i < N; i++) maxInterior = Math.max(maxInterior, Math.abs(y[i] - y[i - 1]));
    const seamStep = Math.abs(y[0] - y[N - 1]);
    expect(seamStep).toBeLessThanOrEqual(maxInterior + 1e-9);
  });

  it('keeps hills gentle: no step approaches a cliff', () => {
    const y = generateElevations(createRng(DEFAULTS.worldSeed), N, AMPS);
    for (let i = 1; i < N; i++) {
      expect(Math.abs(y[i] - y[i - 1])).toBeLessThan(30);
    }
  });
});

describe('course terrain integration', () => {
  it('produces curves and elevations of the right shape', () => {
    const route = buildCourse('sunset-sprint').route;
    expect(route.curves.length).toBe(ROAD.segmentCount);
    expect(route.elevations.length).toBe(ROAD.segmentCount);
    expect(route.length).toBe(ROAD.segmentCount * ROAD.segmentLength);
    expect(route.length % route.dashPeriod).toBe(0);
  });

  it('gives every course distinct, bounded curvature', () => {
    for (const id of COURSE_IDS) {
      const course = courseById(id);
      const r = buildCourse(id).route;
      let peak = 0;
      for (let i = 0; i < r.segmentCount; i++) {
        peak = Math.max(peak, Math.abs(r.curves[i]));
        expect(Math.abs(r.curves[i])).toBeLessThanOrEqual(course.maxCurve + 1e-9);
      }
      expect(peak, `${id} should actually bend`).toBeGreaterThan(0.5);
    }
    // Hairpin Hollow is the twistiest course by design.
    const hair = buildCourse('hairpin-hollow').route;
    const sprint = buildCourse('sunset-sprint').route;
    let peakHair = 0;
    let peakSprint = 0;
    for (let i = 0; i < hair.segmentCount; i++) {
      peakHair = Math.max(peakHair, Math.abs(hair.curves[i]));
      peakSprint = Math.max(peakSprint, Math.abs(sprint.curves[i]));
    }
    expect(peakHair).toBeGreaterThan(peakSprint);
  });
});
