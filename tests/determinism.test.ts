import { describe, expect, it } from 'vitest';
import { APPROACHES } from '../src/sim/nav';
import { World } from '../src/sim/world';

const hashAfter = (seed: number, approach: (typeof APPROACHES)[number], avoidance: boolean, s = 8) => {
  const w = new World({ seed, approach, avoidance });
  w.run(s);
  return w.hash();
};

describe('determinism', () => {
  for (const approach of APPROACHES) {
    it(`${approach}: same seed gives the same state hash`, () => {
      expect(hashAfter(3, approach, true)).toBe(hashAfter(3, approach, true));
      expect(hashAfter(3, approach, false)).not.toBe(hashAfter(4, approach, false));
    });
  }

  it('B (incremental) and B0 (full rebuild) produce identical crowds', () => {
    expect(hashAfter(5, 'B', true, 15)).toBe(hashAfter(5, 'B0', true, 15));
  });

  it('work counters are deterministic', () => {
    const a = new World({ seed: 1, approach: 'A', avoidance: false });
    const b = new World({ seed: 1, approach: 'A', avoidance: false });
    a.run(10);
    b.run(10);
    expect(a.nav.counters).toEqual(b.nav.counters);
  });
});
