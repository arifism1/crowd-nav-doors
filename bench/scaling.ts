/**
 * Map-size scaling of the flow-field update alone (no agents): how much field work lands in one
 * frame when shutters and barricades change, for the level scaled 1x, 2x, 4x and 8x per side.
 *   B0: full rebuild in the change frame      B: incremental repair in the change frame
 *   C:  incremental repair sliced to HYBRID.tileBudget pops per frame (invalidation is not sliced)
 * Each seed replays the same 24 s of shutter cycles plus seeded barricade drops (10 s lifetime);
 * per-frame ms is the median over repetitions. Writes results/scaling/scaling.json.
 *   npx tsx bench/scaling.ts [--quick]
 */
import { execSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import { createScaledLevel, FPS, LEVEL, type Grid } from '../src/sim/grid';
import { FlowField } from '../src/sim/nav/flowField';
import { HYBRID } from '../src/sim/nav/hybrid';
import { mulberry32, randInt } from '../src/sim/rng';

const quick = process.argv.includes('--quick');
const scales = quick ? [1, 2] : [1, 2, 4, 8];
const seeds = quick ? [1] : [1, 2, 3, 101, 102, 103];
const reps = quick ? 1 : 3;
const FRAMES = 24 * FPS;
const LIFETIME_F = 10 * FPS;

interface Trace {
  b0: number[]; // ms per change frame
  b: number[];
  c: number[]; // ms per frame for every frame (C keeps working after the change frame)
  cFramesToFinish: number[];
  tilesB0: number;
  tilesB: number;
  changes: number;
}

function drops(seed: number, s: number, g: Grid): Map<number, number[]> {
  const rng = mulberry32((seed * 7919 + 101) >>> 0);
  const Z = LEVEL.BARRICADE_ZONE;
  const out = new Map<number, number[]>();
  let t = 1;
  while (t < FRAMES / FPS) {
    t += 2 + rng() * 1.5;
    const x = randInt(rng, Z.x0, Z.x1), y = randInt(rng, Z.y0, Z.y1), horiz = rng() < 0.5;
    const tiles: number[] = [];
    for (let k = -1; k <= 1; k++) {
      const bx = horiz ? x + k : x, by = horiz ? y : y + k;
      for (let dy = 0; dy < s; dy++) for (let dx = 0; dx < s; dx++) tiles.push(g.idx(bx * s + dx, by * s + dy));
    }
    out.set(Math.round(t * FPS), tiles);
  }
  return out;
}

function replay(seed: number, s: number): Trace {
  const g = createScaledLevel(s);
  const sched = drops(seed, s, g);
  const fB0 = new FlowField(g), fB = new FlowField(g), fC = new FlowField(g);
  fB0.work = fB.work = fC.work = 0;
  const tr: Trace = { b0: [], b: [], c: [], cFramesToFinish: [], tilesB0: 0, tilesB: 0, changes: 0 };
  let cStart = -1;
  for (let f = 0; f < FRAMES; f++) {
    g.update(f);
    const d = sched.get(f);
    if (d) g.addBarricade(d, f + LIFETIME_F);
    const { dirty } = g.flushChanges();
    let tc = performance.now();
    if (dirty.length) {
      tr.changes++;
      let t = performance.now();
      fB0.rebuild();
      tr.b0.push(performance.now() - t);
      t = performance.now();
      fB.beginRepair(dirty);
      fB.step(Infinity);
      tr.b.push(performance.now() - t);
      tc = performance.now();
      if (fC.jobActive) {
        fC.step(Infinity);
        tr.cFramesToFinish.push(f - cStart);
      }
      fC.beginRepair(dirty);
      cStart = f;
    }
    if (fC.jobActive && fC.step(HYBRID.tileBudget) && cStart >= 0) {
      tr.cFramesToFinish.push(f - cStart + 1);
      cStart = -1;
    }
    tr.c.push(performance.now() - tc);
  }
  tr.tilesB0 = fB0.work;
  tr.tilesB = fB.work;
  for (let i = 0; i < g.n; i++) if (fB.dist[i] !== fB0.dist[i] || fC.dist[i] !== fB0.dist[i]) throw new Error('field mismatch');
  return tr;
}

const med = (xs: number[]) => {
  const a = [...xs].sort((p, q) => p - q);
  return a[a.length >> 1];
};

const rows = [];
for (const s of scales) {
  replay(999, s); // warm-up
  for (const seed of seeds) {
    const traces = Array.from({ length: reps }, () => replay(seed, s));
    const t0 = traces[0];
    const perEvent = (k: 'b0' | 'b') => t0[k].map((_, i) => med(traces.map((t) => t[k][i])));
    const cFrames = t0.c.map((_, i) => med(traces.map((t) => t.c[i])));
    const b0 = perEvent('b0'), b = perEvent('b');
    const row = {
      scale: s,
      tiles: 64 * s * 40 * s,
      seed,
      changes: t0.changes,
      b0WorstMs: Math.max(...b0),
      b0MeanMs: b0.reduce((x, y) => x + y, 0) / b0.length,
      bWorstMs: Math.max(...b),
      bMeanMs: b.reduce((x, y) => x + y, 0) / b.length,
      cWorstFrameMs: Math.max(...cFrames),
      cFramesToFinishMax: Math.max(0, ...t0.cFramesToFinish),
      tilesRelaxedB0: t0.tilesB0,
      tilesRelaxedB: t0.tilesB,
    };
    rows.push(row);
    console.log(`scale=${s} seed=${seed} B0 worst=${row.b0WorstMs.toFixed(3)} B worst=${row.bWorstMs.toFixed(3)} C worst frame=${row.cWorstFrameMs.toFixed(3)} ms (C repair up to ${row.cFramesToFinishMax} frames)`);
  }
}
let gitSha = 'unknown';
try {
  gitSha = execSync('git rev-parse --short HEAD', { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim();
} catch {
  /* not a repo */
}
mkdirSync('results/scaling', { recursive: true });
writeFileSync(
  'results/scaling/scaling.json',
  JSON.stringify({ project: 'crowd-nav-doors', quick, scales, seeds, reps, tileBudget: HYBRID.tileBudget, env: { cpu: os.cpus()[0]?.model ?? 'unknown', loadavg: os.loadavg(), gitSha, node: process.version, date: new Date().toISOString() }, rows }, null, 1),
);
console.log('wrote results/scaling/scaling.json');
