import type { Bar, Chart, ChartChord } from '../content/chart';
import type { Chord } from '../theory/chords';
import { suggestScales } from '../theory/chordScale';
import { intervalName, intervalPc } from '../theory/intervals';
import type { Key } from '../theory/keys';
import { mod, pitchClass } from '../theory/notes';
import { getScale, scalePcs, type Scale } from '../theory/scales';
import type { BarContext, Segment } from './types';

export function segmentsOf(bar: Bar): Segment[] {
  let start = 0;
  return bar.chords.map((chord) => {
    const s = { chord, start, beats: chord.beats };
    start += chord.beats;
    return s;
  });
}

/** Build the context for one bar of a chart. */
export function barContext(chart: Chart, barIndex: number, chorus: number, tempo: number, rng: () => number): BarContext {
  const bar = chart.bars[barIndex]!;
  const nextIndex = (barIndex + 1) % chart.bars.length;
  const nextBar = chart.bars[nextIndex]!;
  return {
    chart,
    barIndex,
    bar,
    segments: segmentsOf(bar),
    nextChord: nextBar.chords[0]!,
    isFormStart: barIndex === 0,
    isFormEnd: nextIndex === 0,
    isSectionEnd: nextIndex === 0 || nextBar.section !== undefined,
    chorus,
    tempo,
    rng,
  };
}

const scaleCache = new Map<string, Scale>();

/** The scale the player is shown for a chart chord: the chart's override or the top suggestion. */
export function scaleFor(cc: ChartChord, key: Key): Scale | null {
  if (!cc.chord) return null;
  if (cc.scale) return getScale(cc.scale);
  const k = `${cc.symbol}|${pitchClass(key.tonic)}${key.mode}`;
  let s = scaleCache.get(k);
  if (!s) {
    s = suggestScales(cc.chord, { key })[0]!.scale;
    scaleCache.set(k, s);
  }
  return s;
}

export const rootPc = (c: Chord): number => pitchClass(c.root);
export const bassPc = (c: Chord): number => pitchClass(c.bass ?? c.root);

/** The MIDI note of pitch class `pc` nearest to `ref`, kept inside [lo, hi]. */
export function nearest(pc: number, ref: number, lo: number, hi: number): number {
  let best = -1;
  for (let m = lo; m <= hi; m++) {
    if (mod(m, 12) !== mod(pc, 12)) continue;
    if (best < 0 || Math.abs(m - ref) < Math.abs(best - ref)) best = m;
  }
  return best;
}

export function scaleMidiPcs(chord: Chord, scale: Scale | null): Set<number> {
  return scale ? scalePcs(rootPc(chord), scale) : new Set(chord.intervals.map((iv) => mod(rootPc(chord) + intervalPc(iv), 12)));
}

const has = (c: Chord, n: string) => c.intervals.some((iv) => intervalName(iv) === n);
const semisOf = (c: Chord, n: string) => intervalPc(c.intervals.find((iv) => intervalName(iv) === n)!);

/**
 * Pitch classes (relative to the root) for a 3–4 note comping voicing:
 * guide tones first, then the chord's own tensions, then idiomatic defaults.
 */
export function voicingIntervals(c: Chord): number[] {
  const out: number[] = [];
  const add = (s: number) => {
    const v = mod(s, 12);
    if (!out.includes(v)) out.push(v);
  };
  const third = ['3', 'b3', '4', '2'].find((n) => has(c, n));
  const seventh = ['7', 'b7', 'bb7', '6'].find((n) => has(c, n));

  if (c.kind === 'power') return [0, 7];
  if (c.kind === 'diminished' && seventh === 'bb7') return [0, 3, 6, 9];

  if (third) add(semisOf(c, third));
  if (seventh) add(semisOf(c, seventh));
  // Tensions and altered fifths written in the symbol.
  for (const iv of c.intervals) if (iv.num >= 9 || /^[b#]5$/.test(intervalName(iv))) add(intervalPc(iv));

  if (!seventh) {
    // Triads, add9, sus triads: keep root and fifth so the sound stays plain.
    add(0);
    if (has(c, '5')) add(7);
    return out.slice(0, 4);
  }
  const defaults: Record<string, number[]> = {
    major: [2, 7],
    minor: [2, 7],
    'minor-major': [2, 7],
    dominant: [2, 9],
    sus: [2, 7],
    'half-diminished': [5, 6],
    diminished: [0],
    augmented: [0],
  };
  const fill = [...(defaults[c.kind] ?? []), 7, 0];
  for (const d of fill) {
    if (out.length >= 4) break;
    // Don't add a natural 9/13/5 next to an altered one.
    if (d === 2 && (has(c, 'b9') || has(c, '#9'))) continue;
    if (d === 9 && (has(c, 'b13') || has(c, '#5'))) continue;
    if (d === 7 && (has(c, 'b5') || has(c, '#5') || has(c, 'b13'))) continue;
    add(d);
  }
  return out.slice(0, 4);
}

/**
 * Place the voicing in the middle register, choosing the inversion that moves least
 * from the previous voicing.
 */
export function voice(c: Chord, prev?: readonly number[], lo = 50, hi = 79): number[] {
  const rel = voicingIntervals(c);
  const root = rootPc(c);
  const pcs = rel.map((r) => mod(root + r, 12));
  const center = prev && prev.length ? prev.reduce((a, b) => a + b, 0) / prev.length : 62;
  let best: number[] = [];
  let bestScore = Infinity;
  for (let rot = 0; rot < pcs.length; rot++) {
    const order = [...pcs.slice(rot), ...pcs.slice(0, rot)];
    for (let base = lo; base < lo + 12; base++) {
      if (mod(base, 12) !== order[0]) continue;
      const notes = [base];
      for (const pc of order.slice(1)) {
        let m = notes.at(-1)! + 1;
        while (mod(m, 12) !== pc) m++;
        notes.push(m);
      }
      if (notes.at(-1)! > hi) continue;
      const mean = notes.reduce((a, b) => a + b, 0) / notes.length;
      let score = Math.abs(mean - center);
      if (prev && prev.length === notes.length) score = notes.reduce((s, n, i) => s + Math.abs(n - prev[i]!), 0) / notes.length;
      // Gentle pull towards the middle so voicings don't drift to the edges.
      score += 0.15 * Math.abs(mean - 64);
      if (score < bestScore) {
        bestScore = score;
        best = notes;
      }
    }
  }
  return best;
}
