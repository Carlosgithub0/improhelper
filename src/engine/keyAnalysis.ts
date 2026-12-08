import type { Chart, ChartChord } from '../content/chart';
import type { Chord } from '../theory/chords';
import { suggestScales } from '../theory/chordScale';
import { keyOnPc, type Key } from '../theory/keys';
import { mod, pitchClass } from '../theory/notes';
import { getScale, type Scale } from '../theory/scales';
import { scaleFor } from './harmony';
import { findAreas, runsOf, type Area } from './ideas';

/**
 * Local key analysis: which key each chord is heard in. A chord inside a cadence
 * (ii–V–I, V–I, tritone sub) takes the cadence's key; other chords take the key of a
 * neighbouring cadence if they belong to it, else the chart's key.
 */
export interface LocalKey {
  readonly key: Key;
  /** A scale the chord's function asks for, overriding the in-key choice (e.g. lydian dominant for a tritone sub). */
  readonly scale?: string;
}

const inKey = (chord: Chord, key: Key) => suggestScales(chord, { key })[0]?.inKey ?? false;

function analyse(chart: Chart): { byCc: Map<ChartChord, LocalKey>; bySymbol: Map<string, LocalKey> } {
  const runs = runsOf(chart);
  const areas = findAreas(chart);
  const n = runs.length;
  const local: (LocalKey | undefined)[] = runs.map(() => undefined);

  // 1. Chords inside a cadence. Where two cadences overlap, the one the chord leads wins (Dm7 in Em7–A7–Dm7–G7–C is ii of C).
  runs.forEach((run, idx) => {
    let best: { area: Area; role: number } | undefined;
    for (const area of areas) {
      for (let i = area.from; i <= area.to; i++) {
        if (i % n !== idx) continue;
        const role = i - area.from;
        const leads = role < area.to - area.from;
        const bestLeads = best ? best.role < best.area.to - best.area.from : false;
        if (!best || (leads && !bestLeads) || (leads === bestLeads && role < best.role)) best = { area, role };
      }
    }
    if (!best) return;
    const { area, role } = best;
    const chord = run.chord;
    const isLast = role === area.to - area.from;
    const isDom = chord.kind === 'dominant';
    const resolvesDownHalf = isDom && !isLast && mod(pitchClass(runs[(idx + 1) % n]!.chord.root) - pitchClass(chord.root), 12) === 11;
    if (resolvesDownHalf) local[idx] = { key: area.key, scale: 'lydian-dominant' };
    // A minor-seventh ii is dorian even in a minor cadence (Em7–A7–Dm).
    else if (!isLast && role === 0 && chord.kind === 'minor') local[idx] = { key: keyOnPc(pitchClass(chord.root) - 2, 'major') };
    else local[idx] = { key: area.key };
  });

  // 2. The rest: the previous chord's key, then the next one's, then the chart's, whichever the chord belongs to.
  const home: LocalKey = { key: chart.key };
  const filled = [...local];
  runs.forEach((run, idx) => {
    if (local[idx]) return;
    const cands = [local[(idx - 1 + n) % n], local[(idx + 1) % n]].filter((c): c is LocalKey => !!c && !c.scale);
    filled[idx] = inKey(run.chord, chart.key) ? home : (cands.find((c) => inKey(run.chord, c.key)) ?? home);
  });

  const byCc = new Map<ChartChord, LocalKey>();
  const bySymbol = new Map<string, LocalKey>();
  let r = -1;
  let prev: string | undefined;
  chart.bars.forEach((bar) => {
    for (const cc of bar.chords) {
      if (!cc.chord) continue;
      if (cc.symbol !== prev || r < 0) r++;
      prev = cc.symbol;
      const lk = filled[r] ?? home;
      byCc.set(cc, lk);
      if (!bySymbol.has(cc.symbol)) bySymbol.set(cc.symbol, lk);
    }
  });
  return { byCc, bySymbol };
}

const cache = new WeakMap<Chart, ReturnType<typeof analyse>>();

export function localKey(cc: ChartChord, chart: Chart): LocalKey {
  let a = cache.get(chart);
  if (!a) {
    a = analyse(chart);
    cache.set(chart, a);
  }
  return a.byCc.get(cc) ?? a.bySymbol.get(cc.symbol) ?? { key: chart.key };
}

/** The scale shown for a chord in context: the chart's override, the chord's function, or the best scale in its local key. */
export function scaleIn(cc: ChartChord, chart: Chart): Scale | null {
  if (!cc.chord) return null;
  if (cc.scale) return getScale(cc.scale);
  const lk = localKey(cc, chart);
  if (lk.scale) {
    const s = getScale(lk.scale);
    if (suggestScales(cc.chord, { all: true }).some((c) => c.scale.id === s.id && !c.colour)) return s;
  }
  return scaleFor(cc, lk.key);
}
