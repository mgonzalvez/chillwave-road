import { describe, expect, it } from 'vitest';
import {
  NITRO_BURN_SECONDS,
  NITRO_MIN_CHARGE,
  NITRO_REFILL_SECONDS,
  createNitro,
  setNitroHeld,
  updateNitro,
} from '../src/sim/nitro';

const STEP = 1 / 120;

describe('nitro bottle', () => {
  it('starts full and inert', () => {
    const s = createNitro();
    expect(s.charge).toBe(1);
    expect(s.active).toBe(false);
    expect(updateNitro(s, STEP)).toBe(false);
  });

  it('hold fires the boost and drains the bottle', () => {
    const s = createNitro();
    setNitroHeld(s, true);
    expect(s.active).toBe(true);
    for (let i = 0; i < 60; i++) updateNitro(s, STEP); // 0.5 s
    expect(s.active).toBe(true);
    expect(s.charge).toBeCloseTo(1 - 0.5 / NITRO_BURN_SECONDS, 6);
  });

  it('release cuts the boost and refills', () => {
    const s = createNitro();
    setNitroHeld(s, true);
    for (let i = 0; i < 60; i++) updateNitro(s, STEP);
    const drained = s.charge;
    setNitroHeld(s, false);
    expect(s.active).toBe(false);
    for (let i = 0; i < 60; i++) updateNitro(s, STEP);
    expect(s.charge).toBeGreaterThan(drained);
    expect(s.charge).toBeCloseTo(drained + 0.5 / NITRO_REFILL_SECONDS, 6);
  });

  it('an empty bottle cuts out mid-boost', () => {
    const s = createNitro();
    s.charge = 0.2;
    setNitroHeld(s, true);
    expect(s.active).toBe(true);
    let steps = 0;
    while (s.active && steps < 1000) {
      updateNitro(s, STEP);
      steps++;
    }
    expect(s.charge).toBe(0);
    // Cut-out happened after ~0.2 bottles of burn, not before.
    expect(steps).toBeCloseTo(0.2 * NITRO_BURN_SECONDS * 120, -1);
    // Held on an empty bottle: no boost until the refill crosses the gate.
    expect(updateNitro(s, STEP)).toBe(false);
    for (let i = 0; i < NITRO_MIN_CHARGE * NITRO_REFILL_SECONDS * 120; i++) {
      updateNitro(s, STEP);
    }
    setNitroHeld(s, false);
    setNitroHeld(s, true); // re-press now that charge >= gate
    expect(s.active).toBe(true);
  });

  it('a nearly empty bottle refuses to fire', () => {
    const s = createNitro();
    s.charge = NITRO_MIN_CHARGE - 0.01;
    setNitroHeld(s, true);
    expect(s.active).toBe(false);
    expect(updateNitro(s, STEP)).toBe(false);
  });

  it('holding through empty does not auto-fire on refill', () => {
    const s = createNitro();
    s.charge = 0;
    setNitroHeld(s, true);
    for (let i = 0; i < 240; i++) updateNitro(s, STEP); // 2 s of held refill
    expect(s.active).toBe(false); // held edge already passed; no free re-fire
    expect(s.charge).toBeGreaterThan(0);
  });
});