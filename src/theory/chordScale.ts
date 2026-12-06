import { chordNotes, type Chord, type ChordKind } from './chords';
import { asTension, intervalBetween, intervalName, intervalPc, type Interval } from './intervals';
import { keyScaleSets, type Key } from './keys';
import { mod, pitchClass, type Note } from './notes';
import { SCALES, getScale, scaleNotes, scalePcs, type Scale } from './scales';

/** Curated scale order per chord kind. Scales that lack a required chord tone are dropped. */
const RANKING: Record<ChordKind, readonly string[]> = {
  major: ['ionian', 'lydian', 'major-pentatonic', 'bebop-major', 'lydian-augmented', 'ionian-s5', 'harmonic-major', 'augmented', 'major-hexatonic'],
  minor: ['dorian', 'aeolian', 'phrygian', 'minor-pentatonic', 'bebop-dorian', 'melodic-minor', 'minor-6-pentatonic', 'dorian-s4', 'harmonic-minor', 'dorian-b2', 'minor-hexatonic', 'blues'],
  dominant: ['mixolydian', 'bebop-dominant', 'lydian-dominant', 'altered', 'half-whole', 'mixolydian-b6', 'phrygian-dominant', 'whole-tone', 'dominant-pentatonic', 'mixolydian-b2', 'major-blues'],
  sus: ['mixolydian', 'dorian', 'suspended-pentatonic', 'minor-pentatonic', 'dorian-b2', 'phrygian', 'bebop-dominant'],
  'half-diminished': ['locrian-n2', 'locrian', 'locrian-n6', 'dorian-b5'],
  diminished: ['whole-half', 'ultralocrian', 'locrian', 'locrian-bb7'],
  'minor-major': ['melodic-minor', 'harmonic-minor', 'bebop-melodic-minor', 'lydian-b3', 'hungarian-minor'],
  augmented: ['whole-tone', 'augmented', 'lydian-augmented', 'ionian-s5'],
  power: ['mixolydian', 'aeolian', 'dorian', 'minor-pentatonic', 'ionian', 'phrygian', 'blues'],
};

/** "Colour" scales played over a chord despite clashing with a chord tone (e.g. blues over a dominant). */
const COLOUR: Partial<Record<ChordKind, readonly string[]>> = {
  dominant: ['blues', 'minor-pentatonic'],
  major: ['blues'],
};

export type DegreeRole = 'chord' | 'tension' | 'avoid';

export interface ScaleDegree {
  readonly note: Note;
  /** Interval from the chord root; non-chord degrees are named as tensions (9, 11, 13). */
  readonly interval: Interval;
  readonly label: string;
  readonly role: DegreeRole;
}

export interface ScaleChoice {
  readonly scale: Scale;
  readonly root: Note;
  readonly degrees: readonly ScaleDegree[];
  /** The scale matches the key's own notes (diatonic choice). */
  readonly inKey: boolean;
  /** Played for colour: doesn't contain every chord tone. */
  readonly colour: boolean;
}

export interface SuggestOptions {
  /** Prefer the scale that fits the key (e.g. Dm7 in C → dorian, Em7 in C → phrygian). */
  key?: Key;
  /** Append every other scale that contains the chord tones. */
  all?: boolean;
}

/** Chord tones a scale must contain: all of them except an unaltered 5th, which is often omitted. */
function requiredPcs(chord: Chord): number[] {
  return chord.intervals.filter((iv) => intervalName(iv) !== '5').map(intervalPc);
}

function containsAll(scale: Scale, rel: number[]): boolean {
  const set = scalePcs(0, scale);
  return rel.every((pc) => set.has(pc));
}

export function suggestScales(chord: Chord, opts: SuggestOptions = {}): ScaleChoice[] {
  const rootPc = pitchClass(chord.root);
  const req = requiredPcs(chord);
  const fits = (s: Scale) => containsAll(s, req);

  const picked: { scale: Scale; colour: boolean }[] = [];
  const seen = new Set<string>();
  const push = (scale: Scale, colour: boolean) => {
    if (seen.has(scale.id)) return;
    seen.add(scale.id);
    picked.push({ scale, colour });
  };
  for (const id of RANKING[chord.kind]) {
    const s = getScale(id);
    if (fits(s)) push(s, false);
  }
  for (const id of COLOUR[chord.kind] ?? []) {
    const s = getScale(id);
    push(s, !fits(s));
  }
  if (opts.all) {
    const rest = SCALES.filter((s) => !seen.has(s.id) && fits(s));
    rest.sort((a, b) => Math.abs(a.intervals.length - 7) - Math.abs(b.intervals.length - 7));
    rest.forEach((s) => push(s, false));
  }

  // Key sets are in priority order (minor: natural, harmonic, melodic). The best in-key scale moves to the front.
  const keySets = opts.key ? keyScaleSets(opts.key) : [];
  const sameSet = (a: Set<number>, b: Set<number>) => a.size === b.size && [...a].every((p) => b.has(p));
  const keyRank = (s: Scale) => {
    const pcs = scalePcs(rootPc, s);
    return keySets.findIndex((k) => sameSet(k, pcs));
  };
  const choices = picked.map(({ scale, colour }) => ({ scale, colour, rank: colour ? -1 : keyRank(scale) }));
  let best = -1;
  choices.forEach((c, i) => {
    if (c.rank >= 0 && (best < 0 || c.rank < choices[best]!.rank)) best = i;
  });
  if (best > 0) choices.unshift(...choices.splice(best, 1));

  return choices.map(({ scale, colour, rank }) => ({
    scale,
    colour,
    inKey: rank >= 0,
    root: chord.root,
    degrees: describe(chord, scale),
  }));
}

/** Classify each scale note against the chord: chord tone, available tension, or avoid note. */
export function describe(chord: Chord, scale: Scale): ScaleDegree[] {
  return describeOn(chord, chord.root, scale);
}

/** Same as describe, for a scale built on any root (e.g. a key-wide scale over one chord). */
export function describeOn(chord: Chord, root: Note, scale: Scale): ScaleDegree[] {
  const chordPcs = new Set(chordNotes(chord).map(pitchClass));
  const rootPc = pitchClass(chord.root);
  const isDominant = chord.kind === 'dominant';
  return scaleNotes(root, scale).map((note) => {
    const pc = pitchClass(note);
    const raw = intervalBetween(chord.root, note);
    if (chordPcs.has(pc)) {
      const iv = chord.intervals.find((c) => mod(rootPc + intervalPc(c), 12) === pc) ?? raw;
      return { note, interval: iv, label: intervalName(iv), role: 'chord' as const };
    }
    const iv = asTension(raw);
    const rel = mod(pc - rootPc, 12);
    let avoid = chordPcs.has(mod(pc - 1, 12)) && !(isDominant && rel === 1);
    // A major 3rd fights a sus4.
    if (chord.kind === 'sus' && rel === 4) avoid = true;
    return { note, interval: iv, label: intervalName(iv), role: avoid ? ('avoid' as const) : ('tension' as const) };
  });
}
