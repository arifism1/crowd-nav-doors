import { COST, DX, DY, INF, STRAIGHT, type Grid } from '../grid';
import { MinHeap } from '../heap';
import { newCounters, steerTo, fallbackDir, tileOf, type Agent, type NavStrategy, type Vec2 } from './NavStrategy';

/**
 * Grid A* with octile integer costs (10/14), no corner cutting, binary heap with lazy deletion,
 * and generation stamps so no per-search clearing of the node arrays.
 *
 * The goal is a region (all arena tiles, x >= arenaX). The octile distance to the nearest tile of
 * that half-plane is 10 * max(0, arenaX - x), which is admissible and consistent.
 *
 * `exitCost` generalises the goal test: expanding a tile with finite exitCost offers a virtual goal
 * with key g + exitCost; the search ends when that virtual node is popped. Plain A* uses
 * exitCost = 0 on arena tiles; the hybrid's local A* uses the repaired flow-field value.
 */
export class AStar {
  private readonly g: Int32Array;
  private readonly parent: Int32Array;
  private readonly seen: Int32Array;
  private readonly closed: Int32Array;
  private readonly heap = new MinHeap(1024);
  private gen = 0;
  nodesExpanded = 0;

  constructor(readonly grid: Grid) {
    const n = grid.n;
    this.g = new Int32Array(n);
    this.parent = new Int32Array(n);
    this.seen = new Int32Array(n);
    this.closed = new Int32Array(n);
  }

  h(i: number): number {
    const x = i % this.grid.w;
    const gap = this.grid.arenaX - x;
    return gap > 0 ? gap * STRAIGHT : 0;
  }

  /** Full A* to the arena. Returns the tile path (excluding start) or null. */
  findPath(start: number): number[] | null {
    const grid = this.grid;
    return this.search(start, (i) => (grid.isGoal(i) ? 0 : INF), Infinity);
  }

  /**
   * Generic bounded search. `radius` limits tiles to Chebyshev distance from the start.
   * If no exit is found inside the radius, returns a path to the expanded tile closest to the arena.
   */
  search(start: number, exitCost: (i: number) => number, radius: number): number[] | null {
    const { grid, g, parent, seen, closed, heap } = this;
    const { w } = grid;
    const gen = ++this.gen;
    const VIRTUAL = grid.n;
    const sx = start % w, sy = (start / w) | 0;
    heap.clear();
    g[start] = 0;
    parent[start] = -1;
    seen[start] = gen;
    heap.push(this.h(start), start);
    let bestExit = -1, bestExitCost = INF;
    let fallback = start, fallbackH = this.h(start);

    while (heap.size > 0) {
      const u = heap.pop();
      const key = heap.lastKey;
      if (u === VIRTUAL) {
        if (key === bestExitCost) break;
        continue;
      }
      if (closed[u] === gen) continue;
      closed[u] = gen;
      this.nodesExpanded++;
      const gu = g[u];
      const ex = exitCost(u);
      if (ex < INF) {
        const total = gu + ex;
        if (total < bestExitCost) {
          bestExitCost = total;
          bestExit = u;
          heap.push(total, VIRTUAL);
        }
        if (u !== start) continue; // exits are terminal
      }
      const hu = this.h(u);
      if (hu < fallbackH) {
        fallbackH = hu;
        fallback = u;
      }
      const ux = u % w, uy = (u / w) | 0;
      for (let k = 0; k < 8; k++) {
        const nx = ux + DX[k], ny = uy + DY[k];
        if (Math.abs(nx - sx) > radius || Math.abs(ny - sy) > radius) continue;
        if (!grid.canMove(ux, uy, k)) continue;
        const n = ny * w + nx;
        if (closed[n] === gen) continue;
        const ng = gu + COST[k];
        if (seen[n] !== gen || ng < g[n]) {
          seen[n] = gen;
          g[n] = ng;
          parent[n] = u;
          heap.push(ng + this.h(n), n);
        }
      }
    }

    let end = bestExit;
    if (end < 0) {
      if (radius === Infinity) return null;
      end = fallback;
    }
    const path: number[] = [];
    for (let t = end; t !== start && t >= 0; t = parent[t]) path.push(t);
    path.reverse();
    return path;
  }

  /** Cost of a tile path starting next to `start` (for tests). */
  static pathCost(grid: Grid, start: number, path: readonly number[]): number {
    let c = 0, prev = start;
    for (const t of path) {
      const dx = Math.abs((t % grid.w) - (prev % grid.w));
      const dy = Math.abs(Math.floor(t / grid.w) - Math.floor(prev / grid.w));
      c += dx + dy === 2 ? COST[4] : COST[0];
      prev = t;
    }
    return c;
  }
}

/** Follows a tile path: steer to the next waypoint, advance when within 0.5 tiles. Returns false if exhausted or lost. */
export function followPath(grid: Grid, agent: Agent, path: readonly number[], idx: { i: number }, out: Vec2): boolean {
  while (idx.i < path.length) {
    const d = steerTo(grid, agent, path[idx.i], out);
    if (d < 0.5 && idx.i < path.length - 1) {
      idx.i++;
      continue;
    }
    return d < 2.5; // pushed far off the path: caller re-plans
  }
  return false;
}

interface PathState {
  path: number[] | null;
  idx: { i: number };
  needsReplan: boolean;
}

/** Approach A: one A* path per agent; re-plan only agents whose remaining path crosses a changed tile. */
export class AStarNav implements NavStrategy {
  readonly id = 'A' as const;
  readonly counters = newCounters();
  private readonly astar: AStar;
  private readonly state: PathState[] = [];
  private readonly mark: Uint8Array;
  private lastDirty: readonly number[] = [];

  constructor(readonly grid: Grid) {
    this.astar = new AStar(grid);
    this.mark = new Uint8Array(grid.n);
  }

  private st(a: Agent): PathState {
    let s = this.state[a.id];
    if (!s) s = this.state[a.id] = { path: null, idx: { i: 0 }, needsReplan: false };
    return s;
  }

  onGridChanged(dirty: readonly number[]): void {
    const { mark, grid } = this;
    const w = grid.w;
    for (const i of dirty) mark[i] = 1;
    for (const s of this.state) {
      if (!s || !s.path || s.needsReplan) continue;
      const p = s.path;
      for (let j = Math.max(0, s.idx.i - 1); j < p.length; j++) {
        const t = p[j];
        if (mark[t]) {
          s.needsReplan = true;
          break;
        }
        if (j > 0) {
          const a = p[j - 1];
          const ax = a % w, ay = (a / w) | 0, tx = t % w, ty = (t / w) | 0;
          if (ax !== tx && ay !== ty && (mark[ay * w + tx] || mark[ty * w + ax])) {
            s.needsReplan = true;
            break;
          }
        }
      }
    }
    for (const i of dirty) mark[i] = 0;
    this.lastDirty = [...dirty];
  }

  tick(): void {}

  private plan(a: Agent, s: PathState, isReplan: boolean): void {
    const before = this.astar.nodesExpanded;
    s.path = this.astar.findPath(tileOf(this.grid, a));
    s.idx.i = 0;
    s.needsReplan = false;
    this.counters.plans++;
    if (isReplan) this.counters.replans++;
    this.counters.nodesExpanded += this.astar.nodesExpanded - before;
  }

  desiredDirection(a: Agent, out: Vec2): void {
    const s = this.st(a);
    if (s.needsReplan) this.plan(a, s, true);
    else if (!s.path || s.idx.i >= s.path.length) this.plan(a, s, false);
    if (!s.path || s.path.length === 0) return fallbackDir(out);
    if (!followPath(this.grid, a, s.path, s.idx, out)) {
      this.plan(a, s, false);
      if (!s.path || !followPath(this.grid, a, s.path, s.idx, out)) fallbackDir(out);
    }
  }

  onAgentRespawn(a: Agent): void {
    const s = this.st(a);
    s.path = null;
    s.needsReplan = false;
  }

  debugField(): null {
    return null;
  }

  debugPath(a: Agent): readonly number[] | null {
    const s = this.state[a.id];
    return s?.path ? s.path.slice(s.idx.i) : null;
  }

  debugDirty(): readonly number[] {
    return this.lastDirty;
  }
}
