/**
 * Sweep of the hybrid's knobs on the TUNING seeds only (1, 2, 3), avoidance on.
 * Writes results/tuning/hybrid-sweep.json; tools/summarize.mjs turns it into a table.
 *   npx tsx bench/tuneHybrid.ts [--quick]
 */
import { execSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import { HYBRID } from '../src/sim/nav/hybrid';
import { runSeed, runSeedReps } from '../src/sim/world';

const quick = process.argv.includes('--quick');
const seeds = quick ? [1] : [1, 2, 3];
const durationS = quick ? 10 : 60;
const reps = quick ? 1 : 5;
const shipped = { ...HYBRID };
const budgets = [64, 128, 256, 512];
const perFrame = [2, 4, 8, 1000];

runSeed({ seed: 999, approach: 'C', avoidance: true, durationS: quick ? 5 : 20 });
const cells = [];
for (const tileBudget of budgets) {
  for (const searchesPerFrame of perFrame) {
    Object.assign(HYBRID, { tileBudget, searchesPerFrame });
    const runs = seeds.map((seed) => runSeedReps({ seed, approach: 'C', avoidance: true, durationS }, reps));
    cells.push({
      tileBudget,
      searchesPerFrame,
      runs: runs.map(({ navMsSeries, ...r }) => (void navMsSeries, r)),
    });
    const avg = (k: 'shutterWorstMs' | 'navMsP99') => runs.reduce((s, r) => s + r[k], 0) / runs.length;
    console.log(`budget=${tileBudget} searches/frame=${searchesPerFrame} worst=${avg('shutterWorstMs').toFixed(3)} p99=${avg('navMsP99').toFixed(3)}`);
  }
}
Object.assign(HYBRID, shipped);
let gitSha = 'unknown';
try {
  gitSha = execSync('git rev-parse --short HEAD', { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim();
} catch {
  /* not a repo */
}
mkdirSync('results/tuning', { recursive: true });
writeFileSync(
  'results/tuning/hybrid-sweep.json',
  JSON.stringify(
    {
      project: 'crowd-nav-doors',
      quick,
      seeds,
      durationS,
      reps,
      shipped,
      budgets,
      perFrame,
      env: { cpu: os.cpus()[0]?.model ?? 'unknown', loadavg: os.loadavg(), gitSha, node: process.version, date: new Date().toISOString() },
      cells,
    },
    null,
    1,
  ),
);
console.log('wrote results/tuning/hybrid-sweep.json');
