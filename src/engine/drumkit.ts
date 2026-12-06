import type { DrumSound } from './types';

/** Ratios for a metallic, inharmonic cymbal tone (the classic six-square-wave recipe). */
const METAL = [1, 1.483, 1.932, 2.546, 2.63, 3.897];

/** A synthesized drum kit: no samples, so it works offline from the first launch. */
export class DrumKit {
  private readonly noise: AudioBuffer;

  constructor(
    private readonly ctx: AudioContext,
    private readonly out: AudioNode,
  ) {
    const len = Math.floor(ctx.sampleRate * 2);
    this.noise = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = this.noise.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
  }

  play(sound: DrumSound, t: number, vel: number): void {
    switch (sound) {
      case 'kick':
        return this.kick(t, vel);
      case 'snare':
        return this.snare(t, vel);
      case 'rim':
        return this.rim(t, vel);
      case 'hatClosed':
        return this.noiseHit(t, vel * 0.32, 0.05, 'highpass', 7500);
      case 'hatFoot':
        return this.noiseHit(t, vel * 0.25, 0.06, 'bandpass', 3800, 1.2);
      case 'hatOpen':
        return this.noiseHit(t, vel * 0.28, 0.35, 'highpass', 7000);
      case 'ride':
        return this.cymbal(t, vel, 430, 1.3, 0.09);
      case 'crash':
        this.noiseHit(t, vel * 0.3, 1.6, 'highpass', 4000);
        return this.cymbal(t, vel, 300, 1.6, 0.06);
    }
  }

  private env(t: number, peak: number, decay: number, attack = 0.002): GainNode {
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(Math.max(peak, 0.0002), t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
    g.connect(this.out);
    return g;
  }

  private noiseSource(t: number, dur: number): AudioBufferSourceNode {
    const src = this.ctx.createBufferSource();
    src.buffer = this.noise;
    src.start(t, Math.random() * 1.5);
    src.stop(t + dur + 0.05);
    return src;
  }

  private filter(type: BiquadFilterType, freq: number, q = 0.7): BiquadFilterNode {
    const f = this.ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    f.Q.value = q;
    return f;
  }

  private noiseHit(t: number, peak: number, decay: number, type: BiquadFilterType, freq: number, q = 0.7): void {
    const f = this.filter(type, freq, q);
    this.noiseSource(t, decay).connect(f).connect(this.env(t, peak, decay));
  }

  private kick(t: number, vel: number): void {
    const osc = this.ctx.createOscillator();
    osc.frequency.setValueAtTime(115, t);
    osc.frequency.exponentialRampToValueAtTime(45, t + 0.11);
    osc.connect(this.env(t, vel * 0.9, 0.38));
    osc.start(t);
    osc.stop(t + 0.45);
  }

  private snare(t: number, vel: number): void {
    this.noiseHit(t, vel * 0.55, 0.17, 'bandpass', 2200, 0.6);
    const osc = this.ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(200, t);
    osc.frequency.exponentialRampToValueAtTime(160, t + 0.08);
    osc.connect(this.env(t, vel * 0.35, 0.08));
    osc.start(t);
    osc.stop(t + 0.12);
  }

  private rim(t: number, vel: number): void {
    const osc = this.ctx.createOscillator();
    osc.type = 'square';
    osc.frequency.value = 1700;
    osc.connect(this.filter('bandpass', 1700, 6)).connect(this.env(t, vel * 0.7, 0.035));
    osc.start(t);
    osc.stop(t + 0.06);
    this.noiseHit(t, vel * 0.25, 0.02, 'highpass', 3000);
  }

  private cymbal(t: number, vel: number, base: number, decay: number, level: number): void {
    const hp = this.filter('highpass', 6000);
    const bp = this.filter('bandpass', 9500, 0.5);
    const g = this.env(t, vel * level, decay);
    hp.connect(bp).connect(g);
    for (const r of METAL) {
      const osc = this.ctx.createOscillator();
      osc.type = 'square';
      osc.frequency.value = base * r;
      osc.connect(hp);
      osc.start(t);
      osc.stop(t + decay + 0.05);
    }
    // Stick attack.
    this.noiseHit(t, vel * 0.1, 0.03, 'bandpass', 8000, 1);
  }
}
