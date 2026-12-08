import { describe, expect, it } from 'vitest';
import { parseChart } from '../content/chart';
import { PROGRESSIONS } from '../content/library';
import { reharmonize } from './reharm';
import { seededRng } from './types';

const beatsOf = (c: { bars: readonly { chords: readonly { beats: number }[] }[] }) => c.bars.map((b) => b.chords.reduce((s, x) => s + x.beats, 0));

describe('reharmonize', () => {
  it('leaves the chart alone at level 0', () => {
    const c = PROGRESSIONS[0]!;
    expect(reharmonize(c, 0)).toBe(c);
  });

  it('keeps the form: bar count and bar lengths, chords that parse', () => {
    for (const chart of PROGRESSIONS) {
      for (const level of [1, 2, 3] as const) {
        for (let seed = 1; seed <= 20; seed++) {
          const r = reharmonize(chart, level, seededRng(seed));
          expect(r.bars).toHaveLength(chart.bars.length);
          expect(beatsOf(r)).toEqual(beatsOf(chart));
          for (const b of r.bars) for (const cc of b.chords) if (cc.reharm) expect(cc.chord, `${chart.id} ${cc.symbol}`).not.toBeNull();
        }
      }
    }
  });

  it('changes more at higher levels and speeds up the harmony when heavy', () => {
    const chart = PROGRESSIONS.find((c) => c.id === 'rhythm-changes')!;
    const changed = (level: 1 | 2 | 3) => {
      let n = 0;
      let chords = 0;
      for (let seed = 1; seed <= 30; seed++) {
        const r = reharmonize(chart, level, seededRng(seed));
        n += r.bars.flatMap((b) => b.chords).filter((c) => c.reharm).length;
        chords += r.bars.flatMap((b) => b.chords).length;
      }
      return { n, chords };
    };
    const [l1, l2, l3] = [changed(1), changed(2), changed(3)];
    expect(l1.n).toBeGreaterThan(0);
    expect(l2.n).toBeGreaterThan(l1.n);
    expect(l3.chords).toBeGreaterThan(l1.chords);
  });

  it('spells new roots plainly and can play Coltrane changes into a I', () => {
    const chart = parseChart('t', 'title: T\nkey: C\n| Dm7 | G7 | Cmaj7 | % |');
    const seen = new Set<string>();
    for (let seed = 1; seed <= 200; seed++) {
      const r = reharmonize(chart, 3, seededRng(seed));
      for (const b of r.bars) for (const c of b.chords) seen.add(c.symbol);
    }
    expect([...seen].some((s) => /^(Fb|Cb|E#|B#)/.test(s))).toBe(false);
    expect(seen).toContain('Abmaj7');
    expect(seen).toContain('Db7'); // tritone sub of G7 or approach into C
    expect(seen).toContain('Eb7');
  });
});
