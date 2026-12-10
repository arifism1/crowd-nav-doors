import { COST, DX, DY, Grid, INF } from '../grid';
import { FlowField } from '../nav/flowField';
import type { GameSim } from './GameSim';

/**
 * "What if" routing for the build preview and the tactical scan: rebuild a flow field on a copy of
 * the current grid with extra blocked tiles, then trace the routes the crowd would take.
 */
export function previewField(sim: GameSim, extraBlocked: readonly number[]): Int32Array {
  const src = sim.grid;
  const g = new Grid(src.w, src.h, src.arenaX);
  for (let i = 0; i < src.n; i++) if (src.solid[i]) g.setWall(i % src.w, Math.floor(i / src.w));
  for (const i of extraBlocked) g.setWall(i % src.w, Math.floor(i / src.w));
  g.goalMask = sim.goal;
  return new FlowField(g).dist;
}

/** Follow steepest descent from each start tile to the goal. Returns tile-centre polylines. */
export function traceRoutes(grid: Grid, dist: Int32Array, starts: ReadonlyArray<readonly [number, number]>, extraBlocked: readonly number[] = [], maxSteps = 400): Array<Array<[number, number]>> {
  const blocked = new Set(extraBlocked);
  const out: Array<Array<[number, number]>> = [];
  for (const [sx0, sy0] of starts) {
    let x = Math.floor(sx0), y = Math.floor(sy0);
    if (!grid.inBounds(x, y) || dist[grid.idx(x, y)] >= INF) continue;
    const line: Array<[number, number]> = [[sx0, sy0]];
    for (let s = 0; s < maxSteps; s++) {
      const i = grid.idx(x, y);
      if (dist[i] === 0) break;
      let best = -1, bv = INF;
      for (let k = 0; k < 8; k++) {
        const nx = x + DX[k], ny = y + DY[k];
        if (!grid.inBounds(nx, ny)) continue;
        const n = grid.idx(nx, ny);
        if (blocked.has(n)) continue;
        if (k >= 4 && (dist[grid.idx(nx, y)] >= INF || dist[grid.idx(x, ny)] >= INF)) continue;
        const v = dist[n] + COST[k];
        if (v < bv) {
          bv = v;
          best = k;
        }
      }
      if (best < 0 || bv >= INF) break;
      x += DX[best];
      y += DY[best];
      line.push([x + 0.5, y + 0.5]);
    }
    out.push(line);
  }
  return out;
}

/** Representative start points: a few spawn-lane points plus a sample of live enemies. */
export function routeStarts(sim: GameSim, maxEnemies = 10): Array<[number, number]> {
  const s = sim.map.spawn;
  const pts: Array<[number, number]> = [];
  for (let k = 0; k < 4; k++) pts.push([s.x1 + 0.5, s.y0 + ((k + 0.5) / 4) * (s.y1 - s.y0)]);
  const step = Math.max(1, Math.floor(sim.enemies.length / maxEnemies));
  for (let i = 0; i < sim.enemies.length; i += step) pts.push([sim.enemies[i].x, sim.enemies[i].y]);
  return pts;
}
