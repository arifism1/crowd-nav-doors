import { INF, type Grid } from '../grid';
import { AStar, followPath } from './astar';
import { FlowField, followField } from './flowField';
import { newCounters, fallbackDir, tileOf, type Agent, type NavStrategy, type Vec2 } from './NavStrategy';

/** Settling pops the hybrid may spend on field repair per frame. */
export const HYBRID_TILE_BUDGET = 256;
/** Chebyshev radius of the hybrid's local A*. */
export const LOCAL_RADIUS = 12;

interface LocalState {
  path: number[] | null;
  idx: { i: number };
  job: number;
}

/**
 * Approach C: B's incremental repair, time-sliced to HYBRID_TILE_BUDGET settled tiles per frame.
 * Agents standing in the still-dirty region (invalidated, not yet settled) run a short local A*
 * (radius 12) whose goal is any clean tile, scored g + field value there, and follow it until the
 * field catches up. A new change while a repair is still running finishes that repair at once.
 */
export class HybridNav implements NavStrategy {
  readonly id = 'C' as const;
  readonly counters = newCounters();
  readonly field: FlowField;
  private readonly astar: AStar;
  private readonly local: LocalState[] = [];
  private job = 0;
  private readonly exitCost: (i: number) => number;

  constructor(
    readonly grid: Grid,
    readonly budget = HYBRID_TILE_BUDGET,
    readonly radius = LOCAL_RADIUS,
  ) {
    this.field = new FlowField(grid);
    this.field.work = 0;
    this.astar = new AStar(grid);
    const f = this.field;
    this.exitCost = (i) => (f.isDirty(i) || f.dist[i] >= INF ? INF : f.dist[i]);
  }

  onGridChanged(dirty: readonly number[]): void {
    if (this.field.jobActive) {
      this.field.step(Infinity);
      this.counters.forcedFlushes++;
    }
    this.field.beginRepair(dirty);
    this.job++;
    this.counters.tilesRelaxed = this.field.work;
  }

  tick(): void {
    if (this.field.jobActive) {
      this.field.step(this.budget);
      this.counters.tilesRelaxed = this.field.work;
    }
  }

  desiredDirection(a: Agent, out: Vec2): void {
    const t = tileOf(this.grid, a);
    if (!this.field.isDirty(t)) {
      a.local = false;
      followField(this.field, a, out);
      return;
    }
    a.local = true;
    let s = this.local[a.id];
    if (!s) s = this.local[a.id] = { path: null, idx: { i: 0 }, job: -1 };
    if (s.job !== this.job || !s.path || s.path.length === 0 || !followPath(this.grid, a, s.path, s.idx, out)) {
      const before = this.astar.nodesExpanded;
      s.path = this.astar.search(t, this.exitCost, this.radius);
      s.idx.i = 0;
      s.job = this.job;
      this.counters.localSearches++;
      this.counters.nodesExpanded += this.astar.nodesExpanded - before;
      if (!s.path || s.path.length === 0 || !followPath(this.grid, a, s.path, s.idx, out)) fallbackDir(out);
    }
  }

  onAgentRespawn(a: Agent): void {
    const s = this.local[a.id];
    if (s) s.path = null;
    a.local = false;
  }

  debugField(): Int32Array {
    return this.field.dist;
  }

  debugPath(a: Agent): readonly number[] | null {
    const s = this.local[a.id];
    return a.local && s?.path ? s.path.slice(s.idx.i) : null;
  }

  debugDirty(): readonly number[] {
    return this.field.jobActive ? this.field.invalidated.filter((i) => this.field.isDirty(i)) : [];
  }
}
