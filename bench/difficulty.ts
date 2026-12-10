/**
 * Seeded difficulty curve: every campaign map played to the end by the headless scripted defender
 * with three strategies (scatter / guard / fortify), 6 seeds each. Deterministic (no timing).
 * Writes results/difficulty/difficulty.json.   npx tsx bench/difficulty.ts [--quick]
 */
import { execSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import { FPS } from '../src/sim/grid';
import { MAPS } from '../src/sim/game/defs';
import { ScriptedDefender, SKILLS } from '../src/sim/game/defender';
import { GameSim } from '../src/sim/game/GameSim';

const quick = process.argv.includes('--quick');
const argSeeds = process.argv.includes('--seeds') ? process.argv[process.argv.indexOf('--seeds') + 1].split(',').map(Number) : null;
const seeds = argSeeds ?? (quick ? [1] : [1, 2, 3, 101, 102, 103]);
const out = process.argv.includes('--out') ? process.argv[process.argv.indexOf('--out') + 1] : quick ? 'results/quick' : 'results/difficulty';
const CAP_S = 30 * 60;

const rows = [];
for (const map of MAPS.filter((m) => !m.endless)) {
  for (const skill of SKILLS) {
    for (const seed of seeds) {
      const sim = new GameSim(map, seed);
      const d = new ScriptedDefender(sim, skill, seed);
      for (let f = 0; f < CAP_S * FPS && sim.phase !== 'won' && sim.phase !== 'lost'; f++) {
        d.act();
        sim.step();
        sim.events = [];
      }
      const won = sim.phase === 'won';
      const row = { map: map.id, mapName: map.name, skill, seed, won, timedOut: sim.phase !== 'won' && sim.phase !== 'lost', coreHp: sim.coreHp, wavesCleared: won ? sim.totalWaves : sim.wave - 1, totalWaves: sim.totalWaves, stars: sim.stars(), ...sim.stats };
      rows.push(row);
      console.log(`${map.id.padEnd(12)} ${skill.padEnd(8)} seed=${String(seed).padEnd(3)} ${won ? 'WON ' : 'lost'} core=${sim.coreHp} waves=${row.wavesCleared}/${sim.totalWaves}`);
    }
  }
}
let gitSha = 'unknown';
try {
  gitSha = execSync('git rev-parse --short HEAD', { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim();
} catch {
  /* not a repo */
}
mkdirSync(out, { recursive: true });
writeFileSync(`${out}/difficulty.json`, JSON.stringify({ project: 'crowd-nav-doors', quick, seeds, skills: SKILLS, maps: MAPS.filter((m) => !m.endless).map((m) => m.id), env: { cpu: os.cpus()[0]?.model ?? 'unknown', loadavg: os.loadavg(), gitSha, node: process.version, date: new Date().toISOString() }, rows }, null, 1));
console.log(`wrote ${out}/difficulty.json`);
