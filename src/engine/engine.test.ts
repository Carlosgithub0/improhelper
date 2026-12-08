import { describe, expect, it } from 'vitest';
import { PROGRESSIONS, getProgression } from '../content/library';
import { STYLE_IDS } from '../content/styles';
import { parseChord } from '../theory/chords';
import { intervalPc } from '../theory/intervals';
import { mod, pitchClass } from '../theory/notes';
import { BASS_HI, BASS_LO, walk } from './bass';
import { barContext, voice, voicingIntervals } from './harmony';
import { getStyle } from './styles';
import { rampedTempo, turnOf } from './player';
import { seededRng, type StyleState } from './types';

const pcs = (sym: string) => {
  const c = parseChord(sym);
  return voicingIntervals(c).sort((a, b) => a - b);
};

describe('voicings', () => {
  it('uses guide tones plus tensions', () => {
    expect(pcs('Dm7')).toEqual([2, 3, 7, 10]); // b3 5 b7 9
    expect(pcs('G7')).toEqual([2, 4, 9, 10]); // 3 b7 9 13
    expect(pcs('Cmaj7')).toEqual([2, 4, 7, 11]); // 3 5 7 9
    expect(pcs('G7alt')).toEqual([3, 4, 8, 10]); // 3 b7 #9 b13
    expect(pcs('G7b9')).toEqual([1, 4, 9, 10]); // 3 b7 b9 13
    expect(pcs('Bm7b5')).toEqual([3, 5, 6, 10]); // b3 b7 b5 11
    expect(pcs('Bdim7')).toEqual([0, 3, 6, 9]);
    expect(pcs('C6')).toEqual([2, 4, 7, 9]);
    expect(pcs('C')).toEqual([0, 4, 7]);
  });
  it('places voicings in range with smooth voice leading', () => {
    let prev: number[] | undefined;
    for (const sym of ['Dm7', 'G7', 'Cmaj7', 'A7b9', 'Dm7', 'G7alt', 'Cmaj7']) {
      const v = voice(parseChord(sym), prev);
      expect(Math.min(...v)).toBeGreaterThanOrEqual(50);
      expect(Math.max(...v)).toBeLessThanOrEqual(79);
      if (prev) {
        const move = v.reduce((s, n, i) => s + Math.abs(n - (prev![i] ?? n)), 0) / v.length;
        expect(move, sym).toBeLessThanOrEqual(4);
      }
      prev = v;
    }
  });
});

describe('walking bass', () => {
  it('starts on the root, stays in range, and approaches the next chord by step or fifth', () => {
    const rng = seededRng(1);
    let prev: number | undefined;
    for (let i = 0; i < 200; i++) {
      const c = parseChord(['Dm7', 'G7', 'Cmaj7', 'F#m7b5', 'Bb7'][i % 5]!);
      const next = parseChord(['G7', 'Cmaj7', 'F#m7b5', 'Bb7', 'Dm7'][i % 5]!);
      const line = walk(c, null, pitchClass(next.root), 4, prev, rng);
      expect(line).toHaveLength(4);
      expect(mod(line[0]!, 12)).toBe(pitchClass(c.root));
      for (const m of line) {
        expect(m).toBeGreaterThanOrEqual(BASS_LO);
        expect(m).toBeLessThanOrEqual(BASS_HI);
      }
      const gap = mod(pitchClass(next.root) - mod(line[3]!, 12), 12);
      expect([1, 11, 2, 10, 5, 7, 3, 9]).toContain(gap);
      prev = line[3];
    }
  });
  it('uses the slash bass note', () => {
    const line = walk(parseChord('Bb7/D'), null, 0, 2, undefined, seededRng(2));
    expect(mod(line[0]!, 12)).toBe(2);
  });
});

describe('styles', () => {
  it.each(STYLE_IDS)('%s generates sane events for every chart', (id) => {
    const style = getStyle(id);
    for (const chart of PROGRESSIONS) {
      const state: StyleState = {};
      const rng = seededRng(7);
      for (let b = 0; b < chart.bars.length; b++) {
        const ev = style.bar(barContext(chart, b, 0, chart.tempo, rng), state);
        expect(ev.length).toBeGreaterThan(0);
        for (const e of ev) {
          expect(e.at, `${chart.id} bar ${b}`).toBeGreaterThanOrEqual(0);
          expect(e.at).toBeLessThan(chart.time.beats);
          expect(e.vel).toBeGreaterThan(0);
          expect(e.vel).toBeLessThanOrEqual(1);
          if (e.part === 'drums') expect(e.drum).toBeDefined();
          else for (const m of e.midi!) expect(m).toBeGreaterThanOrEqual(BASS_LO);
        }
      }
    }
  });
  it('swing bass plays chord roots on the downbeat of each chord', () => {
    const chart = getProgression('major-ii-v-i')!;
    const ev = getStyle('swing').bar(barContext(chart, 0, 0, 140, seededRng(3)), {});
    const first = ev.find((e) => e.part === 'bass' && e.at === 0)!;
    expect(mod(first.midi![0]!, 12)).toBe(2); // D
  });
  it('harmony notes belong to the chord or its tensions', () => {
    const chart = getProgression('blues-jazz')!;
    const style = getStyle('swing');
    const state: StyleState = {};
    for (let b = 0; b < chart.bars.length; b++) {
      const ctx = barContext(chart, b, 0, 150, seededRng(b));
      for (const e of style.bar(ctx, state).filter((x) => x.part === 'harmony')) {
        const seg = ctx.segments.find((s) => e.at >= s.start && e.at < s.start + s.beats)!;
        const c = seg.chord.chord!;
        const allowed = new Set(voicingIntervals(c).map((r) => mod(pitchClass(c.root) + r, 12)));
        for (const m of e.midi!) expect(allowed.has(mod(m, 12))).toBe(true);
      }
    }
    void intervalPc;
  });
});

describe('tempo ramp', () => {
  it('speeds up after every N choruses and stops at the ceiling', () => {
    const ramp = { step: 5, every: 2, max: 132 };
    expect(rampedTempo(120, null, 0)).toBe(120);
    expect(rampedTempo(120, ramp, 0)).toBe(120); // after chorus 1: not yet
    expect(rampedTempo(120, ramp, 1)).toBe(125); // after chorus 2
    expect(rampedTempo(130, ramp, 3)).toBe(132); // capped
    expect(rampedTempo(132, ramp, 5)).toBe(132);
  });
});

describe('trading', () => {
  it('alternates band and you every N bars, band first', () => {
    const t = { bars: 4, backing: 'drums' as const };
    const turns = Array.from({ length: 12 }, (_, i) => turnOf(t, i)[0]).join('');
    expect(turns).toBe('bbbbyyyybbbb');
  });
});
