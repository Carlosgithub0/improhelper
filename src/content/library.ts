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
