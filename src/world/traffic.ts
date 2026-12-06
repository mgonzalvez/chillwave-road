/**
 * Ambient traffic (v3 Phase 8; v2 §9 allows optional far-from-camera
 * traffic as a toggle). Pure simulation: seeded creation, deterministic
 * update, no collisions, simple lane arbitration so vehicles never
 * intersect each other.
 *
 * Lanes are expressed as lateral offsets in road-half-width fractions:
 * lane 0..3 → -0.70R, -0.25R, +0.25R, +0.70R (four lanes, dividers at 0
 * and ±0.5R... visually the dividers sit at ±0.5R and the centre line at 0,
 * so these centres keep vehicles inside their lane).
 */

import { createRng, type Rng } from './seededRandom';
import { wrapMod } from '../math/interpolation';
import { PLAYER_WORLD_L, VEHICLE_WORLD_L } from './carSizes';

export const LANE_OFFSETS = [-0.7, -0.25, 0.25, 0.7] as const;
export const LANES = 4;

export interface TrafficVehicle {
  cls: number;
  color: number;
  lane: number;
  /** Current lateral offset in R units (lerps toward lane centre). */
  laneOff: number;
  laneTarget: number;
  /** Current speed, world units per second. */
  speed: number;
  /** Cruise speed, world units per second. */
  cruise: number;
  /** Low-passed speed target (damps car-following oscillation). */
  targetSmooth: number;
  /** Hysteresis latch for the following behaviour. */
  following: boolean;
  /** Position within the loop, world units [0, routeLength). */
  pos: number;
  /** Cooldown before another lane change (prevents flicker). */
  changeCooldown: number;
  /** Lane a change originated from (for in-flight aborts). */
  changeFrom: number;
  /** Rival racers only (Phase 11): display name; doubles as the
   *  "do not recycle" flag (teleporting a racer breaks race honesty). */
  name?: string;
  /** Rival racers only: monotonic distance raced (laps + position). */
  total?: number;
}

export const VEHICLE_CLASSES = 7;
export const VEHICLE_COLORS = 8;

export interface TrafficUpdateOpts {
  /** Persistent RNG stream for respawn placement (deterministic). */
  rng?: Rng;
  /** Camera position within the loop, world units. */
  camZ?: number;
  /** Visible window in world units; vehicles leaving it are recycled. */
  limit?: number;
  /**
   * The player car as a phantom leader (arcade mode): traffic brakes for it
   * and changes lane away instead of stacking into its bumper.
   */
  player?: { pos: number; speed: number; laneOff: number };
}

/** Gap (world units) used for following / overtaking / lane arbitration. */
const FOLLOW_GAP = 2200;
const OVERTAKE_GAP = 6500;
const MIN_LANE_GAP = 4200;
const LANE_LERP = 1.6; // lane units per second

/** Hard collision geometry (Phase 11 ghosting guard). */
/** Lateral overlap (R units) below which two sprites can interpenetrate. */
export const TOUCH_LAT = 0.26;
/** Longitudinal contact: rear cars may never close within this fraction of
 *  the summed half-lengths (sprites just touch, never overlap). */
export const MIN_GAP_FACTOR = 0.92;
/** Longitudinal window for in-flight lane-change aborts. */
const SWEEP_ABORT_GAP = 2600;
/** Lateral closeness (R units) during which a sweep abort can fire. */
const SWEEP_ABORT_LAT = 0.22;

function minGapFor(a: number, b: number): number {
  return ((VEHICLE_WORLD_L[a] + VEHICLE_WORLD_L[b]) / 2) * MIN_GAP_FACTOR;
}
const PLAYER_MIN_GAP = ((PLAYER_WORLD_L + VEHICLE_WORLD_L[0]) / 2) * MIN_GAP_FACTOR;

/**
 * Create `count` vehicles deterministically. Creating with a larger count
 * and slicing yields the same vehicles as creating with the smaller count
 * (per-vehicle RNG draws are sequential and independent). `routeLength` is
 * REQUIRED so positions can never be forgotten.
 */
export function createTraffic(
  seed: number,
  count: number,
  baseSpeed: number,
  routeLength: number,
): TrafficVehicle[] {
  const rng: Rng = createRng(seed);
  const out: TrafficVehicle[] = [];
  for (let i = 0; i < count; i++) {
    const cls = rng.int(0, VEHICLE_CLASSES - 1);
    const color = rng.int(0, VEHICLE_COLORS - 1);
    const lane = rng.int(0, LANES - 1);
    const fast = rng.next() < 0.15;
    const cruise = baseSpeed * (fast ? rng.range(1.05, 1.2) : rng.range(0.45, 0.95));
    out.push({
      cls,
      color,
      lane,
      laneOff: LANE_OFFSETS[lane],
      laneTarget: lane,
      speed: cruise,
      cruise,
      targetSmooth: cruise,
      following: false,
      pos: 0, // replaced by the seed pass below
      changeCooldown: 0,
      changeFrom: lane,
    });
  }
  // Seeded HERE: there is no way to forget and end up with a clumped
  // [0,1) fleet (the old createTraffic-then-seedPositions footgun).
  seedPositions(out, routeLength);
  return out;
}

/**
 * Spread positions across the loop. The fleet is seeded into the first half
 * of the loop ahead of the starting camera so traffic is visible on load,
 * then evolves naturally from there.
 */
export function seedPositions(vehicles: TrafficVehicle[], routeLength: number): void {
  const rng = createRng(0xc0ffee);
  const n = vehicles.length;
  vehicles.forEach((v, i) => {
    v.pos = wrapMod(
      routeLength * (0.02 + 0.96 * ((i + 0.5) / n)) + rng.range(-3000, 3000),
      routeLength,
    );
  });
}

/**
 * Advance the simulation by dt seconds. Pure per-vehicle logic:
 *  - car-following: match the speed of a same-lane leader in range
 *  - overtaking: change lanes when blocked behind a slower vehicle
 *  - lane changes require a clear adjacent lane (no intersection ever)
 */
export function updateTraffic(
  vehicles: TrafficVehicle[],
  dt: number,
  routeLength: number,
  opts?: TrafficUpdateOpts,
): void {
  const n = vehicles.length;
  if (n === 0) return;

  // Precompute relative gaps per lane (sorted by position).
  const byLane: number[][] = Array.from({ length: LANES }, () => []);
  for (let i = 0; i < n; i++) byLane[vehicles[i].lane].push(i);
  for (const idx of byLane) idx.sort((a, b) => vehicles[a].pos - vehicles[b].pos);

  const gapAhead = (lane: number, i: number): { gap: number; lead: number } => {
    const idx = byLane[lane];
    const at = idx.indexOf(i);
    if (at === -1) return { gap: Infinity, lead: -1 };
    const next = idx[(at + 1) % idx.length];
    const gap = wrapMod(vehicles[next].pos - vehicles[i].pos, routeLength);
    return { gap: next === i ? Infinity : gap, lead: next };
  };

  const laneClear = (lane: number, i: number): boolean => {
    const idx = byLane[lane];
    if (idx.length !== 0) {
      for (const j of idx) {
        if (j === i) continue;
        const gap = wrapMod(vehicles[j].pos - vehicles[i].pos, routeLength);
        const back = wrapMod(vehicles[i].pos - vehicles[j].pos, routeLength);
        if (Math.min(gap, back) < MIN_LANE_GAP) return false;
      }
    }
    const pl = opts?.player;
    if (pl && Math.abs(LANE_OFFSETS[lane] - pl.laneOff) < 0.24) {
      const gap = wrapMod(pl.pos - vehicles[i].pos, routeLength);
      const back = wrapMod(vehicles[i].pos - pl.pos, routeLength);
      if (Math.min(gap, back) < MIN_LANE_GAP) return false;
    }
    return true;
  };

  const tryChangeLane = (i: number): void => {
    const v = vehicles[i];
    for (const dir of [1, -1]) {
      const lane = (v.lane + dir + LANES) % LANES;
      if (laneClear(lane, i)) {
        v.changeFrom = v.lane;
        v.laneTarget = lane;
        moveBetweenLanes(i, v.lane, lane);
        v.lane = lane;
        v.changeCooldown = 2.5;
        break;
      }
    }
  };

  // Keep the per-lane index current so simultaneous lane changes in one
  // tick can't both believe a lane is clear (collision gap 0 regression).
  const moveBetweenLanes = (i: number, from: number, to: number): void => {
    const src = byLane[from];
    src.splice(src.indexOf(i), 1);
    const dst = byLane[to];
    dst.push(i);
    dst.sort((x, y) => vehicles[x].pos - vehicles[y].pos);
  };

  for (let i = 0; i < n; i++) {
    const v = vehicles[i];
    v.changeCooldown = Math.max(0, v.changeCooldown - dt);

    // Car-following within our own lane, with hysteresis so the follower
    // does not oscillate around the trigger gap (the back-and-forth jitter).
    let target = v.cruise;
    const { gap, lead } = gapAhead(v.lane, i);
    if (lead >= 0) {
      if (gap < FOLLOW_GAP) v.following = true;
      else if (gap > FOLLOW_GAP * 1.4) v.following = false;
      if (v.following && gap < OVERTAKE_GAP) {
        target = Math.min(target, vehicles[lead].speed);
        if (gap < FOLLOW_GAP) target = Math.min(target, vehicles[lead].speed * 0.9);
      }
      // Blocked behind someone slower → look for a faster lane.
      if (gap < OVERTAKE_GAP * 0.6 && v.cruise > vehicles[lead].speed + 1 && v.changeCooldown === 0) {
        tryChangeLane(i);
      }
    }

    // The player car as a phantom leader (arcade mode): brake for it and
    // change lane away instead of stacking into its bumper.
    const pl = opts?.player;
    if (pl && Math.abs(pl.laneOff - v.laneOff) < 0.24) {
      const gapP = wrapMod(pl.pos - v.pos, routeLength);
      if (gapP < OVERTAKE_GAP) {
        target = Math.min(target, pl.speed * 0.95);
        if (gapP < FOLLOW_GAP) target = Math.min(target, pl.speed * 0.85);
        if (
          gapP < OVERTAKE_GAP * 0.6 &&
          v.cruise > pl.speed + 1 &&
          v.changeCooldown === 0
        ) {
          tryChangeLane(i);
        }
      }
    }

    // Exponential, low-passed speed approach: smooth accel/brake, no limit
    // cycle around the following thresholds.
    v.targetSmooth += (target - v.targetSmooth) * Math.min(1, 2 * dt);
    v.speed += (v.targetSmooth - v.speed) * Math.min(1, 3 * dt);
    v.pos = wrapMod(v.pos + v.speed * dt, routeLength);
    // Racers keep a monotonic race total (laps + position survive wrapping).
    if (v.name !== undefined) v.total = (v.total ?? v.pos) + v.speed * dt;

    // Lateral lane interpolation.
    const targetOff = LANE_OFFSETS[v.laneTarget];
    const d = targetOff - v.laneOff;
    const step = LANE_LERP * dt;
    v.laneOff = Math.abs(d) <= step ? targetOff : v.laneOff + Math.sign(d) * step;

    // Abort a lane change already in flight if the player occupies the gap
    // we're sweeping into: laneClear only guards STARTS, and a 1.6/s sweep
    // into a car's lane would otherwise push-shuffle the player aside.
    const plNow = opts?.player;
    if (plNow && Math.abs(v.laneOff - targetOff) > 0.001) {
      const gapP = wrapMod(plNow.pos - v.pos, routeLength);
      const alongside = Math.min(gapP, wrapMod(v.pos - plNow.pos, routeLength)) < 3000;
      if (alongside && Math.abs(targetOff - plNow.laneOff) < 0.2) {
        moveBetweenLanes(i, v.lane, v.changeFrom);
        v.lane = v.changeFrom;
        v.laneTarget = v.changeFrom;
        v.changeCooldown = 2.5;
      }
    }

    // Recycle: car-following bunches vehicles into platoons, leaving long
    // empty stretches. Vehicles that fall behind the camera — or sit so far
    // ahead that their sprite is sub-pixel (invisible anyway) — are re-seeded
    // near the far end of the visible window, so presence never pops and
    // empty stretches disappear from t=0.
    if (opts?.rng && opts.camZ !== undefined && opts.limit && v.name === undefined) {
      const rel = wrapMod(v.pos - opts.camZ, routeLength);
      const behind = rel > routeLength - 3000;
      const farAhead = rel > opts.limit * 1.15 && rel < routeLength - 3000;
      if (behind || farAhead) {
        for (let attempt = 0; attempt < 12; attempt++) {
          // Spawn just beyond the visibility threshold (sub-2px sprites for
          // every class: z > 18360): invisible at spawn, readable a few s later.
          const dAhead = opts.rng.range(opts.limit * 0.26, opts.limit * 0.95);
          const lane = opts.rng.int(0, LANES - 1);
          const pos = wrapMod(opts.camZ + dAhead, routeLength);
          const clash = vehicles.some(
            (o) =>
              o !== v &&
              o.lane === lane &&
              Math.min(
                wrapMod(o.pos - pos, routeLength),
                wrapMod(pos - o.pos, routeLength),
              ) < 9000,
          );
          if (!clash) {
            v.pos = pos;
            v.lane = lane;
            v.changeFrom = lane;
            v.laneTarget = lane;
            v.laneOff = LANE_OFFSETS[lane];
            v.following = false;
            break;
          }
        }
      }
    }
  }

  resolveHardOverlaps(vehicles, routeLength, opts?.player, moveBetweenLanes);
}

/**
 * Hard pairwise overlap resolution (Phase 11 ghosting guard).
 *
 * The soft car-following lerp above is deliberately smooth, which leaves
 * two ghosting paths open: a follower's speed lags a hard-braking leader
 * long enough for the sprites to interpenetrate, and two lane changes
 * sweeping into the same gap only get their START checked by laneClear.
 * This pass runs after integration and makes overlap impossible by
 * invariant (unit-tested):
 *
 *  - lateral touch (TOUCH_LAT) + longitudinal overlap beyond the summed
 *    half-lengths: the rear car's speed clamps to the leader's and its
 *    position clamps to the contact distance (no soft lerp, no overlap);
 *  - a lane change in flight while another car is laterally close and
 *    longitudinally near: the sweep aborts back to its origin lane.
 *
 * The player (passed as a phantom) participates as a virtual vehicle, so
 * traffic can never ram the player from behind either — that gap was the
 * old "traffic sim owns it" blind spot in resolvePlayerContacts.
 */
function resolveHardOverlaps(
  vehicles: TrafficVehicle[],
  routeLength: number,
  player: { pos: number; speed: number; laneOff: number } | undefined,
  moveBetweenLanes: (i: number, from: number, to: number) => void,
): void {
  // Clamp chains: clamping a car behind leader X can move it into leader
  // Y, which re-opens X. Iterate until quiescent; the cap bounds the worst
  // case at fleet scale (12 vehicles converged in ≤6 passes in testing).
  for (let pass = 0; pass < 24; pass++) {
    if (!resolveHardOverlapsOnce(vehicles, routeLength, player, moveBetweenLanes)) break;
  }

}

export function resolveHardOverlapsOnce(
  vehicles: TrafficVehicle[],
  routeLength: number,
  player: { pos: number; speed: number; laneOff: number } | undefined,
  moveBetweenLanes: (i: number, from: number, to: number) => void,
): boolean {
  let changed = false;
  const n = vehicles.length;
  for (let i = 0; i < n; i++) {
    const a = vehicles[i];
    for (let j = i + 1; j < n; j++) {
      const b = vehicles[j];
      if (Math.abs(a.laneOff - b.laneOff) >= TOUCH_LAT) continue;
      const gapAB = wrapMod(b.pos - a.pos, routeLength);
      const gapBA = wrapMod(a.pos - b.pos, routeLength);
      const minGap = minGapFor(a.cls, b.cls);
      if (gapAB < minGap || gapBA < minGap) {
        // Longitudinal contact while laterally touching: split the excess
        // EVENLY between the two cars (rear back, leader forward) instead
        // of pinning the rear car to minGap — pinning stacks the rear car
        // onto a THIRD car in a platoon and the chain never converges.
        // Speeds clamp too, so the pair stops closing next frame.
        const excess = minGap - (gapAB < minGap ? gapAB : gapBA);
        const rear = gapAB < minGap ? a : b;
        const lead = gapAB < minGap ? b : a;
        rear.speed = Math.min(rear.speed, lead.speed);
        rear.pos = wrapMod(rear.pos - excess / 2, routeLength);
        lead.pos = wrapMod(lead.pos + excess / 2, routeLength);
        rear.following = true;
        changed = true;
      } else if (
        Math.min(gapAB, gapBA) < SWEEP_ABORT_GAP &&
        Math.abs(a.laneOff - b.laneOff) < SWEEP_ABORT_LAT
      ) {
        changed = abortSweep(a, i, moveBetweenLanes) || changed;
        changed = abortSweep(b, j, moveBetweenLanes) || changed;
      }
    }
    // The player as a virtual vehicle: no traffic car may overlap the
    // player's sprite from behind (phantom-brake lag) or sweep into it.
    if (player && Math.abs(a.laneOff - player.laneOff) < TOUCH_LAT) {
      const gapP = wrapMod(player.pos - a.pos, routeLength);
      const gapPa = wrapMod(a.pos - player.pos, routeLength);
      if (gapP < PLAYER_MIN_GAP) {
        a.speed = Math.min(a.speed, player.speed);
        a.pos = wrapMod(player.pos - PLAYER_MIN_GAP, routeLength);
        a.following = true;
        changed = true;
      } else if (gapPa < PLAYER_MIN_GAP) {
        a.pos = wrapMod(player.pos + PLAYER_MIN_GAP, routeLength);
        changed = true;
      } else if (
        Math.min(gapP, gapPa) < SWEEP_ABORT_GAP &&
        Math.abs(a.laneOff - player.laneOff) < SWEEP_ABORT_LAT
      ) {
        changed = abortSweep(a, i, moveBetweenLanes) || changed;
      }
    }
  }
  return changed;
}

/** Revert a lane change that is in flight (sweep abort). */
function abortSweep(
  v: TrafficVehicle,
  idx: number,
  moveBetweenLanes: (i: number, from: number, to: number) => void,
): boolean {
  // laneTarget is a lane INDEX; compare against its lateral offset.
  if (Math.abs(v.laneOff - LANE_OFFSETS[v.laneTarget]) <= 0.001) return false;
  if (v.lane === v.changeFrom) return false; // already reverting: let it finish
  moveBetweenLanes(idx, v.lane, v.changeFrom);
  v.lane = v.changeFrom;
  v.laneTarget = v.changeFrom;
  v.changeCooldown = 2.5;
  return true;
}