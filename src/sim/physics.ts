import type { Grid } from './grid';
import type { Agent } from './nav/NavStrategy';

/** Move an agent whose tile is solid to the centre of the nearest free tile. */
export function ejectFromSolid(g: Grid, a: Agent): void {
  const tx = Math.floor(a.x), ty = Math.floor(a.y);
  if (g.inBounds(tx, ty) && !g.solid[g.idx(tx, ty)]) return;
  for (let r = 1; r <= 6; r++) {
    let best = -1, bestD = Infinity;
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
        const x = tx + dx, y = ty + dy;
        if (!g.inBounds(x, y) || g.solid[g.idx(x, y)]) continue;
        const d = (x + 0.5 - a.x) ** 2 + (y + 0.5 - a.y) ** 2;
        if (d < bestD) {
          bestD = d;
          best = g.idx(x, y);
        }
      }
    }
    if (best >= 0) {
      a.x = (best % g.w) + 0.5;
      a.y = Math.floor(best / g.w) + 0.5;
      a.vx = a.vy = 0;
      return;
    }
  }
}

/** Circle vs solid tiles: push out along the contact normal and drop velocity into the wall. */
export function collideWalls(g: Grid, a: Agent, r: number): void {
  const tx = Math.floor(a.x), ty = Math.floor(a.y);
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      const x = tx + dx, y = ty + dy;
      if (g.inBounds(x, y) && !g.solid[g.idx(x, y)]) continue;
      const cx = Math.min(Math.max(a.x, x), x + 1), cy = Math.min(Math.max(a.y, y), y + 1);
      const ex = a.x - cx, ey = a.y - cy;
      const d2 = ex * ex + ey * ey;
      if (d2 >= r * r || d2 < 1e-12) continue;
      const d = Math.sqrt(d2);
      a.x += (ex / d) * (r - d);
      a.y += (ey / d) * (r - d);
      const vn = (a.vx * ex + a.vy * ey) / d;
      if (vn < 0) {
        a.vx -= (vn * ex) / d;
        a.vy -= (vn * ey) / d;
      }
    }
  }
}
