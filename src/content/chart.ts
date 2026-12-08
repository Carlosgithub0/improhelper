import { parseChord, type Chord } from '../theory/chords';
import { findScale } from '../theory/scales';
import { keyName, parseKey, type Key } from '../theory/keys';
import { transposeChordSymbol } from '../theory/transpose';
import { STYLE_IDS, type StyleId } from './styles';

export interface TimeSignature {
  readonly beats: number;
  readonly unit: number;
}

export interface ChartChord {
  /** Symbol as written, without any {scale} override. */
  readonly symbol: string;
  /** null for N.C. (no chord). */
  readonly chord: Chord | null;
  /** Length in beats of the time signature's unit (eighths in 7/8). */
  readonly beats: number;
  /** Scale id forced by the chart, e.g. Cm7{dorian}. */
  readonly scale?: string;
  /** Not in the chart as written: put in by the reharmonizer. */
  readonly reharm?: boolean;
}

export interface Bar {
  readonly chords: readonly ChartChord[];
  /** Section label starting at this bar, e.g. "A", "Bridge". */
  readonly section?: string;
}

export interface Chart {
  readonly id: string;
  readonly title: string;
  /** Library group, e.g. "Blues". */
  readonly group: string;
  readonly key: Key;
  readonly time: TimeSignature;
  /** Beat grouping, e.g. [2, 2, 3] for 7/8. Sums to time.beats. */
  readonly groups: readonly number[];
  readonly styles: readonly StyleId[];
  readonly tags: readonly string[];
  readonly tempo: number;
  readonly description?: string;
  readonly bars: readonly Bar[];
}

export class ChartError extends Error {
  constructor(id: string, line: number | null, msg: string) {
    super(`${id}${line !== null ? `:${line}` : ''}: ${msg}`);
  }
}

const DEFAULT_GROUPS: Record<string, number[]> = {
  '2/4': [1, 1],
  '3/4': [1, 1, 1],
  '4/4': [1, 1, 1, 1],
  '5/4': [3, 2],
  '6/8': [3, 3],
  '7/4': [4, 3],
  '7/8': [2, 2, 3],
  '9/8': [2, 2, 2, 3],
  '11/8': [2, 2, 2, 2, 3],
  '12/8': [3, 3, 3, 3],
};

/**
 * Parse a chart file.
 *
 * ```
 * title: Minor blues
 * group: Blues          (optional, default "Other")
 * key: Cm
 * time: 4/4            (optional, default 4/4)
 * groups: 2+2+3        (optional; default depends on time)
 * tempo: 140           (optional, default 120)
 * styles: swing, slow-blues
 * tags: blues, jazz
 * description: …
 *
 * [A] | Cm7 | Fm7 | Cm7 | % |
 *     | Ab7 | G7alt | Cm7 Ab7 | Dm7b5{locrian} G7 |
 * ```
 *
 * Chords in a bar split it evenly; "." holds the previous chord for one slot,
 * so in 4/4 "C . . G7" is 3 beats + 1. "%" repeats the previous bar.
 * "N.C." is no chord. "# " (hash + space) starts a comment.
 */
export function parseChart(id: string, text: string): Chart {
  const meta = new Map<string, string>();
  const bars: Bar[] = [];
  const lines = text.replace(/\r\n?/g, '\n').split('\n');
  let inBody = false;
  let pendingSection: string | undefined;
  const bodyLines: { line: number; text: string }[] = [];

  lines.forEach((raw, idx) => {
    // "# comment" needs a space after #, so F# and C7#9 are safe.
    const line = raw.replace(/(^|\s)#(?=\s|$).*$/, '').trim();
    if (!inBody) {
      if (line === '') return;
      const m = /^([a-z]+)\s*:\s*(.*)$/i.exec(line);
      if (m && !line.startsWith('|') && !line.startsWith('[')) {
        meta.set(m[1]!.toLowerCase(), m[2]!.trim());
        return;
      }
      inBody = true;
    }
    if (line) bodyLines.push({ line: idx + 1, text: line });
  });

  const get = (k: string) => meta.get(k);
  const title = get('title');
  if (!title) throw new ChartError(id, null, 'missing "title"');
  const keyText = get('key');
  if (!keyText) throw new ChartError(id, null, 'missing "key"');
  let key: Key;
  try {
    key = parseKey(keyText);
  } catch (e) {
    throw new ChartError(id, null, (e as Error).message);
  }

  const timeText = get('time') ?? '4/4';
  const tm = /^(\d+)\/(\d+)$/.exec(timeText);
  if (!tm) throw new ChartError(id, null, `invalid time "${timeText}"`);
  const time = { beats: Number(tm[1]), unit: Number(tm[2]) };
  const groupsText = get('groups');
  const groups = groupsText
    ? groupsText.split('+').map((g) => Number(g.trim()))
    : (DEFAULT_GROUPS[timeText] ?? Array(time.beats).fill(1));
  if (groups.some((g) => !Number.isInteger(g) || g < 1) || groups.reduce((a, b) => a + b, 0) !== time.beats) {
    throw new ChartError(id, null, `groups "${groupsText}" must add up to ${time.beats}`);
  }

  const list = (k: string) => (get(k) ?? '').split(',').map((s) => s.trim()).filter(Boolean);
  const styles = list('styles');
  for (const s of styles) {
    if (!STYLE_IDS.includes(s as StyleId)) throw new ChartError(id, null, `unknown style "${s}" (known: ${STYLE_IDS.join(', ')})`);
  }
  const tempo = Number(get('tempo') ?? 120);
  if (!(tempo > 0)) throw new ChartError(id, null, `invalid tempo "${get('tempo')}"`);

  for (const { line, text: bodyText } of bodyLines) {
    let rest = bodyText;
    const sec = /^\[([^\]]+)\]\s*/.exec(rest);
    if (sec) {
      pendingSection = sec[1]!.trim();
      rest = rest.slice(sec[0].length);
    }
    const cells = rest.split('|').map((c) => c.trim());
    // Leading/trailing pipes produce empty cells at the ends.
    if (cells[0] === '') cells.shift();
    if (cells.at(-1) === '') cells.pop();
    for (const cell of cells) {
      if (cell === '') throw new ChartError(id, line, 'empty bar (use % to repeat, N.C. for silence)');
      if (cell === '%') {
        const prev = bars.at(-1);
        if (!prev) throw new ChartError(id, line, '% with no previous bar');
        bars.push({ chords: prev.chords, section: takeSection() });
        continue;
      }
      bars.push({ chords: parseBar(id, line, cell, time.beats, bars.at(-1)), section: takeSection() });
    }
  }
  if (bars.length === 0) throw new ChartError(id, null, 'no bars');

  function takeSection(): string | undefined {
    const s = pendingSection;
    pendingSection = undefined;
    return s;
  }

  return {
    id,
    title,
    group: get('group') || 'Other',
    key,
    time,
    groups,
    styles: styles as StyleId[],
    tags: list('tags'),
    tempo,
    description: get('description'),
    bars,
  };
}

function parseBar(id: string, line: number, cell: string, beats: number, prev: Bar | undefined): ChartChord[] {
  const tokens = cell.split(/\s+/);
  if (beats % tokens.length !== 0) {
    throw new ChartError(id, line, `bar "${cell}" has ${tokens.length} slots, which don't divide ${beats} beats (use "." to hold)`);
  }
  const slot = beats / tokens.length;
  const out: { symbol: string; chord: Chord | null; beats: number; scale?: string }[] = [];
  for (const tok of tokens) {
    if (tok === '.') {
      const last = out.at(-1);
      if (last) last.beats += slot;
      else {
        // A bar starting with "." continues the previous bar's last chord.
        const carried = prev?.chords.at(-1);
        if (!carried) throw new ChartError(id, line, '"." with no chord to hold');
        out.push({ ...carried, beats: slot });
      }
      continue;
    }
    out.push({ ...parseToken(id, line, tok), beats: slot });
  }
  return out;
}

function parseToken(id: string, line: number, tok: string): Omit<ChartChord, 'beats'> {
  if (/^N\.?C\.?$/i.test(tok)) return { symbol: 'N.C.', chord: null };
  const m = /^([^{]+)(?:\{([^}]+)\})?$/.exec(tok);
  if (!m) throw new ChartError(id, line, `can't read "${tok}"`);
  const symbol = m[1]!;
  let scale: string | undefined;
  if (m[2]) {
    const s = findScale(m[2].replace(/-/g, ' ')) ?? findScale(m[2]);
    if (!s) throw new ChartError(id, line, `unknown scale "${m[2]}" on ${symbol}`);
    scale = s.id;
  }
  try {
    return { symbol, chord: parseChord(symbol), scale };
  } catch (e) {
    throw new ChartError(id, line, (e as Error).message);
  }
}

/** The same chart in another key; chords keep their function. */
export function transposeChart(chart: Chart, to: Key): Chart {
  if (keyName(to) === keyName(chart.key)) return chart;
  const from = chart.key.tonic;
  const move = (c: ChartChord): ChartChord => {
    if (!c.chord) return c;
    const symbol = transposeChordSymbol(c.symbol, from, to.tonic);
    return { ...c, symbol, chord: parseChord(symbol) };
  };
  return { ...chart, key: { tonic: to.tonic, mode: chart.key.mode }, bars: chart.bars.map((b) => ({ ...b, chords: b.chords.map(move) })) };
}

/** Total length of the form in beats. */
export const chartBeats = (chart: Chart): number => chart.bars.length * chart.time.beats;
