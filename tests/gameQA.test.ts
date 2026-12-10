import { describe, expect, it } from 'vitest';
import { FPS } from '../src/sim/grid';
import { MAPS } from '../src/sim/game/defs';
import { ScriptedDefender, SKILLS } from '../src/sim/game/defender';
import { GameSim } from '../src/sim/game/GameSim';

describe('QA: every campaign map ends (no stalled waves or softlocks)', () => {
  for (const map of MAPS.filter((m) => !m.endless)) {
    it(`${map.name}: each defender strategy reaches won/lost; the waves always end`, () => {
      for (const skill of SKILLS) {
        const sim = new GameSim(map, 1);
        const d = new ScriptedDefender(sim, skill, 1);
        let waveFrames = 0;
        let longest = 0;
        for (let f = 0; f < 30 * 60 * FPS && sim.phase !== 'won' && sim.phase !== 'lost'; f++) {
          d.act();
          const was = sim.wave;
          sim.step();
          sim.events = [];
          waveFrames = sim.wave === was && sim.phase === 'wave' ? waveFrames + 1 : 0;
          longest = Math.max(longest, waveFrames);
        }
        expect(['won', 'lost'], `${map.id}/${skill}`).toContain(sim.phase);
        expect(longest / FPS, `${map.id}/${skill} longest wave (s)`).toBeLessThan(240);
      }
    }, 60_000);
  }

  it('the tutorial map teaches the Gatling first', () => {
    const sim = new GameSim(MAPS[0], 1);
    expect(sim.placeTurret(44, 7, 'mortar')).toBe(false);
    expect(sim.placeTurret(44, 7, 'gatling')).toBe(true);
  });
});
