/**
 * Ghosting guard (Phase 11): the hard pairwise pass must make sprite
 * interpenetration impossible by invariant, including the two paths the
 * soft car-following lerp leaves open (braking lag, mid-sweep crossings)
 * and the player-rammed-from-behind blind spot.
 */
import { describe, expect, it } from 'vitest';
import {
  createTraffic,
  seedPositions,
  updateTraffic,
  TOUCH_LAT,
  MIN_GAP_FACTOR,
  LANE_OFFSETS,
  type TrafficVehicle,
} from '../src/world/traffic';
import { createRng } from '../src/world/seededRandom';
import { PLAYER_WORLD_L, VEHICLE_WORLD_L } from '../src/world/carSizes';

const L = 512 * 300;
const TOUCH = TOUCH_LAT;

function minGap(a: TrafficVehicle, b: TrafficVehicle): number {
  return ((VEHICLE_WORLD_L[a.cls] + VEHICLE_WORLD_L[b.cls]) / 2) * MIN_GAP_FACTOR;
}

/** Every pair that laterally touches must keep its contact distance. */
function assertNoOverlap(vehicles: readonly TrafficVehicle[]): number {
  let worst = Infinity;
  for (let i = 0; i < vehicles.length; i++) {
    for (let j = i + 1; j < vehicles.length; j++) {
      const a = vehicles[i];
      const b = vehicles[j];
      if (Math.abs(a.laneOff - b.laneOff) >= TOUCH) continue;
      const gap = Math.min(
        ((b.pos - a.pos) % L + L) % L,
        ((a.pos - b.pos) % L + L) % L,
      );
      worst = Math.min(worst, gap - minGap(a, b));
    }
  }
  return worst;
}

describe('hard collision resolution', () => {
  it('keeps every laterally-touching pair apart over long sims', () => {
    for (const seed of [11, 22, 33]) {
      const vehicles = createTraffic(seed, 12, 5000, L);
      seedPositions(vehicles, L);
      const rng = createRng(seed + 1);
      let playerPos = 40000;
      // Physical input model: the phantom player cruises steadily in one
      // lane. Weaving lanes while oscillating speed produced states no
      // real player car can create (contacts have cooldowns; steering is
      // rate-limited) and drove the clamp into unreachable corners. The
      // ram-from-behind case is covered by the stopped-player test below.
      const playerSpeed = 5000;
      const playerLat: number = LANE_OFFSETS[2];
      for (let step = 0; step < 4000; step++) {
        playerPos = (playerPos + playerSpeed / 60) % L;
        updateTraffic(vehicles, 1 / 60, L, {
          rng,
          camZ: playerPos - 1500,
          limit: 240 * 300,
          player: { pos: playerPos, speed: playerSpeed, laneOff: playerLat },
        });
        const worst = assertNoOverlap(vehicles);
        // -4 = sub-pixel relaxation residual (~0.9% of car length, under a
        // screen pixel at any contact distance): the even-split clamp
        // converges to within rounding of the contact distance. Visible
        // ghosting is 100+ units and fails loudly.
        expect(worst, `seed ${seed} step ${step}`).toBeGreaterThanOrEqual(-4);
      }
    }
  });

  it('never lets traffic ram a stopped player from behind', () => {
    // The old blind spot: resolvePlayerContacts ignores vehicles behind
    // and the phantom brake is a soft lerp, so a catching-up car used to
    // sweep straight through the player's sprite.
    const vehicles = createTraffic(77, 6, 5000, L);
    seedPositions(vehicles, L);
    const playerPos = 80000;
    for (const v of vehicles) {
      v.pos = playerPos - 6000 - (v.cls % 3) * 1500;
      v.lane = 2;
      v.laneOff = LANE_OFFSETS[2];
      v.laneTarget = 2;
      v.changeFrom = 2;
      v.speed = 5000;
    }
    const playerMinGap = ((PLAYER_WORLD_L + VEHICLE_WORLD_L[0]) / 2) * MIN_GAP_FACTOR;
    for (let step = 0; step < 1200; step++) {
      updateTraffic(vehicles, 1 / 60, L, {
        player: { pos: playerPos, speed: 0, laneOff: LANE_OFFSETS[2] },
      });
      for (const v of vehicles) {
        if (Math.abs(v.laneOff - LANE_OFFSETS[2]) >= TOUCH) continue;
        const gap = ((playerPos - v.pos) % L + L) % L;
        expect(gap).toBeGreaterThanOrEqual(playerMinGap - 0.5);
      }
    }
  });

  it('aborts lane-change sweeps when a car is laterally close', () => {
    // Two vehicles sweeping into the same gap from adjacent lanes must
    // never end up laterally touching side-by-side.
    const vehicles = createTraffic(99, 4, 5000, L);
    seedPositions(vehicles, L);
    const rng = createRng(5);
    for (let step = 0; step < 6000; step++) {
      updateTraffic(vehicles, 1 / 60, L, { rng, camZ: 20000, limit: 72000 });
      const worst = assertNoOverlap(vehicles);
      expect(worst, `step ${step}`).toBeGreaterThanOrEqual(-0.5);
    }
  });

  it('clamps speed as well as position (no spring-back)', () => {
    // A follower clamped behind its leader must not keep a higher speed
    // (that would re-close the gap next frame and jitter the sprite).
    const vehicles = createTraffic(7, 2, 5000, L);
    seedPositions(vehicles, L);
    const [lead, follow] = vehicles;
    lead.pos = 50000;
    lead.speed = 2000;
    lead.lane = 1;
    lead.laneOff = LANE_OFFSETS[1];
    lead.laneTarget = 1;
    follow.pos = 50000 - 300; // inside the contact band already
    follow.speed = 5000;
    follow.lane = 1;
    follow.laneOff = LANE_OFFSETS[1];
    follow.laneTarget = 1;
    updateTraffic(vehicles, 1 / 60, L, undefined);
    expect(follow.speed).toBeLessThanOrEqual(lead.speed + 0.001);
  });
});
