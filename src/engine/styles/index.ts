import type { StyleId } from '../../content/styles';
import type { Style } from '../types';
import { bluesShuffle, slowBlues } from './shuffle';
import { straight } from './straight';
import { swing, swingBar } from './swing';

const swingUp: Style = { ...swing, id: 'swing-up', name: 'Up-tempo swing', bar: (c, s) => swingBar(c, s, { walking: true }) };
const ballad: Style = { ...swing, id: 'ballad', name: 'Ballad (in two)', bar: (c, s) => swingBar(c, s, { walking: false }) };

/** Styles with their own generator. Others fall back to the straight groove until built. */
const BUILT: Partial<Record<StyleId, Style>> = {
  swing,
  'swing-up': swingUp,
  ballad,
  'blues-shuffle': bluesShuffle,
  'slow-blues': slowBlues,
};

export function getStyle(id: StyleId): Style {
  return BUILT[id] ?? { ...straight, id, name: `${id} (basic groove)` };
}

export const isBuilt = (id: StyleId): boolean => id in BUILT;
