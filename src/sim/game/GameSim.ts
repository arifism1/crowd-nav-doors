import { AGENT_RADIUS, applyAvoidance } from '../avoidance';
import { DT, FPS, type Barricade, type Grid } from '../grid';
import { FlowFieldNav } from '../nav/flowField';
import type { Agent, Vec2 } from '../nav/NavStrategy';
import { collideWalls, ejectFromSolid } from '../physics';
import { mulberry32, randInt } from '../rng';
import { BARRICADE, CORE_MAX_HP, ECONOMY, ENEMIES, SHUTTER, TURRETS, type EnemyKind, type MapDef, type TurretKind } from './defs';

/**
 * Engine-free game rules for "Shutter Siege": waves, enemies, turrets, scrap, shutter energy/heat,
 * barricades and core HP. Navigation is the benchmarked choice: approach B (incremental flow
 * field) + local avoidance. Deterministic for a given seed and command sequence.
 */

export interface Enemy extends Agent {
  kind: EnemyKind;
  hp: number;
  maxHp: number;
  speed: number;
  radius: number;
  alive: boolean;
}

export interface Turret {
  id: number;
  kind: TurretKind;
  tile: number;
  x: number; // tile centre
  y: number;
  angle: number;
  cooldown: number;
  kills: number;
  block: Barricade;
}

export interface DoorState {
  heat: number; // 0..100
  overheated: boolean;
}

export type GameEvent =
  | { t: 'spawn'; id: number; kind: EnemyKind; x: number; y: number }
  | { t: 'death'; id: number; kind: EnemyKind; x: number; y: number; scrap: number }
  | { t: 'shot'; turret: number; x0: number; y0: number; x1: number; y1: number; target: number }
  | { t: 'coreHit'; id: number; x: number; y: number; damage: number }
  | { t: 'door'; door: number; closed: boolean; forced: boolean }
  | { t: 'build'; what: 'barricade' | 'turret'; tiles: number[] }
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
  turretsBuilt: number;
  slams: number;
  leaks: number;
  timeS: number;
}

const FIRST_BUILD_S = 15;
const BETWEEN_WAVES_S = 10;

export class GameSim {
  readonly grid: Grid;
  readonly nav: FlowFieldNav;
  readonly enemies: Enemy[] = [];
  readonly turrets: Turret[] = [];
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
  readonly stats: GameStats = { kills: 0, scrapEarned: 0, barricadesBuilt: 0, turretsBuilt: 0, slams: 0, leaks: 0, timeS: 0 };
  /** Nav ms per frame for the overlay (last 180 frames). */
  readonly navMs: number[] = [];
  lastDirty: readonly number[] = [];
  gridChanges = 0;
  private queue: SpawnItem[] = [];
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
    this.goal = new Uint8Array(this.grid.n);
    const c = map.core;
    for (let y = c.y; y < c.y + c.h; y++) for (let x = c.x; x < c.x + c.w; x++) this.goal[this.grid.idx(x, y)] = 1;
    this.grid.goalMask = this.goal;
    this.grid.flushChanges();
    this.nav = new FlowFieldNav(this.grid, 'B');
    this.doors = this.grid.doors.map(() => ({ heat: 0, overheated: false }));
    this.rng = mulberry32((seed * 2654435761) >>> 0);
    this.buildTimerF = FIRST_BUILD_S * FPS;
  }

  get totalWaves(): number {
    return this.map.waves.length;
  }

  get coreCenter(): { x: number; y: number } {
    const c = this.map.core;
    return { x: c.x + c.w / 2, y: c.y + c.h / 2 };
  }

  // ---------------------------------------------------------------- commands

  /** Skip the rest of the build countdown (bonus scrap for every second skipped). */
  callWave(): void {
    if (this.phase !== 'build') return;
    const bonus = Math.floor((this.buildTimerF / FPS) * ECONOMY.earlyCallBonusPerS);
    if (this.wave > 0 && bonus > 0) this.addScrap(bonus);
    this.buildTimerF = 0;
  }

  toggleDoor(id: number): boolean {
    const d = this.grid.doors[id];
    if (!d) return false;
    if (d.closed) {
      this.grid.setDoorClosed(id, false);
      this.events.push({ t: 'door', door: id, closed: false, forced: false });
      return true;
    }
    if (this.doors[id].overheated) {
      this.events.push({ t: 'denied', reason: 'Door overheated' });
      return false;
    }
    if (this.energy < SHUTTER.slamCost) {
      this.events.push({ t: 'denied', reason: 'Not enough energy' });
      return false;
    }
    this.energy -= SHUTTER.slamCost;
    this.stats.slams++;
    this.grid.setDoorClosed(id, true);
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
      if (this.goal[i]) return 'Too close to the core';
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
    if (!this.grid.addBlock(tiles, 'barricade', BARRICADE.hp)) return this.deny('Blocked');
    this.scrap -= BARRICADE.cost;
    this.stats.barricadesBuilt++;
    this.events.push({ t: 'build', what: 'barricade', tiles });
    return true;
  }

  placeTurret(tx: number, ty: number, kind: TurretKind = 'gatling'): boolean {
    if (!this.grid.inBounds(tx, ty)) return this.deny('Out of bounds');
    const tile = this.grid.idx(tx, ty);
    const def = TURRETS[kind];
    const why = this.checkBuild([tile], def.cost);
    if (why) return this.deny(why);
    const block = this.grid.addBlock([tile], 'turret', 1);
    if (!block) return this.deny('Blocked');
    this.scrap -= def.cost;
    this.stats.turretsBuilt++;
    this.turrets.push({ id: this.nextTurretId++, kind, tile, x: tx + 0.5, y: ty + 0.5, angle: Math.PI, cooldown: 0, kills: 0, block });
    this.events.push({ t: 'build', what: 'turret', tiles: [tile] });
    return true;
  }

  private deny(reason: string): false {
    this.events.push({ t: 'denied', reason });
    return false;
  }

  /** BFS from the core with doors treated as open: the spawn and every enemy must stay reachable. */
  private stillConnected(extra: number[]): boolean {
    const g = this.grid;
    const blocked = (i: number) => g.isBlockedIgnoringDoors(i) || extra.includes(i);
    const seen = new Uint8Array(g.n);
    const q: number[] = [];
    for (let i = 0; i < g.n; i++) if (this.goal[i] && !blocked(i)) {
      seen[i] = 1;
      q.push(i);
    }
    for (let h = 0; h < q.length; h++) {
      const u = q[h], x = u % g.w, y = (u / g.w) | 0;
      const nb = [x > 0 ? u - 1 : -1, x < g.w - 1 ? u + 1 : -1, y > 0 ? u - g.w : -1, y < g.h - 1 ? u + g.w : -1];
      for (const n of nb) if (n >= 0 && !seen[n] && !blocked(n)) {
        seen[n] = 1;
        q.push(n);
      }
    }
    const s = this.map.spawn;
    let spawnOk = false;
    for (let y = s.y0; y <= s.y1 && !spawnOk; y++) for (let x = s.x0; x <= s.x1; x++) if (seen[g.idx(x, y)]) {
      spawnOk = true;
      break;
    }
    if (!spawnOk) return false;
    for (const e of this.enemies) {
      const t = g.idx(Math.floor(e.x), Math.floor(e.y));
      if (!seen[t] && !extra.includes(t)) return false;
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
    const groups = this.map.waves[this.wave - 1];
    for (const gr of groups) {
      const start = this.frame + Math.round((gr.delayS ?? 0) * FPS);
      for (let k = 0; k < gr.count; k++) this.queue.push({ frame: start + Math.round(k * gr.intervalS * FPS), kind: gr.kind });
    }
    this.queue.sort((a, b) => a.frame - b.frame);
    this.events.push({ t: 'waveStart', wave: this.wave });
  }

  private spawn(kind: EnemyKind): void {
    const s = this.map.spawn;
    const def = ENEMIES[kind];
    for (let tries = 0; tries < 50; tries++) {
      const tx = randInt(this.rng, s.x0, s.x1), ty = randInt(this.rng, s.y0, s.y1);
      if (this.grid.solid[this.grid.idx(tx, ty)]) continue;
      const e: Enemy = {
        id: this.nextId++,
        x: tx + 0.2 + this.rng() * 0.6,
        y: ty + 0.2 + this.rng() * 0.6,
        vx: 0,
        vy: 0,
        dirX: 0,
        dirY: 0,
        reached: false,
        pushF: 0,
        local: false,
        kind,
        hp: def.hp,
        maxHp: def.hp,
        speed: def.speed,
        radius: def.radius,
        alive: true,
      };
      this.enemies.push(e);
      this.events.push({ t: 'spawn', id: e.id, kind, x: e.x, y: e.y });
      return;
    }
  }

  private updateDoors(): void {
    const dt = DT;
    this.grid.doors.forEach((d, i) => {
      const st = this.doors[i];
      if (d.closed) {
        st.heat = Math.min(100, st.heat + SHUTTER.heatPerS * dt);
        if (st.heat >= 100) {
          st.overheated = true;
          this.grid.setDoorClosed(i, false);
          this.events.push({ t: 'door', door: i, closed: false, forced: true });
        }
      } else {
        st.heat = Math.max(0, st.heat - SHUTTER.coolPerS * dt);
        if (st.overheated && st.heat < SHUTTER.unlockBelow) st.overheated = false;
      }
    });
    this.energy = Math.min(SHUTTER.energyMax, this.energy + SHUTTER.energyRegenPerS * dt);
  }

  step(): void {
    if (this.phase === 'won' || this.phase === 'lost') {
      this.frame++;
      return;
    }
    const g = this.grid;
    // Waves.
    if (this.phase === 'build') {
      this.buildTimerF--;
      if (this.buildTimerF <= 0) this.startWave();
    }
    while (this.queue.length && this.queue[0].frame <= this.frame) this.spawn(this.queue.shift()!.kind);

    this.updateDoors();

    // Grid changes -> nav (timed, like the benchmark).
    const change = g.flushChanges();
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
    this.nav.tick();
    let maxSpeed = 0;
    for (let i = 0; i < n; i++) {
      const e = this.enemies[i];
      this.nav.desiredDirection(e, this.tmp);
      e.dirX = this.tmp.x;
      e.dirY = this.tmp.y;
      this.dvx[i] = this.tmp.x * e.speed;
      this.dvy[i] = this.tmp.y * e.speed;
      if (e.speed > maxSpeed) maxSpeed = e.speed;
    }
    this.navMs.push(performance.now() - t0);
    if (this.navMs.length > 180) this.navMs.shift();
    if (this.avoidance && n > 1) {
      applyAvoidance(this.enemies, this.dvx.subarray(0, n), this.dvy.subarray(0, n), maxSpeed);
    }

    // Integrate.
    const k = Math.min(1, 12 * DT);
    for (let i = 0; i < n; i++) {
      const e = this.enemies[i];
      let tx = this.dvx[i], ty = this.dvy[i];
      const s = Math.hypot(tx, ty);
      if (s > e.speed) {
        tx = (tx / s) * e.speed;
        ty = (ty / s) * e.speed;
      }
      e.vx += (tx - e.vx) * k;
      e.vy += (ty - e.vy) * k;
      e.x += e.vx * DT;
      e.y += e.vy * DT;
      ejectFromSolid(g, e);
      collideWalls(g, e, Math.min(e.radius, AGENT_RADIUS + 0.1));
      const tile = g.idx(Math.floor(e.x), Math.floor(e.y));
      if (this.goal[tile]) {
        e.alive = false;
        const dmg = ENEMIES[e.kind].coreDamage;
        this.coreHp = Math.max(0, this.coreHp - dmg);
        this.stats.leaks++;
        this.events.push({ t: 'coreHit', id: e.id, x: e.x, y: e.y, damage: dmg });
      }
    }

    // Turrets.
    for (const t of this.turrets) {
      const def = TURRETS[t.kind];
      t.cooldown -= DT;
      let best: Enemy | null = null, bestD = Infinity;
      const r2 = def.range * def.range;
      for (const e of this.enemies) {
        if (!e.alive) continue;
        const d2 = (e.x - t.x) ** 2 + (e.y - t.y) ** 2;
        if (d2 > r2) continue;
        // Target the enemy closest to the core along the field.
        const fd = this.nav.field.dist[g.idx(Math.floor(e.x), Math.floor(e.y))];
        if (fd < bestD) {
          bestD = fd;
          best = e;
        }
      }
      if (!best) continue;
      t.angle = Math.atan2(best.y - t.y, best.x - t.x);
      if (t.cooldown > 0) continue;
      t.cooldown += def.cooldownS;
      if (t.cooldown < 0) t.cooldown = 0;
      best.hp -= def.damage;
      this.events.push({ t: 'shot', turret: t.id, x0: t.x, y0: t.y, x1: best.x, y1: best.y, target: best.id });
      if (best.hp <= 0 && best.alive) {
        best.alive = false;
        t.kills++;
        const sc = ENEMIES[best.kind].scrap;
        this.addScrap(sc);
        this.stats.kills++;
        this.events.push({ t: 'death', id: best.id, kind: best.kind, x: best.x, y: best.y, scrap: sc });
      }
    }

    // Remove dead.
    for (let i = this.enemies.length - 1; i >= 0; i--) if (!this.enemies[i].alive) this.enemies.splice(i, 1);

    // Wave end / game end.
    if (this.coreHp <= 0) {
      this.phase = 'lost';
      this.events.push({ t: 'lost' });
    } else if (this.phase === 'wave' && this.queue.length === 0 && this.enemies.length === 0) {
      const bonus = ECONOMY.waveClearBonus + ECONOMY.waveBonusPerWave * this.wave;
      this.addScrap(bonus);
      this.events.push({ t: 'waveClear', wave: this.wave, bonus });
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
