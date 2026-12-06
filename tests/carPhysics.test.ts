import { describe, expect, it } from 'vitest';
import {
  createPlayerState,
  nearestLane,
  updatePlayer,
  type PlayerEnv,
  type PlayerInput,
  type PlayerState,
} from '../src/sim/carPhysics';
import { LANE_OFFSETS } from '../src/world/traffic';

const DT = 0.05;

function baseEnv(over: Partial<PlayerEnv> = {}): PlayerEnv {
  return {
    routeLength: 153600,
    laneOffsets: LANE_OFFSETS,
    curveAt: () => 0,
    traffic: [],
    cruise: 5000,
    manual: false,
    ...over,
  };
}

const NO_INPUT: PlayerInput = { throttle: false, brake: false, steer: 0 };

function sim(
  state: PlayerState,
  env: PlayerEnv,
  seconds: number,
  input: PlayerInput = NO_INPUT,
): void {
  for (let t = 0; t < seconds; t += DT) updatePlayer(state, DT, input, env);
}

describe('nearestLane', () => {
  it('maps lateral offsets to lanes', () => {
    expect(nearestLane(-0.7, LANE_OFFSETS)).toBe(0);
    expect(nearestLane(-0.25, LANE_OFFSETS)).toBe(1);
    expect(nearestLane(0.25, LANE_OFFSETS)).toBe(2);
    expect(nearestLane(0.7, LANE_OFFSETS)).toBe(3);
    expect(nearestLane(0.0, LANE_OFFSETS)).toBeLessThanOrEqual(1);
  });
});

describe('autopilot', () => {
  it('converges to cruise speed on an empty road', () => {
    const s = createPlayerState(2);
    sim(s, baseEnv(), 30);
    expect(s.speed).toBeCloseTo(5000, -1);
  });

  it('changes lane when blocked behind a slow leader', () => {
    const s = createPlayerState(2);
    s.lateral = LANE_OFFSETS[2];
    sim(
      s,
      baseEnv({ traffic: [{ rel: 5000, lane: 2, speed: 2000, laneOff: LANE_OFFSETS[2] }] }),
      20,
    );
    expect(s.targetLane).not.toBe(2);
  });

  it('matches a close leader speed instead of rear-ending it', () => {
    const s = createPlayerState(2);
    s.lateral = LANE_OFFSETS[2];
    sim(
      s,
      baseEnv({ traffic: [{ rel: 1800, lane: 2, speed: 2500, laneOff: LANE_OFFSETS[2] }] }),
      15,
    );
    expect(s.speed).toBeLessThan(5000);
    expect(s.speed).toBeGreaterThan(1500);
  });

  it('is deterministic', () => {
    const env = baseEnv({ traffic: [{ rel: 6000, lane: 1, speed: 3000, laneOff: LANE_OFFSETS[1] }] });
    const a = createPlayerState(1);
    const b = createPlayerState(1);
    sim(a, env, 40);
    sim(b, env, 40);
    expect(a).toEqual(b);
  });
});

describe('manual drive', () => {
  it('steers and clamps at the road edge', () => {
    const s = createPlayerState(1);
    sim(s, baseEnv({ manual: true }), 10, { throttle: true, brake: false, steer: 1 });
    expect(s.lateral).toBeCloseTo(0.95, 6);
  });

  it('brakes and accelerates', () => {
    const s = createPlayerState(1);
    s.speed = 5000;
    sim(s, baseEnv({ manual: true }), 2, { throttle: false, brake: true, steer: 0 });
    expect(s.speed).toBeLessThan(5000);
    expect(s.braking).toBe(true);
    sim(s, baseEnv({ manual: true }), 3, { throttle: true, brake: false, steer: 0 });
    expect(s.speed).toBeGreaterThan(4000);
  });

  it('feels centrifugal push on bends but stays clamped', () => {
    const s = createPlayerState(1);
    const env = baseEnv({ manual: true, curveAt: () => 10 });
    for (let t = 0; t < 8; t += DT) {
      updatePlayer(s, DT, { throttle: true, brake: false, steer: 0 }, env);
    }
    expect(s.lateral).toBeGreaterThan(0.3);
    expect(s.lateral).toBeLessThanOrEqual(0.95);
  });

  it('steer frames smooth toward the input', () => {
    const s = createPlayerState(1);
    sim(s, baseEnv({ manual: true }), 1, { throttle: false, brake: false, steer: 1 });
    expect(s.steerVisual).toBeGreaterThan(0.5);
  });
});