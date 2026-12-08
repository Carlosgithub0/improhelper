import type { StyleId } from '../content/styles';
import type { KeyStep } from '../engine/keyPlan';
import type { ReharmLevel } from '../engine/reharm';
import type { Part } from '../engine/types';

/** Everything needed to get back to a practice situation. */
export interface Setup {
  readonly chart: string;
  readonly style: StyleId;
  /** Tonic as written in the key menu, e.g. "Eb". */
  readonly key: string;
  readonly tempo: number;
  /** "0", "1", "2", "4" or "n" (then everyN). */
  readonly every: string;
  readonly everyN: number;
  readonly step: KeyStep;
  readonly customKeys: string;
  readonly volumes: Record<Part, number>;
  /** Reharmonization level 0–3 and how many bars ahead changes show (older pins lack these). */
  readonly reharm?: ReharmLevel;
  readonly cue?: number;
  /** Tempo ramp id ("off", "2x1"…) and its ceiling. */
  readonly ramp?: string;
  readonly rampMax?: number;
  /** Ear training: chords hidden until heard. */
  readonly ear?: boolean;
  /** Loop: "" for the whole form, "s:<bar>" for the section starting at a bar, "b:<from>-<to>" for bars (1-based). */
  readonly loop?: string;
  /** Trade every N bars (0 = off) and what plays during your turn. */
  readonly trade?: number;
  readonly tradeBacking?: string;
  /** Score the note you land on at each chord change (MIDI). */
  readonly targets?: boolean;
}

/** View preferences, kept across launches but not part of a pin. */
export interface Prefs {
  showScales: boolean;
  showKeys: boolean;
  showIdeas: boolean;
  panelHidden: boolean;
  /** Listen to a MIDI keyboard. */
  midi: boolean;
}

export const MAX_PINS = 3;

const LAST = 'improhelper.last';
const PINS = 'improhelper.pins';
const PREFS = 'improhelper.prefs';

function read<T>(key: string): T | undefined {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : undefined;
  } catch {
    return undefined;
  }
}

function write(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* storage full or blocked: settings just won't persist */
  }
}

export const loadLast = (): Setup | undefined => read<Setup>(LAST);
export const saveLast = (s: Setup): void => write(LAST, s);

export function loadPins(): (Setup | null)[] {
  const pins = read<(Setup | null)[]>(PINS) ?? [];
  return Array.from({ length: MAX_PINS }, (_, i) => pins[i] ?? null);
}
export const savePins = (pins: (Setup | null)[]): void => write(PINS, pins);

export const loadPrefs = (): Prefs => ({
  showScales: true,
  showKeys: true,
  showIdeas: false,
  panelHidden: false,
  midi: false,
  ...read<Partial<Prefs>>(PREFS),
});
export const savePrefs = (p: Prefs): void => write(PREFS, p);
