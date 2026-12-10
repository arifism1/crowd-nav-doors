import { COST, DX, DY, INF, type Grid } from '../grid';
import { MinHeap } from '../heap';
import { newCounters, steerTo, fallbackDir, tileOf, type Agent, type NavStrategy, type Vec2, type ApproachId } from './NavStrategy';

/**
 * Integer Dijkstra distance field from every arena tile (multi-source), octile costs 10/14,
 * no corner cutting. Supports a full rebuild and an incremental repair of only the region a
 * change can affect. The repair can also be run in slices (see `step(budget)`) for approach C.
 *
 * Incremental repair, for the tiles that flipped this frame:
 *  1. Blocked tiles: invalidate every tile whose distance may have been derived through them
 *     (dist[n] == dist[u] + cost(u,n), checked with geometric costs so it is conservative),
 *     including diagonal moves that cut the new wall's corner. Invalidated tiles get INF.
 *  2. Re-seed invalidated tiles from their valid (non-invalidated) neighbours.
 *  3. Opened tiles: seed them and their orthogonal neighbours (new diagonal moves) so
 *     shorter routes propagate.
 *  4. Dijkstra from the seeds with lazy deletion until the heap is empty.
 * Non-invalidated tiles keep values that are still achievable, so the result equals a full rebuild
 * (tests/flowField.test.ts checks this property over random change sequences).
 */
export class FlowField {
  readonly dist: Int32Array;
  private readonly old: Int32Array;
  private readonly inv: Int32Array;
  private readonly settled: Int32Array;
  private readonly heap = new MinHeap(4096);
  private stamp = 0;
  /** Tiles invalidated by the current (or last) repair. */
  invalidated: number[] = [];
  /** True while a sliced repair still has work queued. */
  jobActive = false;
  /** Work counter: heap pops that settled a tile + tiles invalidated. */
  work = 0;

  constructor(readonly grid: Grid) {
    this.dist = new Int32Array(grid.n);
    this.old = new Int32Array(grid.n);
    this.inv = new Int32Array(grid.n);
    this.settled = new Int32Array(grid.n);
    this.rebuild();
  }

  /** Full multi-source Dijkstra from the arena. */
  rebuild(): void {
    const { grid, dist, heap } = this;
    this.stamp++;
    dist.fill(INF);
    heap.clear();
    for (let i = 0; i < grid.n; i++) {
      if (grid.isGoal(i)) {
        dist[i] = 0;
        heap.push(0, i);
      }
    }
    this.invalidated = [];
    this.jobActive = true;
    this.drain(Infinity);
  }

  private mark(i: number, I: number[]): void {
    this.inv[i] = this.stamp;
    this.old[i] = this.dist[i];
    I.push(i);
  }

  /** Start an incremental repair for the given flipped tiles. Invalidation and seeding run now. */
  beginRepair(dirty: readonly number[]): void {
    const { grid, dist, inv, heap } = this;
    const { w, h, solid } = grid;
    const stamp = ++this.stamp;
    const I: number[] = (this.invalidated = []);
    const opened: number[] = [];
    heap.clear();

    for (const i of dirty) {
      if (!solid[i]) {
        opened.push(i);
        continue;
      }
      if (dist[i] !== INF && inv[i] !== stamp) this.mark(i, I);
      // Diagonal moves between two orthogonal neighbours of a new wall now cut its corner.
      const x = i % w, y = (i / w) | 0;
      const pairs = [
        [x + 1, y, x, y - 1],
        [x, y - 1, x - 1, y],
        [x - 1, y, x, y + 1],
        [x, y + 1, x + 1, y],
      ];
      for (const [x1, y1, x2, y2] of pairs) {
        if (x1 < 0 || y1 < 0 || x1 >= w || y1 >= h || x2 < 0 || y2 < 0 || x2 >= w || y2 >= h) continue;
        const n1 = y1 * w + x1, n2 = y2 * w + x2;
        const d1 = dist[n1], d2 = dist[n2];
        if (d1 === INF || d2 === INF) continue;
        if (d1 === d2 + COST[4] && d1 !== 0 && inv[n1] !== stamp) this.mark(n1, I);
        if (d2 === d1 + COST[4] && d2 !== 0 && inv[n2] !== stamp) this.mark(n2, I);
      }
    }

    // 1. Invalidate descendants (BFS over "could have been derived from" edges).
    for (let head = 0; head < I.length; head++) {
      const u = I[head];
      const du = this.old[u];
      const ux = u % w, uy = (u / w) | 0;
      for (let k = 0; k < 8; k++) {
        const nx = ux + DX[k], ny = uy + DY[k];
        if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
        const n = ny * w + nx;
        if (inv[n] === stamp) continue;
        const dn = dist[n];
        if (dn === INF || dn === 0) continue;
        if (dn === du + COST[k]) this.mark(n, I);
      }
    }
    for (const u of I) dist[u] = INF;
    this.work += I.length;

    // 2. Re-seed invalidated tiles from valid neighbours.
    for (const u of I) {
      if (solid[u]) continue;
      if (grid.isGoal(u)) {
        dist[u] = 0;
        heap.push(0, u);
        continue;
      }
      const ux = u % w, uy = (u / w) | 0;
      let best = INF;
      for (let k = 0; k < 8; k++) {
        if (!grid.canMove(ux, uy, k)) continue;
        const n = (uy + DY[k]) * w + ux + DX[k];
        if (inv[n] === stamp) continue;
        const v = dist[n] + COST[k];
        if (v < best) best = v;
      }
      if (best < INF) {
        dist[u] = best;
        heap.push(best, u);
      }
    }

    // 3. Opened tiles and their orthogonal neighbours.
    for (const i of opened) {
      if (grid.isGoal(i)) {
        dist[i] = 0;
        heap.push(0, i);
      } else {
        const x = i % w, y = (i / w) | 0;
        let best = INF;
        for (let k = 0; k < 8; k++) {
          if (!grid.canMove(x, y, k)) continue;
          const n = (y + DY[k]) * w + x + DX[k];
          const v = dist[n] + COST[k];
          if (v < best) best = v;
        }
        if (best < dist[i]) {
          dist[i] = best;
          heap.push(best, i);
        }
      }
      const x = i % w, y = (i / w) | 0;
      for (let k = 0; k < 4; k++) {
        const nx = x + DX[k], ny = y + DY[k];
        if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
        const n = ny * w + nx;
        if (!solid[n] && dist[n] < INF) heap.push(dist[n], n);
      }
    }
    this.jobActive = true;
  }

  /** Run up to `budget` settling pops. Returns true when the repair is complete. */
  step(budget: number): boolean {
    if (!this.jobActive) return true;
    return this.drain(budget);
  }

  private drain(budget: number): boolean {
    const { grid, dist, heap, settled } = this;
    const { w } = grid;
    const stamp = this.stamp;
    let pops = 0;
    while (heap.size > 0) {
      if (pops >= budget) return false;
      const u = heap.pop();
      const du = heap.lastKey;
      if (du !== dist[u]) continue; // stale entry
      pops++;
      settled[u] = stamp;
      const ux = u % w, uy = (u / w) | 0;
      for (let k = 0; k < 8; k++) {
        if (!grid.canMove(ux, uy, k)) continue;
        const n = (uy + DY[k]) * w + ux + DX[k];
        const nd = du + COST[k];
        if (nd < dist[n]) {
          dist[n] = nd;
          heap.push(nd, n);
        }
      }
    }
    this.work += pops;
    this.jobActive = false;
    return true;
  }

  /** Is tile i invalidated by the running repair and not yet settled? */
  isDirty(i: number): boolean {
    return this.jobActive && this.inv[i] === this.stamp && this.settled[i] !== this.stamp;
  }

  /** Neighbour on a shortest route to the arena, or -1. */
  bestNeighbor(i: number): number {
    const { grid, dist } = this;
    const w = grid.w;
    const x = i % w, y = (i / w) | 0;
    let best = -1, bestV = INF;
    for (let k = 0; k < 8; k++) {
      if (!grid.canMove(x, y, k)) continue;
      const n = (y + DY[k]) * w + x + DX[k];
      const v = dist[n] + COST[k];
      if (v < bestV) {
        bestV = v;
        best = n;
      }
    }
    return best;
  }
}

/** Steer an agent down the field: towards the centre of the best neighbouring tile. */
export function followField(field: FlowField, agent: Agent, out: Vec2): void {
  const grid = field.grid;
  const t = tileOf(grid, agent);
  if (t < 0 || t >= grid.n) return fallbackDir(out);
  if (grid.isGoal(t)) return fallbackDir(out);
  const n = field.bestNeighbor(t);
  if (n < 0 || field.dist[n] >= INF) return fallbackDir(out);
  steerTo(grid, agent, n, out);
}

/** Approaches B (incremental repair) and B0 (full rebuild on every change). */
export class FlowFieldNav implements NavStrategy {
  readonly counters = newCounters();
  readonly field: FlowField;
  private lastDirty: number[] = [];

  constructor(
    readonly grid: Grid,
    readonly id: Extract<ApproachId, 'B' | 'B0'>,
  ) {
    this.field = new FlowField(grid);
    this.field.work = 0;
  }

  onGridChanged(dirty: readonly number[]): void {
    if (this.id === 'B0') {
      this.field.rebuild();
      this.lastDirty = [...dirty];
    } else {
      this.field.beginRepair(dirty);
      this.field.step(Infinity);
      this.lastDirty = this.field.invalidated;
    }
    this.counters.tilesRelaxed = this.field.work;
  }

  tick(): void {}

  desiredDirection(agent: Agent, out: Vec2): void {
    followField(this.field, agent, out);
  }

  onAgentRespawn(): void {}

  debugField(): Int32Array {
    return this.field.dist;
  }

  debugPath(): null {
    return null;
  }

  debugDirty(): readonly number[] {
    return this.lastDirty;
  }
}
