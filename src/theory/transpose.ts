import { splitChordSymbol } from './chords';
import { addInterval, intervalBetween } from './intervals';
import { noteName, parseNote, simplify, type Note } from './notes';

/** Move a note from one key to another, keeping its function (♭7 of C → ♭7 of E). */
export function transposeNote(n: Note, from: Note, to: Note): Note {
  return simplify(addInterval(to, intervalBetween(from, n)));
}

export function transposeChordSymbol(symbol: string, from: Note, to: Note): string {
  const { root, quality, bass } = splitChordSymbol(symbol);
  const move = (s: string) => noteName(transposeNote(parseNote(s), from, to));
  return move(root) + quality + (bass ? '/' + move(bass) : '');
}
