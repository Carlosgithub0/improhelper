import type { ChartChord } from '../content/chart';
import { scaleFor } from '../engine/harmony';
import { chordNotes } from '../theory/chords';
import { describeOn, type DegreeRole } from '../theory/chordScale';
import { intervalBetween, intervalName } from '../theory/intervals';
import type { Key } from '../theory/keys';
import { pitchClass, type Note } from '../theory/notes';
import type { Scale } from '../theory/scales';

const OCTAVES = 2;
const WHITE_PCS = [0, 2, 4, 5, 7, 9, 11];
const BLACK_PCS: [number, number][] = [
  [1, 0],
  [3, 1],
  [6, 3],
  [8, 4],
  [10, 5],
]; // [pc, index of the white key it sits after]
const W = 24;
const H = 64;
const BW = 15;
const BH = 40;

export type PlayedClass = 'chord' | 'tension' | 'avoid' | 'outside' | 'neutral';
const PLAYED: PlayedClass[] = ['chord', 'tension', 'avoid', 'outside', 'neutral'];

export interface KeyMark {
  readonly role: DegreeRole;
  readonly label: string;
  readonly root: boolean;
}

/**
 * Role of every pitch class for a chord and a scale: chord tone, tension or avoid note.
 * The scale defaults to the chord's own; pass another (root + scale) to see it against the chord.
 */
export function marksFor(cc: ChartChord | null, key: Key, other?: { root: Note; scale: Scale }): Map<number, KeyMark> {
  const marks = new Map<number, KeyMark>();
  const chord = cc?.chord;
  if (!chord) return marks;
  const rootPc = pitchClass(chord.root);
  const scale = other?.scale ?? scaleFor(cc!, key);
  if (scale) {
    for (const d of describeOn(chord, other?.root ?? chord.root, scale)) {
      const pc = pitchClass(d.note);
      marks.set(pc, { role: d.role, label: d.label, root: pc === rootPc });
    }
  }
  // Chord tones the scale leaves out (e.g. the 5th under an altered scale) still count.
  chord.intervals.forEach((iv, i) => {
    const pc = pitchClass(chordNotes(chord)[i]!);
    if (!marks.has(pc) || marks.get(pc)!.role !== 'chord') {
      marks.set(pc, { role: 'chord', label: intervalName(iv), root: pc === rootPc });
    }
  });
  if (chord.bass) {
    const pc = pitchClass(chord.bass);
    const m = marks.get(pc);
    marks.set(pc, { role: m?.role ?? 'chord', label: m?.label ?? intervalName(intervalBetween(chord.root, chord.bass)), root: pc === rootPc });
  }
  return marks;
}

/** A two-octave keyboard showing the current chord's scale, labelled by degree. */
export class KeyStrip {
  private keys: { pc: number; el: SVGGElement; label: SVGTextElement }[] = [];
  /** MIDI note of the strip's lowest C, for flash(). */
  baseMidi = 60;

  constructor(private readonly el: HTMLElement) {
    const whites = 7 * OCTAVES;
    const parts: string[] = [];
    for (let o = 0; o < OCTAVES; o++) {
      WHITE_PCS.forEach((pc, i) => {
        const x = (o * 7 + i) * W;
        parts.push(
          `<g class="k w" data-pc="${pc}"><rect x="${x + 0.5}" y="0.5" width="${W - 1}" height="${H - 1}" rx="3"/><circle class="dot" cx="${x + W / 2}" cy="${H - 26}" r="6"/><text x="${x + W / 2}" y="${H - 8}"></text></g>`,
        );
      });
    }
    for (let o = 0; o < OCTAVES; o++) {
      for (const [pc, after] of BLACK_PCS) {
        const x = (o * 7 + after + 1) * W - BW / 2;
        parts.push(
          `<g class="k b" data-pc="${pc}"><rect x="${x}" y="0" width="${BW}" height="${BH}" rx="2"/><circle class="dot" cx="${x + BW / 2}" cy="${BH - 22}" r="5"/><text x="${x + BW / 2}" y="${BH - 7}"></text></g>`,
        );
      }
    }
    el.innerHTML = `<svg viewBox="0 0 ${whites * W} ${H}" preserveAspectRatio="xMidYMid meet">${parts.join('')}</svg>`;
    this.keys = [...el.querySelectorAll<SVGGElement>('.k')].map((g) => ({
      pc: Number(g.dataset.pc),
      el: g,
      label: g.querySelector('text')!,
    }));
  }

  update(cc: ChartChord | null, key: Key, other?: { root: Note; scale: Scale }): void {
    this.show(marksFor(cc, key, other));
  }

  /** What each pitch class is right now (for classifying played notes). */
  marks = new Map<number, KeyMark>();

  /** Colour and label keys by pitch class. */
  show(marks: Map<number, KeyMark>): void {
    this.marks = marks;
    for (const k of this.keys) {
      const m = marks.get(k.pc);
      k.el.classList.remove('chord', 'tension', 'avoid', 'root');
      if (m) k.el.classList.add(m.role);
      if (m?.root) k.el.classList.add('root');
      k.label.textContent = m ? m.label.replace(/b(?=\d)/g, '♭').replace(/#(?=\d)/g, '♯') : '';
    }
  }

  /** Briefly light up a key (when a note is played back). */
  flash(midi: number, ms = 220): void {
    const pc = midi % 12;
    // The strip's first octave starts at baseMidi; notes outside it use the nearest octave.
    const octave = Math.max(0, Math.min(OCTAVES - 1, Math.floor((midi - this.baseMidi) / 12)));
    const k = this.keys.filter((x) => x.pc === pc)[octave];
    if (!k) return;
    k.el.classList.add('hit');
    setTimeout(() => k.el.classList.remove('hit'), ms);
  }

  /**
   * Mark keys being played (from MIDI) with a dot, coloured by its class
   * (chord, tension, avoid, outside or neutral). Notes outside the two octaves fold in.
   */
  played(notes: ReadonlyMap<number, PlayedClass>): void {
    const byKey = new Map<SVGGElement, PlayedClass>();
    for (const [midi, cls] of notes) {
      const octave = Math.max(0, Math.min(OCTAVES - 1, Math.floor((midi - this.baseMidi) / 12)));
      const k = this.keys.filter((x) => x.pc === midi % 12)[octave];
      if (k) byKey.set(k.el, cls);
    }
    for (const k of this.keys) {
      const cls = byKey.get(k.el);
      k.el.classList.remove(...PLAYED.map((c) => `p-${c}`));
      if (cls) k.el.classList.add(`p-${cls}`);
    }
  }

  setVisible(v: boolean): void {
    this.el.hidden = !v;
  }
}
