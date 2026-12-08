import { walk } from '../bass';
import { bassPc, voice } from '../harmony';
import { scaleIn } from '../keyAnalysis';
import { pick, type BarContext, type NoteEvent, type Style, type StyleState } from '../types';

/** Swing ratio: triplet feel at medium tempos, straighter as it gets faster. */
export const swingRatio = (tempo: number): number => (tempo >= 240 ? 0.58 : tempo >= 180 ? 0.62 : 0.66);

/** Comping rhythms by chord length: [beat, on the swung "&"? (0/1), length in beats]. */
type Hits = readonly (readonly [number, number, number])[];
const COMP_4: readonly Hits[] = [
  [[0, 0, 1.5]],
  [[0, 0, 0.6], [1, 1, 0.6]],
  [[1, 1, 1.4]],
  [[1, 0, 0.6], [2, 1, 0.8]],
  [[0, 0, 0.5], [2, 1, 1.2]],
  [[2, 1, 0.7]],
  [[0, 1, 0.6], [2, 0, 0.6]],
  [],
];
const COMP_2: readonly Hits[] = [[[0, 0, 0.9]], [[0, 1, 0.8]], [[0, 0, 0.5], [1, 1, 0.5]], [[1, 0, 0.6]]];

export function swingBar(ctx: BarContext, state: StyleState, opts: { walking: boolean; brushes?: boolean } = { walking: true }): NoteEvent[] {
  const ev: NoteEvent[] = [];
  const beats = ctx.chart.time.beats;
  const sw = swingRatio(ctx.tempo);
  const { rng } = ctx;

  // Drums: ride "spang-a-lang", hi-hat on 2 and 4, feathered kick.
  // In 3/4 (jazz waltz): ride "1, 2-and, 3", hi-hat on 2 and 3.
  const waltz = beats === 3;
  for (let b = 0; b < beats; b++) {
    const backbeat = waltz ? b > 0 : b % 2 === 1;
    ev.push({ part: 'drums', drum: 'ride', at: b, dur: 1, vel: backbeat ? 0.8 : 0.68 });
    if (waltz ? b === 1 : backbeat) ev.push({ part: 'drums', drum: 'ride', at: b + sw, dur: 0.5, vel: 0.5 });
    if (backbeat) ev.push({ part: 'drums', drum: 'hatFoot', at: b, dur: 0.2, vel: 0.65 });
    ev.push({ part: 'drums', drum: 'kick', at: b, dur: 0.3, vel: 0.12 });
    if (rng() < 0.1) ev.push({ part: 'drums', drum: 'snare', at: b + sw, dur: 0.2, vel: 0.22 + rng() * 0.15 });
  }
  if (ctx.isFormStart && ctx.chorus > 0) ev.push({ part: 'drums', drum: 'crash', at: 0, dur: 2, vel: 0.55 });
  if (ctx.isSectionEnd && rng() < 0.7) {
    // A short fill on the last beat: snare triplet, kick on the "a".
    const b = beats - 1;
    [0, 1 / 3, 2 / 3].forEach((t, i) => ev.push({ part: 'drums', drum: 'snare', at: b + t, dur: 0.2, vel: 0.35 + i * 0.12 }));
    ev.push({ part: 'drums', drum: 'kick', at: b + sw, dur: 0.3, vel: 0.4 });
  }

  for (const seg of ctx.segments) {
    const chord = seg.chord.chord;
    if (!chord) continue;
    const scale = scaleIn(seg.chord, ctx.chart);
    const isLast = seg.start + seg.beats >= beats;
    const nextChord = isLast ? ctx.nextChord.chord : ctx.segments[ctx.segments.indexOf(seg) + 1]!.chord.chord;
    const nextPc = nextChord ? bassPc(nextChord) : bassPc(chord);

    // Bass.
    if (opts.walking) {
      const line = walk(chord, scale, nextPc, seg.beats, state.lastBass, rng);
      line.forEach((m, i) => ev.push({ part: 'bass', midi: [m], at: seg.start + i, dur: 0.95, vel: i === 0 ? 0.85 : 0.72 }));
      state.lastBass = line.at(-1);
    } else {
      const line = walk(chord, scale, nextPc, Math.min(seg.beats, 2), state.lastBass, rng);
      const half = seg.beats / line.length;
      line.forEach((m, i) => ev.push({ part: 'bass', midi: [m], at: seg.start + i * half, dur: half * 0.95, vel: 0.78 }));
      state.lastBass = line.at(-1);
    }

    // Comping.
    const notes = voice(chord, state.lastVoicing);
    state.lastVoicing = notes;
    const bank: readonly Hits[] = seg.beats >= 4 ? COMP_4 : seg.beats >= 2 ? COMP_2 : [[[0, 0, 0.8]]];
    for (const [beat, off, len] of pick(rng, bank)) {
      const at = seg.start + beat + (off ? sw : 0);
      if (at >= seg.start + seg.beats) continue;
      ev.push({ part: 'harmony', midi: notes, at, dur: len, vel: 0.42 + rng() * 0.15 });
    }
  }
  return ev;
}

export const swing: Style = {
  id: 'swing',
  name: 'Swing',
  sounds: { harmony: 'piano', bass: 'upright' },
  bar: (ctx, state) => swingBar(ctx, state),
};
