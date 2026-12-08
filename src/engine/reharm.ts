import type { Bar, Chart, ChartChord } from '../content/chart';
import { parseChord, type Chord } from '../theory/chords';
import { addInterval, parseInterval } from '../theory/intervals';
import { KEY_TONICS } from '../theory/keys';
import { mod, noteName, parseNote, pitchClass, type Note } from '../theory/notes';
import { pick } from './types';

/**
 * On-the-fly reharmonization, like a pianist who doesn't play the changes as written.
 * Each chorus gets a fresh version; the form, bar count and bar lengths never change.
 */

export type ReharmLevel = 0 | 1 | 2 | 3;

export const REHARM_LEVELS: readonly { id: ReharmLevel; label: string }[] = [
  { id: 0, label: 'Off (as written)' },
  { id: 1, label: 'Light: colours, tritone subs' },
  { id: 2, label: 'Medium: + ii–Vs, secondary dominants' },
  { id: 3, label: 'Heavy: + approach chords, Coltrane' },
];

type Rule = 'colour' | 'tritone' | 'backdoor' | 'relatedTwo' | 'secondary' | 'diminished' | 'interchange' | 'approach' | 'coltrane';

const CHANCE: Record<Exclude<ReharmLevel, 0>, Partial<Record<Rule, number>>> = {
  1: { colour: 0.45, tritone: 0.3 },
  2: { colour: 0.5, tritone: 0.3, backdoor: 0.2, relatedTwo: 0.45, secondary: 0.35, diminished: 0.4, interchange: 0.3 },
  3: { colour: 0.55, tritone: 0.35, backdoor: 0.25, relatedTwo: 0.55, secondary: 0.5, diminished: 0.5, interchange: 0.35, approach: 0.35, coltrane: 0.35 },
};

/** Spell a computed root the way a chart would: no Fb, Cb, E#, B# or doubles. */
function tidy(n: Note): Note {
  const odd = Math.abs(n.acc) > 1 || (n.acc === 1 && (n.letter === 'E' || n.letter === 'B')) || (n.acc === -1 && (n.letter === 'F' || n.letter === 'C'));
  return odd ? parseNote(KEY_TONICS.major[pitchClass(n)]!) : n;
}

const up = (n: Note, iv: string) => tidy(addInterval(n, parseInterval(iv)));
const isMinorish = (c: Chord) => c.kind === 'minor' || c.kind === 'half-diminished' || c.kind === 'minor-major' || c.kind === 'diminished';
/** Semitones from one chord root up to the next. */
const move = (a: Chord, b: Chord) => mod(pitchClass(b.root) - pitchClass(a.root), 12);

function make(root: Note, quality: string, beats: number): ChartChord | null {
  const symbol = noteName(root) + quality;
  try {
    return { symbol, chord: parseChord(symbol), beats, reharm: true };
  } catch {
    return null;
  }
}

/** Split a length into two parts (first part the larger), or null if it can't be. */
const halves = (beats: number, allowShort: boolean): [number, number] | null =>
  beats >= 3 || (allowShort && beats === 2) ? [Math.ceil(beats / 2), Math.floor(beats / 2)] : null;

export function reharmonize(chart: Chart, level: ReharmLevel, rng: () => number = Math.random): Chart {
  if (level === 0) return chart;
  const chance = CHANCE[level];
  const roll = (r: Rule) => rng() < (chance[r] ?? 0);
  // Splitting chords only makes sense on quarter-note beats; odd meters in eighths keep their rhythm.
  const canSplit = chart.time.unit === 4;
  const bars: ChartChord[][] = chart.bars.map((b) => [...b.chords]);

  /** Every chord in play order, with where it sits. */
  const flat = () => bars.flatMap((b, bi) => b.map((cc, ci) => ({ cc, bi, ci })));
  /** The next real chord after a position, wrapping round the form. */
  function nextChord(list: ReturnType<typeof flat>, i: number): Chord | null {
    for (let k = 1; k <= list.length; k++) {
      const c = list[(i + k) % list.length]!.cc.chord;
      if (c) return c;
    }
    return null;
  }
  const replace = (bi: number, cc: ChartChord, by: (ChartChord | null)[]) => {
    if (by.some((x) => !x)) return false;
    const i = bars[bi]!.indexOf(cc);
    if (i < 0) return false;
    bars[bi]!.splice(i, 1, ...(by as ChartChord[]));
    return true;
  };

  // 1. Dominants: tritone sub, backdoor, Coltrane changes.
  let list = flat();
  list.forEach(({ cc, bi }, i) => {
    const c = cc.chord;
    const t = nextChord(list, i);
    if (!c || !t || c.kind !== 'dominant' || cc.reharm || move(c, t) !== 5) return;
    const target = t.root;
    if (canSplit && chance.coltrane && t.kind === 'major' && cc.beats === 4 && bars[bi]!.length === 1 && roll('coltrane')) {
      // Coltrane changes into the target: | ii  ♭III7 | ♭VImaj7 VII7 IIImaj7 V7 | I
      const prev = list[i - 1];
      if (prev?.cc.chord && prev.cc.beats === 4 && bars[prev.bi]!.length === 1 && move(prev.cc.chord, c) === 5) {
        replace(prev.bi, prev.cc, [{ ...prev.cc, beats: 2 }, make(up(target, 'b3'), '7', 2)]);
      }
      replace(bi, cc, [make(up(target, 'b6'), 'maj7', 1), make(up(target, '7'), '7', 1), make(up(target, '3'), 'maj7', 1), make(c.root, '7', 1)]);
      return;
    }
    // The I7 of a blues stays put: it's home, not a dominant going somewhere.
    if (pitchClass(c.root) !== pitchClass(chart.key.tonic) && roll('tritone')) {
      replace(bi, cc, [make(up(c.root, 'b5'), pick(rng, ['7', '9', '7#11']), cc.beats)]);
      return;
    }
    if (t.kind === 'major' && roll('backdoor')) {
      const h = canSplit ? halves(cc.beats, false) : null;
      replace(bi, cc, h ? [make(up(target, '4'), 'm7', h[0]), make(up(target, 'b7'), '7', h[1])] : [make(up(target, 'b7'), '7', cc.beats)]);
    }
  });

  // 2. Insertions in the second half of long chords.
  if (canSplit) {
    list = flat();
    list.forEach(({ cc, bi }, i) => {
      const c = cc.chord;
      const t = nextChord(list, i);
      if (!c || !t || cc.reharm) return;
      const h = halves(cc.beats, level === 3);
      if (!h) return;
      const keep = { ...cc, beats: h[0] };
      if (c.kind === 'dominant' && move(c, t) === 5) {
        // Related ii before its V.
        if (cc.beats >= 3 && roll('relatedTwo')) replace(bi, cc, [make(up(c.root, '5'), isMinorish(t) ? 'm7b5' : 'm7', h[0]), { ...cc, beats: h[1] }]);
        return;
      }
      // Other dominants already lead somewhere; leave their time alone.
      if (c.kind === 'dominant') return;
      if (c.kind === 'major' && t.kind === 'minor' && move(c, t) === 2 && roll('diminished')) {
        // Passing diminished: Cmaj7 C#°7 | Dm7
        replace(bi, cc, [keep, make(up(c.root, '#1'), 'dim7', h[1])]);
        return;
      }
      if (move(c, t) !== 0 && t.kind !== 'dominant' && roll('secondary')) {
        if (level === 3 && rng() < 0.4) {
          replace(bi, cc, [keep, make(up(t.root, 'b2'), '7', h[1])]); // tritone sub of the secondary dominant
        } else if (level === 3 && h[1] >= 2 && rng() < 0.5) {
          const q = Math.floor(h[1] / 2);
          replace(bi, cc, [keep, make(up(t.root, '2'), isMinorish(t) ? 'm7b5' : 'm7', h[1] - q), make(up(t.root, '5'), isMinorish(t) ? '7b9' : '7', q)]);
        } else {
          replace(bi, cc, [keep, make(up(t.root, '5'), isMinorish(t) ? '7b9' : '7', h[1])]);
        }
        return;
      }
      if (level === 3 && cc.beats >= 2 && move(c, t) !== 0 && roll('approach')) {
        // Chromatic approach: a dominant a half step above the next chord, on the last beat.
        replace(bi, cc, [{ ...cc, beats: cc.beats - 1 }, make(up(t.root, 'b2'), '7', 1)]);
      }
    });
  }

  // 3. Colours: extensions, modal interchange, altered dominants into minor.
  list = flat();
  const tonicPc = pitchClass(chart.key.tonic);
  list.forEach(({ cc, bi }, i) => {
    const c = cc.chord;
    if (!c || cc.reharm) return;
    const t = nextChord(list, i);
    const rel = mod(pitchClass(c.root) - tonicPc, 12);
    let q: string | null = null;
    if (chart.key.mode === 'major' && c.kind === 'major' && rel === 5 && roll('interchange')) q = pick(rng, ['m6', 'm7']);
    else if (!roll('colour')) return;
    else if (c.kind === 'major' && ['', 'maj7', '6', 'maj9'].includes(c.quality)) q = pick(rng, ['maj9', '6/9', 'maj7#11']);
    else if (c.kind === 'minor' && ['m', 'm7', 'm9'].includes(c.quality)) q = pick(rng, ['m9', 'm11', 'm6']);
    else if (c.kind === 'dominant' && ['7', '9'].includes(c.quality)) q = t && isMinorish(t) && move(c, t) === 5 ? pick(rng, ['7b9', '7alt', '7b13']) : pick(rng, ['9', '13', '7#11']);
    if (q !== null && q !== c.quality) replace(bi, cc, [make(c.root, q, cc.beats)]);
  });

  return { ...chart, bars: chart.bars.map((b, i): Bar => ({ ...b, chords: bars[i]! })) };
}

/** Same chords and lengths? */
export const sameChords = (a: Bar, b: Bar): boolean =>
  a.chords.length === b.chords.length && a.chords.every((c, i) => c.symbol === b.chords[i]!.symbol && c.beats === b.chords[i]!.beats);
