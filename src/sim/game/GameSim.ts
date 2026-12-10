import { AGENT_RADIUS, applyAvoidance } from '../avoidance';
import { DT, FPS, type Barricade, type Grid } from '../grid';
import { FlowFieldNav } from '../nav/flowField';
import type { Agent, Vec2 } from '../nav/NavStrategy';
import { collideWalls, ejectFromSolid } from '../physics';
import { mulberry32, randInt } from '../rng';
import {
  BARRICADE,
  BRUTE_SMASH_DPS,
  CORE_MAX_HP,
  CORE_NO_BUILD_R,
  ECONOMY,
  ENEMIES,
  SELL_REFUND,
  SHUTTER,
  SLOW_FACTOR,
  TURRET_LEVEL,
  TURRETS,
  endlessHpScale,
  endlessWave,
  type EnemyKind,
  type MapDef,
  type TurretKind,
  type WaveGroup,
} from './defs';

/**
 * Engine-free game rules for "Shutter Siege": waves, enemies, turrets, scrap, shutter energy/heat,
 * barricades and core HP. Navigation is the benchmarked choice: approach B (incremental flow
 * field) + local avoidance. Brutes use a second B field on a grid without barricades, so they walk
 * into barricades and smash them. Deterministic for a given seed and command sequence.
 */

export interface Enemy extends Agent {
  kind: EnemyKind;
  hp: number;
  maxHp: number;
  speed: number;
  radius: number;
  alive: boolean;
  slowT: number;
}

export interface Turret {
  id: number;
  kind: TurretKind;
  level: number; // 1..3
  invested: number;
  tile: number;
  x: number; // tile centre
  y: number;
  angle: number;
  cooldown: number;
  kills: number;
  block: Barricade;
  bruteBlock: Barricade | null;
}

export interface Shell {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  t: number;
  dur: number;
  damage: number;
  splash: number;
  turret: number;
}

export interface DoorState {
  heat: number; // 0..100
  overheated: boolean;
  openedF: number; // frame the door last opened
}

export type GameEvent =
  | { t: 'spawn'; id: number; kind: EnemyKind; x: number; y: number }
  | { t: 'death'; id: number; kind: EnemyKind; x: number; y: number; scrap: number; last: boolean }
  | { t: 'shot'; turret: number; x0: number; y0: number; x1: number; y1: number; target: number }
  | { t: 'mortar'; turret: number; x0: number; y0: number; x1: number; y1: number; dur: number }
  | { t: 'boom'; x: number; y: number; r: number }
  | { t: 'zap'; turret: number; pts: Array<[number, number]>; targets: number[] }
  | { t: 'coreHit'; id: number; x: number; y: number; damage: number }
  | { t: 'door'; door: number; closed: boolean; forced: boolean }
  | { t: 'build'; what: 'barricade' | 'turret'; tiles: number[] }
  | { t: 'upgrade'; turret: number; level: number }
  | { t: 'sell'; turret: number; refund: number; x: number; y: number }
  | { t: 'smash'; tiles: number[]; destroyed: boolean }
  | { t: 'bend'; count: number }
  | { t: 'unlock'; kind: TurretKind }
  | { t: 'early' }
  | { t: 'denied'; reason: string }
  | { t: 'waveStart'; wave: number }
  | { t: 'waveClear'; wave: number; bonus: number }
  | { t: 'won' }
  | { t: 'lost' };

export type Phase = 'build' | 'wave' | 'won' | 'lost';

interface SpawnItem {
  frame: number;
  kind: EnemyKind;
}

export interface GameStats {
  kills: number;
  scrapEarned: number;
  barricadesBuilt: number;
  barricadesSmashed: number;
  turretsBuilt: number;
  upgrades: number;
  slams: number;
  leaks: number;
  timeS: number;
}

const FIRST_BUILD_S = 15;
const BETWEEN_WAVES_S = 10;

export class GameSim {
  readonly grid: Grid;
  /** Same level without barricades: the brutes' grid. */
  readonly bruteGrid: Grid;
  readonly nav: FlowFieldNav;
  readonly bruteNav: FlowFieldNav;
  readonly enemies: Enemy[] = [];
  readonly turrets: Turret[] = [];
  readonly shells: Shell[] = [];
  readonly doors: DoorState[];
  readonly goal: Uint8Array;
  events: GameEvent[] = [];
  frame = 0;
  phase: Phase = 'build';
  wave = 0; // 1-based index of the current/last started wave
  buildTimerF: number;
  scrap = ECONOMY.startScrap;
  energy = SHUTTER.energyMax;
  coreHp = CORE_MAX_HP;
  avoidance = true;
  readonly stats: GameStats = { kills: 0, scrapEarned: 0, barricadesBuilt: 0, barricadesSmashed: 0, turretsBuilt: 0, upgrades: 0, slams: 0, leaks: 0, timeS: 0 };
  /** Nav ms per frame for the overlay (last 180 frames). */
  readonly navMs: number[] = [];
  lastDirty: readonly number[] = [];
  gridChanges = 0;
  private queue: SpawnItem[] = [];
  /** Field distance at each enemy's tile just before a barricade went down (to count re-routed enemies). */
  private bendBefore: Map<number, number> | null = null;
  private hpScale = 1;
  private nextId = 0;
  private nextTurretId = 0;
  private readonly rng: () => number;
  private dvx = new Float64Array(64);
  private dvy = new Float64Array(64);
  private readonly tmp: Vec2 = { x: 0, y: 0 };

  constructor(
    readonly map: MapDef,
    readonly seed = 1,
  ) {
    this.grid = map.build();
    this.bruteGrid = map.build();
    this.goal = new Uint8Array(this.grid.n);
    const c = map.core;
    for (let y = c.y; y < c.y + c.h; y++) for (let x = c.x; x < c.x + c.w; x++) this.goal[this.grid.idx(x, y)] = 1;
    this.grid.goalMask = this.goal;
    this.bruteGrid.goalMask = this.goal;
    this.grid.flushChanges();
    this.bruteGrid.flushChanges();
    this.nav = new FlowFieldNav(this.grid, 'B');
    this.bruteNav = new FlowFieldNav(this.bruteGrid, 'B');
    this.doors = this.grid.doors.map(() => ({ heat: 0, overheated: false, openedF: -1e9 }));
    this.rng = mulberry32((seed * 2654435761) >>> 0);
    this.buildTimerF = FIRST_BUILD_S * FPS;
    this.scrap = map.startScrap ?? ECONOMY.startScrap;
  }

  get totalWaves(): number {
    return this.map.endless ? Infinity : this.map.waves.length;
  }

  waveGroups(n: number): WaveGroup[] {
    return this.map.endless ? endlessWave(n) : this.map.waves[n - 1] ?? [];
  }

  // ---------------------------------------------------------------- commands

  /** Skip the rest of the build countdown (bonus scrap for every second skipped). */
  callWave(): void {
    if (this.phase !== 'build') return;
    const bonus = Math.floor((this.buildTimerF / FPS) * ECONOMY.earlyCallBonusPerS);
    if (this.wave > 0 && bonus > 0) {
      this.addScrap(bonus);
      this.events.push({ t: 'early' });
    }
    this.buildTimerF = 0;
  }

  private setDoor(id: number, closed: boolean): void {
    this.grid.setDoorClosed(id, closed);
    this.bruteGrid.setDoorClosed(id, closed);
  }

  toggleDoor(id: number): boolean {
    const d = this.grid.doors[id];
    if (!d || this.phase === 'won' || this.phase === 'lost') return false;
    if (d.closed) {
      this.setDoor(id, false);
      this.doors[id].openedF = this.frame;
      this.events.push({ t: 'door', door: id, closed: false, forced: false });
      return true;
    }
    if (this.doors[id].overheated) return this.deny('Door overheated');
    if (this.frame - this.doors[id].openedF < SHUTTER.reslamDelayS * FPS) return this.deny('Shutter recharging');
    if (this.energy < SHUTTER.slamCost) return this.deny('Not enough energy');
    this.energy -= SHUTTER.slamCost;
    this.stats.slams++;
    this.setDoor(id, true);
    this.events.push({ t: 'door', door: id, closed: true, forced: false });
    return true;
  }

  barricadeTiles(tx: number, ty: number, horizontal: boolean): number[] {
    const tiles: number[] = [];
    for (let k = -1; k <= 1; k++) {
      const x = horizontal ? tx + k : tx, y = horizontal ? ty : ty + k;
      if (this.grid.inBounds(x, y)) tiles.push(this.grid.idx(x, y));
    }
    return tiles;
  }

  /** Why a build at these tiles is not allowed, or null if it is. */
  checkBuild(tiles: number[], cost: number): string | null {
    const g = this.grid;
    if (this.phase === 'won' || this.phase === 'lost') return 'Game over';
    if (cost > this.scrap) return 'Not enough scrap';
    for (const i of tiles) {
      if (g.solid[i] || g.wall[i]) return 'Blocked';
      if (g.isDoorTile(i)) return 'Keep doorways clear';
      const c = this.map.core;
      if (this.goal[i] || Math.hypot((i % g.w) + 0.5 - c.x - c.w / 2, Math.floor(i / g.w) + 0.5 - c.y - c.h / 2) < CORE_NO_BUILD_R) return 'Too close to the core';
      if (i % g.w < this.map.noBuildX) return 'Too close to the spawn';
    }
    if (!this.stillConnected(tiles)) return 'That would seal the path';
    return null;
  }

  placeBarricade(tx: number, ty: number, horizontal: boolean): boolean {
    const tiles = this.barricadeTiles(tx, ty, horizontal);
    if (tiles.length < BARRICADE.length) return this.deny('Out of bounds');
    const why = this.checkBuild(tiles, BARRICADE.cost);
    if (why) return this.deny(why);
    const before = new Map<number, number>();
    for (const e of this.enemies) before.set(e.id, this.nav.field.dist[this.grid.idx(Math.floor(e.x), Math.floor(e.y))]);
    if (!this.grid.addBlock(tiles, 'barricade', BARRICADE.hp)) return this.deny('Blocked');
    this.bendBefore = before;
    this.scrap -= BARRICADE.cost;
    this.stats.barricadesBuilt++;
    this.events.push({ t: 'build', what: 'barricade', tiles });
    return true;
  }

  placeTurret(tx: number, ty: number, kind: TurretKind = 'gatling'): boolean {
    if (!this.grid.inBounds(tx, ty)) return this.deny('Out of bounds');
    const tile = this.grid.idx(tx, ty);
    const def = TURRETS[kind];
    if (!this.isUnlocked(kind)) return this.deny(`${def.name} unlocks on wave ${this.map.turretUnlockWave?.[kind]}`);
    const why = this.checkBuild([tile], def.cost);
    if (why) return this.deny(why);
    const block = this.grid.addBlock([tile], 'turret', 1);
    if (!block) return this.deny('Blocked');
    const bruteBlock = this.bruteGrid.addBlock([tile], 'turret', 1);
    this.scrap -= def.cost;
    this.stats.turretsBuilt++;
    this.turrets.push({ id: this.nextTurretId++, kind, level: 1, invested: def.cost, tile, x: tx + 0.5, y: ty + 0.5, angle: Math.PI, cooldown: 0, kills: 0, block, bruteBlock });
    this.events.push({ t: 'build', what: 'turret', tiles: [tile] });
    return true;
  }

  isUnlocked(kind: TurretKind): boolean {
    const w = this.map.turretUnlockWave?.[kind];
    return w === undefined || this.wave >= w - 1;
  }

  turretAt(tile: number): Turret | undefined {
    return this.turrets.find((t) => t.tile === tile);
  }

  upgradeCost(t: Turret): number | null {
    return t.level >= 3 ? null : TURRETS[t.kind].upgrade[t.level - 1];
  }

  upgradeTurret(id: number): boolean {
    const t = this.turrets.find((q) => q.id === id);
    if (!t) return false;
    const cost = this.upgradeCost(t);
    if (cost === null) return this.deny('Max level');
    if (cost > this.scrap) return this.deny('Not enough scrap');
    this.scrap -= cost;
    t.invested += cost;
    t.level++;
    this.stats.upgrades++;
    this.events.push({ t: 'upgrade', turret: t.id, level: t.level });
    return true;
  }

  sellTurret(id: number): boolean {
    const k = this.turrets.findIndex((q) => q.id === id);
    if (k < 0) return false;
    const t = this.turrets[k];
    const refund = Math.floor(t.invested * SELL_REFUND);
    this.turrets.splice(k, 1);
    this.grid.removeBlock(t.block);
    if (t.bruteBlock) this.bruteGrid.removeBlock(t.bruteBlock);
    this.scrap += refund;
    this.events.push({ t: 'sell', turret: t.id, refund, x: t.x, y: t.y });
    return true;
  }

  /** Effective stats at a turret's level. */
  turretStats(t: { kind: TurretKind; level: number }): { range: number; damage: number; cooldownS: number } {
    const d = TURRETS[t.kind];
    return { range: d.range + TURRET_LEVEL.range[t.level - 1], damage: d.damage * TURRET_LEVEL.damage[t.level - 1], cooldownS: d.cooldownS * TURRET_LEVEL.cooldown[t.level - 1] };
  }

  private deny(reason: string): false {
    this.events.push({ t: 'denied', reason });
    return false;
  }

  /** BFS from the core with doors treated as open: the spawn and every enemy must stay reachable. */
  private stillConnected(extra: number[]): boolean {
    const g = this.grid;
    const ex = new Uint8Array(g.n);
    for (const i of extra) ex[i] = 1;
    const blocked = (i: number) => g.isBlockedIgnoringDoors(i) || ex[i] === 1;
    const seen = new Uint8Array(g.n);
    const q: number[] = [];
    for (let i = 0; i < g.n; i++)
      if (this.goal[i] && !blocked(i)) {
        seen[i] = 1;
        q.push(i);
      }
    for (let h = 0; h < q.length; h++) {
      const u = q[h], x = u % g.w, y = (u / g.w) | 0;
      if (x > 0 && !seen[u - 1] && !blocked(u - 1)) (seen[u - 1] = 1), q.push(u - 1);
      if (x < g.w - 1 && !seen[u + 1] && !blocked(u + 1)) (seen[u + 1] = 1), q.push(u + 1);
      if (y > 0 && !seen[u - g.w] && !blocked(u - g.w)) (seen[u - g.w] = 1), q.push(u - g.w);
      if (y < g.h - 1 && !seen[u + g.w] && !blocked(u + g.w)) (seen[u + g.w] = 1), q.push(u + g.w);
    }
    const s = this.map.spawn;
    let spawnOk = false;
    for (let y = s.y0; y <= s.y1 && !spawnOk; y++)
      for (let x = s.x0; x <= s.x1; x++)
        if (seen[g.idx(x, y)]) {
          spawnOk = true;
          break;
        }
    if (!spawnOk) return false;
    for (const e of this.enemies) {
      const t = g.idx(Math.floor(e.x), Math.floor(e.y));
      if (!seen[t] && !ex[t]) return false;
    }
    return true;
  }

  // ---------------------------------------------------------------- simulation

  private addScrap(v: number): void {
    this.scrap += v;
    this.stats.scrapEarned += v;
  }

  private startWave(): void {
    this.wave++;
    this.phase = 'wave';
    this.hpScale = this.map.endless ? endlessHpScale(this.wave) : 1;
    for (const gr of this.waveGroups(this.wave)) {
      const start = this.frame + Math.round((gr.delayS ?? 0) * FPS);
      for (let k = 0; k < gr.count; k++) this.queue.push({ frame: start + Math.round(k * gr.intervalS * FPS), kind: gr.kind });
    }
    this.queue.sort((a, b) => a.frame - b.frame);
    this.events.push({ t: 'waveStart', wave: this.wave });
  }

  /** Test/bench helper: add an enemy at a random spawn tile now. */
  spawn(kind: EnemyKind): Enemy | null {
    const s = this.map.spawn;
    const def = ENEMIES[kind];
    for (let tries = 0; tries < 50; tries++) {
      const tx = randInt(this.rng, s.x0, s.x1), ty = randInt(this.rng, s.y0, s.y1);
      if (this.grid.solid[this.grid.idx(tx, ty)]) continue;
      const hp = Math.round(def.hp * this.hpScale);
      const e: Enemy = { id: this.nextId++, x: tx + 0.2 + this.rng() * 0.6, y: ty + 0.2 + this.rng() * 0.6, vx: 0, vy: 0, dirX: 0, dirY: 0, reached: false, pushF: 0, local: false, kind, hp, maxHp: hp, speed: def.speed, radius: def.radius, alive: true, slowT: 0 };
      this.enemies.push(e);
      this.events.push({ t: 'spawn', id: e.id, kind, x: e.x, y: e.y });
      return e;
    }
    return null;
  }

  private updateDoors(): void {
    this.grid.doors.forEach((d, i) => {
      const st = this.doors[i];
      if (d.closed) {
        st.heat = Math.min(100, st.heat + SHUTTER.heatPerS * DT);
        if (st.heat >= 100) {
          st.overheated = true;
          st.openedF = this.frame;
          this.setDoor(i, false);
          this.events.push({ t: 'door', door: i, closed: false, forced: true });
        }
      } else {
        st.heat = Math.max(0, st.heat - SHUTTER.coolPerS * DT);
        if (st.overheated && st.heat < SHUTTER.unlockBelow) st.overheated = false;
      }
    });
    this.energy = Math.min(SHUTTER.energyMax, this.energy + SHUTTER.energyRegenPerS * DT);
  }

  private damage(e: Enemy, amount: number, turret: Turret | undefined): void {
    if (!e.alive) return;
    e.hp -= amount;
    if (e.hp <= 0) {
      e.alive = false;
      if (turret) turret.kills++;
      const sc = ENEMIES[e.kind].scrap;
      this.addScrap(sc);
      this.stats.kills++;
      const last = !this.map.endless && this.wave >= this.totalWaves && this.queue.length === 0 && !this.enemies.some((q) => q.alive);
      this.events.push({ t: 'death', id: e.id, kind: e.kind, x: e.x, y: e.y, scrap: sc, last });
    }
  }

  private fireTurrets(): void {
    const g = this.grid;
    for (const t of this.turrets) {
      const def = TURRETS[t.kind];
      const st = this.turretStats(t);
      t.cooldown -= DT;
      let best: Enemy | null = null, bestD = Infinity;
      const r2 = st.range * st.range, min2 = def.minRange * def.minRange;
      for (const e of this.enemies) {
        if (!e.alive) continue;
        const d2 = (e.x - t.x) ** 2 + (e.y - t.y) ** 2;
        if (d2 > r2 || d2 < min2) continue;
        const fd = this.nav.field.dist[g.idx(Math.floor(e.x), Math.floor(e.y))]; // closest to the core first
        if (fd < bestD) {
          bestD = fd;
          best = e;
        }
      }
      if (!best) continue;
      t.angle = Math.atan2(best.y - t.y, best.x - t.x);
      if (t.cooldown > 0) continue;
      t.cooldown = Math.max(0, t.cooldown + st.cooldownS);
      if (t.kind === 'gatling') {
        this.events.push({ t: 'shot', turret: t.id, x0: t.x, y0: t.y, x1: best.x, y1: best.y, target: best.id });
        this.damage(best, st.damage, t);
      } else if (t.kind === 'mortar') {
        const lead = def.flightS * 0.8;
        const x1 = best.x + best.vx * lead, y1 = best.y + best.vy * lead;
        this.shells.push({ x0: t.x, y0: t.y, x1, y1, t: 0, dur: def.flightS, damage: st.damage, splash: def.splash, turret: t.id });
        t.angle = Math.atan2(y1 - t.y, x1 - t.x);
        this.events.push({ t: 'mortar', turret: t.id, x0: t.x, y0: t.y, x1, y1, dur: def.flightS });
      } else {
        const hit: Enemy[] = [best];
        let cur = best;
        while (hit.length < def.chain) {
          let nx: Enemy | null = null, nd = def.chainRange * def.chainRange;
          for (const e of this.enemies) {
            if (!e.alive || hit.includes(e)) continue;
            const d2 = (e.x - cur.x) ** 2 + (e.y - cur.y) ** 2;
            if (d2 < nd) {
              nd = d2;
              nx = e;
            }
          }
          if (!nx) break;
          hit.push(nx);
          cur = nx;
        }
        this.events.push({ t: 'zap', turret: t.id, pts: [[t.x, t.y], ...hit.map((e) => [e.x, e.y] as [number, number])], targets: hit.map((e) => e.id) });
        hit.forEach((e, k) => {
          e.slowT = def.slowS;
          this.damage(e, st.damage * 0.8 ** k, t);
        });
      }
    }
    // Mortar shells in flight.
    for (let i = this.shells.length - 1; i >= 0; i--) {
      const s = this.shells[i];
      s.t += DT;
      if (s.t < s.dur) continue;
      this.shells.splice(i, 1);
      this.events.push({ t: 'boom', x: s.x1, y: s.y1, r: s.splash });
      const tur = this.turrets.find((q) => q.id === s.turret);
      for (const e of this.enemies) {
        if (e.alive && (e.x - s.x1) ** 2 + (e.y - s.y1) ** 2 <= s.splash * s.splash) this.damage(e, s.damage, tur);
      }
    }
  }

  /** Brutes damage any barricade they touch; a destroyed barricade re-routes the crowd. */
  private smash(): void {
    const g = this.grid;
    for (const b of [...g.barricades]) {
      if (b.kind !== 'barricade') continue;
      let touching = false;
      for (const e of this.enemies) {
        if (e.kind !== 'brute' || !e.alive) continue;
        for (const t of b.tiles) {
          const x = t % g.w, y = Math.floor(t / g.w);
          const cx = Math.min(Math.max(e.x, x), x + 1), cy = Math.min(Math.max(e.y, y), y + 1);
          if ((e.x - cx) ** 2 + (e.y - cy) ** 2 < (e.radius + 0.2) ** 2) {
            touching = true;
            break;
          }
        }
        if (touching) break;
      }
      if (!touching) continue;
      const before = b.hp ?? 0;
      b.hp = before - BRUTE_SMASH_DPS * DT;
      if (Math.floor(before / 40) !== Math.floor(b.hp / 40)) this.events.push({ t: 'smash', tiles: b.tiles, destroyed: false });
      if (b.hp <= 0) {
        g.removeBlock(b);
        this.stats.barricadesSmashed++;
        this.events.push({ t: 'smash', tiles: b.tiles, destroyed: true });
      }
    }
  }

  step(): void {
    if (this.phase === 'won' || this.phase === 'lost') {
      this.frame++;
      return;
    }
    const g = this.grid;
    if (this.phase === 'build') {
      this.buildTimerF--;
      if (this.buildTimerF <= 0) this.startWave();
    }
    while (this.queue.length && this.queue[0].frame <= this.frame) this.spawn(this.queue.shift()!.kind);

    this.updateDoors();
    this.smash();

    // Grid changes -> nav (timed, like the benchmark).
    const change = g.flushChanges();
    const bruteChange = this.bruteGrid.flushChanges();
    if (change.dirty.length) {
      this.gridChanges++;
      this.lastDirty = change.dirty;
      for (const e of this.enemies) ejectFromSolid(g, e);
    }
    const n = this.enemies.length;
    if (this.dvx.length < n) {
      this.dvx = new Float64Array(n * 2);
      this.dvy = new Float64Array(n * 2);
    }
    const t0 = performance.now();
    if (change.dirty.length) this.nav.onGridChanged(change.dirty);
    if (this.bendBefore && change.dirty.length) {
      let bent = 0;
      for (const e of this.enemies) {
        const b = this.bendBefore.get(e.id);
        if (b !== undefined && this.nav.field.dist[g.idx(Math.floor(e.x), Math.floor(e.y))] > b) bent++;
      }
      this.bendBefore = null;
      this.events.push({ t: 'bend', count: bent });
    }
    if (bruteChange.dirty.length) this.bruteNav.onGridChanged(bruteChange.dirty);
    let maxSpeed = 0;
    for (let i = 0; i < n; i++) {
      const e = this.enemies[i];
      (e.kind === 'brute' ? this.bruteNav : this.nav).desiredDirection(e, this.tmp);
      e.dirX = this.tmp.x;
      e.dirY = this.tmp.y;
      const sp = e.speed * (e.slowT > 0 ? SLOW_FACTOR : 1);
      this.dvx[i] = this.tmp.x * sp;
      this.dvy[i] = this.tmp.y * sp;
      if (sp > maxSpeed) maxSpeed = sp;
    }
    this.navMs.push(performance.now() - t0);
    if (this.navMs.length > 180) this.navMs.shift();
    if (this.avoidance && n > 1) applyAvoidance(this.enemies, this.dvx.subarray(0, n), this.dvy.subarray(0, n), maxSpeed);

    // Integrate.
    const k = Math.min(1, 12 * DT);
    for (let i = 0; i < n; i++) {
      const e = this.enemies[i];
      const sp = e.speed * (e.slowT > 0 ? SLOW_FACTOR : 1);
      if (e.slowT > 0) e.slowT -= DT;
      let tx = this.dvx[i], ty = this.dvy[i];
      const s = Math.hypot(tx, ty);
      if (s > sp) {
        tx = (tx / s) * sp;
        ty = (ty / s) * sp;
      }
      e.vx += (tx - e.vx) * k;
      e.vy += (ty - e.vy) * k;
      e.x += e.vx * DT;
      e.y += e.vy * DT;
      ejectFromSolid(g, e);
      collideWalls(g, e, Math.min(e.radius, AGENT_RADIUS + 0.1));
      const tile = g.idx(Math.floor(e.x), Math.floor(e.y));
      if (this.goal[tile] && e.alive) {
        e.alive = false;
        const dmg = ENEMIES[e.kind].coreDamage;
        this.coreHp = Math.max(0, this.coreHp - dmg);
        this.stats.leaks++;
        this.events.push({ t: 'coreHit', id: e.id, x: e.x, y: e.y, damage: dmg });
      }
    }

    this.fireTurrets();
    for (let i = this.enemies.length - 1; i >= 0; i--) if (!this.enemies[i].alive) this.enemies.splice(i, 1);

    if (this.coreHp <= 0) {
      this.phase = 'lost';
      this.events.push({ t: 'lost' });
    } else if (this.phase === 'wave' && this.queue.length === 0 && this.enemies.length === 0) {
      const bonus = ECONOMY.waveClearBonus + ECONOMY.waveBonusPerWave * this.wave;
      this.addScrap(bonus);
      this.events.push({ t: 'waveClear', wave: this.wave, bonus });
      for (const [k, w] of Object.entries(this.map.turretUnlockWave ?? {})) if (w === this.wave + 1) this.events.push({ t: 'unlock', kind: k as TurretKind });
      if (this.wave >= this.totalWaves) {
        this.phase = 'won';
        this.events.push({ t: 'won' });
      } else {
        this.phase = 'build';
        this.buildTimerF = BETWEEN_WAVES_S * FPS;
      }
    }
    this.frame++;
    this.stats.timeS = this.frame / FPS;
  }

  /** 1-3 stars by remaining core HP (only meaningful after a win). */
  stars(): number {
    if (this.phase !== 'won') return 0;
    return this.coreHp >= 80 ? 3 : this.coreHp >= 45 ? 2 : 1;
  }
}
