import { describe, expect, it } from 'vitest';
import { keyName, parseKey } from '../theory/keys';
import { changesAfter, chorusesUntilChange, nextKeyInPlan, parseKeyList, type KeyPlan } from './keyPlan';

const plan = (p: Partial<KeyPlan>): KeyPlan => ({ every: 1, step: 'fourths', custom: [], ...p });
const walk = (start: string, p: KeyPlan, n: number) => {
  let k = parseKey(start);
  const out = [keyName(k)];
  for (let i = 0; i < n; i++) out.push(keyName((k = nextKeyInPlan(k, p))));
  return out.join(' ');
};

describe('key practice plan', () => {
  it('moves by the chosen interval', () => {
    expect(walk('C', plan({ step: 'fourths' }), 4)).toBe('C F Bb Eb Ab');
    expect(walk('C', plan({ step: 'fifths' }), 3)).toBe('C G D A');
    expect(walk('C', plan({ step: 'half-up' }), 2)).toBe('C Db D');
    expect(walk('C', plan({ step: 'half-down' }), 2)).toBe('C B Bb');
    expect(walk('Am', plan({ step: 'fourths' }), 2)).toBe('Am Dm Gm');
  });
  it('cycles a custom list', () => {
    const { keys } = parseKeyList('C, Eb Gb A', 'major');
    expect(walk('C', plan({ step: 'custom', custom: keys }), 5)).toBe('C Eb Gb A C Eb');
    expect(walk('D', plan({ step: 'custom', custom: keys }), 1)).toBe('D C');
  });
  it('reports bad keys', () => {
    expect(parseKeyList('C H Bb', 'major').bad).toEqual(['H']);
  });
  it('random never repeats the key', () => {
    let k = parseKey('C');
    for (let i = 0; i < 50; i++) {
      const n = nextKeyInPlan(k, plan({ step: 'random' }));
      expect(keyName(n)).not.toBe(keyName(k));
      k = n;
    }
  });
  it('knows when to change', () => {
    const p = plan({ every: 2 });
    expect([0, 1, 2, 3].map((c) => changesAfter(p, c))).toEqual([false, true, false, true]);
    expect([0, 1, 2].map((c) => chorusesUntilChange(p, c))).toEqual([2, 1, 2]);
    expect(changesAfter(plan({ every: 0 }), 0)).toBe(false);
  });
});
