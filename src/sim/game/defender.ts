import { SHUTTER, TURRETS, type TurretKind } from './defs';
import type { GameSim } from './GameSim';
import { mulberry32 } from '../rng';

export type Skill = 'scatter' | 'guard' | 'fortify';
export const SKILLS: Skill[] = ['scatter', 'guard', 'fortify'];

interface DoorInfo {
  id: number;
  x: number; // wall column
  cx: number; // exit tile on the core side
  cy: number;
  group: number[]; // doors in the same dividing wall
}

/**
 * Headless scripted defender used by the difficulty benchmark and the attract mode. Three
 * strategies of increasing sophistication (not a claim about how real players perform):
 *  scatter: gatlings only, placed at random on the board, never slams or barricades, never calls early
 *  guard:   gatlings + teslas near the doors, mortars, slams the busiest door, a few barricades
 *  fortify: mixed turrets at door exits, upgrades, barricade chicanes, funnels the crowd into its
 *           best-covered door, calls waves early
 */
export class ScriptedDefender {
  private readonly rng: () => number;
  private readonly doors: DoorInfo[];
  private tick = 0;
  private builds = 0;
  private barricades = 0;

  constructor(
    readonly sim: GameSim,
    readonly skill: Skill,
    seed = 1,
  ) {
    this.rng = mulberry32(seed * 7 + SKILLS.indexOf(skill) * 101);
    const g = sim.grid;
    this.doors = g.doors.map((d) => {
      const xs = d.tiles.map((t) => t % g.w), ys = d.tiles.map((t) => Math.floor(t / g.w));
      const x = Math.min(...xs);
      return { id: d.id, x, cx: Math.max(...xs) + 2, cy: Math.round((Math.min(...ys) + Math.max(...ys)) / 2), group: [] };
    });
    for (const d of this.doors) d.group = this.doors.filter((o) => o.x === d.x).map((o) => o.id);
  }

  private nextKind(): TurretKind {
    if (this.skill === 'scatter') return 'gatling';
    const seq: TurretKind[] = this.skill === 'fortify' ? ['gatling', 'tesla', 'gatling', 'mortar', 'tesla', 'gatling'] : ['gatling', 'gatling', 'tesla', 'mortar', 'gatling'];
    const k = seq[this.builds % seq.length];
    return this.sim.isUnlocked(k) ? k : 'gatling';
  }

  private candidates(kind: TurretKind): Array<[number, number]> {
    const s = this.sim, g = s.grid;
    const out: Array<[number, number, number]> = [];
    if (this.skill === 'scatter') {
      // A first-timer: anywhere between the spawn side and the core, in random order.
      const c = s.map.core;
      for (let y = 2; y < g.h - 2; y++)
        for (let x = s.map.noBuildX + 6; x <= c.x; x++) out.push([x, y, this.rng()]);
    } else {
      const want = kind === 'mortar' ? 5 : 2.5;
      for (const d of this.doors) {
        for (let dy = -6; dy <= 6; dy++)
          for (let dx = 0; dx <= 7; dx++) {
            const x = d.cx + dx, y = d.cy + dy;
            if (!g.inBounds(x, y)) continue;
            const dist = Math.hypot(dx, dy);
            out.push([x, y, Math.abs(dist - want) + (this.skill === 'guard' ? this.rng() * 3 : this.rng() * 0.5) + this.coverage(x, y) * 0.8]);
          }
      }
    }
    out.sort((a, b) => a[2] - b[2]);
    return out.map(([x, y]) => [x, y]);
  }

  /** Number of turrets already near a tile (spread turrets across doors). */
  private coverage(x: number, y: number): number {
    return this.sim.turrets.filter((t) => Math.hypot(t.x - x, t.y - y) < 4).length;
  }

  private build(): void {
    const s = this.sim;
    const kind = this.nextKind();
    if (s.scrap < TURRETS[kind].cost) return;
    let tries = 0;
    for (const [x, y] of this.candidates(kind)) {
      const tile = s.grid.idx(x, y);
      if (s.grid.solid[tile] || s.grid.isDoorTile(tile)) continue; // cheap rejects before the path check
      if (++tries > 12) break;
      if (s.checkBuild([tile], TURRETS[kind].cost) === null && s.placeTurret(x, y, kind)) {
        this.builds++;
        return;
      }
    }
  }

  private upgrade(): void {
    const s = this.sim;
    const t = [...s.turrets].sort((a, b) => b.kills - a.kills).find((q) => q.level < 3);
    if (!t) return;
    const cost = s.upgradeCost(t);
    if (cost !== null && s.scrap >= cost + 30) s.upgradeTurret(t.id);
  }

  private barricade(): void {
    const s = this.sim;
    const limit = this.skill === 'fortify' ? 6 : 2;
    if (this.barricades >= limit || s.scrap < 50 || s.turrets.length < this.doors.length * 2) return;
    const d = this.doors[this.barricades % this.doors.length];
    const off = this.barricades < this.doors.length ? -4 : -7;
    for (const dy of [-3, 3, 0, -5, 5]) {
      if (s.checkBuild(s.barricadeTiles(d.x + off, d.cy + dy, false), 10) === null) {
        s.placeBarricade(d.x + off, d.cy + dy, false);
        this.barricades++;
        return;
      }
    }
    this.barricades++;
  }

  private shutters(): void {
    const s = this.sim;
    if (this.skill === 'scatter' || s.phase !== 'wave') return;
    const g = s.grid;
    // Reopen hot doors before they lock.
    for (const d of this.doors) if (g.doors[d.id].closed && s.doors[d.id].heat > (this.skill === 'fortify' ? 82 : 70)) s.toggleDoor(d.id);
    if (s.energy < SHUTTER.slamCost) return;
    const load = this.doors.map(() => 0);
    for (const e of s.enemies) {
      let best = -1, bd = Infinity;
      this.doors.forEach((d, i) => {
        if (e.x > d.x) return;
        const dd = Math.hypot(e.x - d.x, e.y - d.cy);
        if (dd < bd) {
          bd = dd;
          best = i;
        }
      });
      if (best >= 0 && bd < 14) load[best]++;
    }
    const score = (i: number) => (this.skill === 'fortify' ? load[i] * 2 - this.coverage(this.doors[i].cx + 2, this.doors[i].cy) * 3 : load[i]);
    const order = this.doors.map((_, i) => i).sort((a, b) => score(b) - score(a));
    for (const i of order) {
      const d = this.doors[i];
      if (load[i] < 3 || g.doors[d.id].closed || s.doors[d.id].overheated) continue;
      const openInGroup = d.group.filter((id) => !g.doors[id].closed).length;
      if (openInGroup <= 1) continue; // never seal a whole wall
      s.toggleDoor(d.id);
      return;
    }
  }

  /** Call once per sim frame, before sim.step(). */
  act(): void {
    const s = this.sim;
    this.tick++;
    if (s.phase === 'won' || s.phase === 'lost') return;
    if (this.tick % 6 === 0) this.shutters();
    if (this.tick % 20 !== 0) return;
    this.build();
    if (this.skill !== 'scatter') this.barricade();
    if (this.skill === 'fortify') this.upgrade();
    if (s.phase === 'build') {
      const early = this.skill === 'fortify' ? s.buildTimerF < 8 * 60 && s.enemies.length === 0 : this.skill === 'guard' && s.buildTimerF < 3 * 60;
      if (early) s.callWave();
    }
  }
}
