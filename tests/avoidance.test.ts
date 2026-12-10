import { describe, expect, it } from 'vitest';
import { World } from '../src/sim/world';

describe('local avoidance', () => {
  it('reduces body overlaps in the doorway crowd', () => {
    for (const seed of [1, 2]) {
      const off = new World({ seed, approach: 'B', avoidance: false });
      const on = new World({ seed, approach: 'B', avoidance: true });
      off.run(15);
      on.run(15);
      const mOff = off.metrics(), mOn = on.metrics();
      expect(mOn.overlapPairsMean).toBeLessThan(mOff.overlapPairsMean * 0.5);
    }
  });
});
