import rawScales from '../../content/scales.json';
import { addInterval, intervalPc, parseInterval, type Interval } from './intervals';
import { mod, pitchClass, type Note } from './notes';

export type ScaleFamily =
  | 'major'
  | 'melodic-minor'
  | 'harmonic-minor'
  | 'harmonic-major'
  | 'symmetric'
  | 'pentatonic'
  | 'hexatonic'
  | 'bebop'
  | 'other';

export interface Scale {
  readonly id: string;
  readonly name: string;
  readonly aliases: readonly string[];
  readonly family: ScaleFamily;
  /** Mode number within its parent family (1 = the parent itself), or null. */
  readonly mode: number | null;
  readonly intervals: readonly Interval[];
}

interface RawScale {
  id: string;
  name: string;
  aliases: string[];
  family: string;
  mode: number | null;
  degrees: string;
}

export const SCALES: readonly Scale[] = (rawScales as RawScale[]).map((r) => ({
  id: r.id,
  name: r.name,
  aliases: r.aliases,
  family: r.family as ScaleFamily,
  mode: r.mode,
  intervals: r.degrees.split(/\s+/).map(parseInterval),
}));

const BY_ID = new Map(SCALES.map((s) => [s.id, s]));

export function getScale(id: string): Scale {
  const s = BY_ID.get(id);
  if (!s) throw new Error(`Unknown scale: "${id}"`);
  return s;
}

/** Find a scale by id, name or alias (case-insensitive). */
export function findScale(query: string): Scale | undefined {
  const q = query.trim().toLowerCase();
  return (
    BY_ID.get(q) ??
    SCALES.find((s) => s.name.toLowerCase() === q || s.aliases.some((a) => a.toLowerCase() === q))
  );
}

export function scaleNotes(root: Note, scale: Scale): Note[] {
  return scale.intervals.map((iv) => addInterval(root, iv));
}

/** Pitch classes of a scale built on a root pitch class. */
export function scalePcs(rootPc: number, scale: Scale): Set<number> {
  return new Set(scale.intervals.map((iv) => mod(rootPc + intervalPc(iv), 12)));
}

export const scalePcsOn = (root: Note, scale: Scale): Set<number> => scalePcs(pitchClass(root), scale);
