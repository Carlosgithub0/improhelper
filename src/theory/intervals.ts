import { LETTERS, letterIndex, mod, naturalPc, pitchClass, type Note } from './notes';

/** A diatonic interval: degree number (1–15) and its size in semitones. */
export interface Interval {
  readonly num: number;
  readonly semis: number;
}

const BASE = [0, 2, 4, 5, 7, 9, 11];

const baseSemis = (num: number): number => BASE[(num - 1) % 7]! + 12 * Math.floor((num - 1) / 7);

const IV_RE = /^(bb|b|##|#)?(\d{1,2})$/;

/** Parse "b3", "#11", "bb7", "13"… (major/perfect is the unaltered base). */
export function parseInterval(s: string): Interval {
  const m = IV_RE.exec(s.trim());
  const num = m ? Number(m[2]) : NaN;
  if (!m || num < 1 || num > 15) throw new Error(`Invalid interval: "${s}"`);
  const a = m[1] ?? '';
  return { num, semis: baseSemis(num) + (a.startsWith('#') ? a.length : -a.length) };
}

export function intervalName(iv: Interval): string {
  const acc = iv.semis - baseSemis(iv.num);
  return (acc > 0 ? '#'.repeat(acc) : 'b'.repeat(-acc)) + iv.num;
}

export const intervalPc = (iv: Interval): number => mod(iv.semis, 12);

export function addInterval(note: Note, iv: Interval): Note {
  const letter = LETTERS[(letterIndex(note.letter) + iv.num - 1) % 7]!;
  let acc = mod(pitchClass(note) + iv.semis - naturalPc(letter), 12);
  if (acc > 6) acc -= 12;
  return { letter, acc };
}

/** Simple (within-octave) interval from one spelled note up to another. */
export function intervalBetween(from: Note, to: Note): Interval {
  const num = mod(letterIndex(to.letter) - letterIndex(from.letter), 7) + 1;
  let diff = mod(pitchClass(to) - pitchClass(from) - BASE[num - 1]!, 12);
  if (diff > 6) diff -= 12;
  return { num, semis: BASE[num - 1]! + diff };
}

export function simpleInterval(iv: Interval): Interval {
  const octaves = Math.floor((iv.num - 1) / 7);
  return { num: iv.num - 7 * octaves, semis: iv.semis - 12 * octaves };
}

/** Name a non-chord degree the way tensions are named: 2→9, 4→11, 6→13. */
export function asTension(iv: Interval): Interval {
  const s = simpleInterval(iv);
  return s.num === 2 || s.num === 4 || s.num === 6 ? { num: s.num + 7, semis: s.semis + 12 } : s;
}
