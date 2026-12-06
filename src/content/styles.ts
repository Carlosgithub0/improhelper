/** Backing styles a chart can list. Each gets a generator in Phase 4/6. */
export const STYLE_IDS = [
  'swing',
  'swing-up',
  'ballad',
  'jazz-waltz',
  'latin-jazz',
  'blues-shuffle',
  'slow-blues',
  'funk',
  'funk-halftime',
  'samba',
  'bossa',
  'baiao',
  'xote',
  'arrasta-pe',
  'fusion',
  'odd-meter',
] as const;

export type StyleId = (typeof STYLE_IDS)[number];
