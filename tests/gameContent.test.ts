import { describe, expect, it } from 'vitest';
import { FPS } from '../src/sim/grid';
import { MAPS, TURRETS } from '../src/sim/game/defs';
import { ScriptedDefender } from '../src/sim/game/defender';
import { GameSim } from '../src/sim/game/GameSim';
import { previewField, traceRoutes } from '../src/sim/game/routes';

const map = (id: string) => MAPS.find((m) => m.id === id)!;

describe('game content', () => {
  it('upgrades cost scrap and selling refunds 70% and frees the tile', () => {
    const sim = new GameSim(map('twin-gates'), 1);
    sim.scrap = 500;
    expect(sim.placeTurret(44, 7, 'gatling')).toBe(true);
    const t = sim.turrets[0];
    expect(sim.upgradeTurret(t.id)).toBe(true);
    expect(t.level).toBe(2);
    const invested = TURRETS.gatling.cost + TURRETS.gatling.upgrade[0];
    const before = sim.scrap;
    expect(sim.sellTurret(t.id)).toBe(true);
    expect(sim.scrap - before).toBe(Math.floor(invested * 0.7));
    sim.step();
    expect(sim.grid.solid[sim.grid.idx(44, 7)]).toBe(0);
  });

  it('brutes smash a barricade they touch, and the crowd field re-opens through it', () => {
    const sim = new GameSim(map('twin-gates'), 1);
    expect(sim.placeBarricade(30, 4, true)).toBe(true);
    const brute = sim.spawn('brute')!;
    let destroyed = false;
    for (let f = 0; f < 6 * FPS && !destroyed; f++) {
      brute.x = 30.5;
      brute.y = 3.45; // pressed against the barricade from above
      brute.vx = brute.vy = 0;
      sim.step();
      destroyed = sim.events.some((e) => e.t === 'smash' && e.destroyed);
      sim.events = [];
    }
    expect(destroyed).toBe(true);
    expect(sim.grid.barricades.filter((b) => b.kind === 'barricade')).toHaveLength(0);
    expect(sim.stats.barricadesSmashed).toBe(1);
  });

  it('tesla chains to several enemies and slows them; mortar shells splash', () => {
    const sim = new GameSim(map('endless'), 3); // same layout as Twin Gates, no tutorial unlocks
    sim.scrap = 500;
    sim.placeTurret(20, 21, 'tesla');
    sim.placeTurret(14, 26, 'mortar');
    for (let k = 0; k < 4; k++) {
      const e = sim.spawn('grunt')!;
      e.x = 18 + k * 0.6;
      e.y = 22.5;
    }
    let zap = 0, boom = false;
    for (let f = 0; f < 3 * FPS; f++) {
      sim.step();
      for (const ev of sim.events) {
        if (ev.t === 'zap') zap = Math.max(zap, ev.targets.length);
        if (ev.t === 'boom') boom = true;
      }
      sim.events = [];
    }
    expect(zap).toBeGreaterThanOrEqual(2);
    expect(boom).toBe(true);
  });

  it('endless never runs out of waves and grows', () => {
    const sim = new GameSim(map('endless'), 1);
    expect(sim.totalWaves).toBe(Infinity);
    const count = (n: number) => sim.waveGroups(n).reduce((s, g) => s + g.count, 0);
    expect(count(10)).toBeGreaterThan(count(2));
    expect(sim.waveGroups(9).some((g) => g.kind === 'brute')).toBe(true);
  });

  it('the build preview predicts the re-route a barricade causes', () => {
    const sim = new GameSim(map('twin-gates'), 1);
    const start: [number, number][] = [[36.5, 9.5]];
    const now = traceRoutes(sim.grid, sim.nav.field.dist, start)[0];
    const block = sim.barricadeTiles(42, 9, false);
    const after = traceRoutes(sim.grid, previewField(sim, block), start, block)[0];
    expect(now.length).toBeGreaterThan(5);
    expect(after.some(([x, y]) => block.includes(sim.grid.idx(Math.floor(x), Math.floor(y))))).toBe(false);
    expect(after.length).toBeGreaterThan(now.length + 10);
  });

  it('the expert scripted defender wins the first map', () => {
    const sim = new GameSim(map('twin-gates'), 1);
    const d = new ScriptedDefender(sim, 'fortify', 1);
    for (let f = 0; f < 900 * FPS && sim.phase !== 'won' && sim.phase !== 'lost'; f++) {
      d.act();
      sim.step();
      sim.events = [];
    }
    expect(sim.phase).toBe('won');
  });
});
