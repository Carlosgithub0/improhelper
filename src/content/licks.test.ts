import abcjs from 'abcjs';
import { describe, expect, it } from 'vitest';
import { parseChord } from '../theory/chords';
import { lickNotes, lickTimeline } from './lickAudio';
import { LICKS, lickAbc, lickGroups, parseLick } from './licks';

describe('licks', () => {
  it('loads the library, grouped', () => {
    expect(LICKS.length).toBeGreaterThanOrEqual(20);
    expect(lickGroups()[0]!.name).toBe('Major ii–V–I');
    expect(lickGroups().flatMap((g) => g.licks)).toHaveLength(LICKS.length);
  });

  it('rejects a lick without its ABC part', () => {
    expect(() => parseLick('x', 'title: X\ncontext: Blues\nkey: C')).toThrow(/---/);
  });

  for (const lick of LICKS) {
    it(`${lick.id}: parses cleanly, bars add up, chords sit on notes`, () => {
      const [tune] = abcjs.parseOnly(lickAbc(lick));
      expect(tune!.warnings ?? []).toEqual([]);
      const tl = lickTimeline(tune!);
      const barLen = tune!.getBarLength();
      for (const [i, len] of tl.bars.entries()) expect(len, `bar ${i + 1}`).toBeCloseTo(barLen, 5);
      expect(tl.misplaced).toEqual([]);
      expect(tl.chords.length).toBeGreaterThan(0);
      expect(tl.chords[0]!.start).toBe(0);
      for (const c of tl.chords) expect(() => parseChord(c.symbol)).not.toThrow();
    });
  }

  it('plays transposed, with swing and chords', () => {
    const lick = LICKS.find((l) => l.id === 'ii-v-i-enclosure')!;
    const [tune] = abcjs.parseOnly(lickAbc(lick));
    const tl = lickTimeline(tune!);
    const base = { bpm: 120, swing: false, chords: false, from: lick.key.tonic, to: lick.key.tonic, semis: 0 };
    const plain = lickNotes(tune!, tl, base);
    expect(plain[0]!.midi).toBe(62); // D above middle C
    expect(plain[1]!.t).toBeCloseTo(0.25); // straight eighths at 120
    const up = lickNotes(tune!, tl, { ...base, semis: 2, to: { letter: 'D', acc: 0 } });
    expect(up[0]!.midi).toBe(64);
    const swung = lickNotes(tune!, tl, { ...base, swing: true });
    expect(swung[1]!.t).toBeCloseTo(0.31); // second eighth late
    const withChords = lickNotes(tune!, tl, { ...base, chords: true });
    expect(withChords.filter((n) => n.comp).length).toBeGreaterThanOrEqual(3 * 4);
  });
});
