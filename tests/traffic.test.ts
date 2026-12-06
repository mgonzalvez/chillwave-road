import { describe, expect, it } from 'vitest';
import { createRng } from '../src/world/seededRandom';
import {
  LANE_OFFSETS,
  LANES,
  VEHICLE_CLASSES,
  VEHICLE_COLORS,
  createTraffic,
  seedPositions,
  updateTraffic,
  type TrafficVehicle,
} from '../src/world/traffic';
import { wrapMod } from '../src/math/interpolation';

const LOOP = 512 * 300;
const BASE = 5000;

function simulate(vehicles: TrafficVehicle[], seconds: number): void {
  const dt = 0.05;
  for (let t = 0; t < seconds; t += dt) updateTraffic(vehicles, dt, LOOP);
}

describe('createTraffic', () => {
  it('is deterministic', () => {
    const a = createTraffic(42, 8, BASE, LOOP);
    const b = createTraffic(42, 8, BASE, LOOP);
    expect(a).toEqual(b);
  });

  it('slicing a larger set yields the smaller set (stable density)', () => {
    const full = createTraffic(42, 8, BASE, LOOP);
    const four = createTraffic(42, 4, BASE, LOOP);
    // Per-vehicle draws (class/colour/lane/pace) are sequential and
    // independent, so the slice matches; seeded POSITIONS depend on fleet
    // size by design (the spread covers the loop).
    const attrs = (v: TrafficVehicle) => ({
      cls: v.cls, color: v.color, lane: v.lane, laneTarget: v.laneTarget,
      cruise: v.cruise, speed: v.speed, changeCooldown: v.changeCooldown,
    });
    expect(full.slice(0, 4).map(attrs)).toEqual(four.map(attrs));
  });

  it('respects class/color/lane bounds', () => {
    const v = createTraffic(7, 8, BASE, LOOP);
    for (const car of v) {
      expect(car.cls).toBeGreaterThanOrEqual(0);
      expect(car.cls).toBeLessThan(VEHICLE_CLASSES);
      expect(car.color).toBeGreaterThanOrEqual(0);
      expect(car.color).toBeLessThan(VEHICLE_COLORS);
      expect(car.lane).toBeGreaterThanOrEqual(0);
      expect(car.lane).toBeLessThan(LANES);
      expect(LANE_OFFSETS[car.lane]).toBe(car.laneOff);
    }
  });

  it('seedPositions spreads vehicles inside the loop', () => {
    const v = createTraffic(9, 8, BASE, LOOP);
    seedPositions(v, LOOP);
    for (const car of v) {
      expect(car.pos).toBeGreaterThanOrEqual(0);
      expect(car.pos).toBeLessThan(LOOP);
    }
  });
});

describe('updateTraffic', () => {
  const setup = (): TrafficVehicle[] => {
    const v = createTraffic(1234, 8, BASE, LOOP);
    seedPositions(v, LOOP);
    return v;
  };

  it('keeps positions wrapped and speeds finite', () => {
    const v = setup();
    simulate(v, 120);
    for (const car of v) {
      expect(car.pos).toBeGreaterThanOrEqual(0);
      expect(car.pos).toBeLessThan(LOOP);
      expect(Number.isFinite(car.speed)).toBe(true);
      expect(car.speed).toBeGreaterThan(0);
      expect(Math.abs(car.laneOff)).toBeLessThanOrEqual(Math.max(...LANE_OFFSETS.map(Math.abs)) + 1e-9);
    }
  });

  it('never lets same-lane vehicles collide', () => {
    const v = setup();
    simulate(v, 180);
    for (let lane = 0; lane < LANES; lane++) {
      const inLane = v.filter((c) => c.lane === lane).sort((a, b) => a.pos - b.pos);
      if (inLane.length < 2) continue; // single vehicle: no pair to measure
      for (let i = 0; i < inLane.length; i++) {
        const a = inLane[i];
        const b = inLane[(i + 1) % inLane.length];
        const gap = wrapMod(b.pos - a.pos, LOOP);
        expect(gap, `lane ${lane} gap`).toBeGreaterThanOrEqual(1500);
      }
    }
  });

  it('actually overtakes (lane changes happen)', () => {
    const v = setup();
    const lanesBefore = v.map((c) => c.lane);
    simulate(v, 120);
    const changed = v.some((c, i) => c.lane !== lanesBefore[i]);
    expect(changed).toBe(true);
  });

  it('lane changes interpolate smoothly (no teleport lateral)', () => {
    const v = setup();
    let maxJump = 0;
    const prev = v.map((c) => c.laneOff);
    const dt = 0.05;
    for (let t = 0; t < 120; t += dt) {
      updateTraffic(v, dt, LOOP);
      v.forEach((c, i) => {
        maxJump = Math.max(maxJump, Math.abs(c.laneOff - prev[i]));
        prev[i] = c.laneOff;
      });
    }
    // LANE_LERP is 1.6 lane units/s → 0.08 per 50 ms step, plus epsilon.
    expect(maxJump).toBeLessThanOrEqual(0.09);
  });

  it('speeds do not oscillate (no car-follow limit cycle)', () => {
    const v = setup();
    const prev = v.map((c) => c.speed);
    let flips = 0;
    let prevDir = 0;
    const dt = 0.05;
    for (let t = 0; t < 120; t += dt) {
      updateTraffic(v, dt, LOOP);
      v.forEach((c, i) => {
        const dir = Math.sign(c.speed - prev[i]);
        if (dir !== 0) {
          if (prevDir !== 0 && dir !== prevDir) flips++;
          prevDir = dir;
        }
        prev[i] = c.speed;
      });
    }
    console.log('speed direction flips over 120s:', flips);
    expect(flips).toBeLessThanOrEqual(24);
  });

  it('keeps vehicles present in the visible window (no empty stretches)', () => {
    const v = createTraffic(555, 8, BASE, LOOP);
    seedPositions(v, LOOP);
    const rng = createRng(4242);
    const limit = 72000;
    let camZ = 0;
    let minVisible = 99;
    for (let step = 0; step < 2400; step++) {
      camZ = wrapMod(camZ + BASE * 0.05, LOOP);
      updateTraffic(v, 0.05, LOOP, { rng, camZ, limit });
      if (step % 100 === 0) {
        const visible = v.filter((c) => wrapMod(c.pos - camZ, LOOP) < limit).length;
        minVisible = Math.min(minVisible, visible);
      }
    }
    console.log('min visible in window over 120s at density 8:', minVisible);
    expect(minVisible).toBeGreaterThanOrEqual(5);
  });

  it('is deterministic across identical simulations', () => {
    const a = setup();
    const b = setup();
    simulate(a, 60);
    simulate(b, 60);
    expect(a).toEqual(b);
  });
});