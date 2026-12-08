import type { TuneObject } from 'abcjs';
import { nearest, voice } from '../engine/harmony';
import type { PreviewNote } from '../engine/player';
import { parseChord } from '../theory/chords';
import { mod, pitchClass, type Note } from '../theory/notes';
import { transposeChordSymbol } from '../theory/transpose';

/** Times are in whole notes, as abcjs counts them. */
export interface LickChord {
  readonly symbol: string;
  readonly start: number;
  readonly dur: number;
}

export interface LickTimeline {
  readonly chords: LickChord[];
  /** Length of each bar (whole notes), for checking the music adds up. */
  readonly bars: number[];
  readonly total: number;
  /** startChar of chord annotations that sit on a rest or the second half of a tie. */
  readonly misplaced: number[];
}

interface Elem {
  el_type: string;
  duration?: number;
  chord?: { name: string; position?: string }[];
  startChar: number;
  rest?: unknown;
  startTriplet?: number;
  endTriplet?: boolean;
  tripletMultiplier?: number;
}

/** abcjs prints accidentals in chord names as ♭/♯; the chord parser wants b/#. */
const plainSymbol = (s: string) => s.replace(/♭/g, 'b').replace(/♯/g, '#');

/** Walk the first voice: chord symbols with their timing, and each bar's length. */
export function lickTimeline(tune: TuneObject): LickTimeline {
  const melody = tune.setUpAudio({ chordsOff: true }).tracks[0] ?? [];
  const noteStarts = new Set(melody.flatMap((n) => (n.cmd === 'note' ? [n.startChar] : [])));
  const chords: { symbol: string; start: number }[] = [];
  const bars: number[] = [];
  const misplaced: number[] = [];
  let t = 0;
  let barStart = 0;
  let mult = 1;
  for (const line of tune.lines) {
    const elems = (line.staff?.[0]?.voices?.[0] ?? []) as unknown as Elem[];
    for (const el of elems) {
      if (el.el_type === 'bar') {
        if (t > barStart) bars.push(t - barStart);
        barStart = t;
      } else if (el.el_type === 'note') {
        if (el.startTriplet) mult = el.tripletMultiplier ?? 1;
        const sym = el.chord?.find((c) => !c.position || c.position === 'default');
        if (sym) {
          if (el.rest || !noteStarts.has(el.startChar)) misplaced.push(el.startChar);
          chords.push({ symbol: plainSymbol(sym.name), start: t });
        }
        t += (el.duration ?? 0) * mult;
        if (el.endTriplet) mult = 1;
      }
    }
  }
  if (t > barStart + 1e-6) bars.push(t - barStart);
  return {
    chords: chords.map((c, i) => ({ ...c, dur: (chords[i + 1]?.start ?? t) - c.start })),
    bars,
    total: t,
    misplaced,
  };
}

/** Swung eighths: the second eighth of each beat moves late (ratio of the beat). */
function swingWarp(ratio: number) {
  return (t: number) => {
    const q = 0.25;
    const base = Math.floor(t / q + 1e-9) * q;
    const f = (t - base) / q;
    return base + q * (f <= 0.5 ? (f / 0.5) * ratio : ratio + ((f - 0.5) / 0.5) * (1 - ratio));
  };
}

export interface LickPlayOptions {
  readonly semis: number;
  readonly bpm: number;
  readonly swing: boolean;
  readonly chords: boolean;
  /** Original key tonic, to transpose the chord symbols. */
  readonly from: Note;
  readonly to: Note;
}

/** The lick (and optionally its chords, voiced on piano with a bass note) as timed notes. */
export function lickNotes(tune: TuneObject, timeline: LickTimeline, o: LickPlayOptions): PreviewNote[] {
  const secPerWhole = (4 * 60) / o.bpm;
  const warp = o.swing ? swingWarp(0.62) : (t: number) => t;
  const out: PreviewNote[] = [];
  const melody = tune.setUpAudio({ chordsOff: true, midiTranspose: o.semis }).tracks[0] ?? [];
  for (const n of melody) {
    if (n.cmd !== 'note') continue;
    const s = warp(n.start);
    const e = warp(n.start + n.duration);
    out.push({ midi: n.pitch, t: s * secPerWhole, dur: Math.max(0.05, (e - s) * secPerWhole * 0.95), vel: (n.volume / 127) * 0.95, tag: n.startChar });
  }
  if (o.chords) {
    let prev: number[] | undefined;
    const barLen = tune.getBarLength() || 1;
    for (const c of timeline.chords) {
      const chord = parseChord(o.semis ? transposeChordSymbol(c.symbol, o.from, o.to) : c.symbol);
      // Around middle C, under the melody (an octave lower sounded muddy).
      const notes = voice(chord, prev, 55, 76);
      prev = notes;
      const bass = nearest(pitchClass(chord.bass ?? chord.root), 45, 38, 50);
      // Re-strike at each new bar while the chord lasts.
      for (let at = c.start; at < c.start + c.dur - 1e-6; at += barLen) {
        const dur = Math.min(barLen, c.start + c.dur - at) * secPerWhole;
        for (const m of notes) out.push({ midi: m, t: warp(at) * secPerWhole, dur, vel: 0.36, comp: true });
        out.push({ midi: mod(bass, 128), t: warp(at) * secPerWhole, dur, vel: 0.42, comp: true });
      }
    }
  }
  return out.sort((a, b) => a.t - b.t);
}
