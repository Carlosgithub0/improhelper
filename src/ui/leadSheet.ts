import type { Bar, Chart } from '../content/chart';
import { scaleFor } from '../engine/harmony';
import type { Position } from '../engine/player';

/** Chord symbol with real accidentals: Bb7#11 → B♭7♯11. */
export function prettySymbol(sym: string): string {
  return sym
    .replace(/^([A-G])b/, '$1♭')
    .replace(/^([A-G])#/, '$1♯')
    .replace(/\/([A-G])b/, '/$1♭')
    .replace(/\/([A-G])#/, '/$1♯')
    .replace(/b(?=\d)/g, '♭')
    .replace(/#(?=\d)/g, '♯');
}

const sameBar = (a: Bar, b: Bar | undefined) =>
  !!b && a.chords.length === b.chords.length && a.chords.every((c, i) => c.symbol === b.chords[i]!.symbol && c.beats === b.chords[i]!.beats);

export const BARS_PER_ROW = 4;

/**
 * The whole form as a lead sheet: four bars a row, chords spaced by their length,
 * the scale for each chord in small type, and the bar being played highlighted.
 */
export class LeadSheet {
  private chart?: Chart;
  private bars: HTMLElement[] = [];
  private current?: { bar: HTMLElement; chord?: HTMLElement };
  showScales = true;

  constructor(private readonly el: HTMLElement) {}

  render(chart: Chart): void {
    this.chart = chart;
    this.current = undefined;
    const rows = Math.ceil(chart.bars.length / BARS_PER_ROW);
    this.el.style.setProperty('--rows', String(rows));
    this.el.classList.toggle('dense', rows > 6);
    this.el.classList.toggle('no-scales', !this.showScales);
    this.el.innerHTML = chart.bars
      .map((bar, i) => {
        const section = bar.section ? `<span class="section">${bar.section}</span>` : '';
        if (sameBar(bar, chart.bars[i - 1])) {
          return `<div class="bar repeat" data-i="${i}">${section}<span class="simile">𝄎</span><div class="progress"></div></div>`;
        }
        const chords = bar.chords
          .map((c, j) => {
            const scale = scaleFor(c, chart.key);
            return `<div class="cell" data-j="${j}" style="flex-grow:${c.beats}">
              <span class="sym">${prettySymbol(c.symbol)}</span>
              <span class="scl">${scale ? scale.name : ''}</span>
            </div>`;
          })
          .join('');
        return `<div class="bar" data-i="${i}">${section}${chords}<div class="progress"></div></div>`;
      })
      .join('');
    this.bars = [...this.el.querySelectorAll<HTMLElement>('.bar')];
  }

  get rendered(): Chart | undefined {
    return this.chart;
  }

  /** Highlight the bar (and chord) being heard; null clears it. */
  update(p: Position | null): void {
    if (this.current) {
      this.current.bar.classList.remove('now');
      this.current.chord?.classList.remove('now');
      this.current.bar.style.removeProperty('--progress');
    }
    this.current = undefined;
    if (!p || p.countIn || !this.chart) return;
    const bar = this.bars[p.bar];
    if (!bar) return;
    const barData = this.chart.bars[p.bar]!;
    // Which chord is sounding: in a simile bar, find the cell in the bar it repeats.
    let src = p.bar;
    while (src > 0 && sameBar(this.chart.bars[src]!, this.chart.bars[src - 1])) src--;
    let start = 0;
    const j = barData.chords.findIndex((c) => (start += c.beats) > p.beat);
    const chord = src === p.bar ? (bar.querySelector<HTMLElement>(`.cell[data-j="${j}"]`) ?? undefined) : undefined;
    bar.classList.add('now');
    chord?.classList.add('now');
    bar.style.setProperty('--progress', String((p.beat + 1) / this.chart.time.beats));
    this.current = { bar, chord };
  }
}
