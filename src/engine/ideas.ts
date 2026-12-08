import type { Chart, ChartChord } from '../content/chart';
import type { Chord } from '../theory/chords';
import { chordNotes } from '../theory/chords';
import { suggestScales } from '../theory/chordScale';
import { keyName, keyOnPc, type Key } from '../theory/keys';
import { mod, noteName, pitchClass, type Note } from '../theory/notes';
import { getScale, scalePcs, type Scale } from '../theory/scales';
import { localKey, scaleIn } from './keyAnalysis';

/**
 * Improvisation "ideas" at three zoom levels:
 * - chord: scales for the chord being played,
 * - section: one scale over a local cadence (a ii–V–I inside a longer form),
 * - form: scales that cover the whole progression.
 */

export interface ScaleIdea {
  readonly root: Note;
  readonly scale: Scale;
  /** Share of the passage's chord tones (weighted by length) the scale contains, 0–1. */
  readonly coverage?: number;
}

/** A chord run in the form: consecutive bars of the same chord are merged. */
export interface Run {
  readonly cc: ChartChord;
  readonly chord: Chord;
  /** First and last bar (inclusive) the run covers. */
  readonly fromBar: number;
  readonly toBar: number;
  readonly beats: number;
}

export interface Area {
  /** Indexes into the runs list (inclusive; may wrap past the end of the form). */
  readonly from: number;
  readonly to: number;
  readonly key: Key;
  /** e.g. "ii–V–I in D minor" */
  readonly label: string;
  /** Bars covered, in play order (wraps for turnarounds). */
  readonly bars: readonly number[];
}

export function runsOf(chart: Chart): Run[] {
  const runs: Run[] = [];
  chart.bars.forEach((bar, b) => {
    for (const cc of bar.chords) {
      const last = runs.at(-1);
      if (last && last.cc.symbol === cc.symbol && cc.chord) {
        runs[runs.length - 1] = { ...last, toBar: b, beats: last.beats + cc.beats };
      } else if (cc.chord) runs.push({ cc, chord: cc.chord, fromBar: b, toBar: b, beats: cc.beats });
    }
  });
  return runs;
}

const rootOf = (c: Chord) => pitchClass(c.root);
const isDom = (c: Chord) => c.kind === 'dominant' || (c.kind === 'sus' && c.intervals.some((iv) => iv.num === 7));
const isTwo = (c: Chord) => c.kind === 'minor' || c.kind === 'half-diminished';
const isMinorTarget = (c: Chord) => c.kind === 'minor' || c.kind === 'minor-major';
/** b resolves to a: a fourth up (V–I) or, for a dominant, a half step down (tritone sub). */
const resolves = (from: Chord, to: Chord) => mod(rootOf(to) - rootOf(from), 12) === 5;
const tritoneSub = (from: Chord, to: Chord) => isDom(from) && mod(rootOf(to) - rootOf(from), 12) === 11;

function barsBetween(runs: readonly Run[], from: number, to: number): number[] {
  const out: number[] = [];
  for (let i = from; i <= to; i++) {
    const r = runs[i % runs.length]!;
    for (let b = r.fromBar; b <= r.toBar; b++) if (!out.includes(b)) out.push(b);
  }
  return out;
}

/** Find local cadences: ii–V–I, ii–V, V–I and tritone-sub resolutions (wrapping round the form). */
export function findAreas(chart: Chart): Area[] {
  const runs = runsOf(chart);
  const n = runs.length;
  if (n < 2) return [];
  const at = (i: number) => runs[i % n]!.chord;
  const areas: Area[] = [];
  const add = (from: number, to: number, tonic: Note | number, mode: 'major' | 'minor', what: string) => {
    const key: Key = typeof tonic === 'number' ? keyOnPc(tonic, mode) : { tonic, mode };
    const label = `${what} in ${noteName(key.tonic, true)} ${mode}`;
    areas.push({ from, to, key, label, bars: barsBetween(runs, from, to) });
  };
  for (let i = 0; i < n; i++) {
    const a = at(i);
    const b = at(i + 1);
    const c = at(i + 2);
    const subV = isTwo(a) && isDom(b) && mod(rootOf(b) - rootOf(a), 12) === 11;
    if (isTwo(a) && isDom(b) && (resolves(a, b) || subV)) {
      if (n > 2 && (resolves(b, c) || tritoneSub(b, c))) {
        const what = subV ? 'ii–♭II7–I' : 'ii–V–I';
        add(i, i + 2, c.root, isMinorTarget(c) || (a.kind === 'half-diminished' && c.kind !== 'major') ? 'minor' : 'major', what);
      } else {
        add(i, i + 1, mod(rootOf(b) + 5, 12), a.kind === 'half-diminished' ? 'minor' : 'major', 'ii–V');
      }
    } else if (isDom(a) && (resolves(a, b) || tritoneSub(a, b)) && !(isTwo(at(i - 1 + n)) && (resolves(at(i - 1 + n), a) || mod(rootOf(a) - rootOf(at(i - 1 + n)), 12) === 11))) {
      add(i, i + 1, b.root, isMinorTarget(b) ? 'minor' : 'major', tritoneSub(a, b) ? '♭II7–I' : 'V–I');
    }
  }
  return areas;
}

/** The area to show for a bar/chord: prefer one where the chord leads (ii or V) over one it resolves. */
export function areaFor(chart: Chart, areas: readonly Area[], bar: number, symbol: string): Area | null {
  const runs = runsOf(chart);
  const idx = runs.findIndex((r) => bar >= r.fromBar && bar <= r.toBar && r.cc.symbol === symbol);
  if (idx < 0) return null;
  const n = runs.length;
  const containing = areas.filter((a) => {
    for (let i = a.from; i <= a.to; i++) if (i % n === idx) return true;
    return false;
  });
  if (!containing.length) return null;
  const role = (a: Area) => {
    for (let i = a.from; i <= a.to; i++) if (i % n === idx) return i - a.from;
    return 99;
  };
  const leading = containing.filter((a) => role(a) < a.to - a.from);
  return (leading.length ? leading : containing).sort((x, y) => role(x) - role(y))[0]!;
}

/** Duration-weighted pitch-class profile of the chord tones in some runs. */
function profile(runs: readonly { chord: Chord; beats: number }[]): number[] {
  const w = Array(12).fill(0) as number[];
  for (const r of runs) {
    for (const n of chordNotes(r.chord)) w[pitchClass(n)] += r.beats;
    if (r.chord.bass) w[pitchClass(r.chord.bass)] += r.beats * 0.5;
  }
  return w;
}

const COVER_SCALES = [
  'ionian',
  'dorian',
  'mixolydian',
  'aeolian',
  'lydian',
  'harmonic-minor',
  'melodic-minor',
  'harmonic-major',
  'major-pentatonic',
  'minor-pentatonic',
  'blues',
  'major-blues',
];

const MODE_SCALES = {
  major: ['ionian', 'lydian', 'major-pentatonic', 'harmonic-major'],
  minor: ['harmonic-minor', 'melodic-minor', 'aeolian', 'dorian', 'minor-pentatonic'],
};

/**
 * Rank scales by how much of the passage's harmony they contain, discounting big
 * scales a little so a pentatonic that covers nearly as much still shows up.
 */
export function coverScales(
  runs: readonly { chord: Chord; beats: number }[],
  opts: { roots?: readonly Note[]; prefer?: Note; mode?: 'major' | 'minor'; limit?: number } = {},
): ScaleIdea[] {
  const w = profile(runs);
  const chordRoots = new Set(runs.map((r) => pitchClass(r.chord.root)));
  const total = w.reduce((a, b) => a + b, 0) || 1;
  const roots = opts.roots ?? Array.from({ length: 12 }, (_, pc) => keyOnPc(pc, 'major').tonic);
  const scored: (ScaleIdea & { score: number })[] = [];
  for (const root of roots) {
    for (const id of COVER_SCALES) {
      const scale = getScale(id);
      const pcs = scalePcs(pitchClass(root), scale);
      const coverage = [...pcs].reduce((a, pc) => a + w[pc]!, 0) / total;
      // Scale notes the harmony never touches count against it.
      const unused = [...pcs].filter((pc) => w[pc] === 0).length / pcs.size;
      let score = coverage - 0.25 * unused - 0.01 * pcs.size;
      if (opts.prefer && pitchClass(opts.prefer) === pitchClass(root)) score += 0.06;
      // Within a cadence, favour scales of the cadence's own mode.
      if (opts.mode && MODE_SCALES[opts.mode].includes(id)) score += 0.04;
      // A scale named after a note no chord is built on reads oddly (D mixolydian over an A blues).
      if (!chordRoots.has(pitchClass(root))) score -= 0.05;
      scored.push({ root, scale, coverage, score });
    }
  }
  scored.sort((a, b) => b.score - a.score);
  // Drop exact duplicates (same notes, e.g. C ionian and A aeolian): keep the better-rooted one.
  const seen = new Set<string>();
  const out: ScaleIdea[] = [];
  for (const s of scored) {
    const sig = [...scalePcs(pitchClass(s.root), s.scale)].sort((a, b) => a - b).join(',');
    if (seen.has(sig)) continue;
    seen.add(sig);
    out.push({ root: s.root, scale: s.scale, coverage: s.coverage });
    if (out.length >= (opts.limit ?? 3)) break;
  }
  return out;
}

export interface Ideas {
  readonly chord: readonly ScaleIdea[];
  readonly section: { readonly area: Area; readonly ideas: readonly ScaleIdea[] } | null;
  readonly form: readonly ScaleIdea[];
}

/** Caches the form-level analysis per chart; chord and section ideas are cheap. */
export class IdeasEngine {
  private chart?: Chart;
  private areas: Area[] = [];
  private runs: Run[] = [];
  private form: ScaleIdea[] = [];

  private load(chart: Chart) {
    if (this.chart === chart) return;
    this.chart = chart;
    this.runs = runsOf(chart);
    this.areas = findAreas(chart);
    this.form = coverScales(this.runs, { prefer: chart.key.tonic });
    // A blues gets its blues scale as an idea even when it covers less of the harmony.
    if (chart.tags.includes('blues') && !this.form.some((f) => f.scale.id === 'blues')) {
      const blues = coverScales(this.runs, { roots: [chart.key.tonic], limit: 30 }).find((f) => f.scale.id === 'blues');
      if (blues) this.form = [...this.form.slice(0, 2), blues];
    }
  }

  allAreas(chart: Chart): readonly Area[] {
    this.load(chart);
    return this.areas;
  }

  ideas(chart: Chart, bar: number, cc: ChartChord | null): Ideas {
    this.load(chart);
    const chordIdeas: ScaleIdea[] = [];
    if (cc?.chord) {
      const first = scaleIn(cc, chart);
      if (first) chordIdeas.push({ root: cc.chord.root, scale: first });
      for (const s of suggestScales(cc.chord, { key: localKey(cc, chart).key })) {
        if (chordIdeas.length >= 3) break;
        if (!chordIdeas.some((x) => x.scale.id === s.scale.id)) chordIdeas.push({ root: s.root, scale: s.scale });
      }
    }
    const area = cc?.chord ? areaFor(chart, this.areas, bar, cc.symbol) : null;
    let section: Ideas['section'] = null;
    if (area) {
      const runs = [];
      for (let i = area.from; i <= area.to; i++) runs.push(this.runs[i % this.runs.length]!);
      section = { area, ideas: coverScales(runs, { roots: [area.key.tonic], mode: area.key.mode, limit: 3 }) };
    } else if (cc?.chord) {
      // No cadence here: a chord held two bars or more is treated as a vamp.
      const idx = this.runs.findIndex((r) => bar >= r.fromBar && bar <= r.toBar && r.cc.symbol === cc.symbol);
      const run = this.runs[idx];
      if (run && run.toBar > run.fromBar) {
        const bars = Array.from({ length: run.toBar - run.fromBar + 1 }, (_, i) => run.fromBar + i);
        const vamp: Area = {
          from: idx,
          to: idx,
          key: { tonic: run.chord.root, mode: run.chord.kind === 'minor' ? 'minor' : 'major' },
          label: `Vamp on ${cc.symbol}`,
          bars,
        };
        section = { area: vamp, ideas: chordIdeas };
      }
    }
    return { chord: chordIdeas, section, form: this.form };
  }
}

export const ideaName = (i: ScaleIdea, unicode = true): string => `${noteName(i.root, unicode)} ${i.scale.name}`;
export const areaKeyName = (a: Area): string => keyName(a.key, true);
