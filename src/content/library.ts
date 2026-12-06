import { parseChart, type Chart } from './chart';

const files = import.meta.glob('../../content/progressions/*.chart', {
  query: '?raw',
  import: 'default',
  eager: true,
}) as Record<string, string>;

const idOf = (path: string) => path.split('/').pop()!.replace(/\.chart$/, '');

/** Every progression in content/progressions, sorted by title. Throws on the first broken file. */
export const PROGRESSIONS: readonly Chart[] = Object.entries(files)
  .map(([path, text]) => parseChart(idOf(path), text))
  .sort((a, b) => a.title.localeCompare(b.title));

export function getProgression(id: string): Chart | undefined {
  return PROGRESSIONS.find((c) => c.id === id);
}

/** Library groups in a fixed order (unknown groups last, alphabetically). */
const GROUP_ORDER = ['Jazz essentials', 'Blues', 'Jazz forms & substitutions', 'Modal, fusion & odd meters', 'Game & classical', 'Brazilian'];

export function progressionGroups(): { name: string; charts: Chart[] }[] {
  const names = [...new Set(PROGRESSIONS.map((c) => c.group))];
  const rank = (g: string) => (GROUP_ORDER.includes(g) ? GROUP_ORDER.indexOf(g) : GROUP_ORDER.length);
  names.sort((a, b) => rank(a) - rank(b) || a.localeCompare(b));
  return names.map((name) => ({ name, charts: PROGRESSIONS.filter((c) => c.group === name) }));
}
