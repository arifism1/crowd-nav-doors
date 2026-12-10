import { describe, expect, it } from 'vitest';
import { FPS } from '../src/sim/grid';
import { MAPS } from '../src/sim/game/defs';
import { GameSim } from '../src/sim/game/GameSim';

/** Scripted defender: a few turrets behind each door, then call every wave. */
function play(seed: number, defend: boolean, maxS = 600): GameSim {
  const sim = new GameSim(MAPS[0], seed);
  if (defend) {
    for (const [x, y] of [[44, 7], [44, 12], [44, 28], [44, 33], [50, 16], [50, 24]]) sim.placeTurret(x, y);
  }
  for (let f = 0; f < maxS * FPS && sim.phase !== 'won' && sim.phase !== 'lost'; f++) {
    if (sim.phase === 'build') sim.callWave();
    if (defend && sim.scrap >= 40 && sim.turrets.length < 14) {
      const k = sim.turrets.length;
      sim.placeTurret(43 + (k % 3) * 3, 4 + ((k * 7) % 32));
    }
    sim.step();
    sim.events = [];
  }
  return sim;
}

describe('game sim', () => {
  it('an undefended core falls; a scripted defence survives all waves', () => {
    const lost = play(1, false);
    expect(lost.phase).toBe('lost');
    const won = play(1, true);
    expect(won.phase).toBe('won');
    expect(won.wave).toBe(MAPS[0].waves.length);
    expect(won.stats.kills).toBeGreaterThan(50);
  });

  it('is deterministic for a seed and command sequence', () => {
    const a = play(2, true, 120), b = play(2, true, 120);
    expect(a.frame).toBe(b.frame);
    expect(a.coreHp).toBe(b.coreHp);
    expect(a.stats).toEqual(b.stats);
    expect(a.enemies.map((e) => [e.x, e.y])).toEqual(b.enemies.map((e) => [e.x, e.y]));
  });

  it('refuses builds that would seal the path and charges scrap for valid ones', () => {
    const sim = new GameSim(MAPS[0], 1);
    const s0 = sim.scrap;
    expect(sim.placeBarricade(12, 25, true)).toBe(true);
    expect(sim.scrap).toBe(s0 - 10);
    sim.scrap = 10_000;
    // Wall off the whole column right of the doors: the last piece must be refused.
    for (let y = 2; y <= 35; y += 3) expect(sim.placeBarricade(43, y, false)).toBe(true);
    expect(sim.placeBarricade(43, 38, true)).toBe(true);
    expect(sim.placeBarricade(43, 37, true)).toBe(false);
    expect(sim.events.at(-1)).toEqual({ t: 'denied', reason: 'That would seal the path' });
  });

  it('slamming a door costs energy, builds heat and overheats into a forced open', () => {
    const sim = new GameSim(MAPS[0], 1);
    expect(sim.toggleDoor(0)).toBe(true);
    expect(sim.energy).toBeLessThan(100);
    let forced = false;
    for (let f = 0; f < 10 * FPS && !forced; f++) {
      sim.step();
      forced = sim.events.some((e) => e.t === 'door' && e.forced);
    }
    expect(forced).toBe(true);
    expect(sim.grid.doors[0].closed).toBe(false);
    expect(sim.toggleDoor(0)).toBe(false); // still overheated
  });
});
