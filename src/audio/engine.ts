/**
 * Procedural engine rumble (spec §2.4, off by default). Sound-design pass
 * (Phase 13.2): the first attempt was one bright saw through a mostly-open
 * filter — a mosquito. This is a low, dark rumble instead:
 *
 *   saw (fundamental 42–146 Hz) ─┐
 *   square sub at half frequency ─┼─→ lowpass 160–580 Hz → envelope → out
 *   detuned saw (chorus) ────────┘
 *   26 Hz LFO → gain-param depth (~25%): idle lope
 *
 * Created lazily on the user's first enable (autoplay policy) and fully
 * torn down on disable. The mappings stay pure (engineFrequency,
 * engineFilterCutoff, engineLevel) so they are unit-testable without a
 * stubbed WebAudio graph.
 */

const clamp01 = (x: number): number => Math.min(1, Math.max(0, x));

/**
 * Engine note from throttle-ish inputs: rpm fraction + speed fraction.
 * Register 42–146 Hz: low enough to read as an engine, high enough to
 * climb audibly under acceleration.
 */
export function engineFrequency(rpmNorm: number, speedNorm: number): number {
  const r = clamp01(rpmNorm);
  const v = clamp01(speedNorm);
  return 42 + r * 78 + v * 26;
}

/** Lowpass cutoff 160–580 Hz: dark body, opens a little under load. */
export function engineFilterCutoff(rpmNorm: number): number {
  return 160 + clamp01(rpmNorm) * 420;
}

/** Master level 0.022–0.038: presence without fatigue. */
export function engineLevel(rpmNorm: number): number {
  return 0.022 + clamp01(rpmNorm) * 0.016;
}

/** Sub-oscillator gain relative to the fundamental. */
const SUB_GAIN = 0.6;
/** Detuned-saw gain (chorus/roughness, kept under the fundamental). */
const DETUNE_GAIN = 0.45;
/** Detune of the chorus saw, cents. */
const DETUNE_CENTS = 8;
/** Idle-lope LFO frequency and depth fraction. */
const LFO_HZ = 26;
const LFO_DEPTH = 0.25;
/** Slow attack / faster release time constants (no clicks on gate). */
const ATTACK_TC = 0.25;
const RELEASE_TC = 0.12;

export class EngineAudio {
  enabled = false;
  private ctx: AudioContext | null = null;
  private oscMain: OscillatorNode | null = null;
  private oscSub: OscillatorNode | null = null;
  private oscDetune: OscillatorNode | null = null;
  private subGain: GainNode | null = null;
  private detuneGain: GainNode | null = null;
  private filter: BiquadFilterNode | null = null;
  private gain: GainNode | null = null;
  private lfo: OscillatorNode | null = null;
  private lfoDepth: GainNode | null = null;

  /** Toggle from a user gesture (panel checkbox). */
  setEnabled(on: boolean): void {
    if (on === this.enabled) return;
    this.enabled = on;
    if (on) {
      const Ctor =
        typeof window !== 'undefined'
          ? window.AudioContext ??
            (window as unknown as { webkitAudioContext?: typeof AudioContext })
              .webkitAudioContext
          : undefined;
      if (!Ctor) return;
      const ctx = new Ctor();
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      const gain = ctx.createGain();
      gain.gain.value = 0;

      const oscMain = ctx.createOscillator();
      oscMain.type = 'sawtooth';
      oscMain.connect(filter);

      // Body: square sub an octave down…
      const oscSub = ctx.createOscillator();
      oscSub.type = 'square';
      const subGain = ctx.createGain();
      subGain.gain.value = SUB_GAIN;
      oscSub.connect(subGain);
      subGain.connect(filter);

      // …and roughness: a barely-detuned saw chorus.
      const oscDetune = ctx.createOscillator();
      oscDetune.type = 'sawtooth';
      oscDetune.detune.value = DETUNE_CENTS;
      const detuneGain = ctx.createGain();
      detuneGain.gain.value = DETUNE_GAIN;
      oscDetune.connect(detuneGain);
      detuneGain.connect(filter);

      filter.connect(gain);
      gain.connect(ctx.destination);

      // Idle lope: a 26 Hz LFO modulating the envelope gain param.
      const lfo = ctx.createOscillator();
      lfo.type = 'sine';
      lfo.frequency.value = LFO_HZ;
      const lfoDepth = ctx.createGain();
      lfoDepth.gain.value = 0;
      lfo.connect(lfoDepth);
      lfoDepth.connect(gain.gain);

      for (const o of [oscMain, oscSub, oscDetune, lfo]) o.start();
      void ctx.resume();

      this.ctx = ctx;
      this.oscMain = oscMain;
      this.oscSub = oscSub;
      this.oscDetune = oscDetune;
      this.subGain = subGain;
      this.detuneGain = detuneGain;
      this.filter = filter;
      this.gain = gain;
      this.lfo = lfo;
      this.lfoDepth = lfoDepth;
    } else {
      for (const o of [this.oscMain, this.oscSub, this.oscDetune, this.lfo]) {
        o?.stop();
        o?.disconnect();
      }
      this.subGain?.disconnect();
      this.detuneGain?.disconnect();
      this.lfoDepth?.disconnect();
      this.filter?.disconnect();
      this.gain?.disconnect();
      void this.ctx?.close();
      this.ctx = null;
      this.oscMain = null;
      this.oscSub = null;
      this.oscDetune = null;
      this.subGain = null;
      this.detuneGain = null;
      this.filter = null;
      this.gain = null;
      this.lfo = null;
      this.lfoDepth = null;
    }
  }

  /** Track the car; `running` gates the envelope so pause/photo go silent. */
  update(rpmNorm: number, speedNorm: number, running: boolean): void {
    const { ctx, oscMain, oscSub, oscDetune, filter, gain, lfoDepth } = this;
    if (!this.enabled || !ctx || !oscMain || !oscSub || !oscDetune || !filter || !gain || !lfoDepth) {
      return;
    }
    const t = ctx.currentTime;
    const f = engineFrequency(rpmNorm, speedNorm);
    oscMain.frequency.setTargetAtTime(f, t, 0.06);
    oscSub.frequency.setTargetAtTime(f / 2, t, 0.06);
    oscDetune.frequency.setTargetAtTime(f, t, 0.06);
    filter.frequency.setTargetAtTime(engineFilterCutoff(rpmNorm), t, 0.08);
    const level = running ? engineLevel(rpmNorm) : 0;
    gain.gain.setTargetAtTime(level, t, running ? ATTACK_TC : RELEASE_TC);
    // Depth follows the envelope so the lope scales with volume and fades
    // out completely when the gate closes.
    lfoDepth.gain.setTargetAtTime(LFO_DEPTH * level, t, RELEASE_TC);
  }
}