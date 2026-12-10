import { describe, expect, it } from 'vitest';
import { FlowField } from '../src/sim/nav/flowField';
import { FlowFieldNav } from '../src/sim/nav/flowField';
import { mulberry32 } from '../src/sim/rng';
import { World } from '../src/sim/world';
import { oracleDist, randomGrid } from './helpers';

describe('flow field', () => {
  it('full rebuild matches the Bellman-Ford oracle', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const g = randomGrid(seed);
      expect(Array.from(new FlowField(g).dist)).toEqual(Array.from(oracleDist(g)));
    }
  });

  it('incremental repair == full rebuild after random change sequences (40 seeds x 30 batches)', () => {
    for (let seed = 1; seed <= 40; seed++) {
      const g = randomGrid(seed, 20, 14, 0.18);
      const rng = mulberry32(seed * 977);
      const field = new FlowField(g);
      for (let batch = 0; batch < 30; batch++) {
        const k = 1 + Math.floor(rng() * 6);
        for (let j = 0; j < k; j++) g.toggleBlock(Math.floor(rng() * g.n));
        const { dirty } = g.flushChanges();
        field.beginRepair(dirty);
        field.step(Infinity);
        expect(Array.from(field.dist), `seed ${seed} batch ${batch}`).toEqual(Array.from(new FlowField(g).dist));
      }
    }
  });

  it('time-sliced repair converges to the same field', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const g = randomGrid(seed + 100, 20, 14, 0.18);
      const rng = mulberry32(seed);
      const field = new FlowField(g);
      for (let batch = 0; batch < 15; batch++) {
        for (let j = 0; j < 4; j++) g.toggleBlock(Math.floor(rng() * g.n));
        field.beginRepair(g.flushChanges().dirty);
        let slices = 0;
        while (!field.step(7)) slices++;
        expect(slices).toBeLessThan(1000);
        expect(Array.from(field.dist)).toEqual(Array.from(new FlowField(g).dist));
      }
    }
  });

  it('stays exact through real shutter and barricade events on the level', () => {
    const w = new World({ seed: 2, approach: 'B', avoidance: false });
    let checks = 0;
    for (let f = 0; f < 30 * 60; f++) {
      const before = w.gridChanges;
      w.step();
      if (w.gridChanges !== before) {
        const nav = w.nav as FlowFieldNav;
        expect(Array.from(nav.field.dist)).toEqual(Array.from(new FlowField(w.grid).dist));
        checks++;
      }
    }
    expect(checks).toBeGreaterThan(10);
  });
});
