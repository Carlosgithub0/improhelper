import type { Chord } from './chords';
import { intervalBetween, intervalName } from './intervals';
import type { Key } from './keys';
import { mod, noteName, pitchClass, type Note } from './notes';
import { scaleNotes, type Scale } from './scales';

const NUMERALS = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII'];
const MAJOR = [0, 2, 4, 5, 7, 9, 11];

const pretty = (q: string) => q.replace(/b(?=\d)/g, '♭').replace(/#(?=\d)/g, '♯');

/** Scale degree of a note in a key, as a numeral relative to the major scale: Ab in C → "♭VI". */
export function degreeNumeral(tonic: Note, note: Note): string {
  const iv = intervalBetween(tonic, note);
  const deg = iv.num - 1;
  const diff = mod(iv.semis - MAJOR[deg]! + 6, 12) - 6;
  return (diff < 0 ? '♭'.repeat(-diff) : '♯'.repeat(diff)) + NUMERALS[deg];
}

const isDominant = (c: Chord) => c.kind === 'dominant';
const isMinorish = (c: Chord) => c.kind === 'minor' || c.kind === 'half-diminished' || c.kind === 'diminished' || c.kind === 'minor-major';

/**
 * Roman-numeral name of a chord in a key, Berklee style: numeral from the root plus the
 * chord quality ("IIm7", "♭VImaj7"). A dominant that isn't the key's own V is named by
 * where it goes: up a 4th → secondary dominant ("V7/ii"), down a half step → tritone sub ("subV7/ii").
 */
export function romanNumeral(chord: Chord, key: Key, next?: Chord | null): string {
  const degree = degreeNumeral(key.tonic, chord.root);
  const quality = pretty(chord.quality);
  if (isDominant(chord) && next) {
    const move = mod(pitchClass(next.root) - pitchClass(chord.root), 12);
    const target = degreeNumeral(key.tonic, next.root);
    const t = isMinorish(next) ? target.toLowerCase() : target;
    if (move === 5 && !(degree === 'V' && target === 'I')) return `V${quality}/${t}`;
    if (move === 11) return target === 'I' ? `subV${quality}` : `subV${quality}/${t}`;
  }
  return degree + quality;
}

const SEVENTHS: Record<string, string> = {
  '4,7,11': 'maj7',
  '4,7,10': '7',
  '3,7,10': 'm7',
  '3,6,10': 'm7b5',
  '3,6,9': 'dim7',
  '3,7,11': 'mMaj7',
  '4,8,11': 'maj7#5',
  '4,8,10': '7#5',
  '4,6,10': '7b5',
  '4,6,11': 'maj7b5',
  '3,6,11': 'mMaj7b5',
};

/** Seventh chords built in thirds on each degree of a seven-note scale; [] for other sizes. */
export function scaleSevenths(root: Note, scale: Scale): { numeral: string; symbol: string }[] {
  if (scale.intervals.length !== 7) return [];
  const notes = scaleNotes(root, scale);
  return notes.map((n, i) => {
    const rel = [2, 4, 6].map((k) => mod(pitchClass(notes[(i + k) % 7]!) - pitchClass(n), 12));
    const q = SEVENTHS[rel.join(',')];
    return { numeral: degreeNumeral(root, n), symbol: q === undefined ? '' : noteName(n) + q };
  });
}

/** How a scale differs from the major scale on the same root, e.g. dorian → ["b3", "b7"]. */
export function alterations(scale: Scale): string[] {
  return scale.intervals.filter((iv) => iv.semis !== MAJOR[(iv.num - 1) % 7]).map(intervalName);
}
