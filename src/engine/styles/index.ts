import type { StyleId } from '../../content/styles';
import type { Style } from '../types';
import { arrastaPe, baiao, bossa, funk, funkHalftime, latinJazz, samba, xote } from './grooves';
import { bluesShuffle, slowBlues } from './shuffle';
import { fusionStyle, oddMeter } from './straight';
import { swing, swingBar } from './swing';

const swingUp: Style = { ...swing, id: 'swing-up', name: 'Up-tempo swing' };
const ballad: Style = { ...swing, id: 'ballad', name: 'Ballad (in two)', bar: (c, s) => swingBar(c, s, { walking: false }) };
const jazzWaltz: Style = { ...swing, id: 'jazz-waltz', name: 'Jazz waltz' };

const STYLES: Record<StyleId, Style> = {
  swing,
  'swing-up': swingUp,
  ballad,
  'jazz-waltz': jazzWaltz,
  'latin-jazz': latinJazz,
  'blues-shuffle': bluesShuffle,
  'slow-blues': slowBlues,
  funk,
  'funk-halftime': funkHalftime,
  samba,
  bossa,
  baiao,
  xote,
  'arrasta-pe': arrastaPe,
  fusion: fusionStyle,
  'odd-meter': oddMeter,
};

export function getStyle(id: StyleId): Style {
  return STYLES[id];
}
