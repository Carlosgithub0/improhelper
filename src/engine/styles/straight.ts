import { intervalPc } from '../../theory/intervals';
import { mod } from '../../theory/notes';
import { BASS_HI, BASS_LO } from '../bass';
import { bassPc, nearest, rootPc, voice } from '../harmony';
import type { BarContext, NoteEvent, Style, StyleState } from '../types';

/**
 * A straight-eighth groove for any meter, built from the beat groups (2+2+3 in 7/8 →
 * kick, snare, kick). `fusion` adds a ride, ghost notes, an eighth-note bass line and
 * pushed chords; without it the feel is sparser (prog/odd-meter).
 */
export function straightBar(ctx: BarContext, state: StyleState, fusion = false): NoteEvent[] {
  const ev: NoteEvent[] = [];
  const { time, groups } = ctx.chart;
  // Subdivision in beats: eighths for x/4, the beat itself for x/8.
  const sub = time.unit >= 8 ? 1 : 0.5;
  const { rng } = ctx;

  const starts: number[] = [];
  groups.reduce((pos, g) => (starts.push(pos), pos + g), 0);

  for (let t = 0; t < time.beats; t += sub) {
    const onBeat = Number.isInteger(t);
    const accent = starts.includes(t);
    ev.push({ part: 'drums', drum: fusion ? 'ride' : 'hatClosed', at: t, dur: 0.2, vel: accent ? 0.6 : onBeat ? 0.45 : 0.32 });
    if (fusion && !accent && rng() < 0.18) ev.push({ part: 'drums', drum: 'snare', at: t, dur: 0.1, vel: 0.18 });
  }
  starts.forEach((s, i) => {
    const kick = i % 2 === 0;
    ev.push({ part: 'drums', drum: kick ? 'kick' : 'snare', at: s, dur: 0.3, vel: kick ? 0.75 : 0.7 });
    if (fusion && kick && rng() < 0.35) ev.push({ part: 'drums', drum: 'kick', at: s + sub, dur: 0.3, vel: 0.5 });
  });
  if (fusion) starts.filter((_, i) => i % 2 === 1).forEach((s) => ev.push({ part: 'drums', drum: 'hatFoot', at: s, dur: 0.2, vel: 0.4 }));
  if (ctx.isFormStart && ctx.chorus > 0) ev.push({ part: 'drums', drum: 'crash', at: 0, dur: 2, vel: 0.55 });
  if (ctx.isSectionEnd && rng() < 0.6) {
    const last = starts.at(-1)!;
    for (let t = last; t < time.beats; t += sub / (fusion ? 2 : 1)) {
      ev.push({ part: 'drums', drum: 'snare', at: t, dur: 0.2, vel: 0.4 + ((t - last) / (time.beats - last)) * 0.4 });
    }
  }

  for (const seg of ctx.segments) {
    const chord = seg.chord.chord;
    if (!chord) continue;
    const root = nearest(bassPc(chord), state.lastBass ?? 36, BASS_LO + 3, 43);
    const fifthIv = chord.intervals.find((iv) => iv.num === 5) ?? { num: 5, semis: 7 };
    const fifth = nearest(mod(rootPc(chord) + intervalPc(fifthIv), 12), root + 5, BASS_LO, BASS_HI);
    const octave = root + 12 <= BASS_HI ? root + 12 : root;
    const segStarts = starts.filter((s) => s >= seg.start && s < seg.start + seg.beats);
    if (!segStarts.includes(seg.start)) segStarts.unshift(seg.start);
    if (fusion) {
      // Eighth-note pulse: root on group starts, octaves/fifths between, a few rests.
      for (let t = seg.start; t < seg.start + seg.beats; t += sub) {
        const strong = segStarts.includes(t);
        if (!strong && rng() < 0.3) continue;
        const m = strong ? root : rng() < 0.5 ? octave : rng() < 0.5 ? fifth : root;
        ev.push({ part: 'bass', midi: [m], at: t, dur: sub * 0.8, vel: strong ? 0.85 : 0.62 });
      }
    } else {
      segStarts.forEach((s, i) => {
        const end = segStarts[i + 1] ?? seg.start + seg.beats;
        const m = i === 0 ? root : rng() < 0.5 ? fifth : octave;
        ev.push({ part: 'bass', midi: [m], at: s, dur: (end - s) * 0.9, vel: i === 0 ? 0.85 : 0.7 });
      });
    }
    state.lastBass = root;

    const notes = voice(chord, state.lastVoicing);
    state.lastVoicing = notes;
    ev.push({ part: 'harmony', midi: notes, at: seg.start, dur: seg.beats * 0.95, vel: 0.4 });
    if (fusion && seg.beats >= 2 && rng() < 0.4) {
      ev.push({ part: 'harmony', midi: notes, at: seg.start + seg.beats - sub, dur: sub * 0.8, vel: 0.45 });
    }
  }
  return ev;
}

export const oddMeter: Style = {
  id: 'odd-meter',
  name: 'Odd meter',
  sounds: { harmony: 'rhodes', bass: 'electric' },
  bar: (ctx, state) => straightBar(ctx, state),
};

export const fusionStyle: Style = {
  id: 'fusion',
  name: 'Fusion',
  sounds: { harmony: 'rhodes', bass: 'electric' },
  bar: (ctx, state) => straightBar(ctx, state, true),
};
