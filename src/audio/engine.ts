/**
 * Procedural engine hum (spec §2.4, off by default). One sawtooth through
 * a lowpass whose cutoff and pitch track the car; created lazily on the
 * user's first enable (autoplay policy) and torn down on disable. Pure
 * frequency mapping lives in engineFrequency so it is unit-testable.
 */

/** Engine note from throttle-ish inputs: rpm fraction + speed fraction. */
export function engineFrequency(rpmNorm: number, speedNorm: number): number {
  const r = Math.min(1, Math.max(0, rpmNorm));
  const v = Math.min(1, Math.max(0, speedNorm));
  return 55 + r * 160 + v * 40;
}

export class EngineAudio {
  enabled = false;
  private ctx: AudioContext | null = null;
  private osc: OscillatorNode | null = null;
  private gain: GainNode | null = null;
  private filter: BiquadFilterNode | null = null;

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
      this.ctx = new Ctor();
      this.osc = this.ctx.createOscillator();
      this.osc.type = 'sawtooth';
      this.filter = this.ctx.createBiquadFilter();
      this.filter.type = 'lowpass';
      this.gain = this.ctx.createGain();
      this.gain.gain.value = 0;
      this.osc.connect(this.filter);
      this.filter.connect(this.gain);
      this.gain.connect(this.ctx.destination);
      this.osc.start();
      void this.ctx.resume();
    } else {
      this.osc?.stop();
      this.osc?.disconnect();
      this.filter?.disconnect();
      this.gain?.disconnect();
      void this.ctx?.close();
      this.osc = null;
      this.filter = null;
      this.gain = null;
      this.ctx = null;
    }
  }

  /** Track the car; `running` gates the gain so pause/photo go silent. */
  update(rpmNorm: number, speedNorm: number, running: boolean): void {
    if (!this.enabled || !this.ctx || !this.osc || !this.gain || !this.filter) return;
    const t = this.ctx.currentTime;
    this.osc.frequency.setTargetAtTime(engineFrequency(rpmNorm, speedNorm), t, 0.05);
    this.filter.frequency.setTargetAtTime(300 + rpmNorm * 900, t, 0.05);
    this.gain.gain.setTargetAtTime(running ? 0.035 + rpmNorm * 0.02 : 0, t, 0.08);
  }
}
