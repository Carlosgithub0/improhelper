import { describe, expect, it } from 'vitest';
import { parseChart } from '../content/chart';
import { scaleIn } from './keyAnalysis';

const scales = (text: string) => {
  const chart = parseChart('t', text);
  const out: Record<string, string> = {};
  for (const bar of chart.bars) for (const cc of bar.chords) out[cc.symbol] = scaleIn(cc, chart)?.id ?? '';
  return out;
};

describe('local key analysis', () => {
  it('hears a secondary dominant in the key it resolves to', () => {
    const s = scales('title: t\nkey: C\n| Cmaj7 A7 | Dm7 G7 |');
    expect(s['A7']).toBe('phrygian-dominant');
    expect(s['Dm7']).toBe('dorian');
    expect(s['G7']).toBe('mixolydian');
  });
  it('gives a tritone sub lydian dominant', () => {
    expect(scales('title: t\nkey: Cm\n| Cm7 | Ab7 G7 | Cm7 |')['Ab7']).toBe('lydian-dominant');
  });
  it('treats a tonicized chord as the local tonic', () => {
    // Bb7 → Ebmaj7 in Bb: Ebmaj7 is the local I (ionian), not IV (lydian).
    expect(scales('title: t\nkey: Bb\n| Bbmaj7 | Bb7 | Ebmaj7 | Edim7 |')['Ebmaj7']).toBe('ionian');
    expect(scales('title: t\nkey: Bb\n| Bbmaj7 | Ebmaj7 | Bbmaj7 |')['Ebmaj7']).toBe('lydian');
  });
  it('keeps a minor ii dorian inside a minor cadence', () => {
    expect(scales('title: t\nkey: F\n| Em7 A7 | Dm7 |')['Em7']).toBe('dorian');
  });
});
