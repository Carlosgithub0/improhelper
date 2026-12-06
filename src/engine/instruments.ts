import { CacheStorage, Smolken, Soundfont } from 'smplr';
import type { BassSound, HarmonySound } from './types';

export type SoundKind = HarmonySound | BassSound;

export interface Voice {
  readonly kind: SoundKind;
  readonly sampled: boolean;
  play(midi: number, t: number, dur: number, vel: number): void;
  stop(): void;
}

const LOAD_TIMEOUT_MS = 30_000;

/** Samples are cached in the browser after the first download, so later launches work offline. */
let storage: ReturnType<typeof CacheStorage> | undefined;

function createSampled(ctx: AudioContext, kind: SoundKind, destination: AudioNode) {
  storage ??= CacheStorage('improhelper-samples');
  const common = { destination, storage };
  switch (kind) {
    case 'piano':
      return Soundfont(ctx, { ...common, kit: 'MusyngKite', instrument: 'acoustic_grand_piano' });
    case 'rhodes':
      return Soundfont(ctx, { ...common, kit: 'MusyngKite', instrument: 'electric_piano_1' });
    case 'nylon':
      return Soundfont(ctx, { ...common, kit: 'MusyngKite', instrument: 'acoustic_guitar_nylon' });
    case 'accordion':
      return Soundfont(ctx, { ...common, kit: 'MusyngKite', instrument: 'accordion' });
    case 'upright':
      return Smolken(ctx, { ...common, instrument: 'Pizzicato' });
    case 'electric':
      return Soundfont(ctx, { ...common, kit: 'MusyngKite', instrument: 'electric_bass_finger' });
  }
}

/** Load a sampled instrument; fall back to a simple synth if it can't be fetched. */
export async function loadVoice(ctx: AudioContext, kind: SoundKind, destination: AudioNode): Promise<Voice> {
  try {
    const inst = createSampled(ctx, kind, destination);
    await Promise.race([
      inst.load,
      new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), LOAD_TIMEOUT_MS)),
    ]);
    return {
      kind,
      sampled: true,
      play: (midi, t, dur, vel) => {
        inst.start({ note: midi, time: t, duration: dur, velocity: Math.round(Math.min(1, vel) * 127) });
      },
      stop: () => inst.stop(),
    };
  } catch (e) {
    console.warn(`Samples for ${kind} unavailable, using synth`, e);
    return synthVoice(ctx, kind, destination);
  }
}

/** Basic subtractive synth voices, used offline before samples are cached. */
export function synthVoice(ctx: AudioContext, kind: SoundKind, destination: AudioNode): Voice {
  const active = new Set<OscillatorNode>();
  const isBass = kind === 'upright' || kind === 'electric';
  return {
    kind,
    sampled: false,
    play(midi, t, dur, vel) {
      const freq = 440 * 2 ** ((midi - 69) / 12);
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(isBass ? 1200 : 3000, t);
      lp.frequency.exponentialRampToValueAtTime(isBass ? 400 : 900, t + Math.max(0.2, dur));
      const g = ctx.createGain();
      const peak = vel * (isBass ? 0.5 : 0.12);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(peak, t + 0.006);
      g.gain.exponentialRampToValueAtTime(peak * 0.35, t + Math.min(dur, 0.6) + 0.01);
      g.gain.setTargetAtTime(0.0001, t + dur, 0.06);
      lp.connect(g).connect(destination);
      const types: OscillatorType[] = isBass ? ['sine', 'triangle'] : ['triangle', 'sine'];
      types.forEach((type, i) => {
        const o = ctx.createOscillator();
        o.type = type;
        o.frequency.value = freq * (i === 1 && !isBass ? 2 : 1);
        o.detune.value = i ? 4 : -4;
        o.connect(lp);
        o.start(t);
        o.stop(t + dur + 0.4);
        active.add(o);
        o.onended = () => active.delete(o);
      });
    },
    stop() {
      for (const o of active) {
        try {
          o.stop();
        } catch {
          /* already stopped */
        }
      }
      active.clear();
    },
  };
}
