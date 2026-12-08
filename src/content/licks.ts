import { parseKey, type Key } from '../theory/keys';

/** A short phrase in ABC notation with the context it's meant for. See content/README.md. */
export interface Lick {
  readonly id: string;
  readonly title: string;
  /** Library group, e.g. "Major ii–V–I". */
  readonly context: string;
  /** Key the lick is written in; transposition is relative to it. */
  readonly key: Key;
  readonly tempo: number;
  readonly swing: boolean;
  readonly tags: readonly string[];
  readonly description?: string;
  /** ABC body (M:, L:, K: and the music), without X: or T:. */
  readonly abc: string;
}

export class LickError extends Error {}

export function parseLick(id: string, text: string): Lick {
  const [head, ...rest] = text.replace(/\r\n?/g, '\n').split(/^---$/m);
  if (!rest.length) throw new LickError(`${id}: missing "---" between header and ABC`);
  const fields = new Map<string, string>();
  for (const line of head!.split('\n')) {
    const m = /^(\w+):\s*(.*)$/.exec(line.trim());
    if (m) fields.set(m[1]!.toLowerCase(), m[2]!.trim());
  }
  const need = (k: string) => {
    const v = fields.get(k);
    if (!v) throw new LickError(`${id}: missing "${k}:"`);
    return v;
  };
  const abc = rest.join('---').trim();
  if (!/^K:/m.test(abc)) throw new LickError(`${id}: the ABC needs a K: line`);
  return {
    id,
    title: need('title'),
    context: need('context'),
    key: parseKey(need('key')),
    tempo: Number(fields.get('tempo') ?? 120),
    swing: (fields.get('feel') ?? 'swing') !== 'straight',
    tags: (fields.get('tags') ?? '')
      .split(',')
      .map((t) => t.trim())
      .filter(Boolean),
    description: fields.get('description'),
    abc,
  };
}

const files = import.meta.glob('../../content/licks/*.abc', { query: '?raw', import: 'default', eager: true }) as Record<string, string>;

export const LICKS: readonly Lick[] = Object.entries(files)
  .map(([path, text]) => parseLick(path.split('/').pop()!.replace(/\.abc$/, ''), text))
  .sort((a, b) => a.title.localeCompare(b.title));

const CONTEXT_ORDER = ['Major ii–V–I', 'Minor ii–V–i', 'Jazz forms & substitutions', 'Blues', 'Dominant colours', 'Modal & fusion', 'Brazilian', 'Game & classical', 'Endings & quotes'];

export function lickGroups(): { name: string; licks: Lick[] }[] {
  const names = [...new Set(LICKS.map((l) => l.context))];
  const rank = (g: string) => (CONTEXT_ORDER.includes(g) ? CONTEXT_ORDER.indexOf(g) : CONTEXT_ORDER.length);
  names.sort((a, b) => rank(a) - rank(b) || a.localeCompare(b));
  return names.map((name) => ({ name, licks: LICKS.filter((l) => l.context === name) }));
}

/** The full ABC tune to hand to abcjs. */
export const lickAbc = (l: Lick): string => `X:1\n${l.abc}\n`;
