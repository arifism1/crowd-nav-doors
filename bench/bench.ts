/**
 * Headless benchmark. One JSON file per (approach, avoidance) with per-seed metrics.
 *   npx tsx bench/bench.ts --approach A|B0|B|C[,..] --avoid on|off[,..] --seeds 1,2,3,101,102,103 --duration 60 --out results/raw
 *   --reps 5: repeat each seed; per-frame ms is the median over repetitions
 *   --quick: seed 1 only, 10 s sim, 1 rep (smoke check; never commit quick output)
 */
import { execSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { APPROACHES, type ApproachId } from '../src/sim/nav';
import { runSeed, runSeedReps, type RunMetrics } from '../src/sim/world';

const TUNING = [1, 2, 3];
const HELD_OUT = [101, 102, 103];
const WARMUP_SEED = 999;
const WARMUP_S = 20;

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
}
const flag = (name: string) => process.argv.includes(`--${name}`);

const quick = flag('quick');
const approaches = (arg('approach') ?? APPROACHES.join(',')).split(',') as ApproachId[];
for (const a of approaches) if (!APPROACHES.includes(a)) throw new Error(`unknown approach ${a}`);
const avoids = (arg('avoid') ?? 'off,on').split(',').map((s) => {
  if (s !== 'on' && s !== 'off') throw new Error(`--avoid must be on|off, got ${s}`);
  return s === 'on';
});
const seeds = quick ? [1] : (arg('seeds') ?? [...TUNING, ...HELD_OUT].join(',')).split(',').map(Number);
const durationS = quick ? 10 : Number(arg('duration') ?? 60);
const outDir = arg('out') ?? 'results/raw';
const reps = quick ? 1 : Number(arg('reps') ?? 5);

let gitSha = 'unknown';
try {
  gitSha = execSync('git rev-parse --short HEAD', { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim();
} catch {
  /* not a repo */
}

mkdirSync(outDir, { recursive: true });
const t0 = performance.now();
for (const approach of approaches) {
  for (const avoidance of avoids) {
    // JIT warm-up on a seed that is never reported.
    runSeed({ seed: WARMUP_SEED, approach, avoidance, durationS: quick ? 5 : WARMUP_S });
    const runs: RunMetrics[] = [];
    for (const seed of seeds) {
      const s0 = performance.now();
      const m = runSeedReps({ seed, approach, avoidance, durationS }, reps);
      runs.push(m);
      const tta = m.timeToArenaS === null ? `not reached (${m.reachedCount}/60)` : `${m.timeToArenaS.toFixed(2)} s`;
      console.log(
        `${approach.padEnd(2)} avoid=${avoidance ? 'on ' : 'off'} seed=${String(seed).padEnd(3)} ` +
          `nav mean=${m.navMsMean.toFixed(4)} p99=${m.navMsP99.toFixed(3)} max=${m.navMsMax.toFixed(3)} ms  ` +
          `shutter=${m.shutterWorstMs.toFixed(3)} ms  push=${m.maxPushS.toFixed(2)} s  arena=${tta}  ` +
          `(${((performance.now() - s0) / 1000).toFixed(1)} s wall)`,
      );
    }
    const file = path.join(outDir, `${approach}-avoid-${avoidance ? 'on' : 'off'}.json`);
    const doc = {
      project: 'crowd-nav-doors',
      approach,
      avoidance,
      quick,
      durationS,
      reps,
      timing: 'per-frame median over reps (deterministic sim, identical work each rep)',
      seeds,
      seedSets: { tuning: TUNING, heldOut: HELD_OUT },
      env: {
        cpu: os.cpus()[0]?.model ?? 'unknown',
        cores: os.cpus().length,
        loadavg: os.loadavg(),
        gitSha,
        node: process.version,
        platform: `${os.platform()} ${os.arch()}`,
        date: new Date().toISOString(),
      },
      runs,
    };
    writeFileSync(file, JSON.stringify(doc, null, 1));
    console.log(`wrote ${file}`);
  }
}
console.log(`total ${((performance.now() - t0) / 1000).toFixed(1)} s`);
