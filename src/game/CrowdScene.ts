import Phaser from 'phaser';
import { AGENT_RADIUS } from '../sim/avoidance';
import { DT, FPS, INF, LEVEL, SHUTTER_CLOSED_F, SHUTTER_PERIOD_F } from '../sim/grid';
import { APPROACH_LABEL, APPROACHES, type ApproachId } from '../sim/nav';
import { NAV_BUDGET_MS, World } from '../sim/world';

const TILE = 14;
const MAP_W = LEVEL.W * TILE;
const MAP_H = LEVEL.H * TILE;
const PANEL_W = 300;
export const GAME_W = MAP_W + PANEL_W;
export const GAME_H = MAP_H;
const SPARK_N = 180;

const C = {
  bg: 0x0d1117,
  panel: 0x161b22,
  grid: 0x30363d,
  wall: 0x484f58,
  arena: 0x1f6feb,
  spawn: 0x8957e5,
  shutterClosed: 0xf85149,
  shutterOpen: 0x3fb950,
  barricade: 0xd29922,
  agent: 0x58a6ff,
  local: 0x3fb950,
  push: 0xf85149,
  arrow: 0x8b949e,
  path: 0xf0883e,
  dirty: 0xf778ba,
  text: '#e6edf3',
  muted: '#8b949e',
};

declare global {
  interface Window {
    __game: { frame: number; simFrame: number; approach: ApproachId; avoidance: boolean; scene?: CrowdScene };
  }
}

/** Renders the engine-free sim. The sim never reads anything from Phaser. */
export class CrowdScene extends Phaser.Scene {
  private world!: World;
  private seed = 1;
  private approach: ApproachId = 'C';
  private avoidance = true;
  private showField = false;
  private showPaths = true;
  private acc = 0;
  private renderFrame = 0;
  private spark: number[] = [];
  private flash: { tiles: readonly number[]; until: number } = { tiles: [], until: 0 };
  private lastChanges = 0;
  private gStatic!: Phaser.GameObjects.Graphics;
  private gDyn!: Phaser.GameObjects.Graphics;
  private hud!: Phaser.GameObjects.Text;
  private sparkG!: Phaser.GameObjects.Graphics;

  constructor() {
    super('crowd');
  }

  create(): void {
    const q = new URLSearchParams(window.location.search);
    const a = q.get('approach') as ApproachId | null;
    if (a && APPROACHES.includes(a)) this.approach = a;
    if (q.has('avoid')) this.avoidance = q.get('avoid') !== '0' && q.get('avoid') !== 'off';
    if (q.has('seed')) this.seed = Number(q.get('seed')) || 1;
    if (q.has('field')) this.showField = q.get('field') !== '0';

    window.__game = { frame: 0, simFrame: 0, approach: this.approach, avoidance: this.avoidance, scene: this };
    this.gStatic = this.add.graphics();
    this.gDyn = this.add.graphics();
    this.sparkG = this.add.graphics();
    this.hud = this.add.text(MAP_W + 16, 14, '', { fontFamily: 'ui-monospace, Menlo, Consolas, monospace', fontSize: '12px', color: C.text, lineSpacing: 3 });
    this.restart();

    const kb = this.input.keyboard!;
    APPROACHES.forEach((id, i) => kb.on(`keydown-${['ONE', 'TWO', 'THREE', 'FOUR'][i]}`, () => this.setApproach(id)));
    kb.on('keydown-V', () => {
      this.avoidance = !this.avoidance;
      this.world.avoidance = this.avoidance;
      window.__game.avoidance = this.avoidance;
    });
    kb.on('keydown-F', () => (this.showField = !this.showField));
    kb.on('keydown-P', () => (this.showPaths = !this.showPaths));
    kb.on('keydown-R', () => this.restart());
    this.input.mouse?.disableContextMenu();
    this.input.on('pointerdown', (p: Phaser.Input.Pointer) => {
      if (p.x >= MAP_W) return;
      const tx = Math.floor(p.x / TILE), ty = Math.floor(p.y / TILE);
      this.world.dropBarricade(tx, ty, !(p.rightButtonDown() || p.event.shiftKey));
    });
  }

  private restart(): void {
    this.world = new World({ seed: this.seed, approach: this.approach, avoidance: this.avoidance });
    this.spark = [];
    this.lastChanges = 0;
    this.drawStatic();
  }

  private setApproach(id: ApproachId): void {
    this.approach = id;
    this.world.setApproach(id);
    window.__game.approach = id;
  }

  private drawStatic(): void {
    const g = this.gStatic;
    const grid = this.world.grid;
    g.clear();
    g.fillStyle(C.bg).fillRect(0, 0, MAP_W, MAP_H);
    g.fillStyle(C.arena, 0.12).fillRect(LEVEL.ARENA_X * TILE, 0, (LEVEL.W - LEVEL.ARENA_X) * TILE, MAP_H);
    const S = LEVEL.SPAWN;
    g.fillStyle(C.spawn, 0.1).fillRect(S.x0 * TILE, S.y0 * TILE, (S.x1 - S.x0 + 1) * TILE, (S.y1 - S.y0 + 1) * TILE);
    g.lineStyle(1, C.grid, 0.35);
    for (let x = 0; x <= LEVEL.W; x++) g.lineBetween(x * TILE, 0, x * TILE, MAP_H);
    for (let y = 0; y <= LEVEL.H; y++) g.lineBetween(0, y * TILE, MAP_W, y * TILE);
    g.fillStyle(C.wall);
    for (let i = 0; i < grid.n; i++) if (grid.wall[i]) g.fillRect((i % grid.w) * TILE, Math.floor(i / grid.w) * TILE, TILE, TILE);
    g.fillStyle(C.panel).fillRect(MAP_W, 0, PANEL_W, MAP_H);
    g.lineStyle(1, C.grid).lineBetween(MAP_W, 0, MAP_W, MAP_H);
  }

  update(_time: number, delta: number): void {
    this.renderFrame++;
    window.__game.frame = this.renderFrame;
    this.acc += Math.min(delta, 100) / 1000;
    let steps = 0;
    while (this.acc >= DT && steps < 4) {
      this.world.step();
      this.acc -= DT;
      steps++;
      this.spark.push(this.world.navMs[this.world.navMs.length - 1]);
      if (this.spark.length > SPARK_N) this.spark.shift();
      if (this.world.gridChanges !== this.lastChanges) {
        this.lastChanges = this.world.gridChanges;
        const d = this.world.nav.debugDirty();
        this.flash = { tiles: d.length ? [...d] : [...this.world.lastDirty], until: this.world.frame + FPS / 2 };
      }
    }
    if (steps === 4) this.acc = 0;
    window.__game.simFrame = this.world.frame;
    this.drawDynamic();
    this.drawHud();
  }

  private tileRect(g: Phaser.GameObjects.Graphics, i: number, inset = 0): void {
    const w = this.world.grid.w;
    g.fillRect((i % w) * TILE + inset, Math.floor(i / w) * TILE + inset, TILE - 2 * inset, TILE - 2 * inset);
  }

  private drawDynamic(): void {
    const g = this.gDyn;
    const { grid, nav, agents } = this.world;
    const w = grid.w;
    g.clear();

    // Dirty region: live for the hybrid, a short flash of the last repair otherwise.
    const live = this.approach === 'C' ? nav.debugDirty() : [];
    if (live.length) {
      g.fillStyle(C.dirty, 0.28);
      for (const i of live) this.tileRect(g, i);
    } else if (this.world.frame < this.flash.until) {
      g.fillStyle(C.dirty, 0.22 * ((this.flash.until - this.world.frame) / (FPS / 2)));
      for (const i of this.flash.tiles) this.tileRect(g, i);
    }

    // Flow-field arrows.
    const field = nav.debugField();
    if (this.showField && field) {
      g.lineStyle(1, C.arrow, 0.55);
      for (let i = 0; i < grid.n; i++) {
        if (grid.solid[i] || field[i] >= INF || grid.isGoal(i)) continue;
        const x = i % w, y = (i / w) | 0;
        let best = -1, bv = INF;
        for (let k = 0; k < 8; k++) {
          if (!grid.canMove(x, y, k)) continue;
          const n = (y + [0, 0, 1, -1, 1, -1, 1, -1][k]) * w + x + [1, -1, 0, 0, 1, 1, -1, -1][k];
          const v = field[n] + (k < 4 ? 10 : 14);
          if (v < bv) {
            bv = v;
            best = n;
          }
        }
        if (best < 0) continue;
        const cx = (x + 0.5) * TILE, cy = (y + 0.5) * TILE;
        const dx = (best % w) - x, dy = ((best / w) | 0) - y;
        const len = Math.hypot(dx, dy);
        const ex = cx + (dx / len) * TILE * 0.38, ey = cy + (dy / len) * TILE * 0.38;
        g.lineBetween(cx - (dx / len) * TILE * 0.2, cy - (dy / len) * TILE * 0.2, ex, ey);
        g.fillStyle(C.arrow, 0.8).fillCircle(ex, ey, 1.4);
      }
    }

    // Shutters and barricades.
    for (const d of grid.doors) {
      g.fillStyle(d.closed ? C.shutterClosed : C.shutterOpen, d.closed ? 0.9 : 0.18);
      for (const i of d.tiles) this.tileRect(g, i);
    }
    g.fillStyle(C.barricade, 0.95);
    for (const b of grid.barricades) for (const i of b.tiles) this.tileRect(g, i, 1);

    // Paths (A*: every agent; hybrid: local A* only).
    if (this.showPaths) {
      g.lineStyle(1, C.path, this.approach === 'A' ? 0.35 : 0.8);
      for (const a of agents) {
        const p = nav.debugPath(a);
        if (!p || !p.length) continue;
        g.beginPath();
        g.moveTo(a.x * TILE, a.y * TILE);
        for (const t of p) g.lineTo(((t % w) + 0.5) * TILE, (Math.floor(t / w) + 0.5) * TILE);
        g.strokePath();
      }
    }

    // Agents.
    for (const a of agents) {
      const col = a.pushF > 0 ? C.push : a.local ? C.local : C.agent;
      g.fillStyle(col, 0.95).fillCircle(a.x * TILE, a.y * TILE, AGENT_RADIUS * TILE);
      g.lineStyle(1, 0xffffff, 0.5).lineBetween(a.x * TILE, a.y * TILE, (a.x + a.dirX * 0.45) * TILE, (a.y + a.dirY * 0.45) * TILE);
    }
  }

  private drawHud(): void {
    const wd = this.world;
    const c = wd.nav.counters;
    const nav = wd.navMs;
    const last = nav[nav.length - 1] ?? 0;
    const recent = nav.slice(-FPS);
    const avg = recent.reduce((s, v) => s + v, 0) / Math.max(1, recent.length);
    const peak = Math.max(0, ...this.spark);
    let maxPush = 0;
    for (const a of wd.agents) maxPush = Math.max(maxPush, a.pushF);
    const doorLine = wd.grid.doors
      .map((d) => {
        const ph = (wd.frame + d.phaseF) % SHUTTER_PERIOD_F;
        const openF = SHUTTER_PERIOD_F - SHUTTER_CLOSED_F;
        const left = d.closed ? SHUTTER_PERIOD_F - ph : openF - ph;
        return `door ${d.id + 1} ${d.closed ? 'CLOSED' : 'open  '} ${(left / FPS).toFixed(1)}s`;
      })
      .join('\n');
    const lines = [
      'CROWD-NAV-DOORS',
      `seed ${wd.seed} · t ${(wd.frame / FPS).toFixed(1)} s`,
      '',
      `[1-4] approach ${this.approach}`,
      `      ${APPROACH_LABEL[this.approach].split(' · ')[1]}`,
      `[V] avoidance ${this.avoidance ? 'ON' : 'off'}`,
      `[F] field arrows ${this.showField ? 'ON' : 'off'}   [P] paths ${this.showPaths ? 'ON' : 'off'}`,
      '[R] restart · click: barricade',
      '    (right-click / shift: vertical)',
      '',
      `nav ms  now ${last.toFixed(3)}  avg ${avg.toFixed(3)}`,
      `        peak(3s) ${peak.toFixed(3)}  budget ${NAV_BUDGET_MS}`,
      '',
      '',
      '',
      '',
      '',
      `re-plans ${c.replans}   A* searches ${c.plans}`,
      `local A* ${c.localSearches}   nodes ${c.nodesExpanded}`,
      `field tiles relaxed ${c.tilesRelaxed}`,
      `pushing shutter now ${(maxPush / FPS).toFixed(2)} s`,
      `max push this run   ${(wd.maxPushF / FPS).toFixed(2)} s`,
      `reached arena ${wd.reachedCount}/${wd.agents.length}${wd.allReachedFrame >= 0 ? ` in ${(wd.allReachedFrame / FPS).toFixed(1)} s` : ''}`,
      `arrivals ${wd.arrivals}   overlaps ${wd.lastOverlaps}`,
      '',
      doorLine,
      '',
      'blue: field / A*   green: local A*',
      'red: pushing a shutter   pink: dirty',
    ];
    this.hud.setText(lines);

    // Sparkline of nav ms per sim frame with the 1 ms budget line.
    const g = this.sparkG;
    g.clear();
    const x0 = MAP_W + 16, y0 = 14 + 12 * 18 - 4, w = PANEL_W - 32, h = 64;
    g.fillStyle(0x0d1117).fillRect(x0, y0, w, h);
    g.lineStyle(1, C.grid).strokeRect(x0, y0, w, h);
    const top = Math.max(NAV_BUDGET_MS * 1.25, peak * 1.1);
    const by = y0 + h - (NAV_BUDGET_MS / top) * h;
    g.lineStyle(1, C.shutterClosed, 0.9).lineBetween(x0, by, x0 + w, by);
    g.lineStyle(1.5, C.agent, 1);
    g.beginPath();
    this.spark.forEach((v, i) => {
      const x = x0 + (i / (SPARK_N - 1)) * w, y = y0 + h - (Math.min(v, top) / top) * h;
      if (i === 0) g.moveTo(x, y);
      else g.lineTo(x, y);
    });
    g.strokePath();
  }
}
