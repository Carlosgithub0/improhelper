import type { Chord } from '../../theory/chords';
import { intervalName, intervalPc } from '../../theory/intervals';
import { mod } from '../../theory/notes';
import { BASS_HI, BASS_LO } from '../bass';
import { bassPc, nearest, rootPc, voice } from '../harmony';
import type { BarContext, DrumSound, NoteEvent, Segment, StyleState } from '../types';

/**
 * Pattern-based grooves. Drum parts are written as step strings, one character per
 * sixteenth: X accent, x normal, o soft, g ghost, . rest. A pattern spans `cell` beats
 * and repeats across bars (a 2-bar cell alternates between bars).
 */
export type DrumLine = readonly [DrumSound, string | readonly string[]];

export type BassDegree = 'root' | 'fifth' | 'lowfifth' | 'octave' | 'third' | 'seventh' | 'next';

/** [beat within cell, degree, length in beats, velocity] */
export type BassHit = readonly [number, BassDegree, number, number];
/** [beat within cell, length in beats, velocity] */
export type CompHit = readonly [number, number, number];

export interface GrooveSpec {
  /** Pattern length in beats (quarter notes). */
  readonly cell: number;
  readonly drums: readonly DrumLine[];
  /** Replaces the drums in the last cell before a new section, sometimes. */
  readonly fill?: readonly DrumLine[];
  readonly bass: readonly BassHit[] | readonly (readonly BassHit[])[];
  readonly comp: readonly CompHit[] | readonly (readonly CompHit[])[];
  /** Delay of every second sixteenth, as a fraction of a sixteenth (samba lilt). */
  readonly lilt?: number;
}

const VEL: Record<string, number> = { X: 1, x: 0.75, o: 0.5, g: 0.25 };

const isVariants = <T>(v: readonly T[] | readonly (readonly T[])[]): v is readonly (readonly T[])[] =>
  Array.isArray(v[0]) && Array.isArray((v[0] as unknown[])[0]);

function chordAt(segments: readonly Segment[], t: number): Segment | undefined {
  return segments.find((s) => t >= s.start && t < s.start + s.beats);
}

const has = (c: Chord, n: string) => c.intervals.some((iv) => intervalName(iv) === n);

function degreePc(c: Chord, d: BassDegree): number {
  const r = rootPc(c);
  switch (d) {
    case 'root':
    case 'octave':
    case 'next':
      return bassPc(c);
    case 'fifth':
    case 'lowfifth':
      return mod(r + (has(c, 'b5') ? 6 : has(c, '#5') ? 8 : 7), 12);
    case 'third':
      return mod(r + (has(c, 'b3') ? 3 : has(c, '3') ? 4 : 5), 12);
    case 'seventh': {
      const sev = c.intervals.find((iv) => ['7', 'b7', 'bb7', '6'].includes(intervalName(iv)));
      return mod(r + (sev ? intervalPc(sev) : 10), 12);
    }
  }
}

export function grooveBar(ctx: BarContext, state: StyleState, spec: GrooveSpec): NoteEvent[] {
  const ev: NoteEvent[] = [];
  const beats = ctx.chart.time.beats;
  const { rng } = ctx;
  // Where this bar starts inside the (possibly multi-bar) cell.
  const phase = mod(ctx.barIndex * beats, spec.cell);
  const lilt = (step: number) => (step % 2 === 1 ? (spec.lilt ?? 0) * 0.25 : 0);
  const fill = ctx.isSectionEnd && spec.fill && rng() < 0.65 ? spec.fill : undefined;
  // A fill covers the end of the bar for as long as its longest pattern.
  const fillStart = fill ? beats - Math.max(...fill.map(([, p]) => (typeof p === 'string' ? p : p[0]!).length)) / 4 : beats;
  const replaced = new Set(fill?.map(([d]) => d));

  // Drums.
  for (const [drum, pat] of spec.drums) {
    const pattern = typeof pat === 'string' ? pat : pat[Math.floor(rng() * pat.length)]!;
    for (let b = 0; b < beats; b += 0.25) {
      if (b >= fillStart && replaced.has(drum)) continue;
      const step = Math.round(mod(phase + b, spec.cell) * 4);
      const v = VEL[pattern[step % pattern.length]!];
      if (v) ev.push({ part: 'drums', drum, at: b + lilt(step), dur: 0.25, vel: v * (0.92 + rng() * 0.08) });
    }
  }
  for (const [drum, pat] of fill ?? []) {
    const pattern = typeof pat === 'string' ? pat : pat[0]!;
    for (let i = 0; i < pattern.length; i++) {
      const v = VEL[pattern[i]!];
      const at = fillStart + i / 4;
      if (v && at < beats) ev.push({ part: 'drums', drum, at, dur: 0.25, vel: v });
    }
  }
  if (ctx.isFormStart && ctx.chorus > 0) ev.push({ part: 'drums', drum: 'crash', at: 0, dur: 2, vel: 0.5 });

  // Bass and comping: walk the cell positions that fall inside this bar.
  const bassHits = isVariants(spec.bass) ? spec.bass[Math.floor(rng() * spec.bass.length)]! : spec.bass;
  const compHits = isVariants(spec.comp) ? spec.comp[Math.floor(rng() * spec.comp.length)]! : spec.comp;
  const inBar = <T extends readonly [number, ...unknown[]]>(hits: readonly T[]) => {
    const out: [number, T][] = [];
    for (let c = -phase; c < beats; c += spec.cell) {
      for (const h of hits) {
        const at = c + h[0];
        if (at >= 0 && at < beats) out.push([at, h]);
      }
    }
    return out.sort((a, b) => a[0] - b[0]);
  };

  let ref = state.lastBass ?? 36;
  for (const [at, [, deg, len, vel]] of inBar(bassHits)) {
    const seg = chordAt(ctx.segments, at);
    let chord = seg?.chord.chord;
    if (deg === 'next') {
      const after = chordAt(ctx.segments, at + 0.5);
      chord = (after ? after.chord.chord : ctx.nextChord.chord) ?? chord;
    }
    if (!chord) continue;
    const pc = degreePc(chord, deg);
    let m: number;
    if (deg === 'octave') m = Math.min(nearest(pc, ref, BASS_LO + 3, BASS_LO + 14) + 12, BASS_HI);
    else if (deg === 'lowfifth') m = nearest(pc, ref - 5, BASS_LO, BASS_HI);
    else if (deg === 'root' || deg === 'next') m = nearest(pc, ref, BASS_LO + 3, BASS_LO + 16);
    else m = nearest(pc, ref + 4, BASS_LO, BASS_HI);
    if (deg === 'root' || deg === 'next') ref = m;
    const end = seg ? seg.start + seg.beats : beats;
    ev.push({ part: 'bass', midi: [m], at, dur: Math.min(len, Math.max(0.2, end - at + (deg === 'next' ? 1 : 0))), vel: vel * (0.9 + rng() * 0.1) });
  }
  state.lastBass = ref;

  for (const [at, [, len, vel]] of inBar(compHits)) {
    const seg = chordAt(ctx.segments, at);
    const chord = seg?.chord.chord;
    if (!chord) continue;
    const notes = voice(chord, state.lastVoicing);
    state.lastVoicing = notes;
    ev.push({ part: 'harmony', midi: notes, at, dur: Math.min(len, seg!.start + seg!.beats - at), vel: vel * (0.9 + rng() * 0.1) });
  }
  return ev;
}

/** Grooves are written for x/4 time; eighth-note meters use the generic odd-meter groove. */
export const fitsQuarterMeter = (ctx: BarContext): boolean => ctx.chart.time.unit === 4;
