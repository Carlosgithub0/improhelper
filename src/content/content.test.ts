import { describe, expect, it } from 'vitest';
import { parseChart, transposeChart, chartBeats } from './chart';
import { PROGRESSIONS } from './library';
import { parseKey, keyName } from '../theory/keys';

const chart = (body: string, head = 'title: T\nkey: C') => parseChart('t', `${head}\n\n${body}`);
const flat = (c: ReturnType<typeof chart>) =>
  c.bars.map((b) => b.chords.map((x) => `${x.symbol}:${x.beats}`).join(' ')).join(' | ');

describe('chart parser', () => {
  it('splits bars evenly and repeats with %', () => {
    expect(flat(chart('| Dm7 G7 | Cmaj7 | % |'))).toBe('Dm7:2 G7:2 | Cmaj7:4 | Cmaj7:4');
  });
  it('holds chords with dots, including across the barline', () => {
    expect(flat(chart('| C . . G7 | . Am . . |'))).toBe('C:3 G7:1 | G7:1 Am:3');
  });
  it('reads odd meters and groupings', () => {
    const c = chart('| Em9 | Ebm7 . . . . Bbm7 . |', 'title: T\nkey: Em\ntime: 7/8');
    expect(c.groups).toEqual([2, 2, 3]);
    expect(flat(c)).toBe('Em9:7 | Ebm7:5 Bbm7:2');
    expect(chart('| C |', 'title: T\nkey: C\ntime: 5/4\ngroups: 2+3').groups).toEqual([2, 3]);
  });
  it('reads sections, N.C., scale overrides and comments', () => {
    const c = chart('# intro\n[A] | Dm7{dorian} | N.C. |  # comment\n[B] | F#m7 C7#9 |');
    expect(c.bars[0]!.section).toBe('A');
    expect(c.bars[0]!.chords[0]!.scale).toBe('dorian');
    expect(c.bars[1]!.chords[0]!.chord).toBeNull();
    expect(c.bars[2]!.section).toBe('B');
    expect(flat(c)).toBe('Dm7:4 | N.C.:4 | F#m7:2 C7#9:2');
  });
  it('reports errors with file and line', () => {
    expect(() => chart('| C G Am |')).toThrow(/t:4: .*don't divide/);
    expect(() => chart('| Cxyz |')).toThrow(/t:4: Unrecognized/);
    expect(() => chart('| C{nope} |')).toThrow(/unknown scale/);
    expect(() => chart('| C |', 'title: T\nkey: C\nstyles: polka')).toThrow(/unknown style/);
    expect(() => chart('| C |', 'title: T')).toThrow(/missing "key"/);
    expect(() => chart('| C |', 'title: T\nkey: C\ntime: 7/8\ngroups: 3+3')).toThrow(/add up to 7/);
  });
  it('transposes a chart', () => {
    const c = transposeChart(chart('| Dm7 | G7 | Cmaj7 | Bb7/D |'), parseKey('Eb'));
    expect(keyName(c.key)).toBe('Eb');
    expect(flat(c)).toBe('Fm7:4 | Bb7:4 | Ebmaj7:4 | Db7/F:4');
  });
});

describe('progression library', () => {
  it('loads every chart in content/progressions', () => {
    expect(PROGRESSIONS.length).toBeGreaterThanOrEqual(10);
  });
  it.each(PROGRESSIONS.map((c) => [c.id, c] as const))('%s is well formed', (_, c) => {
    expect(c.styles.length).toBeGreaterThan(0);
    for (const bar of c.bars) expect(bar.chords.reduce((n, x) => n + x.beats, 0)).toBe(c.time.beats);
    expect(chartBeats(c)).toBe(c.bars.length * c.time.beats);
  });
  it('rhythm changes is 32 bars', () => {
    expect(PROGRESSIONS.find((c) => c.id === 'rhythm-changes')!.bars).toHaveLength(32);
  });
});
