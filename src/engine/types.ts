import type { Bar, Chart, ChartChord } from '../content/chart';

export type Part = 'drums' | 'bass' | 'harmony';

export type DrumSound =
  | 'kick'
  | 'snare'
  | 'rim'
  | 'hatClosed'
  | 'hatOpen'
  | 'hatFoot'
  | 'ride'
  | 'crash'
  | 'bell'
  | 'clave'
  | 'shaker'
  | 'surdo'
  | 'surdoMute'
  | 'tamborim'
  | 'zabumba'
  | 'bacalhau'
  | 'triangle'
  | 'triangleMute';

/** One sound to play, positioned in beats (of the chart's time unit) from the start of the bar. */
export interface NoteEvent {
  readonly part: Part;
  readonly at: number;
  readonly dur: number;
  /** 0–1 */
  readonly vel: number;
  readonly midi?: readonly number[];
  readonly drum?: DrumSound;
}

export interface Segment {
  readonly chord: ChartChord;
  /** Beat within the bar where this chord starts. */
  readonly start: number;
  readonly beats: number;
}

export interface BarContext {
  readonly chart: Chart;
  readonly barIndex: number;
  readonly bar: Bar;
  readonly segments: readonly Segment[];
  /** First chord after this bar (wraps to the top of the form). */
  readonly nextChord: ChartChord;
  readonly isFormStart: boolean;
  readonly isFormEnd: boolean;
  /** The next bar starts a new section (or the form). */
  readonly isSectionEnd: boolean;
  readonly chorus: number;
  readonly tempo: number;
  readonly rng: () => number;
}

/** Carried from bar to bar so lines and voicings connect. */
export interface StyleState {
  lastBass?: number;
  lastVoicing?: readonly number[];
}

export type HarmonySound = 'piano' | 'rhodes' | 'nylon' | 'accordion';
export type BassSound = 'upright' | 'electric';

export interface Style {
  readonly id: string;
  readonly name: string;
  readonly sounds: { readonly harmony: HarmonySound; readonly bass: BassSound };
  bar(ctx: BarContext, state: StyleState): NoteEvent[];
}

/** Small deterministic PRNG (mulberry32), so generators are testable. */
export function seededRng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const pick = <T>(rng: () => number, xs: readonly T[]): T => xs[Math.floor(rng() * xs.length)]!;
