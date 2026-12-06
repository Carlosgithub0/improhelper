import { noteName, parseNote, pitchClass, mod, type Note } from './notes';
import { getScale, scalePcs } from './scales';

export type Mode = 'major' | 'minor';

export interface Key {
  readonly tonic: Note;
  readonly mode: Mode;
}

const KEY_RE = /^([A-Ga-g](?:##|bb|#|b|♯|♭)?)\s*(m|min|minor|-|maj|major|M)?$/;

/** Parse "C", "Eb", "F#m", "C minor", "Bb major". */
export function parseKey(s: string): Key {
  const m = KEY_RE.exec(s.trim());
  if (!m) throw new Error(`Invalid key: "${s}"`);
  const minor = m[2] !== undefined && /^(m|min|minor|-)$/.test(m[2]);
  return { tonic: parseNote(m[1]!), mode: minor ? 'minor' : 'major' };
}

export const keyName = (k: Key, unicode = false): string => noteName(k.tonic, unicode) + (k.mode === 'minor' ? 'm' : '');

/** Usual tonic spellings for each pitch class. */
export const KEY_TONICS: Record<Mode, readonly string[]> = {
  major: ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'],
  minor: ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'G#', 'A', 'Bb', 'B'],
};

export function keyOnPc(pc: number, mode: Mode): Key {
  return { tonic: parseNote(KEY_TONICS[mode][mod(pc, 12)]!), mode };
}

export function keyBySemitones(key: Key, semis: number): Key {
  return keyOnPc(pitchClass(key.tonic) + semis, key.mode);
}

/** Pitch-class sets a chord can belong to "in key": major → ionian; minor → natural, harmonic, melodic. */
export function keyScaleSets(key: Key): Set<number>[] {
  const pc = pitchClass(key.tonic);
  const ids = key.mode === 'major' ? ['ionian'] : ['aeolian', 'harmonic-minor', 'melodic-minor'];
  return ids.map((id) => scalePcs(pc, getScale(id)));
}

export type KeyCycle = 'fourths' | 'fifths' | 'chromatic';

/** All 12 keys starting from `start`, in practice order. */
export function cycleKeys(start: Key, order: KeyCycle): Key[] {
  const step = order === 'fourths' ? 5 : order === 'fifths' ? 7 : 1;
  return Array.from({ length: 12 }, (_, i) => (i === 0 ? start : keyBySemitones(start, step * i)));
}
