import type { Chord } from '../theory/chords';
import { intervalPc } from '../theory/intervals';
import { mod } from '../theory/notes';
import type { Scale } from '../theory/scales';
import { bassPc, nearest, rootPc, scaleMidiPcs } from './harmony';

export const BASS_LO = 28; // E1
export const BASS_HI = 52; // E3

/**
 * A walking line for one chord: starts on the bass note, moves through chord and scale
 * tones, and ends on an approach note into the next chord.
 */
export function walk(
  chord: Chord,
  scale: Scale | null,
  nextBassPc: number,
  beats: number,
  prev: number | undefined,
  rng: () => number,
): number[] {
  const ref = prev === undefined ? 38 : prev * 0.6 + 38 * 0.4;
  const first = nearest(bassPc(chord), ref, BASS_LO + 3, BASS_HI - 5);
  if (beats <= 1) return [first];

  const target = nearest(nextBassPc, first + (rng() - 0.5) * 6, BASS_LO, BASS_HI);
  const chordPcs = new Set(chord.intervals.map((iv) => mod(rootPc(chord) + intervalPc(iv), 12)));
  const scalePcs = scaleMidiPcs(chord, scale);

  const r = rng();
  let approach: number;
  if (r < 0.45) approach = target + (rng() < 0.5 ? 1 : -1);
  else if (r < 0.75) {
    // Diatonic step into the target from the side we're coming from.
    const dir = first <= target ? -1 : 1;
    approach = target + dir;
    while (!scalePcs.has(mod(approach, 12)) && Math.abs(approach - target) < 3) approach += dir;
  } else approach = target + (rng() < 0.5 ? 7 : -5);
  if (approach < BASS_LO || approach > BASS_HI) approach = target + (approach < BASS_LO ? 1 : -1);

  const notes = [first];
  for (let i = 1; i < beats - 1; i++) {
    const desired = first + ((approach - first) * i) / (beats - 1);
    const pool = i % 2 === 0 ? chordPcs : scalePcs;
    let best = notes.at(-1)!;
    let bestScore = Infinity;
    for (let m = BASS_LO; m <= BASS_HI; m++) {
      if (!pool.has(mod(m, 12)) || m === notes.at(-1)) continue;
      const score = Math.abs(m - desired) + rng() * 2.5;
      if (score < bestScore) {
        bestScore = score;
        best = m;
      }
    }
    notes.push(best);
  }
  if (approach === notes.at(-1)) approach = target + 1 === notes.at(-1) ? target - 1 : target + 1;
  notes.push(approach);
  return notes;
}
