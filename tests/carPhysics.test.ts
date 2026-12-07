import { describe, expect, it } from 'vitest';
import {
  createPlayerState,
  nearestLane,
  updatePlayer,
  type PlayerEnv,
  type PlayerInput,
  type PlayerState,
  type TrafficSample,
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

  it('holds the lane centre under constant hairpin curvature', () => {
    // Regression: without the centrifugal feed-forward the proportional
    // term settles at a curve-proportional bias (shoulder-riding on bends).
    const s = createPlayerState(2);
    s.lateral = LANE_OFFSETS[2]; // skip the initial lane-acquisition transient
    const env = baseEnv({ curveAt: () => 6 });
    let maxDev = 0;
    for (let t = 0; t < 20; t += DT) {
      updatePlayer(s, DT, NO_INPUT, env);
      maxDev = Math.max(maxDev, Math.abs(s.lateral - LANE_OFFSETS[2]));
      expect(Math.abs(s.lateral)).toBeLessThan(0.8);
    }
    expect(maxDev).toBeLessThan(0.06);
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
describe('race autopilot (backlog #8)', () => {
  const baseEnv = (over: Partial<PlayerEnv> = {}): PlayerEnv => ({
    routeLength: 153600,
    laneOffsets: LANE_OFFSETS,
    curveAt: () => 0,
    traffic: [],
    cruise: 5000,
    manual: false,
    race: true,
    ...over,
  });

  it('eases speed through tight curves', () => {
    const straight = createPlayerState(1);
    const bendy = createPlayerState(1);
    for (let i = 0; i < 600; i++) {
      updatePlayer(straight, 1 / 60, { throttle: false, brake: false, steer: 0 }, baseEnv());
      updatePlayer(bendy, 1 / 60, { throttle: false, brake: false, steer: 0 }, baseEnv({ curveAt: () => 8 }));
    }
    expect(straight.speed).toBeGreaterThan(bendy.speed);
  });

  it('picks the lane with the most clear space and commits faster', () => {
    const state = createPlayerState(2);
    state.lateral = LANE_OFFSETS[2];
    state.speed = 5000;
    const traffic: TrafficSample[] = [
      // Slow leader in our lane just ahead.
      { rel: 3000, lane: 2, speed: 2000, laneOff: LANE_OFFSETS[2] },
      // Lane 1 busy close ahead; lane 3 wide open.
      { rel: 1500, lane: 1, speed: 4000, laneOff: LANE_OFFSETS[1] },
    ];
    updatePlayer(state, 1 / 60, { throttle: false, brake: false, steer: 0 }, baseEnv({ traffic }));
    expect(state.targetLane).toBe(3);
    expect(state.laneCooldown).toBeLessThanOrEqual(1.2 + 1 / 60);
  });

  it('non-race mode keeps the timid cooldown', () => {
    const state = createPlayerState(2);
    state.lateral = LANE_OFFSETS[2];
    state.speed = 5000;
    const traffic: TrafficSample[] = [
      { rel: 3000, lane: 2, speed: 2000, laneOff: LANE_OFFSETS[2] },
      { rel: 1500, lane: 1, speed: 4000, laneOff: LANE_OFFSETS[1] },
      { rel: 9000, lane: 3, speed: 4000, laneOff: LANE_OFFSETS[3] },
    ];
    updatePlayer(state, 1 / 60, { throttle: false, brake: false, steer: 0 }, baseEnv({ traffic, race: false }));
    expect(state.targetLane).toBe(3);
    expect(state.laneCooldown).toBeCloseTo(2.5, 2);
  });
});
