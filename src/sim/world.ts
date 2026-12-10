import { AGENT_RADIUS, applyAvoidance, countOverlaps } from './avoidance';
import { createLevel, DT, FPS, LEVEL, type Grid } from './grid';
import { createNav, type Agent, type ApproachId, type NavStrategy, type Vec2 } from './nav';
import { Hasher, mulberry32, randInt } from './rng';

export const AGENT_COUNT = 60;
export const AGENT_SPEED = 5; // tiles per second
const ACCEL = 12; // velocity smoothing rate (1/s)
export const BARRICADE_LIFETIME_F = 10 * FPS;
export const NAV_BUDGET_MS = 1;
export const PUSH_LIMIT_S = 2;
export const ARENA_LIMIT_S = 20;
const SHUTTER_WINDOW_F = FPS / 2; // ±0.5 s around a shutter state change
const SERIES_BUCKET_F = 15; // nav-ms timeline resolution (0.25 s)
const SCHEDULE_HORIZON_S = 120;

export interface WorldOptions {
  seed: number;
  approach: ApproachId;
  avoidance: boolean;
  agents?: number;
}

export interface RunMetrics {
  seed: number;
  approach: ApproachId;
  avoidance: boolean;
  durationS: number;
  frames: number;
  navMsMean: number;
  navMsP99: number;
  navMsMax: number;
  /** Worst nav frame within ±0.5 s of any shutter open/close. */
  shutterWorstMs: number;
  avoidMsMean: number;
  /** Longest continuous time any agent pushed against a closed shutter. */
  maxPushS: number;
  /** Seconds until every agent had reached the arena once, or null. */
  timeToArenaS: number | null;
  reachedCount: number;
  arrivals: number;
  doorCrossings: number;
  throughputPerS: number;
  overlapPairsMean: number;
  shutterEvents: number;
  gridChanges: number;
  plans: number;
  replans: number;
  nodesExpanded: number;
  tilesRelaxed: number;
  localSearches: number;
  forcedFlushes: number;
  stateHash: string;
  /** Max nav ms per 0.25 s bucket. */
  navMsSeries: number[];
}

interface ScheduledDrop {
  frame: number;
  tiles: number[];
}

const now = (): number => performance.now();

export class World {
  readonly grid: Grid;
  readonly agents: Agent[] = [];
  nav: NavStrategy;
  avoidance: boolean;
  frame = 0;
  readonly seed: number;
  private readonly rngSpawn: () => number;
  private readonly schedule: ScheduledDrop[] = [];
  private schedIdx = 0;
  private readonly dvx: Float64Array;
  private readonly dvy: Float64Array;
  private readonly tmp: Vec2 = { x: 0, y: 0 };

  // Metrics.
  readonly navMs: number[] = [];
  readonly avoidMs: number[] = [];
  readonly shutterFrames: number[] = [];
  reachedCount = 0;
  allReachedFrame = -1;
  arrivals = 0;
  doorCrossings = 0;
  overlapSum = 0;
  lastOverlaps = 0;
  maxPushF = 0;
  gridChanges = 0;
  /** Tiles changed on the most recent frame that had a change (for the demo). */
  lastDirty: readonly number[] = [];

  constructor(opts: WorldOptions) {
    this.seed = opts.seed;
    this.avoidance = opts.avoidance;
    this.grid = createLevel();
    this.rngSpawn = mulberry32((opts.seed * 1000003 + 17) >>> 0);
    this.buildSchedule(mulberry32((opts.seed * 7919 + 101) >>> 0));
    const n = opts.agents ?? AGENT_COUNT;
    this.dvx = new Float64Array(n);
    this.dvy = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      const a: Agent = { id: i, x: 0, y: 0, vx: 0, vy: 0, dirX: 0, dirY: 0, reached: false, pushF: 0, local: false };
      this.placeInSpawn(a);
      this.agents.push(a);
    }
    this.nav = createNav(opts.approach, this.grid);
  }

  /** Scripted "player": barricade drops at seeded times and tiles (same for every approach). */
  private buildSchedule(rng: () => number): void {
    const Z = LEVEL.BARRICADE_ZONE;
    let t = 1.0;
    while (t < SCHEDULE_HORIZON_S) {
      t += 2.0 + rng() * 1.5;
      const x = randInt(rng, Z.x0, Z.x1), y = randInt(rng, Z.y0, Z.y1);
      const horizontal = rng() < 0.5;
      this.schedule.push({ frame: Math.round(t * FPS), tiles: this.lineTiles(x, y, horizontal) });
    }
  }

  private lineTiles(x: number, y: number, horizontal: boolean): number[] {
    const tiles: number[] = [];
    for (let k = -1; k <= 1; k++) {
      const tx = horizontal ? x + k : x, ty = horizontal ? y : y + k;
      if (this.grid.inBounds(tx, ty)) tiles.push(this.grid.idx(tx, ty));
    }
    return tiles;
  }

  /** Demo: the player drops a 3-tile barricade centred on (tx, ty). */
  dropBarricade(tx: number, ty: number, horizontal = true): number[] {
    return this.grid.addBarricade(this.lineTiles(tx, ty, horizontal), this.frame + BARRICADE_LIFETIME_F);
  }

  setApproach(id: ApproachId): void {
    this.nav = createNav(id, this.grid);
    for (const a of this.agents) a.local = false;
  }

  private placeInSpawn(a: Agent): void {
    const S = LEVEL.SPAWN;
    for (;;) {
      const tx = randInt(this.rngSpawn, S.x0, S.x1), ty = randInt(this.rngSpawn, S.y0, S.y1);
      if (this.grid.solid[this.grid.idx(tx, ty)]) continue;
      a.x = tx + 0.2 + this.rngSpawn() * 0.6;
      a.y = ty + 0.2 + this.rngSpawn() * 0.6;
      a.vx = a.vy = 0;
      a.pushF = 0;
      return;
    }
  }

  /** Move an agent whose tile became solid to the centre of the nearest free tile. */
  private eject(a: Agent): void {
    const g = this.grid;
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
  private collideWalls(a: Agent): void {
    const g = this.grid;
    const tx = Math.floor(a.x), ty = Math.floor(a.y);
    const r = AGENT_RADIUS;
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

  /** Is the agent pressing into a closed shutter (touching it and wanting to move into it)? */
  private pushingShutter(a: Agent): boolean {
    const g = this.grid;
    const tx = Math.floor(a.x), ty = Math.floor(a.y);
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        const x = tx + dx, y = ty + dy;
        if (!g.inBounds(x, y) || !g.shutterClosed[g.idx(x, y)]) continue;
        const cx = Math.min(Math.max(a.x, x), x + 1), cy = Math.min(Math.max(a.y, y), y + 1);
        const ex = cx - a.x, ey = cy - a.y;
        const d = Math.hypot(ex, ey);
        if (d > AGENT_RADIUS + 0.25) continue;
        if (d < 1e-9 || (a.dirX * ex + a.dirY * ey) / d > 0.5) return true;
      }
    }
    return false;
  }

  step(): void {
    const { grid, agents, dvx, dvy, tmp } = this;
    const f = this.frame;
    grid.update(f);
    while (this.schedIdx < this.schedule.length && this.schedule[this.schedIdx].frame <= f) {
      grid.addBarricade(this.schedule[this.schedIdx].tiles, f + BARRICADE_LIFETIME_F);
      this.schedIdx++;
    }
    const change = grid.flushChanges();
    if (change.shutterEvent) this.shutterFrames.push(f);
    if (change.dirty.length) {
      this.gridChanges++;
      this.lastDirty = change.dirty;
      for (const a of agents) this.eject(a);
    }

    // ---- nav (timed) ----
    const t0 = now();
    const nav = this.nav;
    if (change.dirty.length) nav.onGridChanged(change.dirty);
    nav.tick();
    for (let i = 0; i < agents.length; i++) {
      const a = agents[i];
      nav.desiredDirection(a, tmp);
      a.dirX = tmp.x;
      a.dirY = tmp.y;
      dvx[i] = tmp.x * AGENT_SPEED;
      dvy[i] = tmp.y * AGENT_SPEED;
    }
    const t1 = now();
    if (this.avoidance) applyAvoidance(agents, dvx, dvy, AGENT_SPEED);
    const t2 = now();
    this.navMs.push(t1 - t0);
    this.avoidMs.push(t2 - t1);

    // ---- integrate ----
    const k = Math.min(1, ACCEL * DT);
    const crossX = LEVEL.WALL_X + 2;
    for (let i = 0; i < agents.length; i++) {
      const a = agents[i];
      a.vx += (dvx[i] - a.vx) * k;
      a.vy += (dvy[i] - a.vy) * k;
      const px = a.x;
      a.x += a.vx * DT;
      a.y += a.vy * DT;
      this.eject(a);
      this.collideWalls(a);
      if (px < crossX && a.x >= crossX) this.doorCrossings++;
      a.pushF = this.pushingShutter(a) ? a.pushF + 1 : 0;
      if (a.pushF > this.maxPushF) this.maxPushF = a.pushF;
      if (Math.floor(a.x) >= grid.arenaX) {
        this.arrivals++;
        if (!a.reached) {
          a.reached = true;
          this.reachedCount++;
          if (this.reachedCount === agents.length) this.allReachedFrame = f + 1;
        }
        this.placeInSpawn(a);
        this.nav.onAgentRespawn(a);
      }
    }
    this.lastOverlaps = countOverlaps(agents);
    this.overlapSum += this.lastOverlaps;
    this.frame++;
  }

  run(seconds: number): void {
    const end = this.frame + Math.round(seconds * FPS);
    while (this.frame < end) this.step();
  }

  hash(): string {
    const h = new Hasher().int(this.frame);
    for (const a of this.agents) h.float(a.x).float(a.y).float(a.vx).float(a.vy);
    for (let i = 0; i < this.grid.n; i++) if (this.grid.solid[i]) h.int(i);
    return h.digest();
  }

  /** Summarise the run. `timing` overrides the per-frame ms arrays (bench: per-frame median over repetitions). */
  metrics(timing?: { navMs: number[]; avoidMs: number[] }): RunMetrics {
    const frames = this.frame;
    const nav = timing?.navMs ?? this.navMs;
    const avoidMs = timing?.avoidMs ?? this.avoidMs;
    const sorted = [...nav].sort((a, b) => a - b);
    const q = (p: number) => sorted[Math.min(sorted.length - 1, Math.floor(p * (sorted.length - 1)))];
    let shutterWorst = 0;
    for (const sf of this.shutterFrames) {
      for (let i = Math.max(0, sf - SHUTTER_WINDOW_F); i <= Math.min(frames - 1, sf + SHUTTER_WINDOW_F); i++) {
        if (nav[i] > shutterWorst) shutterWorst = nav[i];
      }
    }
    const series: number[] = [];
    for (let i = 0; i < frames; i += SERIES_BUCKET_F) {
      let m = 0;
      for (let j = i; j < Math.min(frames, i + SERIES_BUCKET_F); j++) if (nav[j] > m) m = nav[j];
      series.push(+m.toFixed(4));
    }
    const mean = (xs: number[]) => xs.reduce((s, v) => s + v, 0) / Math.max(1, xs.length);
    const durationS = frames / FPS;
    const c = this.nav.counters;
    return {
      seed: this.seed,
      approach: this.nav.id,
      avoidance: this.avoidance,
      durationS,
      frames,
      navMsMean: mean(nav),
      navMsP99: q(0.99),
      navMsMax: sorted[sorted.length - 1] ?? 0,
      shutterWorstMs: shutterWorst,
      avoidMsMean: mean(avoidMs),
      maxPushS: this.maxPushF / FPS,
      timeToArenaS: this.allReachedFrame >= 0 ? this.allReachedFrame / FPS : null,
      reachedCount: this.reachedCount,
      arrivals: this.arrivals,
      doorCrossings: this.doorCrossings,
      throughputPerS: this.doorCrossings / durationS,
      overlapPairsMean: this.overlapSum / Math.max(1, frames),
      shutterEvents: this.shutterFrames.length,
      gridChanges: this.gridChanges,
      plans: c.plans,
      replans: c.replans,
      nodesExpanded: c.nodesExpanded,
      tilesRelaxed: c.tilesRelaxed,
      localSearches: c.localSearches,
      forcedFlushes: c.forcedFlushes,
      stateHash: this.hash(),
      navMsSeries: series,
    };
  }
}

/** Run one headless seed and return its metrics. */
export function runSeed(opts: WorldOptions & { durationS: number }): RunMetrics {
  const w = new World(opts);
  w.run(opts.durationS);
  return w.metrics();
}

const median = (xs: number[]): number => {
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

/**
 * Run the same seed `reps` times. The sim is deterministic, so every repetition does identical
 * work (asserted via the state hash); per-frame timings are the median across repetitions, which
 * removes one-off OS/GC noise while keeping costs that recur in every repetition.
 */
export function runSeedReps(opts: WorldOptions & { durationS: number }, reps: number): RunMetrics {
  const worlds: World[] = [];
  for (let r = 0; r < reps; r++) {
    const w = new World(opts);
    w.run(opts.durationS);
    worlds.push(w);
  }
  const h0 = worlds[0].hash();
  for (const w of worlds) if (w.hash() !== h0) throw new Error(`non-deterministic run (seed ${opts.seed})`);
  const frames = worlds[0].frame;
  const navMs: number[] = new Array(frames);
  const avoidMs: number[] = new Array(frames);
  for (let f = 0; f < frames; f++) {
    navMs[f] = median(worlds.map((w) => w.navMs[f]));
    avoidMs[f] = median(worlds.map((w) => w.avoidMs[f]));
  }
  return worlds[0].metrics({ navMs, avoidMs });
}
