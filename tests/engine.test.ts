import { afterEach, describe, expect, it } from 'vitest';
import {
  EngineAudio,
  engineFilterCutoff,
  engineFrequency,
  engineLevel,
} from '../src/audio/engine';

describe('engine mappings', () => {
  it('fundamental sits in the 42–146 Hz rumble register', () => {
    expect(engineFrequency(0, 0)).toBe(42);
    expect(engineFrequency(1, 1)).toBeCloseTo(146, 6);
    expect(engineFrequency(-5, -5)).toBe(42);
    expect(engineFrequency(9, 9)).toBeCloseTo(146, 6);
    let prev = -Infinity;
    for (let i = 0; i <= 10; i++) {
      const f = engineFrequency(i / 10, i / 10);
      expect(f).toBeGreaterThan(prev);
      prev = f;
    }
  });

  it('filter cutoff stays dark (160–580 Hz) and rises with load', () => {
    expect(engineFilterCutoff(0)).toBe(160);
    expect(engineFilterCutoff(1)).toBe(580);
    expect(engineFilterCutoff(-1)).toBe(160);
    expect(engineFilterCutoff(2)).toBe(580);
    let prev = -Infinity;
    for (let i = 0; i <= 10; i++) {
      const c = engineFilterCutoff(i / 10);
      expect(c).toBeGreaterThan(prev);
      prev = c;
    }
  });

  it('level is quiet and bounded (0.022–0.038)', () => {
    expect(engineLevel(0)).toBeCloseTo(0.022, 6);
    expect(engineLevel(1)).toBeCloseTo(0.038, 6);
    expect(engineLevel(-1)).toBeCloseTo(0.022, 6);
    expect(engineLevel(9)).toBeCloseTo(0.038, 6);
  });
});

/**
 * Stubbed WebAudio graph: counts node creation and start/stop so the
 * build-once / teardown-on-disable contract is testable headlessly.
 */
function makeStubContext() {
  const counts = { oscillators: 0, gains: 0, filters: 0 };
  const state = {
    started: 0,
    stopped: 0,
    closed: 0,
    lastParams: [] as { node: string; param: string; value: number }[],
  };
  const param = (node: string, name: string) => ({
    value: 0,
    setTargetAtTime(value: number) {
      state.lastParams.push({ node, param: name, value });
    },
  });
  const Ctx = class {
    destination = {};
    currentTime = 0;
    createOscillator() {
      counts.oscillators++;
      return {
        type: 'sine',
        frequency: param('osc', 'frequency'),
        detune: { value: 0 },
        connect: () => {},
        disconnect: () => {},
        start: () => state.started++,
        stop: () => state.stopped++,
      };
    }
    createGain() {
      counts.gains++;
      return { gain: param('gain', 'gain'), connect: () => {}, disconnect: () => {} };
    }
    createBiquadFilter() {
      counts.filters++;
      return { type: '', frequency: param('filter', 'frequency'), connect: () => {}, disconnect: () => {} };
    }
    resume() {}
    close() {
      state.closed++;
    }
  };
  return { Ctor: Ctx as unknown as typeof AudioContext, counts, state };
}

describe('EngineAudio graph lifecycle', () => {
  const audio = new EngineAudio();
  afterEach(() => {
    audio.setEnabled(false);
    delete (globalThis as { window?: unknown }).window;
  });

  it('builds the sub/detune/LFO graph once on enable', () => {
    const { Ctor, counts, state } = makeStubContext();
    (globalThis as { window?: unknown }).window = { AudioContext: Ctor };
    audio.setEnabled(true);
    // 3 oscillators (main saw, square sub, detuned saw) + 26 Hz LFO,
    // 4 gains (sub, chorus, envelope, LFO depth), 1 lowpass.
    expect(counts).toEqual({ oscillators: 4, gains: 4, filters: 1 });
    expect(state.started).toBe(4);
    // Re-enabling is a no-op: the graph is built once per enable.
    audio.setEnabled(true);
    expect(counts).toEqual({ oscillators: 4, gains: 4, filters: 1 });
    expect(state.started).toBe(4);
  });

  it('tears every node down on disable', () => {
    const { Ctor, state } = makeStubContext();
    (globalThis as { window?: unknown }).window = { AudioContext: Ctor };
    audio.setEnabled(true);
    audio.setEnabled(false);
    expect(state.stopped).toBe(4); // every oscillator stopped
    expect(state.closed).toBe(1); // context closed
    // Re-enable builds a fresh graph (counts are per-context here).
    audio.setEnabled(true);
    expect(state.started).toBe(8);
    audio.setEnabled(false);
    expect(state.closed).toBe(2);
  });

  it('update drives sub at half frequency and scales the lope depth', () => {
    const { Ctor, state } = makeStubContext();
    (globalThis as { window?: unknown }).window = { AudioContext: Ctor };
    audio.setEnabled(true);
    audio.update(0.5, 0.5, true);
    const f = engineFrequency(0.5, 0.5);
    const oscFreqs = state.lastParams.filter((p) => p.node === 'osc' && p.param === 'frequency');
    // main + detuned saw at f, sub at f/2
    expect(oscFreqs.filter((p) => p.value === f).length).toBe(2);
    expect(oscFreqs.filter((p) => p.value === f / 2).length).toBe(1);
    // Envelope at the mapped level; lope depth a quarter of it.
    const gainSets = state.lastParams.filter((p) => p.node === 'gain' && p.param === 'gain');
    expect(gainSets[0].value).toBeCloseTo(engineLevel(0.5), 6);
    expect(gainSets[1].value).toBeCloseTo(0.25 * engineLevel(0.5), 6);
    // Gate closed: envelope and depth go to zero.
    audio.update(0.5, 0.5, false);
    const last = state.lastParams.slice(-2);
    expect(last[0].value).toBe(0);
    expect(last[1].value).toBe(0);
  });
});