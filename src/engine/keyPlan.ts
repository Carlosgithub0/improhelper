import { keyBySemitones, keyOnPc, parseKey, type Key, type Mode } from '../theory/keys';
import { mod, pitchClass } from '../theory/notes';

export type KeyStep = 'fourths' | 'fifths' | 'half-up' | 'half-down' | 'whole-up' | 'minor-third-up' | 'random' | 'custom';

export const KEY_STEPS: readonly { id: KeyStep; label: string; semis?: number }[] = [
  { id: 'fourths', label: 'Up a 4th (circle of 4ths)', semis: 5 },
  { id: 'fifths', label: 'Up a 5th (circle of 5ths)', semis: 7 },
  { id: 'half-up', label: 'Half step up', semis: 1 },
  { id: 'half-down', label: 'Half step down', semis: -1 },
  { id: 'whole-up', label: 'Whole step up', semis: 2 },
  { id: 'minor-third-up', label: 'Minor 3rd up', semis: 3 },
  { id: 'random', label: 'Random' },
  { id: 'custom', label: 'Custom list' },
];

export interface KeyPlan {
  /** Change key after this many choruses; 0 = never. */
  readonly every: number;
  readonly step: KeyStep;
  /** Keys to cycle through for 'custom'. */
  readonly custom: readonly Key[];
}

export const NO_KEY_PLAN: KeyPlan = { every: 0, step: 'fourths', custom: [] };

/** Does the key change at the end of chorus `chorus` (0-based)? */
export const changesAfter = (plan: KeyPlan, chorus: number): boolean => plan.every > 0 && (chorus + 1) % plan.every === 0;

/** Choruses left before the change, counting the current one (1 = after this chorus), or null. */
export const chorusesUntilChange = (plan: KeyPlan, chorus: number): number | null =>
  plan.every > 0 ? plan.every - (chorus % plan.every) : null;

export function nextKeyInPlan(current: Key, plan: KeyPlan, rng: () => number = Math.random): Key {
  const pc = pitchClass(current.tonic);
  if (plan.step === 'custom' && plan.custom.length) {
    const i = plan.custom.findIndex((k) => pitchClass(k.tonic) === pc);
    const next = plan.custom[(i + 1) % plan.custom.length]!;
    return { tonic: next.tonic, mode: current.mode };
  }
  if (plan.step === 'random') {
    const shift = 1 + Math.floor(rng() * 11);
    return keyOnPc(mod(pc + shift, 12), current.mode);
  }
  const semis = KEY_STEPS.find((s) => s.id === plan.step)?.semis ?? 5;
  return keyBySemitones(current, semis);
}

/** Parse "C Eb F#, Ab" into keys of the given mode; unreadable tokens are returned in `bad`. */
export function parseKeyList(text: string, mode: Mode): { keys: Key[]; bad: string[] } {
  const keys: Key[] = [];
  const bad: string[] = [];
  for (const tok of text.split(/[\s,;]+/).filter(Boolean)) {
    try {
      const k = parseKey(tok.replace(/m$/, ''));
      keys.push({ tonic: k.tonic, mode });
    } catch {
      bad.push(tok);
    }
  }
  return { keys, bad };
}
