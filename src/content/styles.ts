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

export interface StyleInfo {
  readonly id: StyleId;
  readonly name: string;
  readonly group: string;
}

/** Display names and groups, in menu order. */
export const STYLE_INFO: readonly StyleInfo[] = [
  { id: 'swing', name: 'Swing', group: 'Jazz' },
  { id: 'swing-up', name: 'Up-tempo swing', group: 'Jazz' },
  { id: 'ballad', name: 'Ballad', group: 'Jazz' },
  { id: 'jazz-waltz', name: 'Jazz waltz', group: 'Jazz' },
  { id: 'latin-jazz', name: 'Latin jazz', group: 'Jazz' },
  { id: 'blues-shuffle', name: 'Blues shuffle', group: 'Blues & funk' },
  { id: 'slow-blues', name: 'Slow blues', group: 'Blues & funk' },
  { id: 'funk', name: 'Funk', group: 'Blues & funk' },
  { id: 'funk-halftime', name: 'Funk half-time', group: 'Blues & funk' },
  { id: 'samba', name: 'Samba', group: 'Brazilian' },
  { id: 'bossa', name: 'Bossa nova', group: 'Brazilian' },
  { id: 'baiao', name: 'Baião', group: 'Brazilian' },
  { id: 'xote', name: 'Xote', group: 'Brazilian' },
  { id: 'arrasta-pe', name: 'Arrasta-pé', group: 'Brazilian' },
  { id: 'fusion', name: 'Fusion', group: 'Fusion & odd meters' },
  { id: 'odd-meter', name: 'Odd meter', group: 'Fusion & odd meters' },
];

export const styleName = (id: StyleId): string => STYLE_INFO.find((s) => s.id === id)?.name ?? id;
