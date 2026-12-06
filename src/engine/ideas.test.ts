import { describe, expect, it } from 'vitest';
import { getProgression } from '../content/library';
import { parseChart } from '../content/chart';
import { IdeasEngine, findAreas, ideaName } from './ideas';

const chart = (body: string, key = 'C') => parseChart('t', `title: T\nkey: ${key}\n\n${body}`);

describe('local areas', () => {
  it('finds ii–V–I, ii–V and V–I', () => {
    const labels = (c: ReturnType<typeof chart>) => findAreas(c).map((a) => a.label);
    expect(labels(chart('| Dm7 | G7 | Cmaj7 | % |'))).toContain('ii–V–I in C major');
    expect(labels(chart('| Em7b5 | A7b9 | Dm7 | % |', 'F'))).toContain('ii–V–I in D minor');
    expect(labels(chart('| Cmaj7 | A7 | Dm7 | G7 |'))).toEqual(expect.arrayContaining(['V–I in D minor', 'ii–V–I in C major']));
    expect(labels(chart('| Dm7 | Db7 | Cmaj7 | % |'))).toEqual(['ii–♭II7–I in C major']);
  });
  it('finds the inner ii–V–Is of the bird blues', () => {
    const labels = findAreas(getProgression('blues-bird')!).map((a) => a.label);
    expect(labels).toEqual(expect.arrayContaining(['ii–V–I in D minor', 'ii–V–I in B♭ major']));
  });
});

describe('ideas', () => {
  const engine = new IdeasEngine();
  it('gives chord, section and form ideas', () => {
    const c = getProgression('blues-bird')!;
    const bar1 = c.bars[1]!; // Em7b5 A7b9
    const ideas = engine.ideas(c, 1, bar1.chords[0]!);
    expect(ideas.chord.length).toBeGreaterThan(0);
    expect(ideas.section?.area.label).toBe('ii–V–I in D minor');
    expect(ideas.section!.ideas.map((i) => ideaName(i, false))[0]).toMatch(/^D (Harmonic minor|Aeolian)/);
    expect(ideas.form).toHaveLength(3);
  });
  it('picks a sensible scale for a whole major ii–V–I', () => {
    const ideas = engine.ideas(getProgression('major-ii-v-i')!, 0, getProgression('major-ii-v-i')!.bars[0]!.chords[0]!);
    expect(ideaName(ideas.form[0]!, false)).toBe('C Ionian');
  });
  it('covers a blues with a dominant-friendly scale', () => {
    const c = getProgression('blues-basic')!;
    const names = engine.ideas(c, 0, c.bars[0]!.chords[0]!).form.map((i) => ideaName(i, false));
    expect(names.some((n) => /^A (Mixolydian|Bebop dominant|Major blues|Blues)/.test(n))).toBe(true);
  });
});
