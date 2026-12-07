import { describe, expect, it } from 'vitest';
import {
  SCALES,
  addInterval,
  alterations,
  romanNumeral,
  scaleSevenths,
  cycleKeys,
  findScale,
  getScale,
  intervalBetween,
  intervalName,
  keyName,
  noteName,
  parseChord,
  parseInterval,
  parseKey,
  parseNote,
  pitchClass,
  scaleNotes,
  scalePcs,
  simplify,
  suggestScales,
  transposeChordSymbol,
  type Scale,
} from './index';

const n = parseNote;
const names = (ns: { letter: string; acc: number }[]) => ns.map((x) => noteName(x as never)).join(' ');

describe('notes', () => {
  it('parses and names notes', () => {
    expect(noteName(n('F#'))).toBe('F#');
    expect(noteName(n('Bbb'))).toBe('Bbb');
    expect(noteName(n('C♯'))).toBe('C#');
    expect(noteName(n('Fx'))).toBe('F##');
    expect(noteName(n('Eb'), true)).toBe('E♭');
    expect(() => n('H')).toThrow();
  });
  it('computes pitch classes', () => {
    expect(pitchClass(n('C'))).toBe(0);
    expect(pitchClass(n('B#'))).toBe(0);
    expect(pitchClass(n('Cb'))).toBe(11);
  });
  it('simplifies double accidentals', () => {
    expect(noteName(simplify(n('Ebb')))).toBe('D');
    expect(noteName(simplify(n('Cbb')))).toBe('Bb');
    expect(noteName(simplify(n('E##')))).toBe('F#');
    expect(noteName(simplify(n('Bb')))).toBe('Bb');
  });
});

describe('intervals', () => {
  it('parses and names intervals', () => {
    for (const s of ['1', 'b2', '#2', '3', '#4', 'b5', 'b6', 'bb7', 'b9', '#9', '#11', 'b13', '13']) {
      expect(intervalName(parseInterval(s))).toBe(s);
    }
    expect(parseInterval('b9').semis).toBe(13);
  });
  it('adds intervals with correct spelling', () => {
    expect(noteName(addInterval(n('C'), parseInterval('b3')))).toBe('Eb');
    expect(noteName(addInterval(n('E'), parseInterval('#9')))).toBe('F##');
    expect(noteName(addInterval(n('Db'), parseInterval('b7')))).toBe('Cb');
    expect(noteName(addInterval(n('B'), parseInterval('b9')))).toBe('C');
  });
  it('measures intervals between notes', () => {
    expect(intervalName(intervalBetween(n('C'), n('Bb')))).toBe('b7');
    expect(intervalName(intervalBetween(n('B'), n('C')))).toBe('b2');
    expect(intervalName(intervalBetween(n('C'), n('F#')))).toBe('#4');
    expect(intervalName(intervalBetween(n('C'), n('Gb')))).toBe('b5');
  });
});

describe('chord parser', () => {
  const cases: [string, string, string][] = [
    ['C', 'major', '1 3 5'],
    ['Cm', 'minor', '1 b3 5'],
    ['C-', 'minor', '1 b3 5'],
    ['Cmaj7', 'major', '1 3 5 7'],
    ['CΔ', 'major', '1 3 5 7'],
    ['CM7', 'major', '1 3 5 7'],
    ['Cmaj9', 'major', '1 3 5 7 9'],
    ['Cmaj7#11', 'major', '1 3 5 7 9 #11'.replace('9 ', '')],
    ['Cmaj13', 'major', '1 3 5 7 9 13'],
    ['C6', 'major', '1 3 5 6'],
    ['C6/9', 'major', '1 3 5 6 9'],
    ['Cadd9', 'major', '1 3 5 9'],
    ['Cm7', 'minor', '1 b3 5 b7'],
    ['C-7', 'minor', '1 b3 5 b7'],
    ['Cm9', 'minor', '1 b3 5 b7 9'],
    ['Cm11', 'minor', '1 b3 5 b7 9 11'],
    ['Cm13', 'minor', '1 b3 5 b7 9 11 13'],
    ['Cm6', 'minor', '1 b3 5 6'],
    ['CmMaj7', 'minor-major', '1 b3 5 7'],
    ['Cm(maj7)', 'minor-major', '1 b3 5 7'],
    ['C-Δ7', 'minor-major', '1 b3 5 7'],
    ['C7', 'dominant', '1 3 5 b7'],
    ['C9', 'dominant', '1 3 5 b7 9'],
    ['C13', 'dominant', '1 3 5 b7 9 13'],
    ['C11', 'sus', '1 4 5 b7 9'],
    ['C7b9', 'dominant', '1 b9 3 5 b7'.split(' ').sort().join(' ')],
    ['C7#9', 'dominant', '1 3 5 b7 #9'],
    ['C7(b9,b13)', 'dominant', '1 3 5 b7 b9 b13'],
    ['C7#11', 'dominant', '1 3 5 b7 #11'],
    ['C13b9', 'dominant', '1 3 5 b7 b9 13'],
    ['C7alt', 'dominant', '1 3 b7 #9 b13'],
    ['C7#5', 'dominant', '1 3 #5 b7'],
    ['C+7', 'dominant', '1 3 #5 b7'],
    ['C7sus4', 'sus', '1 4 5 b7'],
    ['C9sus4', 'sus', '1 4 5 b7 9'],
    ['C13sus4', 'sus', '1 4 5 b7 9 13'],
    ['Csus', 'sus', '1 4 5'],
    ['Csus2', 'sus', '1 2 5'],
    ['Cm7b5', 'half-diminished', '1 b3 b5 b7'],
    ['Cø', 'half-diminished', '1 b3 b5 b7'],
    ['Cø7', 'half-diminished', '1 b3 b5 b7'],
    ['Cdim', 'diminished', '1 b3 b5'],
    ['Co7', 'diminished', '1 b3 b5 bb7'],
    ['Cdim7', 'diminished', '1 b3 b5 bb7'],
    ['C+', 'augmented', '1 3 #5'],
    ['Caug', 'augmented', '1 3 #5'],
    ['Cmaj7#5', 'major', '1 3 #5 7'],
    ['C5', 'power', '1 5'],
  ];
  const sorted = (s: string) =>
    s
      .split(' ')
      .map(parseInterval)
      .sort((a, b) => a.semis - b.semis)
      .map(intervalName)
      .join(' ');
  it.each(cases)('%s', (sym, kind, ivs) => {
    const c = parseChord(sym);
    expect(c.kind).toBe(kind);
    expect(c.intervals.map(intervalName).join(' ')).toBe(sorted(ivs));
  });
  it('handles roots and slash basses', () => {
    const c = parseChord('Ebm7/Db');
    expect(noteName(c.root)).toBe('Eb');
    expect(noteName(c.bass!)).toBe('Db');
    expect(c.kind).toBe('minor');
    expect(parseChord('D/C').bass && noteName(parseChord('D/C').bass!)).toBe('C');
  });
  it('rejects nonsense', () => {
    expect(() => parseChord('Cxyz')).toThrow(/Unrecognized/);
    expect(() => parseChord('H7')).toThrow();
  });
});

describe('scales', () => {
  it('has unique ids', () => {
    expect(new Set(SCALES.map((s) => s.id)).size).toBe(SCALES.length);
  });
  it('7-note scales use each letter once (except altered, spelled b9 #9 by convention)', () => {
    for (const s of SCALES.filter((x) => x.intervals.length === 7 && x.id !== 'altered')) {
      const letters = new Set(scaleNotes(n('C'), s).map((x) => x.letter));
      expect(letters.size, s.id).toBe(7);
    }
  });
  it('modes are rotations of their parent scale', () => {
    const families = new Map<string, Scale[]>();
    for (const s of SCALES) if (s.mode !== null) families.set(s.family, [...(families.get(s.family) ?? []), s]);
    for (const [family, modes] of families) {
      const parent = modes.find((m) => m.mode === 1)!;
      const parentPcs = parent.intervals.map((iv) => iv.semis % 12);
      for (const m of modes) {
        const offset = parentPcs[m.mode! - 1]!;
        const expected = new Set(parentPcs.map((p) => (p - offset + 12) % 12));
        expect(scalePcs(0, m), `${family} mode ${m.mode}`).toEqual(expected);
      }
    }
  });
  it('spells the altered scale the jazz way', () => {
    expect(names(scaleNotes(n('G'), getScale('altered')))).toBe('G Ab A# B C# Eb F');
  });
  it('finds scales by alias', () => {
    expect(findScale('super locrian')?.id).toBe('altered');
    expect(findScale('Nordestina')?.id).toBe('lydian-dominant');
  });
});

describe('chord–scale suggestions', () => {
  const top = (sym: string, key?: string) => suggestScales(parseChord(sym), { key: key ? parseKey(key) : undefined })[0]!.scale.id;
  it('picks sensible defaults', () => {
    expect(top('Cmaj7')).toBe('ionian');
    expect(top('Cmaj7#11')).toBe('lydian');
    expect(top('Dm7')).toBe('dorian');
    expect(top('G7')).toBe('mixolydian');
    expect(top('G7alt')).toBe('altered');
    expect(top('G7#11')).toBe('lydian-dominant');
    expect(top('G7b9')).toBe('altered');
    expect(top('G13b9')).toBe('half-whole');
    expect(top('E7b9b13')).toBe('altered');
    expect(top('Bm7b5')).toBe('locrian-n2');
    expect(top('Bdim7')).toBe('whole-half');
    expect(top('CmMaj7')).toBe('melodic-minor');
    expect(top('C7#5')).toBe('altered');
    expect(top('C+')).toBe('whole-tone');
    expect(top('G7sus4')).toBe('mixolydian');
    expect(top('Cm6')).toBe('dorian');
  });
  it('uses the key to pick the diatonic mode', () => {
    expect(top('Em7', 'C')).toBe('phrygian');
    expect(top('Am7', 'C')).toBe('aeolian');
    expect(top('Fmaj7', 'C')).toBe('lydian');
    expect(top('Bm7b5', 'C')).toBe('locrian');
    expect(top('E7', 'Am')).toBe('phrygian-dominant');
    expect(top('Dm7b5', 'Cm')).toBe('locrian');
  });
  it('never suggests a scale missing a required chord tone', () => {
    const c = parseChord('G13');
    const ids = suggestScales(c, { all: true }).filter((x) => !x.colour).map((x) => x.scale.id);
    expect(ids).not.toContain('altered');
    expect(ids).toContain('mixolydian');
  });
  it('classifies chord tones, tensions and avoid notes', () => {
    const roles = (sym: string, id: string) => {
      const choice = suggestScales(parseChord(sym), { all: true }).find((x) => x.scale.id === id)!;
      return choice.degrees.map((d) => `${d.label}:${d.role[0]}`).join(' ');
    };
    expect(roles('Cmaj7', 'ionian')).toBe('1:c 9:t 3:c 11:a 5:c 13:t 7:c');
    expect(roles('G7', 'mixolydian')).toBe('1:c 9:t 3:c 11:a 5:c 13:t b7:c');
    expect(roles('G7alt', 'altered')).toBe('1:c b9:t #9:c 3:c #11:t b13:c b7:c');
    expect(roles('Am7', 'aeolian')).toBe('1:c 9:t b3:c 11:t 5:c b13:a b7:c');
    expect(roles('G7sus4', 'mixolydian')).toBe('1:c 9:t 3:a 4:c 5:c 13:t b7:c');
  });
});

describe('keys and transposition', () => {
  it('parses keys', () => {
    expect(keyName(parseKey('F#m'))).toBe('F#m');
    expect(keyName(parseKey('Bb major'))).toBe('Bb');
    expect(keyName(parseKey('C minor'))).toBe('Cm');
  });
  it('cycles through 12 keys', () => {
    expect(cycleKeys(parseKey('C'), 'fourths').map((k) => keyName(k)).join(' ')).toBe('C F Bb Eb Ab Db Gb B E A D G');
    expect(cycleKeys(parseKey('Am'), 'chromatic').map((k) => keyName(k))[1]).toBe('Bbm');
  });
  it('transposes chord symbols by function', () => {
    const t = (sym: string, from: string, to: string) => transposeChordSymbol(sym, n(from), n(to));
    expect(t('Bb7', 'C', 'E')).toBe('D7');
    expect(t('F#m7b5', 'C', 'Eb')).toBe('Am7b5');
    expect(t('Dm7/G', 'C', 'Ab')).toBe('Bbm7/Eb');
    expect(t('Ab7', 'C', 'Gb')).toBe('D7');
    expect(t('Cmaj7', 'C', 'F#')).toBe('F#maj7');
  });
});

describe('roman numerals', () => {
  const C = parseKey('C');
  const rn = (s: string, key = C, next?: string) => romanNumeral(parseChord(s), key, next ? parseChord(next) : null);
  it('names diatonic and borrowed chords', () => {
    expect(rn('Dm7')).toBe('IIm7');
    expect(rn('G7', C, 'Cmaj7')).toBe('V7');
    expect(rn('Abmaj7')).toBe('♭VImaj7');
    expect(rn('Bb7', C, 'Cmaj7')).toBe('♭VII7');
    expect(rn('Ebmaj7', parseKey('Cm'))).toBe('♭IIImaj7');
    expect(rn('Dm7b5', parseKey('Cm'))).toBe('IIm7♭5');
  });
  it('names secondary dominants and tritone subs by their target', () => {
    expect(rn('A7', C, 'Dm7')).toBe('V7/ii');
    expect(rn('D7', C, 'G7')).toBe('V7/V');
    expect(rn('Db7', C, 'Cmaj7')).toBe('subV7');
    expect(rn('Eb7', C, 'Dm7')).toBe('subV7/ii');
  });
  it('stacks sevenths on scale degrees', () => {
    expect(scaleSevenths(parseNote('C'), getScale('ionian')).map((c) => c.symbol)).toEqual(['Cmaj7', 'Dm7', 'Em7', 'Fmaj7', 'G7', 'Am7', 'Bm7b5']);
    expect(scaleSevenths(parseNote('A'), getScale('melodic-minor')).map((c) => c.symbol)).toEqual(['AmMaj7', 'Bm7', 'Cmaj7#5', 'D7', 'E7', 'F#m7b5', 'G#m7b5']);
    expect(scaleSevenths(parseNote('C'), getScale('major-pentatonic'))).toEqual([]);
  });
  it('lists alterations from the major scale', () => {
    expect(alterations(getScale('dorian'))).toEqual(['b3', 'b7']);
    expect(alterations(getScale('lydian-dominant'))).toEqual(['#4', 'b7']);
  });
});
