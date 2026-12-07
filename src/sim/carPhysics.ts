/**
 * Player-car arcade physics (v3 Phase 9). Pure and deterministic: the
 * renderer owns the state, the app owns the manual input, and this module
 * owns the rules.
 *
 * Two drive modes (decision 1 in PLAN_V3):
 *  - autopilot (default): eases toward cruise speed, steers to a lane that
 *    avoids slower traffic ahead, and counters curve centrifugal push with
 *    proportional control;
 *  - manual (arrows): throttle/brake/steer with speed-scaled steering and
 *    the same centrifugal push, clamped to the road edge.
 *
 * Lateral position is expressed in road-half-width fractions (-1..1).
 */

import { clamp } from '../math/interpolation';

export interface PlayerInput {
  throttle: boolean;
  brake: boolean;
  steer: -1 | 0 | 1;
}

export interface PlayerState {
  /** Current speed, world units per second. */
  speed: number;
  /** Lateral offset in road-half-width fractions. */
  lateral: number;
  /** Smoothed steering for sprite frame selection. */
  steerVisual: number;
  braking: boolean;
  /** Autopilot lane target. */
  targetLane: number;
  /** Autopilot lane-change cooldown. */
  laneCooldown: number;
  /** Bump impulse from contacts (renderer turns it into a sprite nudge). */
  bump: { mag: number; dir: -1 | 0 | 1; t: number };
  /** Seconds until a new contact may register. */
  contactCooldown: number;
}

export interface TrafficSample {
  /** Distance ahead of the camera, world units. */
  rel: number;
  lane: number;
  speed: number;
  /** Interpolated lateral offset (lane changes in flight). */
  laneOff: number;
}

export interface PlayerEnv {
  routeLength: number;
  laneOffsets: readonly number[];
  /** Curvature at a loop position. */
  curveAt: (pos: number) => number;
  /** Vehicles ahead, nearest first (any lane). */
  traffic: TrafficSample[];
  /** Autopilot cruise speed, world units per second. */
  cruise: number;
  manual: boolean;
  /** Race mode (arcade): overtakes commit harder and speed eases into
   *  tight curves (backlog #8). */
  race?: boolean;
}

export const PLAYER_Z = 1500; // chase distance in front of the camera
export const STEER_RATE = 0.9; // lateral units per second at full steer
export const CENTRIFUGAL_K = 2e-9; // lateral push per curve*speed^2
export const MANUAL_TOP_MULTIPLIER = 1.25;

export function createPlayerState(startLane: number): PlayerState {
  return {
    speed: 0,
    lateral: 0,
    steerVisual: 0,
    braking: false,
    targetLane: startLane,
    laneCooldown: 0,
    bump: { mag: 0, dir: 0, t: 99 },
    contactCooldown: 0,
  };
}

/** Curvature-aware lateral push (outward on bends). */
function centrifugal(curve: number, speed: number): number {
  return curve * speed * speed * CENTRIFUGAL_K;
}

export function updatePlayer(
  state: PlayerState,
  dt: number,
  input: PlayerInput,
  env: PlayerEnv,
): void {
  const { laneOffsets } = env;
  const speedRatio = clamp(state.speed / Math.max(1, env.cruise), 0, 1.4);

  // ---- speed -----------------------------------------------------------
  let braking = false;
  if (env.manual) {
    if (input.throttle) state.speed += 1800 * dt;
    else if (input.brake) {
      state.speed -= 3500 * dt;
      braking = true;
    } else state.speed -= 600 * dt;
    const top = env.cruise * MANUAL_TOP_MULTIPLIER;
    state.speed = clamp(state.speed, 0, top);
  } else {
    // Autopilot: only match a CLOSE leader's speed; at overtaking range we
    // want to change lanes, not crawl behind — matching speed at range would
    // make the blocked test (below) never fire.
    let target = env.cruise;
    // Speed selection per curve (backlog #8): ease off through tight bends
    // instead of riding centrifugal push at full cruise.
    const bend = Math.min(1, Math.abs(env.curveAt(0)) / 8);
    target *= 1 - 0.12 * bend;
    const lane = nearestLane(state.lateral, laneOffsets);
    for (const t of env.traffic) {
      if (t.lane !== lane) continue;
      if (t.rel < 2200) {
        target = Math.min(target, t.speed * 0.9);
        break;
      }
      break; // nearest same-lane vehicle: beyond close range, ignore for speed
    }
    state.speed += (target - state.speed) * Math.min(1, 1.5 * dt);
  }

  // ---- lateral ---------------------------------------------------------
  const curve = env.curveAt(0); // curvature under the player's nose (pos is
  // relative to the nose; the renderer anchors it at camZ + PLAYER_Z)
  const push = centrifugal(curve, state.speed) * dt;

  // Abort a lane change if the target lane became occupied mid-maneuver
  // (otherwise the autopilot ghosts through a car that moved into its path).
  if (!env.manual && Math.abs(laneOffsets[state.targetLane] - state.lateral) > 0.12) {
    const tgt = laneOffsets[state.targetLane];
    const blocked = env.traffic.some(
      (t) => t.rel < 9000 && t.rel > -5000 && Math.abs(t.laneOff - tgt) < 0.18,
    );
    if (blocked) state.targetLane = nearestLane(state.lateral, laneOffsets);
  }

  let steer: number;
  if (env.manual) {
    steer = input.steer;
  } else {
    // Autopilot: pick a lane that avoids slower traffic, then track it.
    state.laneCooldown = Math.max(0, state.laneCooldown - dt);
    const lane = nearestLane(state.lateral, laneOffsets);
    if (state.laneCooldown === 0) {
      let blocked = false;
      let leadSpeed = Infinity;
      for (const t of env.traffic) {
        if (t.lane !== lane || t.rel > 9000) continue;
        blocked = true;
        leadSpeed = t.speed;
        break;
      }
      // Blocked = a slower leader ahead relative to where we want to be.
      if (blocked && leadSpeed < env.cruise * 0.98) {
        const options: number[] = [];
        if (lane > 0) options.push(lane - 1);
        if (lane < laneOffsets.length - 1) options.push(lane + 1);
        // Race mode (backlog #8): commit to the overtake faster and pick
        // the lane with the MOST clear space ahead, not the first clear
        // one — overtakes should look deliberate, not timid.
        let best = -1;
        let bestScore = -Infinity;
        for (const cand of options) {
          let score = Infinity;
          let occupied = false;
          for (const t of env.traffic) {
            if (t.lane !== cand) continue;
            if (t.rel < 6000 && t.rel > -2000) occupied = true;
            if (t.rel > 0 && t.rel < score) score = t.rel;
          }
          if (occupied) continue;
          if (score > bestScore) {
            bestScore = score;
            best = cand;
          }
        }
        if (best >= 0) {
          state.targetLane = best;
          state.laneCooldown = env.race ? 1.2 : 2.5;
        }
      }
    }
    const targetLat = laneOffsets[state.targetLane];
    // Feed-forward: cancel this frame's centrifugal push so the car tracks
    // the lane centre instead of riding the edge on bends — the proportional
    // term alone settles at a curve-proportional bias (shoulder-riding).
    const hold =
      centrifugal(curve, state.speed) /
      (STEER_RATE * (0.3 + 0.7 * speedRatio));
    steer = clamp((targetLat - state.lateral) * 3 - hold, -1, 1);
  }

  state.lateral += steer * STEER_RATE * dt * (0.3 + 0.7 * speedRatio);
  state.lateral += push;
  state.lateral = clamp(state.lateral, -0.95, 0.95);

  // Smoothed steer for sprite frames.
  state.steerVisual += (steer - state.steerVisual) * Math.min(1, 8 * dt);
  state.braking = braking;

  // Bump impulse decay: a 0.35 s damped nudge, then silent.
  state.bump.t += dt;
  if (state.bump.t > 0.35) {
    state.bump.mag = 0;
    state.bump.t = 99;
  }
}

/** Nearest lane index for a lateral offset. */
export function nearestLane(lateral: number, laneOffsets: readonly number[]): number {
  let best = 0;
  let bestDist = Infinity;
  for (let i = 0; i < laneOffsets.length; i++) {
    const d = Math.abs(laneOffsets[i] - lateral);
    if (d < bestDist) {
      bestDist = d;
      best = i;
    }
  }
  return best;
}