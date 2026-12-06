/**
 * Player ↔ traffic contact resolution (v3 bump physics). Pure and
 * deterministic: the renderer feeds it the live fleet, it mutates the player
 * state (speed clamp, lateral nudge, bump impulse, brake-light flag).
 *
 * Geometry: the player sits PLAYER_Z ahead of the camera; a vehicle contacts
 * when its depth overlaps the player's within CONTACT_LONG and its lateral
 * offset overlaps within 85% of the combined half-widths (forgiving corners).
 *
 *  - rear contact: player speed clamps to the leader's (you cannot drive
 *    through a car) and the brake lights stay lit while in contact;
 *  - side contact: the player is pushed away from the overlapping vehicle
 *    (grip-limited nudge) and loses 15% of its speed.
 *
 * Traffic reacts to the player the other way round inside `updateTraffic`
 * (the player is passed as a phantom leader), so cars behind you brake
 * instead of stacking into your bumper.
 */

import { clamp, wrapMod } from '../math/interpolation';
import { PLAYER_Z, type PlayerState } from './carPhysics';
import { PLAYER_WORLD_W, VEHICLE_WORLD_W } from '../world/carSizes';

import { PLAYER_WORLD_L, VEHICLE_WORLD_L } from '../world/carSizes';

/**
 * Longitudinal contact half-range for a vehicle class (backlog #5): the
 * summed half-lengths of the player and that class, so a van's bumper
 * contacts earlier than a hatchback's instead of sharing one fixed band.
 */
export function contactBand(cls: number): number {
  return (VEHICLE_WORLD_L[cls] + PLAYER_WORLD_L) / 2;
}
/** Lateral overlap forgiveness (combined half-widths × this). */
export const LATERAL_FORGIVE = 0.85;
/** Lateral push-out rate while overlapping, in road-half-widths per second.
 *  Continuous: the overlap must clear, not just nudge once per cooldown. */
export const SIDE_PUSH_RATE = 2.2;
/** Speed kept after a side swipe. */
export const SIDE_SPEED_KEEP = 0.85;
/** Contact cooldown so a sustained overlap triggers one bump, not spam. */
export const CONTACT_COOLDOWN = 0.6;

export interface ContactVehicle {
  pos: number;
  cls: number;
  laneOff: number;
  speed: number;
}

export interface ContactOutcome {
  rear: boolean;
  side: boolean;
  /** Lateral push direction for the sprite bump (0 = rear contact). */
  dir: -1 | 0 | 1;
}

export function resolvePlayerContacts(
  state: PlayerState,
  vehicles: readonly ContactVehicle[],
  camZ: number,
  routeLength: number,
  roadHalfWidth: number,
  dt: number,
): ContactOutcome {
  state.contactCooldown = Math.max(0, state.contactCooldown - dt);
  const outcome: ContactOutcome = { rear: false, side: false, dir: 0 };
  const playerPos = camZ + PLAYER_Z;

  let bestSide: { overlap: number; v: ContactVehicle; dir: -1 | 1 } | null = null;
  const rearLeads: ContactVehicle[] = [];

  for (const v of vehicles) {
    const rel = wrapMod(v.pos - playerPos, routeLength);
    if (rel > routeLength / 2) continue; // behind: traffic sim owns that gap
    const vHalf = ((VEHICLE_WORLD_W[v.cls] + PLAYER_WORLD_W) / 2) * LATERAL_FORGIVE;
    const latDiff = (state.lateral - v.laneOff) * roadHalfWidth;
    const band = contactBand(v.cls);
    const inRearBand = rel > 0 && rel < band;

    // A vehicle in the rear band and mostly inside our own lane band is a
    // lead: rear contact owns it (speed clamp), never a side swipe.
    if (inRearBand && Math.abs(latDiff) < vHalf * 0.55) {
      rearLeads.push(v);
      continue;
    }

    // ---- side contact: lateral overlap alongside or clipping ----
    if (rel > -band && rel < band) {
      const overlap = vHalf - Math.abs(latDiff);
      if (overlap > 0 && (!bestSide || overlap > bestSide.overlap)) {
        bestSide = { overlap, v, dir: latDiff >= 0 ? 1 : -1 };
      }
    }
  }

  if (rearLeads.length > 0) outcome.rear = true;

  // Side resolves first: the overlap clears continuously at a rate-limited
  // speed (steering into a car nudges you aside within ~0.2 s and keeps
  // pushing you out), while the speed penalty + bump impulse stay on the
  // 0.6 s cooldown so a sustained scrape is one event, not spam.
  if (bestSide) {
    const push = Math.min(SIDE_PUSH_RATE * dt, bestSide.overlap / roadHalfWidth);
    state.lateral = clamp(state.lateral + bestSide.dir * push, -0.95, 0.95);
    outcome.side = true;
    outcome.dir = bestSide.dir;
    if (state.contactCooldown === 0) {
      state.speed *= SIDE_SPEED_KEEP;
      state.bump.mag = 1;
      state.bump.dir = bestSide.dir;
      state.bump.t = 0;
      state.contactCooldown = CONTACT_COOLDOWN;
    }
    return outcome;
  }

  if (rearLeads.length > 0) {
    outcome.rear = true;
    state.braking = true;
    let leaderSpeed = Infinity;
    for (const v of rearLeads) leaderSpeed = Math.min(leaderSpeed, v.speed);
    if (state.speed > leaderSpeed) {
      state.speed = leaderSpeed * 0.95;
      if (state.contactCooldown === 0) {
        state.bump.mag = 0.7;
        state.bump.dir = 0;
        state.bump.t = 0;
        state.contactCooldown = CONTACT_COOLDOWN;
      }
    }
  }

  return outcome;
}