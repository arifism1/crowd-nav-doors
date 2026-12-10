import { describe, expect, it } from 'vitest';
import { INF } from '../src/sim/grid';
import { HybridNav } from '../src/sim/nav/hybrid';
import { World } from '../src/sim/world';

describe('hybrid (C)', () => {
  it('local A* paths lead agents out of the still-dirty region onto valid field tiles', () => {
    let total = 0, ok = 0;
    for (const seed of [1, 2, 3]) {
      const w = new World({ seed, approach: 'C', avoidance: false });
      for (let f = 0; f < 40 * 60; f++) {
        w.step();
        const nav = w.nav as HybridNav;
        for (const a of w.agents) {
          if (!a.local) continue;
          const p = nav.debugPath(a);
          if (!p || !p.length) continue;
          const end = p[p.length - 1];
          total++;
          if (!nav.field.isDirty(end) && nav.field.dist[end] < INF) ok++;
        }
      }
      expect(w.nav.counters.localSearches).toBeGreaterThan(0);
    }
    expect(total).toBeGreaterThan(20);
    expect(ok / total).toBeGreaterThan(0.95);
  });
});
