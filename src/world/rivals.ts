/**
 * Rival racers (v3 Phase 11). Rivals are ordinary traffic vehicles with a
 * name, a signature car and a monotonic race total — the hard collision
 * pass, the phantom-leader logic and the lane AI all apply unchanged, so a
 * rival can be bumped, can bump, and cannot ghost through anyone.
 *
 * Race honesty rules:
 *  - rivals are never recycled (teleporting a racer mid-race would lie);
 *  - `total` accumulates speed × dt monotonically, so position and laps
 *    survive route wrapping;
 *  - the grid staggers rivals *behind* the player's nose, so the grid and
 *    the position counter share one reference (the nose): at lights-out
 *    every rival is visibly behind the car and the HUD reads P1.
 */

import {
  createTraffic,
  LANE_OFFSETS,
  type TrafficVehicle,
} from './traffic';
import { wrapMod } from '../math/interpolation';
import { PLAYER_Z } from '../sim/carPhysics';

export const RIVAL_NAMES = ['VOLT', 'NOVA', 'RUST', 'EKO'] as const;

/** Signature cars: distinct class + colour + pace per rival. */
const RIVAL_SETUP = [
  { cls: 3, color: 0, pace: 1.06 }, // sports, red,  quickest
  { cls: 1, color: 2, pace: 1.0 },  // hatch,  blue
  { cls: 5, color: 4, pace: 0.96 }, // pickup, green
  { cls: 6, color: 7, pace: 0.92 }, // van,    pale
] as const;

/** Grid stagger ahead of the start line (world units). */
const GRID_STAGGER = [900, 500, 900, 500];

export function createRivals(
  seed: number,
  baseCruise: number,
  routeLength: number,
): TrafficVehicle[] {
  const rivals = createTraffic(seed, RIVAL_NAMES.length, baseCruise, routeLength);
  rivals.forEach((v, i) => {
    const s = RIVAL_SETUP[i];
    v.name = RIVAL_NAMES[i];
    v.cls = s.cls;
    v.color = s.color;
    v.cruise = baseCruise * s.pace;
    v.speed = v.cruise;
    v.targetSmooth = v.cruise;
  });
  return rivals;
}

/**
 * Place the grid: staggered fore/aft *behind the player's nose*
 * (`startTotal + PLAYER_Z`) and spread across the four lanes. Rivals get
 * the same nose reference the position counter uses, so the grid is always
 * consistent with what the HUD reads. Called on session start, `?dist=`
 * jumps and mode switches so a race always starts clean.
 */
export function gridRivals(
  rivals: readonly TrafficVehicle[],
  routeLength: number,
  startTotal: number,
): void {
  const nose = startTotal + PLAYER_Z;
  rivals.forEach((v, i) => {
    const lane = i % 4;
    v.pos = wrapMod(nose - GRID_STAGGER[i], routeLength);
    v.total = nose - GRID_STAGGER[i];
    v.lane = lane;
    v.laneTarget = lane;
    v.changeFrom = lane;
    v.laneOff = LANE_OFFSETS[lane];
    v.following = false;
    v.changeCooldown = 0;
  });
}

/**
 * Race position: 1 + how many rivals have covered more ground than the
 * player. The player's total is its *nose* (`travelDistance + PLAYER_Z`),
 * the same reference `gridRivals` staggers against — comparing the camera
 * distance here put every grid rival "ahead" at lights-out (HUD read
 * 5/5 while the field was visibly behind the car) and flipped the order
 * ~PLAYER_Z units late mid-race.
 */
export function racePosition(
  playerTotal: number,
  rivals: readonly TrafficVehicle[],
): { pos: number; field: number } {
  let ahead = 0;
  for (const r of rivals) {
    if ((r.total ?? r.pos) > playerTotal) ahead++;
  }
  return { pos: ahead + 1, field: rivals.length + 1 };
}
