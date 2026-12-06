import { describe, expect, it } from 'vitest';
import { createRivals, gridRivals, racePosition, RIVAL_NAMES } from '../src/world/rivals';
import { updateTraffic, LANE_OFFSETS, type TrafficVehicle } from '../src/world/traffic';
import { createRng } from '../src/world/seededRandom';
import { PLAYER_Z } from '../src/sim/carPhysics';

const L = 512 * 300;

describe('rivals', () => {
  it('are deterministic with distinct names, cars and paces', () => {
    const a = createRivals(5, 5000, L);
    const b = createRivals(5, 5000, L);
    expect(a.map((v) => `${v.name}:${v.cls}:${v.color}:${v.cruise}`)).toEqual(
      b.map((v) => `${v.name}:${v.cls}:${v.color}:${v.cruise}`),
    );
    expect(a.map((v) => v.name)).toEqual([...RIVAL_NAMES]);
    expect(new Set(a.map((v) => v.cls)).size).toBe(RIVAL_NAMES.length);
    expect(new Set(a.map((v) => v.color)).size).toBe(RIVAL_NAMES.length);
    // Paces spread around cruise so the player can win and lose.
    const paces = a.map((v) => v.cruise / 5000).sort((x, y) => x - y);
    expect(paces[0]).toBeLessThan(1);
    expect(paces[paces.length - 1]).toBeGreaterThan(1);
  });

  it('grid staggers rivals behind the nose, spread across lanes', () => {
    const rivals = createRivals(5, 5000, L);
    gridRivals(rivals, L, 20000);
    expect(new Set(rivals.map((v) => v.lane)).size).toBe(rivals.length);
    const nose = 20000 + PLAYER_Z;
    for (const v of rivals) {
      expect(v.laneOff).toBe(LANE_OFFSETS[v.lane]);
      // One nose reference for grid + position counter: every rival sits
      // behind the player's nose, never ahead of it.
      expect(v.total).toBeLessThan(nose);
      expect(nose - (v.total ?? 0)).toBeGreaterThan(0);
      expect(nose - (v.total ?? 0)).toBeLessThan(2000); // just behind
      const rel = ((v.pos - 20000) % L + L) % L;
      expect(rel).toBeLessThan(2000); // near the start line
    }
  });

  it('the player is P1 at lights-out on a fresh grid', () => {
    const rivals = createRivals(5, 5000, L);
    gridRivals(rivals, L, 0);
    // The position counter reads the nose (travelDistance + PLAYER_Z),
    // the same reference gridRivals staggers against: the field starts
    // behind the car, so the HUD must read 1/5 — not 5/5.
    expect(racePosition(PLAYER_Z, rivals)).toEqual({ pos: 1, field: RIVAL_NAMES.length + 1 });
    gridRivals(rivals, L, 42000);
    expect(racePosition(42000 + PLAYER_Z, rivals)).toEqual({ pos: 1, field: 5 });
  });

  it('position flips only when a rival total passes the nose', () => {
    const rivals: TrafficVehicle[] = [
      { total: 100 } as TrafficVehicle,
      { total: 300 } as TrafficVehicle,
      { total: 50 } as TrafficVehicle,
    ];
    expect(racePosition(200, rivals)).toEqual({ pos: 2, field: 4 });
    expect(racePosition(400, rivals)).toEqual({ pos: 1, field: 4 });
    expect(racePosition(10, rivals)).toEqual({ pos: 4, field: 4 });
    // The old camera-reference bug: a rival 300 units *behind* the nose
    // must not count as ahead when the player total is camera + PLAYER_Z.
    expect(racePosition(350, [{ total: 300 } as TrafficVehicle])).toEqual({ pos: 1, field: 2 });
  });

  it('rivals keep race totals and are never recycled', () => {
    const rivals = createRivals(5, 5000, L);
    gridRivals(rivals, L, 0);
    const rng = createRng(9);
    let lastTotal = rivals[0].total ?? 0;
    // Camera parked far behind the grid: the recycle pass would normally
    // teleport stragglers; racers must instead drive on honestly.
    for (let step = 0; step < 600; step++) {
      updateTraffic(rivals, 1 / 60, L, { rng, camZ: 0, limit: 12000 });
      const total = rivals[0].total ?? 0;
      expect(total).toBeGreaterThan(lastTotal); // monotonic, no teleports
      lastTotal = total;
    }
    // ~10 s at ~5000 u/s => ~50k units, not a recycle jump.
    expect(lastTotal).toBeGreaterThan(30000);
    expect(lastTotal).toBeLessThan(80000);
  });

  it('rivals follow the hard collision pass like any vehicle', () => {
    // Two rivals in the same lane at contact distance must clamp apart.
    const rivals = createRivals(5, 5000, L);
    gridRivals(rivals, L, 0);
    const [a, b] = rivals;
    a.pos = 50000;
    b.pos = 50000 - 200;
    a.lane = 1;
    a.laneOff = LANE_OFFSETS[1];
    a.laneTarget = 1;
    b.lane = 1;
    b.laneOff = LANE_OFFSETS[1];
    b.laneTarget = 1;
    a.speed = 5000;
    b.speed = 2000;
    updateTraffic(rivals, 1 / 60, L, undefined);
    const gap = ((b.pos - a.pos) % L + L) % L;
    expect(gap).toBeGreaterThanOrEqual(300); // clamped behind, not ghosted
  });
});
