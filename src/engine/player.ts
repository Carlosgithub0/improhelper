import { transposeChart, type Bar, type Chart, type ChartChord } from '../content/chart';
import type { StyleId } from '../content/styles';
import type { Key } from '../theory/keys';
import { DrumKit } from './drumkit';
import { barContext, segmentsOf } from './harmony';
import { NO_KEY_PLAN, changesAfter, chorusesUntilChange, nextKeyInPlan, type KeyPlan } from './keyPlan';
import { loadVoice, type SoundKind, type Voice } from './instruments';
import { reharmonize, type ReharmLevel } from './reharm';
import { getStyle } from './styles';
import type { NoteEvent, Part, Style, StyleState } from './types';

export interface Position {
  readonly countIn: boolean;
  readonly chorus: number;
  readonly bar: number;
  /** Beat within the bar, 0-based. */
  readonly beat: number;
  readonly chord: ChartChord | null;
  readonly next: ChartChord | null;
  /** The chart as written (in the current key): what the sheet shows by default. */
  readonly chart: Chart;
  /** What is actually played this chorus (differs from chart when reharmonizing). */
  readonly bars: readonly Bar[];
  /** Next chorus as it will be played, if it stays in this key; null otherwise. */
  readonly nextBars: readonly Bar[] | null;
  /** How many bars ahead reharmonized bars are shown (0 = only once they're played). */
  readonly cue: number;
  /** Key coming up next, and in how many choruses (1 = after this one); null if none. */
  readonly nextKey: Key | null;
  readonly keyChangeIn: number | null;
  /** First and last bar of each pass: the whole form, or the looped bars. */
  readonly start: number;
  readonly end: number;
  /** Trading: whose turn this bar is, and whether the turn changes after it; null when not trading. */
  readonly turn: Turn | null;
  readonly turnEnds: boolean;
}

export type Turn = 'band' | 'you';
/** What the band keeps playing during your turn. */
export type TradeBacking = 'drums' | 'hat' | 'silence';
export interface Trade {
  readonly bars: number;
  readonly backing: TradeBacking;
}
export interface LoopRange {
  /** First and last bar, inclusive, 0-based. */
  readonly from: number;
  readonly to: number;
}

/** Whose turn bar n of the trading is (counted from 0 after the count-in): the band goes first. */
export const turnOf = (trade: Trade, n: number): Turn => (Math.floor(n / trade.bars) % 2 === 0 ? 'band' : 'you');

/** A note for the reference pages' playback (scales, licks), timed in seconds from the start. */
export interface PreviewNote {
  readonly midi: number;
  readonly t: number;
  readonly dur: number;
  readonly vel: number;
  /** Melody notes light up the keyboard; accompaniment doesn't. */
  readonly comp?: boolean;
  /** Caller's reference, e.g. the note's position in the ABC source. */
  readonly tag?: number;
}

export interface TempoRamp {
  readonly step: number;
  readonly every: number;
  readonly max: number;
}

/** Tempo after a chorus ends, under a ramp (choruses counted from 0). */
export function rampedTempo(bpm: number, ramp: TempoRamp | null, finishedChorus: number): number {
  if (!ramp || ramp.step <= 0 || (finishedChorus + 1) % ramp.every !== 0 || bpm >= ramp.max) return bpm;
  return Math.min(ramp.max, bpm + ramp.step);
}

export type PlayerStatus = 'stopped' | 'loading' | 'playing';

interface Queued {
  readonly t: number;
  readonly run: () => void;
}

const SCHEDULE_AHEAD = 0.2;
const TICK_MS = 25;

/**
 * Plays a chart with a style. Each bar is generated just before it starts (so tempo,
 * style and key changes land on the next bar), then events are dispatched to the
 * audio graph a fraction of a second ahead, which keeps stop instant.
 */
export class Player {
  private ctx?: AudioContext;
  private master?: GainNode;
  private buses?: Record<Part, GainNode>;
  private kit?: DrumKit;
  private readonly voices = new Map<SoundKind, Voice>();

  private original?: Chart;
  /** The chart as written, in the current key. */
  private current?: Chart;
  /** What this chorus plays: current, or a reharmonized version of it. */
  private playing?: Chart;
  /** Reharmonized versions (in the original key) of this chorus and the next. */
  private versionNow?: Chart;
  private versionNext?: Chart;
  reharmLevel: ReharmLevel = 0;
  cueBars = 1;
  private key?: Key;
  private pendingKey?: Key;
  /** Next key chosen by the practice plan, fixed in advance so it can be shown. */
  private plannedKey?: Key;
  keyPlan: KeyPlan = NO_KEY_PLAN;
  private styleId: StyleId = 'swing';
  private style: Style = getStyle('swing');
  private state: StyleState = {};

  tempo = 140;
  /** Speed up by `step` bpm after every `every` choruses, up to `max`; null for a steady tempo. */
  ramp: TempoRamp | null = null;
  /** Called when the ramp changes the tempo. */
  onTempo?: (bpm: number) => void;
  countInBars = 1;
  /** Play only these bars, over and over; null for the whole form. */
  loop: LoopRange | null = null;
  /** Trade bars with the band; null to play along all the time. */
  trade: Trade | null = null;
  private tradeBar = 0;
  private readonly volumes: Record<Part, number> = { drums: 0.7, bass: 0.85, harmony: 0.6 };

  private timer?: ReturnType<typeof setInterval>;
  private queue: Queued[] = [];
  private nextBarTime = 0;
  private bar = 0;
  private chorus = 0;
  private countInLeft = 0;
  private wakeLock?: WakeLockSentinel;

  private previewBus?: GainNode;
  private previewVoice?: Promise<Voice>;
  private previewTimers: ReturnType<typeof setTimeout>[] = [];
  private previewRun = 0;

  status: PlayerStatus = 'stopped';
  onPosition?: (p: Position) => void;
  onStatus?: (s: PlayerStatus, detail?: string) => void;

  get chart(): Chart | undefined {
    return this.current;
  }

  setChart(chart: Chart, key: Key = chart.key): void {
    this.original = chart;
    this.key = key;
    this.pendingKey = undefined;
    this.plannedKey = undefined;
    this.current = transposeChart(chart, key);
    this.playing = this.current;
    this.versionNow = this.versionNext = undefined;
    this.bar = 0;
    this.chorus = 0;
    this.state = {};
  }

  /** Change key; while playing it takes effect at the top of the next chorus. */
  setKey(key: Key): void {
    if (!this.original) return;
    if (this.status === 'playing') this.pendingKey = key;
    else {
      this.key = key;
      this.current = transposeChart(this.original, key);
      this.playing = this.current;
    }
  }

  /** Reharmonization level and how far ahead changes are shown; a new level starts with the next chorus. */
  setReharm(level: ReharmLevel, cue: number): void {
    const changed = level !== this.reharmLevel;
    this.reharmLevel = level;
    this.cueBars = cue;
    if (changed && this.original && this.status === 'playing') this.versionNext = reharmonize(this.original, level);
  }

  /** First and last bar of each pass, within the chart. */
  private range(len: number): LoopRange {
    if (!this.loop) return { from: 0, to: len - 1 };
    const from = Math.max(0, Math.min(len - 1, this.loop.from));
    return { from, to: Math.max(from, Math.min(len - 1, this.loop.to)) };
  }

  /** The next chorus as it will be played, in a given key. */
  private nextPlaying(key: Key): Chart {
    return transposeChart(this.versionNext ?? this.original!, key);
  }

  setKeyPlan(plan: KeyPlan): void {
    this.keyPlan = plan;
    this.plannedKey = undefined;
  }

  get currentKey(): Key | undefined {
    return this.key;
  }

  /** What key comes next and when, for display. */
  private upcoming(chorus: number): { nextKey: Key | null; keyChangeIn: number | null } {
    if (this.pendingKey) return { nextKey: this.pendingKey, keyChangeIn: 1 };
    const n = chorusesUntilChange(this.keyPlan, chorus);
    if (n === null || !this.key) return { nextKey: null, keyChangeIn: null };
    this.plannedKey ??= nextKeyInPlan(this.key, this.keyPlan);
    return { nextKey: this.plannedKey, keyChangeIn: n };
  }

  async setStyle(id: StyleId): Promise<void> {
    const style = getStyle(id);
    if (this.status === 'playing') await this.loadSounds(style);
    this.styleId = id;
    this.style = style;
  }

  get currentStyle(): StyleId {
    return this.styleId;
  }

  setVolume(part: Part, v: number): void {
    this.volumes[part] = v;
    if (this.buses && this.ctx) this.buses[part].gain.setTargetAtTime(v * v, this.ctx.currentTime, 0.02);
  }

  getVolume(part: Part): number {
    return this.volumes[part];
  }

  private ensureAudio(): AudioContext {
    if (this.ctx) return this.ctx;
    const ctx = new AudioContext({ latencyHint: 'playback' });
    const master = ctx.createGain();
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -10;
    comp.ratio.value = 4;
    master.connect(comp).connect(ctx.destination);
    const bus = (p: Part) => {
      const g = ctx.createGain();
      g.gain.value = this.volumes[p] ** 2;
      g.connect(master);
      return g;
    };
    this.buses = { drums: bus('drums'), bass: bus('bass'), harmony: bus('harmony') };
    this.kit = new DrumKit(ctx, this.buses.drums);
    this.ctx = ctx;
    this.master = master;
    return ctx;
  }

  private async loadSounds(style: Style): Promise<void> {
    const ctx = this.ensureAudio();
    const need: [SoundKind, Part][] = [
      [style.sounds.harmony, 'harmony'],
      [style.sounds.bass, 'bass'],
    ];
    const missing = need.filter(([k]) => !this.voices.has(k));
    if (!missing.length) return;
    this.setStatus(this.status === 'playing' ? 'playing' : 'loading', 'Loading sounds…');
    await Promise.all(
      missing.map(async ([kind, part]) => {
        this.voices.set(kind, await loadVoice(ctx, kind, this.buses![part]));
      }),
    );
    const synth = [...this.voices.values()].filter((v) => !v.sampled).map((v) => v.kind);
    this.setStatus(this.status, synth.length ? `Offline: synth ${synth.join(', ')}` : undefined);
  }

  async play(): Promise<void> {
    if (!this.current || this.status !== 'stopped') return;
    const ctx = this.ensureAudio();
    // Resume inside the tap handler, before any await, so Android allows audio.
    const resumed = ctx.resume();
    this.status = 'loading';
    await this.loadSounds(this.style);
    await resumed;
    if (this.status !== 'loading') return; // stopped while loading
    this.master!.gain.cancelScheduledValues(ctx.currentTime);
    this.master!.gain.setValueAtTime(1, ctx.currentTime);
    this.bar = this.range(this.current.bars.length).from;
    this.chorus = 0;
    this.tradeBar = 0;
    this.state = {};
    this.versionNow = reharmonize(this.original!, this.reharmLevel);
    this.versionNext = reharmonize(this.original!, this.reharmLevel);
    this.playing = transposeChart(this.versionNow, this.key!);
    this.countInLeft = this.countInBars;
    this.queue = [];
    this.nextBarTime = ctx.currentTime + 0.15;
    this.timer = setInterval(() => this.tick(), TICK_MS);
    this.setStatus('playing');
    this.requestWakeLock();
    this.tick();
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = undefined;
    this.queue = [];
    if (this.ctx && this.master) {
      const t = this.ctx.currentTime;
      this.master.gain.cancelScheduledValues(t);
      this.master.gain.setTargetAtTime(0, t, 0.03);
    }
    for (const v of this.voices.values()) v.stop();
    this.wakeLock?.release().catch(() => {});
    this.wakeLock = undefined;
    this.setStatus('stopped');
  }

  /**
   * Play a short phrase on the piano, on top of the backing track if it is running.
   * onNote fires as each melody note sounds; onEnd when the phrase is over (not when stopped).
   */
  async preview(notes: readonly PreviewNote[], onNote?: (n: PreviewNote) => void, onEnd?: () => void): Promise<void> {
    const ctx = this.ensureAudio();
    const resumed = ctx.resume();
    this.stopPreview();
    const run = this.previewRun;
    if (!this.previewBus) {
      this.previewBus = ctx.createGain();
      this.previewBus.gain.value = 0.8;
      this.previewBus.connect(this.master!);
    }
    this.previewVoice ??= loadVoice(ctx, 'piano', this.previewBus);
    const voice = await this.previewVoice;
    await resumed;
    if (run !== this.previewRun) return; // stopped or replaced while loading
    if (this.status === 'stopped') {
      this.master!.gain.cancelScheduledValues(ctx.currentTime);
      this.master!.gain.setValueAtTime(1, ctx.currentTime);
    }
    const t0 = ctx.currentTime + 0.08;
    const latency = (ctx.outputLatency || 0) + ctx.baseLatency;
    let end = 0;
    for (const n of notes) {
      voice.play(n.midi, t0 + n.t, n.dur, n.vel);
      end = Math.max(end, n.t + n.dur);
      if (onNote && !n.comp) this.previewTimers.push(setTimeout(() => onNote(n), (0.08 + n.t + latency) * 1000));
    }
    this.previewTimers.push(setTimeout(() => onEnd?.(), (0.08 + end + latency) * 1000));
  }

  stopPreview(): void {
    this.previewRun++;
    this.previewTimers.forEach(clearTimeout);
    this.previewTimers = [];
    void this.previewVoice?.then((v) => v.stop());
  }

  private setStatus(s: PlayerStatus, detail?: string): void {
    this.status = s;
    this.onStatus?.(s, detail);
  }

  private requestWakeLock(): void {
    navigator.wakeLock
      ?.request('screen')
      .then((l) => (this.wakeLock = l))
      .catch(() => {});
  }

  /** Re-acquire the screen lock when the app comes back to the foreground. */
  handleVisibility(): void {
    if (document.visibilityState === 'visible' && this.status === 'playing' && !this.wakeLock) this.requestWakeLock();
  }

  private tick(): void {
    const ctx = this.ctx!;
    const horizon = ctx.currentTime + SCHEDULE_AHEAD;
    while (this.nextBarTime < horizon + 0.1) this.scheduleBar();
    let i = 0;
    while (i < this.queue.length && this.queue[i]!.t < horizon) this.queue[i++]!.run();
    if (i) this.queue = this.queue.slice(i);
  }

  private enqueue(t: number, run: () => void): void {
    // Bars are generated in time order and each is short, so a sorted insert is cheap.
    let i = this.queue.length;
    while (i > 0 && this.queue[i - 1]!.t > t) i--;
    this.queue.splice(i, 0, { t, run });
  }

  private scheduleBar(): void {
    const ctx = this.ctx!;
    const chart = this.playing ?? this.current!;
    const base = this.current!;
    const spb = 60 / this.tempo;
    const barStart = this.nextBarTime;
    const countIn = this.countInLeft > 0;
    const { from: start, to: end } = this.range(chart.bars.length);
    const turn = countIn || !this.trade ? null : turnOf(this.trade, this.tradeBar);
    const turnEnds = !!turn && turnOf(this.trade!, this.tradeBar + 1) !== turn;
    let events: NoteEvent[];
    if (countIn) {
      const starts = new Set<number>();
      chart.groups.reduce((pos, g) => (starts.add(pos), pos + g), 0);
      events = Array.from({ length: chart.time.beats }, (_, b) => ({
        part: 'drums' as const,
        drum: 'rim' as const,
        at: b,
        dur: 0.2,
        vel: starts.has(b) ? 0.9 : 0.5,
      }));
    } else {
      const bctx = barContext(chart, this.bar, this.chorus, this.tempo, Math.random);
      events = this.style.bar(bctx, this.state);
      if (turn === 'you') {
        const backing = this.trade!.backing;
        events =
          backing === 'drums'
            ? events.filter((e) => e.part === 'drums')
            : backing === 'hat'
              ? hatOnly(chart.time.beats)
              : [];
      }
    }

    const harmony = this.voices.get(this.style.sounds.harmony);
    const bass = this.voices.get(this.style.sounds.bass);
    for (const ev of events) {
      const t = barStart + ev.at * spb;
      const dur = ev.dur * spb;
      if (ev.part === 'drums' && ev.drum) {
        const drum = ev.drum;
        this.enqueue(t, () => this.kit!.play(drum, t, ev.vel));
      } else if (ev.midi) {
        const voice = ev.part === 'bass' ? bass : harmony;
        if (!voice) continue;
        ev.midi.forEach((m, i) => {
          // A few ms of spread so chords don't sound machine-stacked.
          const tt = t + (ev.part === 'harmony' ? i * 0.006 + Math.random() * 0.004 : 0);
          this.enqueue(tt, () => voice.play(m, tt, dur, ev.vel));
        });
      }
    }

    // Position updates for the UI, on each beat, aligned with what is heard.
    const segs = segmentsOf(chart.bars[this.bar]!);
    const latency = (ctx.outputLatency || 0) + ctx.baseLatency;
    const barIndex = this.bar;
    const chorus = this.chorus;
    const { nextKey, keyChangeIn } = this.upcoming(chorus);
    // On the last bar before a key change, "next" is the first chord in the new key.
    const lastBar = !countIn && barIndex === end;
    const changingKey = keyChangeIn === 1 && nextKey && this.original ? nextKey : null;
    const nextChart = this.original && this.key ? this.nextPlaying(changingKey ?? this.key) : chart;
    const formTop = nextChart.bars[start]!.chords[0]!;
    const formTopBase = (changingKey && this.original ? transposeChart(this.original, changingKey) : base).bars[start]!.chords[0]!;
    // With cue 0, a reharmonized chord in a later bar stays a surprise: "next" shows the chord as written.
    const surprise = this.reharmLevel > 0 && this.cueBars === 0;
    const nextBars = changingKey ? null : nextChart.bars;
    for (let b = 0; b < chart.time.beats; b++) {
      const segIdx = segs.findIndex((s) => b >= s.start && b < s.start + s.beats);
      const seg = segs[segIdx]!;
      const nextSeg = segs[segIdx + 1];
      const nextChord = countIn
        ? (surprise ? base : chart).bars[start]!.chords[0]!
        : (nextSeg?.chord ??
          (lastBar ? (surprise ? formTopBase : formTop) : (surprise ? base : chart).bars[barIndex + 1]!.chords[0]!));
      const pos: Position = {
        countIn,
        chorus,
        bar: barIndex,
        beat: b,
        chord: countIn ? null : seg.chord,
        next: nextChord,
        chart: base,
        bars: chart.bars,
        nextBars,
        cue: this.cueBars,
        nextKey,
        keyChangeIn,
        start,
        end,
        turn,
        turnEnds,
      };
      const t = barStart + b * spb;
      this.enqueue(t, () => {
        const delay = Math.max(0, (t - ctx.currentTime + latency) * 1000);
        setTimeout(() => this.status === 'playing' && this.onPosition?.(pos), delay);
      });
    }

    this.nextBarTime += chart.time.beats * spb;
    if (countIn) {
      this.countInLeft--;
      return;
    }
    this.tradeBar++;
    this.bar++;
    // A loop changed while playing takes over at once if the next bar falls outside it.
    const pass = this.range(chart.bars.length);
    if (this.bar > end || this.bar > pass.to || this.bar < pass.from) {
      this.bar = pass.from;
      const finished = this.chorus++;
      const bpm = rampedTempo(this.tempo, this.ramp, finished);
      if (bpm !== this.tempo) {
        this.tempo = bpm;
        // Announce it when the new chorus is heard, not when it is scheduled.
        const delay = Math.max(0, (this.nextBarTime - this.ctx!.currentTime) * 1000);
        setTimeout(() => this.status === 'playing' && this.onTempo?.(bpm), delay);
      }
      let next: Key | undefined;
      if (this.pendingKey) next = this.pendingKey;
      else if (changesAfter(this.keyPlan, finished) && this.key) next = this.plannedKey ?? nextKeyInPlan(this.key, this.keyPlan);
      if (next && this.original) {
        this.key = next;
        this.pendingKey = undefined;
        this.plannedKey = undefined;
        this.current = transposeChart(this.original, next);
      }
      if (this.original && this.key) {
        this.versionNow = this.versionNext ?? reharmonize(this.original, this.reharmLevel);
        this.versionNext = reharmonize(this.original, this.reharmLevel);
        this.playing = transposeChart(this.versionNow, this.key);
      }
    }
  }
}

/** Hi-hat on the backbeats (2 and 4, or every other beat): enough to keep time, nothing else. */
function hatOnly(beats: number): NoteEvent[] {
  return Array.from({ length: beats }, (_, b) => b)
    .filter((b) => b % 2 === 1)
    .map((b) => ({ part: 'drums' as const, drum: 'hatFoot' as const, at: b, dur: 0.2, vel: 0.7 }));
}
