/**
 * Nitro boost (arcade only). Pure and deterministic: the renderer owns the
 * state, the app owns the input (hold N / Shift or the on-screen bottle),
 * this module owns the rules.
 *
 * Bottle semantics: hold to boost; the bottle drains while boosting and
 * refills when released. An empty bottle cuts out mid-boost; a nearly empty
 * one refuses to fire (NITRO_MIN_CHARGE) so mashing never gives a free poke.
 */

export interface NitroState {
  /** 0..1 bottle charge. */
  charge: number;
  /** Boosting right now (held AND charge > 0). */
  active: boolean;
  /** True while the input is held (may exceed the empty bottle). */
  held: boolean;
  /** Flicker phase for the flame renderer (seconds, monotonic). */
  t: number;
  /** Flame intensity 0..1, ramps in/out (renderer eases this). */
  flame: number;
}

/** Seconds of boost a full bottle provides. */
export const NITRO_BURN_SECONDS = 2.6;
/** Seconds to refill an empty bottle. */
export const NITRO_REFILL_SECONDS = 8;
/** Cruise/top-speed multiplier while boosting. */
export const NITRO_MULT = 1.3;
/** Minimum charge required to fire. */
export const NITRO_MIN_CHARGE = 0.12;

export function createNitro(): NitroState {
  return { charge: 1, active: false, held: false, t: 0, flame: 0 };
}

/** Input edge: hold/release the bottle (button or key). Release cuts the
 *  boost on the same frame — no one-frame tail. */
export function setNitroHeld(s: NitroState, held: boolean): void {
  s.held = held;
  if (held) {
    if (!s.active && s.charge >= NITRO_MIN_CHARGE) s.active = true;
  } else {
    s.active = false;
  }
}

/**
 * Advance the bottle. Returns whether the boost is live this step.
 * `dt` is the fixed sim step, so drain/refill rates are frame-rate proof.
 */
export function updateNitro(s: NitroState, dt: number): boolean {
  s.t += Math.max(0, dt);
  let cutOut = false;
  if (s.active) {
    if (!s.held) {
      s.active = false;
    } else {
      s.charge = Math.max(0, s.charge - dt / NITRO_BURN_SECONDS);
      if (s.charge <= 0) {
        s.active = false;
        cutOut = true; // the empty step must not also refill
      }
    }
  }
  if (!s.active && !cutOut) {
    s.charge = Math.min(1, s.charge + dt / NITRO_REFILL_SECONDS);
  }
  return s.active;
}