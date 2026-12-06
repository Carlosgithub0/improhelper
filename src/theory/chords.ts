import { addInterval, intervalName, parseInterval, type Interval } from './intervals';
import { parseNote, type Note } from './notes';

export type ChordKind =
  | 'major'
  | 'minor'
  | 'dominant'
  | 'sus'
  | 'half-diminished'
  | 'diminished'
  | 'minor-major'
  | 'augmented'
  | 'power';

export interface Chord {
  readonly symbol: string;
  readonly root: Note;
  readonly bass?: Note;
  /** The quality text as written, between root and slash. */
  readonly quality: string;
  readonly kind: ChordKind;
  /** Chord intervals from the root, sorted by size. Tensions use compound numbers (9, 11, 13). */
  readonly intervals: readonly Interval[];
}

const NOTE_PART = '[A-G](?:##|bb|x|#|b|♯|♭)?';
const SYMBOL_RE = new RegExp(`^(${NOTE_PART})(.*?)(?:/(${NOTE_PART}))?$`);

export interface ChordParts {
  root: string;
  quality: string;
  bass?: string;
}

export function splitChordSymbol(symbol: string): ChordParts {
  const m = SYMBOL_RE.exec(symbol.trim());
  if (!m) throw new Error(`Invalid chord symbol: "${symbol}"`);
  return { root: m[1]!, quality: m[2]!, bass: m[3] };
}

/** Rewrite the many ways of writing a quality into one vocabulary. */
function normalize(q: string): string {
  return q
    .replace(/[()\s,]/g, '')
    .replace(/[Δ△^]/g, 'maj')
    .replace(/ø(\d*)/g, (_, d: string) => `m${d || '7'}b5`)
    .replace(/^(°|o)/, 'dim')
    .replace(/^(min|mi|-)/, 'm')
    .replace(/Maj|MAJ|Ma|MA/g, 'maj')
    .replace(/M(?=\d)/g, 'maj')
    .replace(/^M$/, '')
    .replace(/^\+/, 'aug')
    .replace(/\+(?=\d)/g, '#')
    .replace(/-(?=\d)/g, 'b');
}

export function parseChord(symbol: string): Chord {
  const parts = splitChordSymbol(symbol);
  const root = parseNote(parts.root);
  const bass = parts.bass ? parseNote(parts.bass) : undefined;
  const s = normalize(parts.quality);
  let i = 0;
  const eat = (re: RegExp): RegExpExecArray | null => {
    const m = re.exec(s.slice(i));
    if (m) i += m[0].length;
    return m;
  };
  const fail = (): never => {
    throw new Error(`Unrecognized chord quality "${parts.quality}" in "${symbol}"`);
  };

  let triad: 'maj' | 'min' | 'dim' | 'aug' = 'maj';
  if (eat(/^dim/)) triad = 'dim';
  else if (eat(/^aug/)) triad = 'aug';
  else if (eat(/^m(?!aj)/)) triad = 'min';

  let majSeventh = !!eat(/^maj/);
  let ext: number | undefined;
  let six = false;
  let nine = false;
  let power = false;
  const num = eat(/^(6\/9|69|13|11|9|7|6|5)/);
  if (num) {
    const n = num[1]!;
    if (n === '6/9' || n === '69') six = nine = true;
    else if (n === '6') six = true;
    else if (n === '5') power = true;
    else ext = Number(n);
  }
  if (majSeventh && ext === undefined && !six) ext = 7;

  let sus: 2 | 4 | undefined;
  let alt = false;
  const alterations: string[] = [];
  const adds: string[] = [];
  const omit = new Set<string>();
  while (i < s.length) {
    let m: RegExpExecArray | null;
    if ((m = eat(/^sus(2|4)?/))) sus = m[1] === '2' ? 2 : 4;
    else if ((m = eat(/^add([b#]?)(2|4|6|9|11|13)/))) {
      const map: Record<string, string> = { '2': '9', '4': '11', '6': '6' };
      adds.push(m[1]! + (map[m[2]!] ?? m[2]!));
    } else if (eat(/^alt/)) alt = true;
    else if ((m = eat(/^([b#])(5|9|11|13)/))) alterations.push(m[1]! + m[2]!);
    else if ((m = eat(/^no(3|5)/))) omit.add(m[1]!);
    else if (eat(/^maj7/)) {
      majSeventh = true;
      ext = Math.max(ext ?? 7, 7);
    } else if ((m = eat(/^(13|11|9|7)/))) ext = Math.max(ext ?? 0, Number(m[1]));
    else fail();
  }

  const names = new Set<string>(['1']);
  if (power) names.add('5');
  else {
    if (alt) ext ??= 7;
    let third = triad === 'min' || triad === 'dim' ? 'b3' : '3';
    // C11 is read as C9sus4.
    if (ext === 11 && triad === 'maj' && !majSeventh && sus === undefined) sus = 4;
    if (sus) third = sus === 2 ? '2' : '4';
    names.add(third);
    names.add(triad === 'dim' ? 'b5' : triad === 'aug' ? '#5' : '5');
    if (ext !== undefined && ext >= 7) {
      names.add(majSeventh ? '7' : triad === 'dim' && ext === 7 ? 'bb7' : 'b7');
    }
    if (six) names.add('6');
    if (nine || (ext ?? 0) >= 9) names.add('9');
    if ((ext ?? 0) >= 11 && !(sus === 4)) names.add('11');
    if (ext === 13) {
      names.add('13');
      if (triad !== 'min') names.delete('11');
    }
    for (const a of adds) names.add(a);
    if (alt) alterations.push('#9', 'b13', 'no5');
    for (const a of alterations) {
      if (a === 'no5') names.delete('5');
      else if (a.endsWith('5')) {
        names.delete('5');
        names.delete('b5');
        names.delete('#5');
      } else names.delete(a.slice(1));
      if (a !== 'no5') names.add(a);
    }
    if (omit.has('3')) for (const t of ['3', 'b3', '2', '4']) names.delete(t);
    if (omit.has('5')) for (const t of ['5', 'b5', '#5']) names.delete(t);
  }

  const intervals = [...names].map(parseInterval).sort((a, b) => a.semis - b.semis);
  return { symbol: symbol.trim(), root, bass, quality: parts.quality, kind: classify(intervals, power), intervals };
}

function classify(intervals: readonly Interval[], power: boolean): ChordKind {
  if (power) return 'power';
  const has = (n: string) => intervals.some((iv) => intervalName(iv) === n);
  const sev = has('7') ? 'maj' : has('b7') ? 'dom' : has('bb7') ? 'dim' : 'none';
  if (has('b3')) {
    if (has('b5') && !has('5')) return sev === 'dom' ? 'half-diminished' : sev === 'maj' ? 'minor-major' : 'diminished';
    return sev === 'maj' ? 'minor-major' : 'minor';
  }
  if (has('3')) {
    if (sev === 'dom') return 'dominant';
    return has('#5') && sev === 'none' ? 'augmented' : 'major';
  }
  return 'sus';
}

export function chordNotes(chord: Chord): Note[] {
  return chord.intervals.map((iv) => addInterval(chord.root, iv));
}
