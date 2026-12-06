import type { Style } from '../types';
import { fitsQuarterMeter, grooveBar, type GrooveSpec } from './groove';
import { straightBar } from './straight';

/* Step strings: 4 characters per beat (sixteenths). X accent, x normal, o soft, g ghost. */

const SAMBA: GrooveSpec = {
  cell: 4,
  lilt: 0.18,
  drums: [
    ['surdoMute', 'o.......o.......'],
    ['surdo', '....X.......X...'],
    ['kick', 'o..oo..oo..oo..o'],
    ['shaker', 'ogoXogoXogoXogoX'],
    ['tamborim', ['x.xx.x.x.xx.x.x.', 'x.x..x.x.x.x..x.']],
  ],
  fill: [['tamborim', 'xxxxx.x.']],
  bass: [
    [0, 'root', 0.7, 0.9],
    [0.75, 'lowfifth', 0.25, 0.55],
    [1, 'lowfifth', 0.9, 0.85],
    [2, 'root', 0.7, 0.9],
    [2.75, 'lowfifth', 0.25, 0.55],
    [3, 'lowfifth', 0.9, 0.85],
  ],
  comp: [
    [
      [0, 0.2, 0.5],
      [0.5, 0.2, 0.4],
      [1.25, 0.2, 0.45],
      [2, 0.2, 0.4],
      [2.5, 0.2, 0.5],
      [3.25, 0.2, 0.45],
    ],
    [
      [0.5, 0.2, 0.45],
      [1.25, 0.2, 0.45],
      [2.5, 0.2, 0.45],
      [3, 0.2, 0.4],
      [3.5, 0.2, 0.45],
    ],
  ],
};

const BOSSA: GrooveSpec = {
  cell: 4,
  drums: [
    ['rim', 'x..x..x...x..x..'],
    ['kick', 'x.....o.x.....o.'],
    ['hatClosed', 'o.g.o.g.o.g.o.g.'],
  ],
  bass: [
    [0, 'root', 1.4, 0.85],
    [1.5, 'fifth', 0.45, 0.6],
    [2, 'fifth', 1.4, 0.8],
    [3.5, 'next', 0.45, 0.65],
  ],
  comp: [
    [
      [0, 0.45, 0.42],
      [0.75, 0.4, 0.38],
      [1.5, 0.45, 0.4],
      [2.5, 0.4, 0.38],
      [3.25, 0.5, 0.4],
    ],
    [
      [0.5, 0.4, 0.4],
      [1.5, 0.45, 0.4],
      [2.25, 0.4, 0.38],
      [3, 0.4, 0.38],
      [3.5, 0.45, 0.4],
    ],
  ],
};

/** 2–3 son clave and cáscara over two bars, tumbao bass anticipating the next chord. */
const LATIN: GrooveSpec = {
  cell: 8,
  drums: [
    ['rim', '....x...x.......x.....x.....x...'],
    ['bell', 'x.x.xx.x.xx.x.x.x.x.xx.x.xx.x.x.'],
    ['kick', '......x.....x.........x.....x...'],
    ['hatFoot', '....x.......x.......x.......x...'],
  ],
  fill: [['snare', 'x.x.xxx.']],
  bass: [
    [1.5, 'fifth', 1.4, 0.8],
    [3, 'next', 1.4, 0.9],
    [5.5, 'fifth', 1.4, 0.8],
    [7, 'next', 1.4, 0.9],
  ],
  comp: [
    [0.5, 0.3, 0.42],
    [1.5, 0.3, 0.45],
    [2.5, 0.3, 0.42],
    [3.25, 0.3, 0.45],
    [4.5, 0.3, 0.42],
    [5.5, 0.3, 0.45],
    [6.5, 0.3, 0.42],
    [7.5, 0.3, 0.45],
  ],
};

const FUNK: GrooveSpec = {
  cell: 4,
  drums: [
    ['hatClosed', 'XoxoXoxoXoxoXoxo'],
    ['snare', ['....X..g.g..X..g', '....X....g..X.g.', '.g..X..g....X..g']],
    ['kick', ['X.....x...X.....', 'X..x......x..x..', 'X.....x.x.x.....']],
  ],
  fill: [['snare', 'xgxxXxxX']],
  bass: [
    [
      [0, 'root', 0.4, 0.95],
      [0.75, 'root', 0.15, 0.45],
      [1.5, 'octave', 0.25, 0.8],
      [1.75, 'seventh', 0.2, 0.7],
      [2.5, 'root', 0.4, 0.85],
      [3.25, 'fifth', 0.2, 0.6],
      [3.5, 'seventh', 0.2, 0.7],
      [3.75, 'octave', 0.2, 0.75],
    ],
    [
      [0, 'root', 0.6, 0.95],
      [1, 'octave', 0.2, 0.75],
      [1.5, 'root', 0.2, 0.6],
      [2.25, 'root', 0.3, 0.8],
      [2.75, 'third', 0.2, 0.65],
      [3, 'fifth', 0.2, 0.7],
      [3.5, 'octave', 0.2, 0.8],
    ],
  ],
  comp: [
    [
      [0.5, 0.15, 0.5],
      [1.5, 0.15, 0.45],
      [2.5, 0.15, 0.5],
      [3.25, 0.15, 0.45],
    ],
    [
      [0.75, 0.15, 0.5],
      [1.75, 0.15, 0.45],
      [2.75, 0.15, 0.5],
      [3.5, 0.2, 0.45],
    ],
  ],
};

const FUNK_HALF: GrooveSpec = {
  cell: 4,
  drums: [
    ['hatClosed', 'xoxoxoxoxoxoxoxo'],
    ['snare', ['g.......X......g', '...g....X..g....']],
    ['kick', ['X.........x..x..', 'X..x......x.....']],
  ],
  fill: [['snare', 'xxXx']],
  bass: [
    [0, 'root', 0.9, 0.95],
    [1.75, 'octave', 0.2, 0.7],
    [2.5, 'root', 0.4, 0.8],
    [3.5, 'seventh', 0.2, 0.7],
  ],
  comp: [
    [1.5, 0.2, 0.45],
    [3.5, 0.2, 0.45],
  ],
};

/* Forró: zabumba (low drum + bacalhau stick), triangle, accordion. Cells are 2/4. */

const BAIAO: GrooveSpec = {
  cell: 2,
  drums: [
    ['zabumba', 'X..x....'],
    ['bacalhau', '..x...x.'],
    ['triangleMute', 'xx.xxx.x'],
    ['triangle', '..x...x.'],
  ],
  bass: [
    [0, 'root', 0.7, 0.9],
    [0.75, 'fifth', 0.7, 0.8],
    [1.5, 'octave', 0.45, 0.7],
  ],
  comp: [
    [0, 0.6, 0.42],
    [0.75, 0.6, 0.42],
    [1.5, 0.4, 0.36],
  ],
};

const XOTE: GrooveSpec = {
  cell: 2,
  drums: [
    ['zabumba', 'X.....x.'],
    ['bacalhau', '....x...'],
    ['triangleMute', 'x.x.x.x.'],
    ['triangle', '..x...x.'],
  ],
  bass: [
    [0, 'root', 0.9, 0.9],
    [1, 'fifth', 0.45, 0.75],
    [1.5, 'octave', 0.45, 0.7],
  ],
  comp: [
    [0, 0.8, 0.4],
    [1.5, 0.45, 0.42],
  ],
};

const ARRASTA_PE: GrooveSpec = {
  cell: 2,
  drums: [
    ['zabumba', 'X...x...'],
    ['bacalhau', '..x...x.'],
    ['triangleMute', 'xxx.xxx.'],
    ['triangle', '...x...x'],
  ],
  bass: [
    [0, 'root', 0.45, 0.9],
    [1, 'fifth', 0.45, 0.8],
  ],
  comp: [
    [0.5, 0.3, 0.4],
    [1.5, 0.3, 0.4],
  ],
};

function grooveStyle(id: string, name: string, spec: GrooveSpec, sounds: Style['sounds']): Style {
  return {
    id,
    name,
    sounds,
    bar: (ctx, state) => (fitsQuarterMeter(ctx) ? grooveBar(ctx, state, spec) : straightBar(ctx, state)),
  };
}

export const samba = grooveStyle('samba', 'Samba', SAMBA, { harmony: 'nylon', bass: 'electric' });
export const bossa = grooveStyle('bossa', 'Bossa nova', BOSSA, { harmony: 'nylon', bass: 'upright' });
export const latinJazz = grooveStyle('latin-jazz', 'Latin jazz', LATIN, { harmony: 'piano', bass: 'upright' });
export const funk = grooveStyle('funk', 'Funk', FUNK, { harmony: 'rhodes', bass: 'electric' });
export const funkHalftime = grooveStyle('funk-halftime', 'Funk half-time', FUNK_HALF, { harmony: 'rhodes', bass: 'electric' });
export const baiao = grooveStyle('baiao', 'Baião', BAIAO, { harmony: 'accordion', bass: 'electric' });
export const xote = grooveStyle('xote', 'Xote', XOTE, { harmony: 'accordion', bass: 'electric' });
export const arrastaPe = grooveStyle('arrasta-pe', 'Arrasta-pé', ARRASTA_PE, { harmony: 'accordion', bass: 'electric' });
