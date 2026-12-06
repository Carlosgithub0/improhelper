export const LETTERS = ['C', 'D', 'E', 'F', 'G', 'A', 'B'] as const;
export type Letter = (typeof LETTERS)[number];

const LETTER_PC: Record<Letter, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

/** A spelled note: letter plus accidental count (+1 = sharp, -1 = flat). */
export interface Note {
  readonly letter: Letter;
  readonly acc: number;
}

export const mod = (n: number, m: number): number => ((n % m) + m) % m;

export const letterIndex = (l: Letter): number => LETTERS.indexOf(l);

export const naturalPc = (l: Letter): number => LETTER_PC[l];

export function pitchClass(n: Note): number {
  return mod(LETTER_PC[n.letter] + n.acc, 12);
}

const NOTE_RE = /^([A-Ga-g])(##|bb|x|#|b|♯♯|♭♭|♯|♭)?$/;

export function parseNote(s: string): Note {
  const m = NOTE_RE.exec(s.trim());
  if (!m) throw new Error(`Invalid note: "${s}"`);
  const letter = m[1]!.toUpperCase() as Letter;
  const a = (m[2] ?? '').replace(/♯/g, '#').replace(/♭/g, 'b').replace('x', '##');
  return { letter, acc: a.startsWith('#') ? a.length : -a.length };
}

export function accidentalText(acc: number, unicode = false): string {
  if (unicode) return acc > 0 ? (acc === 2 ? '𝄪' : '♯'.repeat(acc)) : acc === -2 ? '𝄫' : '♭'.repeat(-acc);
  return acc > 0 ? '#'.repeat(acc) : 'b'.repeat(-acc);
}

export function noteName(n: Note, unicode = false): string {
  return n.letter + accidentalText(n.acc, unicode);
}

export const sameNote = (a: Note, b: Note): boolean => a.letter === b.letter && a.acc === b.acc;

/** Respell double sharps/flats with at most one accidental, keeping the pitch class. */
export function simplify(n: Note): Note {
  if (Math.abs(n.acc) <= 1) return n;
  const target = pitchClass(n);
  const dir = Math.sign(n.acc);
  for (const acc of [0, dir, -dir]) {
    const letter = LETTERS.find((l) => mod(LETTER_PC[l] + acc, 12) === target);
    if (letter) return { letter, acc };
  }
  return n;
}
