import { describe, expect, it } from 'vitest';
import { INF } from '../src/sim/grid';
import { AStar } from '../src/sim/nav/astar';
import { mulberry32 } from '../src/sim/rng';
import { oracleDist, randomGrid } from './helpers';

describe('A*', () => {
  it('returns optimal octile paths on random small grids (vs Bellman-Ford oracle)', () => {
    let checked = 0;
    for (let seed = 1; seed <= 40; seed++) {
      const g = randomGrid(seed, 12, 8, 0.25, 2);
      const oracle = oracleDist(g);
      const astar = new AStar(g);
      const rng = mulberry32(seed * 31);
      for (let k = 0; k < 10; k++) {
        const start = Math.floor(rng() * g.n);
        if (g.solid[start] || g.isGoal(start)) continue;
        const path = astar.findPath(start);
        if (oracle[start] >= INF) {
          expect(path).toBeNull();
          continue;
        }
        expect(path).not.toBeNull();
        expect(g.isGoal(path![path!.length - 1])).toBe(true);
        expect(AStar.pathCost(g, start, path!)).toBe(oracle[start]);
        checked++;
      }
    }
    expect(checked).toBeGreaterThan(150);
  });

  it('never cuts wall corners', () => {
    const g = randomGrid(7, 12, 8, 0.3, 2);
    const astar = new AStar(g);
    for (let s = 0; s < g.n; s++) {
      if (g.solid[s] || g.isGoal(s)) continue;
      const path = astar.findPath(s);
      if (!path) continue;
      let prev = s;
      for (const t of path) {
        const px = prev % g.w, py = Math.floor(prev / g.w), tx = t % g.w, ty = Math.floor(t / g.w);
        if (px !== tx && py !== ty) {
          expect(g.solid[py * g.w + tx]).toBe(0);
          expect(g.solid[ty * g.w + px]).toBe(0);
        }
        prev = t;
      }
    }
  });
});
