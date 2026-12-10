import { COST, DX, DY, Grid, INF } from '../src/sim/grid';
import { mulberry32 } from '../src/sim/rng';

/** Random small grid with ~density walls; arena is the rightmost `arenaW` columns. */
export function randomGrid(seed: number, w = 20, h = 14, density = 0.22, arenaW = 3): Grid {
  const rng = mulberry32(seed);
  const g = new Grid(w, h, w - arenaW);
  for (let y = 0; y < h; y++) for (let x = 0; x < w - arenaW; x++) if (rng() < density) g.setWall(x, y);
  return g;
}

/** Independent oracle: Bellman-Ford style relaxation to a fixed point. */
export function oracleDist(g: Grid): Int32Array {
  const d = new Int32Array(g.n).fill(INF);
  for (let i = 0; i < g.n; i++) if (g.isGoal(i)) d[i] = 0;
  let changed = true;
  while (changed) {
    changed = false;
    for (let i = 0; i < g.n; i++) {
      if (g.solid[i]) continue;
      const x = i % g.w, y = Math.floor(i / g.w);
      for (let k = 0; k < 8; k++) {
        if (!g.canMove(x, y, k)) continue;
        const n = (y + DY[k]) * g.w + x + DX[k];
        if (d[n] + COST[k] < d[i]) {
          d[i] = d[n] + COST[k];
          changed = true;
        }
      }
    }
  }
  return d;
}
