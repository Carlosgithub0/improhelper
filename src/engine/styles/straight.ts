import { intervalPc } from '../../theory/intervals';
import { mod } from '../../theory/notes';
import { BASS_HI, BASS_LO } from '../bass';
import { bassPc, nearest, rootPc, voice } from '../harmony';
import type { BarContext, NoteEvent, Style, StyleState } from '../types';

/**
 * A plain straight-eighth groove that works in any meter: kick and snare alternate on
 * the beat groups (2+2+3 in 7/8 → kick, snare, kick), hats on every subdivision,
 * bass on the group starts, sustained chords. The fallback for styles not built yet.
 */
export function straightBar(ctx: BarContext, state: StyleState): NoteEvent[] {
  const ev: NoteEvent[] = [];
  const { time, groups } = ctx.chart;
  // Subdivision in beats: eighths for x/4, the beat itself for x/8.
  const sub = time.unit >= 8 ? 1 : 0.5;
  const { rng } = ctx;

  const starts: number[] = [];
  groups.reduce((pos, g) => (starts.push(pos), pos + g), 0);

  for (let t = 0; t < time.beats; t += sub) {
    const onBeat = Number.isInteger(t);
    ev.push({ part: 'drums', drum: 'hatClosed', at: t, dur: 0.2, vel: starts.includes(t) ? 0.6 : onBeat ? 0.45 : 0.32 });
  }
  starts.forEach((s, i) => {
    ev.push({ part: 'drums', drum: i % 2 === 0 ? 'kick' : 'snare', at: s, dur: 0.3, vel: i % 2 === 0 ? 0.75 : 0.7 });
  });
  if (ctx.isFormStart && ctx.chorus > 0) ev.push({ part: 'drums', drum: 'crash', at: 0, dur: 2, vel: 0.55 });
  if (ctx.isSectionEnd && rng() < 0.6) {
    const last = starts.at(-1)!;
    for (let t = last; t < time.beats; t += sub) ev.push({ part: 'drums', drum: 'snare', at: t, dur: 0.2, vel: 0.4 + (t - last) * 0.1 });
  }

  for (const seg of ctx.segments) {
    const chord = seg.chord.chord;
    if (!chord) continue;
    const root = nearest(bassPc(chord), state.lastBass ?? 36, BASS_LO + 3, 43);
    const fifth = nearest(mod(rootPc(chord) + intervalPc(chord.intervals.find((iv) => iv.num === 5) ?? { num: 5, semis: 7 }), 12), root + 5, BASS_LO, BASS_HI);
    const segStarts = starts.filter((s) => s >= seg.start && s < seg.start + seg.beats);
    if (!segStarts.includes(seg.start)) segStarts.unshift(seg.start);
    segStarts.forEach((s, i) => {
      const end = segStarts[i + 1] ?? seg.start + seg.beats;
      const m = i === 0 ? root : rng() < 0.5 ? fifth : root + 12 <= BASS_HI ? root + 12 : root;
      ev.push({ part: 'bass', midi: [m], at: s, dur: (end - s) * 0.9, vel: i === 0 ? 0.85 : 0.7 });
    });
    state.lastBass = root;

    const notes = voice(chord, state.lastVoicing);
    state.lastVoicing = notes;
    ev.push({ part: 'harmony', midi: notes, at: seg.start, dur: seg.beats * 0.95, vel: 0.4 });
  }
  return ev;
}

export const straight: Style = {
  id: 'straight',
  name: 'Straight (basic)',
  sounds: { harmony: 'rhodes', bass: 'electric' },
  bar: straightBar,
};
