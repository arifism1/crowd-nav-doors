import Phaser from 'phaser';
import { COST, DX, DY, INF, type Barricade } from '../sim/grid';
import { ENEMIES } from '../sim/game/defs';
import type { Enemy, GameEvent, GameSim } from '../sim/game/GameSim';
import { audio } from './audio';
import { MAP_X, MAP_Y, RES, TILE, sx, sy } from './config';
import { settings } from './settings';

const KIND_SCALE: Record<string, number> = { runner: 1.25, grunt: 1.45, brute: 2.1, swarmer: 1.0 };
const KIND_COLOR: Record<string, number> = { runner: 0xff3d5a, grunt: 0xffa040, brute: 0xb070ff, swarmer: 0x5dff9b };

interface Tracer {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  life: number;
}

/** Renders a GameSim (map, doors, barricades, turrets, enemies, core, effects). Read-only on the sim. */
export class SimView {
  readonly enemySprites = new Map<number, Phaser.GameObjects.Image>();
  readonly turretSprites = new Map<number, { base: Phaser.GameObjects.Image; gun: Phaser.GameObjects.Image }>();
  readonly blockSprites = new Map<Barricade, Phaser.GameObjects.Image[]>();
  readonly doorSprites: Phaser.GameObjects.Image[][] = [];
  private readonly hpG: Phaser.GameObjects.Graphics;
  private readonly fxG: Phaser.GameObjects.Graphics;
  readonly overlayG: Phaser.GameObjects.Graphics;
  private readonly sparks: Phaser.GameObjects.Particles.ParticleEmitter;
  private readonly smoke: Phaser.GameObjects.Particles.ParticleEmitter;
  private readonly shards: Phaser.GameObjects.Particles.ParticleEmitter;
  private readonly coreRing: Phaser.GameObjects.Image;
  private readonly coreHeart: Phaser.GameObjects.Image;
  private readonly coreBase: Phaser.GameObjects.Image;
  private tracers: Tracer[] = [];
  private flash = new Map<number, number>();
  private dirtyFlash: { tiles: readonly number[]; until: number } = { tiles: [], until: 0 };
  private time = 0;
  showOverlay = false;
  quiet = false; // title backdrop: no sounds
  onShake: (ms: number, intensity: number) => void = () => {};
  onPopup: (x: number, y: number, text: string, color: string) => void = () => {};

  constructor(
    readonly scene: Phaser.Scene,
    readonly sim: GameSim,
  ) {
    this.drawStaticMap();
    const c = sim.map.core;
    const ccx = sx(c.x + c.w / 2), ccy = sy(c.y + c.h / 2);
    this.coreBase = scene.add.image(ccx, ccy, 'coreBase').setScale(1 / RES).setDepth(4);
    this.coreRing = scene.add.image(ccx, ccy, 'coreRing').setScale(1 / RES).setDepth(4).setBlendMode(Phaser.BlendModes.ADD);
    this.coreHeart = scene.add.image(ccx, ccy, 'coreHeart').setScale(1 / RES).setDepth(4).setBlendMode(Phaser.BlendModes.ADD);
    scene.tweens.add({ targets: this.coreHeart, scale: { from: 0.9 / RES, to: 1.15 / RES }, yoyo: true, repeat: -1, duration: 900, ease: 'Sine.easeInOut' });

    sim.grid.doors.forEach((d, i) => {
      this.doorSprites[i] = d.tiles.map((t) =>
        scene.add
          .image(sx(t % sim.grid.w) + TILE / 2, sy(Math.floor(t / sim.grid.w)) + TILE / 2, 'shutterOpen')
          .setScale(1 / RES)
          .setDepth(3),
      );
    });
    this.overlayG = scene.add.graphics().setDepth(2.5);
    this.hpG = scene.add.graphics().setDepth(7);
    this.fxG = scene.add.graphics().setDepth(8).setBlendMode(Phaser.BlendModes.ADD);
    this.sparks = scene.add
      .particles(0, 0, 'spark', {
        speed: { min: 40, max: 220 },
        lifespan: { min: 180, max: 480 },
        scale: { start: 0.9, end: 0 },
        blendMode: 'ADD',
        emitting: false,
      })
      .setDepth(9);
    this.smoke = scene.add
      .particles(0, 0, 'smoke', {
        speed: { min: 10, max: 50 },
        lifespan: { min: 400, max: 900 },
        scale: { start: 0.6, end: 1.6 },
        alpha: { start: 0.5, end: 0 },
        emitting: false,
      })
      .setDepth(6.5);
    this.shards = scene.add
      .particles(0, 0, 'shard', {
        speed: { min: 60, max: 260 },
        lifespan: { min: 300, max: 700 },
        rotate: { min: 0, max: 360 },
        scale: { start: 1, end: 0.2 },
        gravityY: 0,
        emitting: false,
      })
      .setDepth(9);
  }

  /** Bake floor, walls, zones and shadows into one 2x canvas texture. */
  private drawStaticMap(): void {
    const { scene, sim } = this;
    const g = sim.grid;
    const key = `map_${sim.map.id}`;
    const T = TILE * RES;
    if (!scene.textures.exists(key)) {
      const tex = scene.textures.createCanvas(key, g.w * T, g.h * T)!;
      const c = tex.getContext();
      const img = (k: string) => scene.textures.get(k).getSourceImage() as CanvasImageSource;
      for (let i = 0; i < g.n; i++) {
        const x = i % g.w, y = (i / g.w) | 0;
        const h = (x * 73856093) ^ (y * 19349663);
        c.drawImage(img(`floor${Math.abs(h) % 4}`), x * T, y * T);
      }
      // Zones.
      const s = sim.map.spawn;
      const grad = c.createLinearGradient(0, 0, (s.x1 + 3) * T, 0);
      grad.addColorStop(0, 'rgba(255,61,90,0.22)');
      grad.addColorStop(1, 'rgba(255,61,90,0)');
      c.fillStyle = grad;
      c.fillRect(0, 0, (s.x1 + 3) * T, g.h * T);
      const core = sim.map.core;
      const rg = c.createRadialGradient((core.x + core.w / 2) * T, (core.y + core.h / 2) * T, 0, (core.x + core.w / 2) * T, (core.y + core.h / 2) * T, 14 * T);
      rg.addColorStop(0, 'rgba(56,214,255,0.16)');
      rg.addColorStop(1, 'rgba(56,214,255,0)');
      c.fillStyle = rg;
      c.fillRect(0, 0, g.w * T, g.h * T);
      // Chevrons in the spawn lane.
      c.fillStyle = 'rgba(255,61,90,0.18)';
      for (let y = 4; y < g.h - 2; y += 6) {
        c.beginPath();
        c.moveTo(1.4 * T, y * T);
        c.lineTo(2.4 * T, (y + 1) * T);
        c.lineTo(1.4 * T, (y + 2) * T);
        c.lineTo(1.9 * T, (y + 1) * T);
        c.fill();
      }
      // Wall shadows, then walls.
      c.fillStyle = 'rgba(0,0,0,0.45)';
      for (let i = 0; i < g.n; i++) if (g.wall[i]) c.fillRect((i % g.w) * T + 6, ((i / g.w) | 0) * T + 8, T, T);
      for (let i = 0; i < g.n; i++) if (g.wall[i]) c.drawImage(img('wall'), (i % g.w) * T, ((i / g.w) | 0) * T);
      // Hazard trims beside each doorway.
      for (const d of g.doors) {
        const ys = d.tiles.map((t) => (t / g.w) | 0), xs = d.tiles.map((t) => t % g.w);
        const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
        for (const yy of [y0 - 1, y1 + 1]) {
          c.save();
          c.beginPath();
          c.rect(x0 * T, yy * T + T * 0.3, (x1 - x0 + 1) * T, T * 0.4);
          c.clip();
          c.fillStyle = '#f2b705';
          c.fillRect(x0 * T, yy * T, (x1 - x0 + 1) * T, T);
          c.fillStyle = '#16181d';
          for (let k = x0 * T - T; k < (x1 + 2) * T; k += 12) {
            c.beginPath();
            c.moveTo(k, yy * T + T);
            c.lineTo(k + 6, yy * T + T);
            c.lineTo(k + 6 + T, yy * T);
            c.lineTo(k + T, yy * T);
            c.fill();
          }
          c.restore();
        }
      }
      tex.refresh();
    }
    scene.add.image(MAP_X, MAP_Y, key).setOrigin(0).setScale(1 / RES).setDepth(0);
  }

  private enemyScale(e: Enemy): number {
    return KIND_SCALE[e.kind] / RES;
  }

  handleEvents(events: GameEvent[]): void {
    const sc = this.scene;
    for (const ev of events) {
      switch (ev.t) {
        case 'spawn': {
          const sp = sc.add.image(sx(ev.x), sy(ev.y), `enemy_${ev.kind}`).setDepth(6).setScale(0);
          this.enemySprites.set(ev.id, sp);
          const e = this.sim.enemies.find((q) => q.id === ev.id);
          sc.tweens.add({ targets: sp, scale: e ? this.enemyScale(e) : 0.5, duration: 260, ease: 'Back.easeOut' });
          break;
        }
        case 'shot': {
          const ang = Math.atan2(ev.y1 - ev.y0, ev.x1 - ev.x0);
          const mx = sx(ev.x0) + Math.cos(ang) * 11, my = sy(ev.y0) + Math.sin(ang) * 11;
          this.tracers.push({ x0: mx, y0: my, x1: sx(ev.x1), y1: sy(ev.y1), life: 1 });
          this.sparks.explode(2, mx, my);
          this.sparks.explode(1, sx(ev.x1), sy(ev.y1));
          this.flash.set(ev.target, 3);
          const t = this.turretSprites.get(ev.turret);
          if (t) {
            t.gun.setX(sx(ev.x0) - Math.cos(ang) * 2.5).setY(sy(ev.y0) - Math.sin(ang) * 2.5);
          }
          if (!this.quiet) audio.play('shoot');
          break;
        }
        case 'death': {
          const sp = this.enemySprites.get(ev.id);
          const big = ev.kind === 'brute';
          const x = sx(ev.x), y = sy(ev.y);
          this.sparks.explode(big ? 30 : 12, x, y);
          this.shards.setParticleTint(KIND_COLOR[ev.kind]);
          this.shards.explode(big ? 18 : 7, x, y);
          this.smoke.explode(big ? 8 : 3, x, y);
          if (sp) {
            this.enemySprites.delete(ev.id);
            sc.tweens.add({ targets: sp, scale: sp.scale * 1.6, alpha: 0, duration: 140, onComplete: () => sp.destroy() });
          }
          if (!this.quiet) {
            audio.play(big ? 'bigDeath' : 'death');
            this.onPopup(x, y - 6, `+${ev.scrap}`, '#ffd166');
            if (big) this.onShake(180, 0.006);
          }
          break;
        }
        case 'coreHit': {
          const sp = this.enemySprites.get(ev.id);
          if (sp) {
            this.enemySprites.delete(ev.id);
            sp.destroy();
          }
          this.sparks.explode(20, sx(ev.x), sy(ev.y));
          this.coreBase.setTint(0xff4d5e);
          sc.time.delayedCall(120, () => this.coreBase.clearTint());
          if (!this.quiet) {
            audio.play('coreHit');
            this.onShake(220, 0.01);
            this.onPopup(sx(ev.x), sy(ev.y) - 8, `-${ev.damage}`, '#ff4d5e');
          }
          break;
        }
        case 'door': {
          const tiles = this.doorSprites[ev.door];
          for (const s of tiles) s.setTexture(ev.closed ? 'shutterClosed' : 'shutterOpen');
          if (ev.closed) {
            for (const s of tiles) {
              s.setScale(1.35 / RES);
              sc.tweens.add({ targets: s, scale: 1 / RES, duration: 160, ease: 'Bounce.easeOut' });
            }
            const mid = tiles[Math.floor(tiles.length / 2)];
            this.smoke.explode(10, mid.x, mid.y);
            this.sparks.explode(8, mid.x, mid.y);
            if (!this.quiet) {
              audio.play('slam');
              this.onShake(140, 0.008);
            }
          } else if (!this.quiet) {
            audio.play(ev.forced ? 'overheat' : 'open');
            if (ev.forced) this.onPopup(tiles[0].x, tiles[0].y - 20, 'OVERHEAT', '#ff4d5e');
          }
          break;
        }
        case 'build': {
          for (const t of ev.tiles) {
            const x = sx(t % this.sim.grid.w) + TILE / 2, y = sy(Math.floor(t / this.sim.grid.w)) + TILE / 2;
            this.smoke.explode(3, x, y);
            this.sparks.explode(4, x, y);
          }
          if (!this.quiet) audio.play('build');
          break;
        }
        case 'denied':
          if (!this.quiet) audio.play('denied');
          break;
        default:
          break;
      }
    }
  }

  /** Mark tiles to flash (dirty region after a repair). */
  flashDirty(tiles: readonly number[]): void {
    this.dirtyFlash = { tiles, until: this.time + 600 };
  }

  update(dtMs: number): void {
    const { sim, scene } = this;
    this.time += dtMs;
    const g = sim.grid;
    // Blocks (barricades + turret pads).
    const live = new Set(g.barricades);
    for (const [b, imgs] of this.blockSprites) {
      if (!live.has(b)) {
        for (const im of imgs) im.destroy();
        this.blockSprites.delete(b);
      }
    }
    for (const b of g.barricades) {
      if (this.blockSprites.has(b) || b.kind !== 'barricade') continue;
      const imgs = b.tiles.map((t) => {
        const im = scene.add.image(sx(t % g.w) + TILE / 2, sy(Math.floor(t / g.w)) + TILE / 2, 'barricade').setDepth(2).setScale(0);
        scene.tweens.add({ targets: im, scale: 1 / RES, duration: 220, ease: 'Back.easeOut' });
        return im;
      });
      this.blockSprites.set(b, imgs);
    }
    // Turrets.
    for (const t of sim.turrets) {
      let s = this.turretSprites.get(t.id);
      if (!s) {
        const base = scene.add.image(sx(t.x), sy(t.y), 'turretBase').setDepth(5).setScale(0);
        const gun = scene.add.image(sx(t.x), sy(t.y), 'turretGun').setDepth(5.5).setOrigin(0.32, 0.5).setScale(0);
        scene.tweens.add({ targets: [base, gun], scale: 1 / RES, duration: 260, ease: 'Back.easeOut' });
        s = { base, gun };
        this.turretSprites.set(t.id, s);
      }
      const cur = s.gun.rotation;
      let d = t.angle - cur;
      while (d > Math.PI) d -= Math.PI * 2;
      while (d < -Math.PI) d += Math.PI * 2;
      s.gun.rotation = cur + d * 0.35;
      s.gun.x += (sx(t.x) - s.gun.x) * 0.25;
      s.gun.y += (sy(t.y) - s.gun.y) * 0.25;
    }
    // Enemies.
    this.hpG.clear();
    for (const e of sim.enemies) {
      let sp = this.enemySprites.get(e.id);
      if (!sp) {
        sp = scene.add.image(sx(e.x), sy(e.y), `enemy_${e.kind}`).setDepth(6).setScale(this.enemyScale(e));
        this.enemySprites.set(e.id, sp);
      }
      sp.setPosition(sx(e.x), sy(e.y));
      const sp2 = e.vx * e.vx + e.vy * e.vy;
      if (sp2 > 0.05) {
        const target = Math.atan2(e.vy, e.vx);
        let d = target - sp.rotation;
        while (d > Math.PI) d -= Math.PI * 2;
        while (d < -Math.PI) d += Math.PI * 2;
        sp.rotation += d * 0.25;
      }
      const f = this.flash.get(e.id) ?? 0;
      if (f > 0) {
        sp.setTintFill(0xffffff);
        this.flash.set(e.id, f - 1);
      } else sp.clearTint();
      if (e.hp < e.maxHp) {
        const w = 12 * KIND_SCALE[e.kind], x = sx(e.x) - w / 2, y = sy(e.y) - 10 * KIND_SCALE[e.kind] - 3;
        this.hpG.fillStyle(0x000000, 0.6).fillRect(x - 1, y - 1, w + 2, 4);
        this.hpG.fillStyle(e.hp / e.maxHp > 0.4 ? 0x4dff9a : 0xff4d5e).fillRect(x, y, (w * Math.max(0, e.hp)) / e.maxHp, 2);
      }
    }
    // Doors (state sync; slam effects come from events).
    sim.grid.doors.forEach((d, i) => {
      const key = d.closed ? 'shutterClosed' : 'shutterOpen';
      for (const im of this.doorSprites[i]) if (im.texture.key !== key) im.setTexture(key);
    });
    // Core.
    this.coreRing.rotation += dtMs * 0.0012 * (1 + (1 - sim.coreHp / 100) * 2);
    // Door heat glow.
    this.fxG.clear();
    sim.grid.doors.forEach((d, i) => {
      const heat = sim.doors[i].heat / 100;
      if (heat <= 0.02) return;
      const tiles = this.doorSprites[i];
      for (const s of tiles) {
        this.fxG.fillStyle(0xff3020, heat * (d.closed ? 0.55 : 0.25) * (0.8 + 0.2 * Math.sin(this.time * 0.02)));
        this.fxG.fillRect(s.x - TILE / 2, s.y - TILE / 2, TILE, TILE);
      }
    });
    // Tracers.
    for (const tr of this.tracers) {
      this.fxG.lineStyle(2.2 * tr.life, 0xfff0a0, tr.life);
      this.fxG.lineBetween(tr.x0, tr.y0, tr.x1, tr.y1);
      tr.life -= dtMs / 70;
    }
    this.tracers = this.tracers.filter((t) => t.life > 0);
    this.drawOverlay();
  }

  /** F1 engineering overlay: flow-field arrows and the last repair's dirty region. */
  private drawOverlay(): void {
    const o = this.overlayG;
    o.clear();
    const g = this.sim.grid;
    const field = this.sim.nav.field.dist;
    if (this.time < this.dirtyFlash.until) {
      o.fillStyle(0xf778ba, 0.3 * ((this.dirtyFlash.until - this.time) / 600));
      for (const t of this.dirtyFlash.tiles) o.fillRect(sx(t % g.w), sy(Math.floor(t / g.w)), TILE, TILE);
    }
    if (!this.showOverlay) return;
    o.lineStyle(1, 0x9fb3d1, 0.5);
    for (let i = 0; i < g.n; i++) {
      if (g.solid[i] || field[i] >= INF || g.isGoal(i)) continue;
      const x = i % g.w, y = (i / g.w) | 0;
      let best = -1, bv = INF;
      for (let k = 0; k < 8; k++) {
        if (!g.canMove(x, y, k)) continue;
        const n = (y + DY[k]) * g.w + x + DX[k];
        const v = field[n] + COST[k];
        if (v < bv) {
          bv = v;
          best = k;
        }
      }
      if (best < 0) continue;
      const len = Math.hypot(DX[best], DY[best]);
      const cx = sx(x) + TILE / 2, cy = sy(y) + TILE / 2;
      const ex = cx + (DX[best] / len) * TILE * 0.38, ey = cy + (DY[best] / len) * TILE * 0.38;
      o.lineBetween(cx - (DX[best] / len) * TILE * 0.22, cy - (DY[best] / len) * TILE * 0.22, ex, ey);
      o.fillStyle(0x9fb3d1, 0.75).fillCircle(ex, ey, 1.3);
    }
  }

  /** Sound + shake respect settings; screen shake helper for scenes. */
  static shake(scene: Phaser.Scene, ms: number, intensity: number): void {
    if (settings.shake) scene.cameras.main.shake(ms, intensity);
  }

  static enemyName(kind: Enemy['kind']): string {
    return ENEMIES[kind].name;
  }
}
