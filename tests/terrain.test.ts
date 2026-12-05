import { describe, expect, it } from 'vitest';
import { generateCurves, generateElevations } from '../src/world/terrain';
import { createRng } from '../src/world/seededRandom';
import { createRoute } from '../src/world/route';
import { DEFAULTS, ROAD, TERRAIN } from '../src/config';

const N = ROAD.segmentCount;
const MAX_C = TERRAIN.maxCurve;
const AMPS = TERRAIN.hillAmps;

describe('generateCurves', () => {
  it('is deterministic for a given seed', () => {
    const a = generateCurves(createRng(1992), N, MAX_C);
    const b = generateCurves(createRng(1992), N, MAX_C);
    expect(Array.from(a)).toEqual(Array.from(b));
  });

  it('differs for different seeds', () => {
    const a = generateCurves(createRng(1), N, MAX_C);
    const b = generateCurves(createRng(2), N, MAX_C);
    expect(Array.from(a)).not.toEqual(Array.from(b));
  });

  it('stays within the gentle-bend amplitude bound', () => {
    const curves = generateCurves(createRng(DEFAULTS.worldSeed), N, MAX_C);
    for (let i = 0; i < N; i++) {
      expect(Math.abs(curves[i])).toBeLessThanOrEqual(MAX_C + 1e-9);
    }
  });

  it('joins the loop seam at zero with near-zero slope (C1 continuity)', () => {
    const curves = generateCurves(createRng(DEFAULTS.worldSeed), N, MAX_C);
    expect(Math.abs(curves[0])).toBeLessThan(1e-9);
    expect(Math.abs(curves[N - 1])).toBeLessThan(0.01);
    // The step across the seam must be no larger than any interior step.
    const seamStep = Math.abs(curves[0] - curves[N - 1]);
    let maxInterior = 0;
    for (let i = 1; i < N; i++) maxInterior = Math.max(maxInterior, Math.abs(curves[i] - curves[i - 1]));
    expect(seamStep).toBeLessThanOrEqual(maxInterior + 1e-9);
  });

  it('changes slowly enough that bends stay long and lazy', () => {
    const curves = generateCurves(createRng(DEFAULTS.worldSeed), N, MAX_C);
    // Smoothstep easing over >= 90 segments bounds the per-segment slope.
    for (let i = 1; i < N; i++) {
      expect(Math.abs(curves[i] - curves[i - 1])).toBeLessThan(0.12);
    }
  });
});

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

describe('createRoute terrain integration', () => {
  it('produces curves and elevations of the right shape', () => {
    const route = createRoute({
      seed: DEFAULTS.worldSeed,
      segmentCount: ROAD.segmentCount,
      segmentLength: ROAD.segmentLength,
      dashPeriod: ROAD.dashPeriod,
      maxCurve: TERRAIN.maxCurve,
      hillAmps: TERRAIN.hillAmps,
    });
    expect(route.curves.length).toBe(ROAD.segmentCount);
    expect(route.elevations.length).toBe(ROAD.segmentCount);
    expect(route.curves[0]).toBe(0);
  });

  it('keeps elevation identical across road profiles (same RNG consumption)', () => {
    const winding = createRoute({
      seed: DEFAULTS.worldSeed,
      segmentCount: ROAD.segmentCount,
      segmentLength: ROAD.segmentLength,
      dashPeriod: ROAD.dashPeriod,
      maxCurve: 3,
      hillAmps: TERRAIN.hillAmps,
    });
    const straight = createRoute({
      seed: DEFAULTS.worldSeed,
      segmentCount: ROAD.segmentCount,
      segmentLength: ROAD.segmentLength,
      dashPeriod: ROAD.dashPeriod,
      maxCurve: 0.5,
      hillAmps: TERRAIN.hillAmps,
    });
    expect(Array.from(straight.elevations)).toEqual(Array.from(winding.elevations));
    expect(Array.from(straight.curves)).not.toEqual(Array.from(winding.curves));
    let maxWinding = 0;
    let maxStraight = 0;
    for (let i = 0; i < winding.curves.length; i++) {
      maxWinding = Math.max(maxWinding, Math.abs(winding.curves[i]));
      maxStraight = Math.max(maxStraight, Math.abs(straight.curves[i]));
    }
    expect(maxStraight).toBeLessThan(maxWinding);
  });
});