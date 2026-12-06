import { describe, expect, it } from 'vitest';
import { createStepper, MAX_SUBSTEPS } from '../src/sim/timestep';

describe('fixed-timestep stepper', () => {
  it('advances the same total steps per second at any frame rate', () => {
    for (const fps of [30, 60, 120, 144]) {
      const stepper = createStepper();
      let steps = 0;
      const frames = fps;
      for (let i = 0; i < frames; i++) steps += stepper.advance(1 / fps);
      // ±1: float carry over exactly 1.0 s of frames (144 fps lands on
      // 119 + carry); the RATE is what matters.
      expect(Math.abs(steps - 120), `${fps} fps`).toBeLessThanOrEqual(1);
    }
  });

  it('caps substeps after a stall and keeps running', () => {
    const stepper = createStepper();
    expect(stepper.advance(10)).toBe(MAX_SUBSTEPS); // spiral guard
    expect(stepper.advance(1 / 60)).toBe(2); // sim resumes normally
  });

  it('never returns negative or fractional steps', () => {
    const stepper = createStepper();
    for (const dt of [0, -1, 0.0001, 0.05, 0.249]) {
      const n = stepper.advance(dt);
      expect(n).toBeGreaterThanOrEqual(0);
      expect(Number.isInteger(n)).toBe(true);
    }
  });

  it('reset clears the carry', () => {
    const stepper = createStepper();
    stepper.advance(1 / 240); // half a step: carry stored
    stepper.reset();
    expect(stepper.advance(1 / 240)).toBe(0); // carry gone: still under one step
    expect(stepper.advance(1 / 240)).toBe(1); // now crosses
  });
});
