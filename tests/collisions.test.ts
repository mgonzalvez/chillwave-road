import { describe, expect, it } from 'vitest';
import {
  contactBand,
  resolvePlayerContacts,
} from '../src/sim/collisions';
import { createPlayerState, updatePlayer, PLAYER_Z, type PlayerEnv } from '../src/sim/carPhysics';
import { createTraffic, seedPositions, updateTraffic } from '../src/world/traffic';
import { LANE_OFFSETS } from '../src/world/traffic';
import { PLAYER_WORLD_W, VEHICLE_WORLD_W } from '../src/world/carSizes';

const DT = 0.05;
const LOOP = 153600;
const R = 1000;

function env(over: Partial<PlayerEnv> = {}): PlayerEnv {
  return {
    routeLength: LOOP,
    laneOffsets: LANE_OFFSETS,
    curveAt: () => 0,
    traffic: [],
    cruise: 5000,
    manual: true,
    ...over,
  };
}

const THROTTLE = { throttle: true, brake: false, steer: 0 as const };

describe('rear contact', () => {
  it('clamps player speed to the leader instead of passing through', () => {
    const s = createPlayerState(2);
    s.lateral = LANE_OFFSETS[2];
    s.speed = 5000;
    let camZ = 0;
    const vehicles = [
      { pos: camZ + PLAYER_Z + 3000, cls: 0, laneOff: LANE_OFFSETS[2], speed: 2000 },
    ];
    for (let t = 0; t < 6; t += DT) {
      const pre = s.speed; // world advances with the post-contact speed
      updatePlayer(s, DT, THROTTLE, env());
      camZ += pre * DT;
      vehicles[0].pos += 2000 * DT;
      resolvePlayerContacts(s, vehicles, camZ, LOOP, R, DT);
      const rel = vehicles[0].pos - (camZ + PLAYER_Z);
      expect(rel).toBeGreaterThan(0); // never behind the leader's bumper
    }
    expect(s.speed).toBeLessThan(2100);
    expect(s.braking).toBe(true); // brake lights lit while in contact
  });

  it('stays free when the leader is far ahead', () => {
    const s = createPlayerState(2);
    s.lateral = LANE_OFFSETS[2];
    s.speed = 5000;
    const vehicles = [
      { pos: PLAYER_Z + 30000, cls: 0, laneOff: LANE_OFFSETS[2], speed: 2000 },
    ];
    for (let t = 0; t < 2; t += DT) {
      updatePlayer(s, DT, THROTTLE, env());
      resolvePlayerContacts(s, vehicles, 0, LOOP, R, DT);
    }
    expect(s.speed).toBeGreaterThan(4000);
    expect(s.braking).toBe(false);
  });
});

describe('side contact', () => {
  it('pushes the player away from an overlapping vehicle', () => {
    const s = createPlayerState(1);
    s.lateral = 0.07; // clipping lane 2 from the side (scrape band)
    s.speed = 5000;
    const vehicles = [
      { pos: PLAYER_Z + 200, cls: 0, laneOff: LANE_OFFSETS[2], speed: 3000 },
    ];
    resolvePlayerContacts(s, vehicles, 0, LOOP, R, DT);
    expect(s.lateral).toBeLessThan(0.03); // pushed away from lane 2
    expect(s.speed).toBeLessThan(5000 * 0.9);
    expect(s.bump.mag).toBe(1);
    expect(s.bump.dir).toBe(-1);
  });

  it('clears the overlap instead of letting the player sink in', () => {
    const s = createPlayerState(1);
    s.lateral = 0.07; // clipping lane 2
    s.speed = 5000;
    const vehicles = [
      { pos: PLAYER_Z + 200, cls: 0, laneOff: LANE_OFFSETS[2], speed: 3000 },
    ];
    for (let t = 0; t < 20 * DT; t += DT) {
      resolvePlayerContacts(s, vehicles, 0, LOOP, R, DT);
    }
    // overlap gone: pushed clear of the half-width band, then at rest
    expect(s.lateral).toBeLessThan(0.02);
    expect(s.lateral).toBeGreaterThan(-0.1);
  });

  it('ignores vehicles in a disjoint lane', () => {
    const s = createPlayerState(1);
    s.lateral = LANE_OFFSETS[1];
    s.speed = 5000;
    const before = { ...s };
    const vehicles = [
      { pos: PLAYER_Z + 200, cls: 0, laneOff: LANE_OFFSETS[3], speed: 3000 },
    ];
    resolvePlayerContacts(s, vehicles, 0, LOOP, R, DT);
    expect(s.lateral).toBe(before.lateral);
    expect(s.bump.mag).toBe(0);
  });

  it('penalizes a scrape once, not every frame', () => {
    const s = createPlayerState(1);
    s.lateral = 0.15;
    s.speed = 5000;
    const vehicles = [
      { pos: PLAYER_Z + 200, cls: 0, laneOff: LANE_OFFSETS[2], speed: 3000 },
    ];
    resolvePlayerContacts(s, vehicles, 0, LOOP, R, DT);
    const speedAfterFirst = s.speed;
    for (let t = 0; t < 10 * DT; t += DT) {
      resolvePlayerContacts(s, vehicles, 0, LOOP, R, DT);
    }
    expect(s.speed).toBe(speedAfterFirst); // no second penalty inside cooldown
  });
});

describe('bump decay', () => {
  it('silences after ~0.35s', () => {
    const s = createPlayerState(1);
    s.bump = { mag: 1, dir: 1, t: 0 };
    for (let t = 0; t < 0.5; t += DT) updatePlayer(s, DT, THROTTLE, env());
    expect(s.bump.mag).toBe(0);
  });
});

describe('traffic reacts to the player', () => {
  it('brakes for a slower player ahead in the same lane', () => {
    const vehicles = createTraffic(7, 1, 5000, LOOP);
    const v = vehicles[0];
    v.pos = 40000;
    v.lane = 2;
    v.laneTarget = 2;
    v.laneOff = LANE_OFFSETS[2];
    v.speed = v.cruise;
    v.targetSmooth = v.cruise;
    for (let t = 0; t < 6; t += DT) {
      updateTraffic(vehicles, DT, LOOP, {
        player: { pos: 43000, speed: 1000, laneOff: LANE_OFFSETS[2] },
      });
    }
    // Either it brakes for the slow player or slips past in another lane.
    expect(v.lane !== 2 || v.speed < v.cruise * 0.6).toBe(true);
  });

  it('brakes (not lane-changes) when lane changes are on cooldown', () => {
    const vehicles = createTraffic(7, 1, 5000, LOOP);
    const v = vehicles[0];
    v.pos = 40000;
    v.lane = 2;
    v.laneTarget = 2;
    v.laneOff = LANE_OFFSETS[2];
    v.speed = v.cruise;
    v.targetSmooth = v.cruise;
    v.changeCooldown = 99;
    let playerPos = 43000;
    for (let t = 0; t < 6; t += DT) {
      playerPos += 1000 * DT; // the player drives too
      updateTraffic(vehicles, DT, LOOP, {
        player: { pos: playerPos, speed: 1000, laneOff: LANE_OFFSETS[2] },
      });
    }
    expect(v.lane).toBe(2);
    expect(v.speed).toBeLessThan(v.cruise * 0.6);
  });

  it('ignores a player in another lane', () => {
    const vehicles = createTraffic(7, 1, 5000, LOOP);
    const v = vehicles[0];
    v.pos = 40000;
    v.lane = 2;
    v.laneTarget = 2;
    v.laneOff = LANE_OFFSETS[2];
    v.speed = v.cruise;
    v.targetSmooth = v.cruise;
    for (let t = 0; t < 6; t += DT) {
      updateTraffic(vehicles, DT, LOOP, {
        player: { pos: 43000, speed: 1000, laneOff: LANE_OFFSETS[0] },
      });
    }
    expect(v.speed).toBeGreaterThan(v.cruise * 0.9);
  });
});

describe('contact geometry', () => {
  it('uses combined half-widths with forgiveness', () => {
    // lateral gap just under the forgiving combined half-width still touches
    const s = createPlayerState(1);
    s.lateral = 0;
    s.speed = 5000;
    const half = ((VEHICLE_WORLD_W[0] + PLAYER_WORLD_W) / 2) * 0.85;
    const vehicles = [
      { pos: PLAYER_Z + 100, cls: 0, laneOff: half / R - 10 / R, speed: 3000 },
    ];
    resolvePlayerContacts(s, vehicles, 0, LOOP, R, DT);
    expect(s.bump.mag).toBe(1);
  });

  it('rear contact range is per-class (summed half-lengths)', () => {
    const s = createPlayerState(2);
    s.lateral = LANE_OFFSETS[2];
    s.speed = 5000;
    // Just outside the sedan band: no rear contact.
    const sedanBand = contactBand(0);
    const outside = [
      { pos: PLAYER_Z + sedanBand + 500, cls: 0, laneOff: LANE_OFFSETS[2], speed: 100 },
    ];
    resolvePlayerContacts(s, outside, 0, LOOP, R, DT);
    expect(s.braking).toBe(false);
    // Just inside the VAN band but outside the sedan band: contact (the
    // fixed 460-unit band could not express this).
    const vanBand = contactBand(6);
    expect(vanBand).toBeGreaterThan(sedanBand);
    const between = [
      { pos: PLAYER_Z + vanBand - 50, cls: 6, laneOff: LANE_OFFSETS[2], speed: 100 },
    ];
    const s2 = createPlayerState(2);
    s2.lateral = LANE_OFFSETS[2];
    s2.speed = 5000;
    resolvePlayerContacts(s2, between, 0, LOOP, R, DT);
    expect(s2.braking).toBe(true);
  });
});

describe('seed sanity', () => {
  it('seedPositions keeps fleet inside the loop', () => {
    const v = createTraffic(3, 12, 5000, LOOP);
    seedPositions(v, LOOP);
    for (const c of v) {
      expect(c.pos).toBeGreaterThanOrEqual(0);
      expect(c.pos).toBeLessThan(LOOP);
    }
  });
});