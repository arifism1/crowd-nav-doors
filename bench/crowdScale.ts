/**
 * Game-scale nav cost: the chosen approach (B incremental field + avoidance) with 60, 120 and 200
 * live agents on the benchmark level, 6 seeds, per-frame median over repetitions (like bench.ts).
 * Writes results/crowd/crowd-scale.json.   npx tsx bench/crowdScale.ts [--quick]
 */
import { execSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import { runSeed, runSeedReps } from '../src/sim/world';

const quick = process.argv.includes('--quick');
const sizes = quick ? [60, 200] : [60, 120, 200];
const seeds = quick ? [1] : [1, 2, 3, 101, 102, 103];
const durationS = quick ? 10 : 60;
const reps = quick ? 1 : 5;
const out = process.argv.includes('--out') ? process.argv[process.argv.indexOf('--out') + 1] : quick ? 'results/quick' : 'results/crowd';

const rows = [];
for (const agents of sizes) {
  runSeed({ seed: 999, approach: 'B', avoidance: true, agents, durationS: quick ? 3 : 15 });
  for (const seed of seeds) {
    const { navMsSeries, ...m } = runSeedReps({ seed, approach: 'B', avoidance: true, agents, durationS }, reps);
    void navMsSeries;
    rows.push({ agents, ...m });
    console.log(`agents=${agents} seed=${seed} nav p99=${m.navMsP99.toFixed(3)} worst-shutter=${m.shutterWorstMs.toFixed(3)} avoid=${m.avoidMsMean.toFixed(3)} ms`);
  }
}
let gitSha = 'unknown';
try {
  gitSha = execSync('git rev-parse --short HEAD', { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim();
} catch {
  /* not a repo */
}
mkdirSync(out, { recursive: true });
writeFileSync(`${out}/crowd-scale.json`, JSON.stringify({ project: 'crowd-nav-doors', quick, approach: 'B', avoidance: true, sizes, seeds, durationS, reps, env: { cpu: os.cpus()[0]?.model ?? 'unknown', loadavg: os.loadavg(), gitSha, node: process.version, date: new Date().toISOString() }, rows }, null, 1));
console.log(`wrote ${out}/crowd-scale.json`);
