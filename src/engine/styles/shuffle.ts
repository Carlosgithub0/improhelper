import { intervalName } from '../../theory/intervals';
import { mod } from '../../theory/notes';
import { bassPc, nearest, voice } from '../harmony';
import { BASS_HI, BASS_LO } from '../bass';
import type { BarContext, NoteEvent, Style, StyleState } from '../types';

const BOOGIE_MAJOR = [0, 4, 7, 9, 10, 9, 7, 4];
const BOOGIE_MINOR = [0, 3, 5, 7, 10, 7, 5, 3];

export function shuffleBar(ctx: BarContext, state: StyleState, slow = false): NoteEvent[] {
  const ev: NoteEvent[] = [];
  const beats = ctx.chart.time.beats;
  const sw = 2 / 3;
  const { rng } = ctx;

  for (let b = 0; b < beats; b++) {
    const backbeat = b % 2 === 1;
    ev.push({ part: 'drums', drum: slow ? 'ride' : 'hatClosed', at: b, dur: 0.3, vel: 0.7 });
    ev.push({ part: 'drums', drum: slow ? 'ride' : 'hatClosed', at: b + sw, dur: 0.3, vel: 0.45 });
    if (slow) {
      ev.push({ part: 'drums', drum: 'ride', at: b + 1 / 3, dur: 0.3, vel: 0.35 });
    }
    ev.push({ part: 'drums', drum: backbeat ? 'snare' : 'kick', at: b, dur: 0.3, vel: backbeat ? 0.8 : 0.65 });
    if (!backbeat && rng() < 0.25) ev.push({ part: 'drums', drum: 'kick', at: b + sw, dur: 0.2, vel: 0.4 });
  }
  if (ctx.isFormStart && ctx.chorus > 0) ev.push({ part: 'drums', drum: 'crash', at: 0, dur: 2, vel: 0.6 });
  if (ctx.isSectionEnd) {
    const b = beats - 1;
    ev.push({ part: 'drums', drum: 'snare', at: b + sw, dur: 0.2, vel: 0.6 });
  }

  for (const seg of ctx.segments) {
    const chord = seg.chord.chord;
    if (!chord) continue;
    const minor = chord.intervals.some((iv) => intervalName(iv) === 'b3');
    const pattern = minor ? BOOGIE_MINOR : BOOGIE_MAJOR;
    const root = nearest(bassPc(chord), state.lastBass ?? 38, BASS_LO + 3, BASS_LO + 14);
    const steps = seg.beats * 2;
    for (let i = 0; i < steps; i++) {
      const at = seg.start + Math.floor(i / 2) + (i % 2 ? sw : 0);
      const m = root + pattern[i % pattern.length]!;
      ev.push({ part: 'bass', midi: [Math.min(m, BASS_HI)], at, dur: i % 2 ? 0.3 : 0.6, vel: i % 2 ? 0.6 : 0.8 });
    }
    state.lastBass = root;

    const notes = voice(chord, state.lastVoicing);
    state.lastVoicing = notes;
    for (let b = 0; b < seg.beats; b++) {
      const beat = seg.start + b;
      if (mod(beat, 2) === 1) ev.push({ part: 'harmony', midi: notes, at: beat, dur: 0.35, vel: 0.5 });
      if (!slow && mod(beat, 4) === 3 && rng() < 0.3) ev.push({ part: 'harmony', midi: notes, at: beat + sw, dur: 0.3, vel: 0.42 });
    }
    if (slow && seg.start === 0) ev.push({ part: 'harmony', midi: notes, at: 0, dur: 1.8, vel: 0.35 });
  }
  return ev;
}

export const bluesShuffle: Style = {
  id: 'blues-shuffle',
  name: 'Blues shuffle',
  sounds: { harmony: 'piano', bass: 'electric' },
  bar: (ctx, state) => shuffleBar(ctx, state),
};

export const slowBlues: Style = {
  id: 'slow-blues',
  name: 'Slow blues (12/8 feel)',
  sounds: { harmony: 'piano', bass: 'electric' },
  bar: (ctx, state) => shuffleBar(ctx, state, true),
};
