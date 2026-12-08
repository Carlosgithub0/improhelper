import type { Bar, Chart, ChartChord } from '../content/chart';
import { scaleIn } from '../engine/keyAnalysis';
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
 * Bars can be shown as reharmonized (override) and chords hidden until heard (mask).
 */
export class LeadSheet {
  private chart?: Chart;
  private bars: HTMLElement[] = [];
  private current?: { bar: HTMLElement; chord?: HTMLElement };
  private overrides = new Map<number, Bar>();
  private masked = false;
  showScales = true;
  /** Text under each chord; the chord's scale when not set (e.g. roman numerals in the library). */
  subText?: (cc: ChartChord, bar: number, index: number) => string;

  constructor(private readonly el: HTMLElement) {
    let pending = 0;
    new ResizeObserver(() => {
      cancelAnimationFrame(pending);
      pending = requestAnimationFrame(() => this.fit());
    }).observe(el);
  }

  /**
   * Shrink chord type until every bar fits: one size for the whole sheet where possible
   * (down to 70%), then individual crowded bars further.
   */
  fit(): void {
    this.el.style.setProperty('--fit', '1');
    for (const b of this.bars) b.style.removeProperty('--fit');
    const need = this.bars.map((b) => (overflows(b) ? b.clientWidth / b.scrollWidth : 1));
    const global = Math.max(0.7, Math.min(1, ...need));
    this.el.style.setProperty('--fit', String(global));
    for (const b of this.bars) fitBar(b, global);
  }

  private barHtml(chart: Chart, bar: Bar, i: number, override: boolean): string {
    const section = bar.section ? `<span class="section">${bar.section}</span>` : '';
    // A simile sign would give the game away when chords are hidden.
    if (!override && !this.masked && sameBar(bar, chart.bars[i - 1])) {
      return `${section}<span class="simile">𝄎</span><div class="progress"></div>`;
    }
    let at = 0;
    const chords = bar.chords
      .map((c, j) => {
        const sub = this.subText ? this.subText(c, i, j) : (scaleIn(c, chart)?.name ?? '');
        const start = at;
        at += c.beats;
        return `<div class="cell${c.reharm ? ' reharm' : ''}" data-j="${j}" data-start="${start}" data-end="${at}" style="flex:${c.beats} 0 auto">
              <span class="sym">${prettySymbol(c.symbol)}</span>
              <span class="scl">${sub}</span>
            </div>`;
      })
      .join('');
    return `${section}${chords}<div class="progress"></div>`;
  }

  render(chart: Chart): void {
    this.chart = chart;
    this.current = undefined;
    this.overrides.clear();
    const rows = Math.ceil(chart.bars.length / BARS_PER_ROW);
    this.el.style.setProperty('--rows', String(rows));
    this.el.classList.toggle('no-scales', !this.showScales);
    this.el.innerHTML = chart.bars.map((_, i) => `<div class="bar" data-i="${i}"></div>`).join('');
    this.bars = [...this.el.querySelectorAll<HTMLElement>('.bar')];
    this.bars.forEach((_, i) => this.paintBar(i));
    this.setRange(this.range);
    this.fit();
  }

  private range: { from: number; to: number } | null = null;

  /** Dim the bars outside a loop; null for the whole form. */
  setRange(range: { from: number; to: number } | null): void {
    this.range = range;
    this.bars.forEach((b, i) => b.classList.toggle('outloop', !!range && (i < range.from || i > range.to)));
    this.bars.forEach((b, i) => b.classList.toggle('loop-start', !!range && i === range.from));
  }

  private paintBar(i: number): void {
    const chart = this.chart!;
    const o = this.overrides.get(i);
    const b = this.bars[i]!;
    b.innerHTML = this.barHtml(chart, o ?? chart.bars[i]!, i, !!o);
    b.classList.toggle('repeat', !!b.querySelector('.simile'));
    b.classList.toggle('reharm', !!o);
  }

  /**
   * Show some bars as they will actually be played (reharmonized); every other bar goes
   * back to the chart as written. Only bars whose content changes are redrawn.
   */
  setOverrides(next: ReadonlyMap<number, Bar>): void {
    if (!this.chart) return;
    const touched = new Set([...this.overrides.keys(), ...next.keys()]);
    let changed = false;
    for (const i of touched) {
      const a = this.overrides.get(i);
      const b = next.get(i);
      if (a === b || (a && b && sameBar(a, b))) continue;
      if (b) this.overrides.set(i, b);
      else this.overrides.delete(i);
      this.paintBar(i);
      const bar = this.bars[i]!;
      bar.style.removeProperty('--fit');
      fitBar(bar, Number(this.el.style.getPropertyValue('--fit')) || 1);
      // Same bar element, new cells: the bar stays lit, the old chord cell is gone.
      if (this.current?.bar === bar) this.current = { bar };
      changed = true;
    }
    if (changed && this.masked) this.applyMask(this.maskAt);
  }

  private maskAt: { bar: number; beat: number } | null = null;

  /** Hide chords (ear training). Re-render after changing so simile bars are spelled out. */
  setMasked(on: boolean): void {
    if (this.masked === on) return;
    this.masked = on;
    this.el.classList.toggle('masked', on);
    if (this.chart) this.render(this.chart);
  }

  /**
   * Reveal the chords already heard: a chord shows once the next one has started.
   * null hides everything (before playing); masked must be on.
   */
  applyMask(at: { bar: number; beat: number } | null): void {
    this.maskAt = at;
    if (!this.masked) return;
    this.bars.forEach((b, i) => {
      for (const cell of b.querySelectorAll<HTMLElement>('.cell')) {
        const heard = !!at && (i < at.bar || (i === at.bar && Number(cell.dataset.end) <= at.beat));
        cell.classList.toggle('hide', !heard);
      }
    });
  }

  /** Outline a group of bars (the section the scale helper is talking about). */
  markArea(bars: readonly number[] | null): void {
    this.bars.forEach((b, i) => b.classList.toggle('area', !!bars?.includes(i)));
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
    // Which cell is sounding: in a simile bar there is none; light the bar only.
    const cells = [...bar.querySelectorAll<HTMLElement>('.cell')];
    const chord = cells.find((c) => Number(c.dataset.start) <= p.beat && p.beat < Number(c.dataset.end));
    bar.classList.add('now');
    chord?.classList.add('now');
    bar.style.setProperty('--progress', String((p.beat + 1) / this.chart.time.beats));
    this.current = { bar, chord };
  }
}

const overflows = (b: HTMLElement) => b.scrollWidth > b.clientWidth + 1;

function fitBar(b: HTMLElement, from: number): void {
  let s = from;
  while (overflows(b) && s > 0.3) {
    s *= 0.92;
    b.style.setProperty('--fit', String(s));
  }
}
