import type { Grid } from '../grid';

export type ApproachId = 'A' | 'B0' | 'B' | 'C';
export const APPROACHES: readonly ApproachId[] = ['A', 'B0', 'B', 'C'];

export const APPROACH_LABEL: Record<ApproachId, string> = {
  A: 'A · per-agent A*',
  B0: 'B0 · flow field, full rebuild',
  B: 'B · flow field, incremental repair',
  C: 'C · hybrid (sliced repair + local A*)',
};

export interface Agent {
  readonly id: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  /** Last desired direction from the nav strategy (unit vector or zero). */
  dirX: number;
  dirY: number;
  /** Has this agent reached the arena at least once? */
  reached: boolean;
  /** Consecutive frames spent pushing against a closed shutter. */
  pushF: number;
  /** Debug: is the agent currently steering by local A* (approach C)? */
  local: boolean;
}

export interface Vec2 {
  x: number;
  y: number;
}

/** Deterministic work counters (identical on every machine for a given seed). */
export interface NavCounters {
  /** A* searches of any kind (initial, after respawn, recovery, re-plan). */
  plans: number;
  /** Searches triggered by a grid change crossing an agent's path. */
  replans: number;
  /** A* / local A* nodes popped from the open list. */
  nodesExpanded: number;
  /** Flow-field tiles settled or invalidated. */
  tilesRelaxed: number;
  /** Local A* searches run by the hybrid while its field is being repaired. */
  localSearches: number;
  /** Times a sliced repair had to be finished at once because a new change arrived. */
  forcedFlushes: number;
}

export const newCounters = (): NavCounters => ({
  plans: 0,
  replans: 0,
  nodesExpanded: 0,
  tilesRelaxed: 0,
  localSearches: 0,
  forcedFlushes: 0,
});

/**
 * A navigation strategy owns all path/field state. The world calls, every frame:
 *   onGridChanged(dirty)  only when some tile changed solidity this frame
 *   tick()                once (budgeted background work)
 *   desiredDirection(a)   once per agent
 * and the world times exactly those calls as "nav ms".
 */
export interface NavStrategy {
  readonly id: ApproachId;
  readonly counters: NavCounters;
  onGridChanged(dirty: readonly number[]): void;
  tick(): void;
  desiredDirection(agent: Agent, out: Vec2): void;
  onAgentRespawn(agent: Agent): void;
  /** Debug views for the demo. */
  debugField(): Int32Array | null;
  debugPath(agent: Agent): readonly number[] | null;
  debugDirty(): readonly number[];
}

/** Unit vector from the agent towards the centre of tile `t`. */
export function steerTo(grid: Grid, agent: Agent, t: number, out: Vec2): number {
  const tx = (t % grid.w) + 0.5;
  const ty = Math.floor(t / grid.w) + 0.5;
  const dx = tx - agent.x, dy = ty - agent.y;
  const d = Math.hypot(dx, dy);
  if (d < 1e-9) {
    out.x = 0;
    out.y = 0;
  } else {
    out.x = dx / d;
    out.y = dy / d;
  }
  return d;
}

/** Fallback when no route exists: head straight for the arena. */
export function fallbackDir(out: Vec2): void {
  out.x = 1;
  out.y = 0;
}

export const tileOf = (grid: Grid, a: Agent): number => Math.floor(a.y) * grid.w + Math.floor(a.x);
