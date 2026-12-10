import Phaser from 'phaser';
import { COST, DX, DY, INF, type Barricade } from '../sim/grid';
import { ENEMIES, type TurretKind } from '../sim/game/defs';
import type { Enemy, GameEvent, GameSim } from '../sim/game/GameSim';
import { audio } from './audio';
import { MAP_X, MAP_Y, RES, TILE, sx, sy } from './config';
import { settings } from './settings';

const KIND_SCALE: Record<string, number> = { runner: 1.3, grunt: 1.55, brute: 2.3, swarmer: 0.95 };
const KIND_COLOR: Record<string, number> = { runner: 0xff3d5a, grunt: 0xffa040, brute: 0xb070ff, swarmer: 0x5dff9b };
const HEAD: Record<TurretKind, string> = { gatling: 'turretGun', mortar: 'turretMortar', tesla: 'turretTesla' };
const PLATE: Record<TurretKind, number> = { gatling: 0x38d6ff, mortar: 0xff9a3c, tesla: 0xa98bff };
const TURRET_SCALE = 1.18;

interface Tracer {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  life: number;
}

interface Zap {
  pts: Array<[number, number]>;
  life: number;
  seed: number;
}

/** Renders a GameSim (map, doors, barricades, turrets, enemies, core, effects). Read-only on the sim. */
export class SimView {
  readonly enemySprites = new Map<number, Phaser.GameObjects.Image>();
  readonly turretSprites = new Map<number, { base: Phaser.GameObjects.Image; gun: Phaser.GameObjects.Image; level: number }>();
  readonly blockSprites = new Map<Barricade, Phaser.GameObjects.Image[]>();
  readonly doorSprites: Phaser.GameObjects.Image[][] = [];
  private readonly hpG: Phaser.GameObjects.Graphics;
  private readonly fxG: Phaser.GameObjects.Graphics;
  readonly overlayG: Phaser.GameObjects.Graphics;
  private readonly sparks: Phaser.GameObjects.Particles.ParticleEmitter;
  private readonly smoke: Phaser.GameObjects.Particles.ParticleEmitter;
  private readonly shards: Phaser.GameObjects.Particles.ParticleEmitter;
  private readonly blue: Phaser.GameObjects.Particles.ParticleEmitter;
  private readonly coreRing: Phaser.GameObjects.Image;
  private readonly coreHeart: Phaser.GameObjects.Image;
  private readonly coreBase: Phaser.GameObjects.Image;
  private tracers: Tracer[] = [];
  private readonly decals: Phaser.GameObjects.RenderTexture;
  private decalCount = 0;
  private readonly trailG: Phaser.GameObjects.Graphics;
  private trails: Array<{ x: number; y: number; life: number }> = [];
  private frameNo = 0;
  private zaps: Zap[] = [];
  private flash = new Map<number, number>();
  private dirtyFlash: { tiles: readonly number[]; until: number } = { tiles: [], until: 0 };
  private time = 0;
  private shotCount = 0;
  showOverlay = false;
  /** Tactical scan requested by the scene (drawn in the same cached field layer). */
  scanField = false;
  private fieldRT!: Phaser.GameObjects.RenderTexture;
  private fieldScratch!: Phaser.GameObjects.Graphics;
  private fieldKey = '';
  private readonly shadows = new Map<number, Phaser.GameObjects.Image>();
  private readonly plates = new Map<number, Phaser.GameObjects.Image>();
  private readonly lamps: Phaser.GameObjects.Image[][] = [];
  quiet = false; // title backdrop: no sounds
  onShake: (ms: number, intensity: number) => void = () => {};
  onPopup: (x: number, y: number, text: string, color: string) => void = () => {};
  onScrap: (x: number, y: number, amount: number) => void = () => {};
  onHitStop: (ms: number) => void = () => {};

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
    this.decals = scene.add.renderTexture(MAP_X, MAP_Y, sim.grid.w * TILE, sim.grid.h * TILE).setOrigin(0).setDepth(0.6);
    this.trailG = scene.add.graphics().setDepth(5.6).setBlendMode(Phaser.BlendModes.ADD);
    // Emissive glow (WebGL only; canvas renderer simply skips it).
    this.coreHeart.preFX?.addGlow(0x9cf0ff, 6, 0, false, 0.1, 14);
    this.coreRing.preFX?.addGlow(0x38d6ff, 3, 0, false, 0.1, 10);
    // Door lamps: additive glows above and below each doorway (green open, red sealed, amber overheated).
    sim.grid.doors.forEach((d, i) => {
      const xs = d.tiles.map((t) => t % sim.grid.w), ys = d.tiles.map((t) => Math.floor(t / sim.grid.w));
      const cx = sx((Math.min(...xs) + Math.max(...xs) + 1) / 2);
      this.lamps[i] = [sy(Math.min(...ys)) - TILE * 0.5, sy(Math.max(...ys) + 1) + TILE * 0.5].map((y) =>
        scene.add.image(cx, y, 'glow').setDepth(3.5).setScale(0.32).setBlendMode(Phaser.BlendModes.ADD).setTint(0x4dff9a),
      );
    });
    this.overlayG = scene.add.graphics().setDepth(2.5);
    // Graphics are re-tessellated every frame in WebGL, so big static layers are baked into textures.
    this.fieldRT = scene.add.renderTexture(MAP_X, MAP_Y, sim.grid.w * TILE, sim.grid.h * TILE).setOrigin(0).setDepth(2.55);
    this.fieldScratch = scene.make.graphics({}, false);
    this.hpG = scene.add.graphics().setDepth(7);
    this.fxG = scene.add.graphics().setDepth(8).setBlendMode(Phaser.BlendModes.ADD);
    scene.add.image(MAP_X, MAP_Y, 'vignette').setOrigin(0).setDisplaySize(sim.grid.w * TILE, sim.grid.h * TILE).setDepth(7.9);
    const emitter = (key: string, cfg: Phaser.Types.GameObjects.Particles.ParticleEmitterConfig, depth: number) => scene.add.particles(0, 0, key, { emitting: false, ...cfg }).setDepth(depth);
    this.sparks = emitter('spark', { speed: { min: 40, max: 220 }, lifespan: { min: 180, max: 480 }, scale: { start: 0.9, end: 0 }, blendMode: 'ADD' }, 9);
    this.smoke = emitter('smoke', { speed: { min: 10, max: 50 }, lifespan: { min: 400, max: 900 }, scale: { start: 0.6, end: 1.6 }, alpha: { start: 0.5, end: 0 } }, 6.5);
    this.shards = emitter('shard', { speed: { min: 60, max: 260 }, lifespan: { min: 300, max: 700 }, rotate: { min: 0, max: 360 }, scale: { start: 1, end: 0.2 } }, 9);
    this.blue = emitter('spark', { speed: { min: 20, max: 120 }, lifespan: { min: 150, max: 350 }, scale: { start: 0.7, end: 0 }, tint: 0x8fb6ff, blendMode: 'ADD' }, 9);
  }

  private drawStaticMap(): void {
    bakeMapTexture(this.scene, this.sim);
    this.scene.add.image(MAP_X, MAP_Y, `map_${this.sim.map.id}`).setOrigin(0).setScale(1 / RES).setDepth(0);
  }


  private enemyScale(e: { kind: Enemy['kind'] }): number {
    return KIND_SCALE[e.kind] / RES;
  }

  private tileXY(t: number): { x: number; y: number } {
    const w = this.sim.grid.w;
    return { x: sx(t % w) + TILE / 2, y: sy(Math.floor(t / w)) + TILE / 2 };
  }

  handleEvents(events: GameEvent[]): void {
    const sc = this.scene;
    const q = this.quiet;
    for (const ev of events) {
      switch (ev.t) {
        case 'spawn': {
          const sp = sc.add.image(sx(ev.x), sy(ev.y), `enemy_${ev.kind}`).setDepth(6).setScale(0);
          this.enemySprites.set(ev.id, sp);
          sc.tweens.add({ targets: sp, scale: this.enemyScale(ev), duration: 260, ease: 'Back.easeOut' });
          break;
        }
        case 'shot': {
          const ang = Math.atan2(ev.y1 - ev.y0, ev.x1 - ev.x0);
          const mx = sx(ev.x0) + Math.cos(ang) * 12, my = sy(ev.y0) + Math.sin(ang) * 12;
          this.tracers.push({ x0: mx, y0: my, x1: sx(ev.x1), y1: sy(ev.y1), life: 1 });
          const fl = sc.add.image(mx, my, 'muzzle').setDepth(8.5).setScale(0.45).setRotation(ang).setBlendMode(Phaser.BlendModes.ADD);
          sc.tweens.add({ targets: fl, alpha: 0, scale: 0.2, duration: 60, onComplete: () => fl.destroy() });
          this.sparks.explode(1, sx(ev.x1), sy(ev.y1));
          this.flash.set(ev.target, 3);
          const t = this.turretSprites.get(ev.turret);
          if (t) t.gun.setX(sx(ev.x0) - Math.cos(ang) * 3).setY(sy(ev.y0) - Math.sin(ang) * 3);
          if (++this.shotCount % 3 === 0) {
            const cs = sc.add.image(sx(ev.x0), sy(ev.y0), 'casing').setDepth(5.7).setRotation(ang);
            const side = ang + Math.PI / 2;
            sc.tweens.add({ targets: cs, x: cs.x + Math.cos(side) * 9 - Math.cos(ang) * 3, y: cs.y + Math.sin(side) * 9 - Math.sin(ang) * 3, angle: 540, alpha: 0, duration: 380, ease: 'Quad.easeOut', onComplete: () => cs.destroy() });
          }
          if (!q) audio.play('shoot');
          break;
        }
        case 'mortar': {
          const x0 = sx(ev.x0), y0 = sy(ev.y0), x1 = sx(ev.x1), y1 = sy(ev.y1);
          const shell = sc.add.image(x0, y0, 'shell').setDepth(8.6);
          const shadow = sc.add.image(x0, y0, 'shadow').setDepth(5.8).setScale(0.4);
          const prog = { p: 0 };
          sc.tweens.add({
            targets: prog,
            p: 1,
            duration: ev.dur * 1000,
            onUpdate: () => {
              const p = prog.p, h = Math.sin(p * Math.PI) * 38;
              shell.setPosition(x0 + (x1 - x0) * p, y0 + (y1 - y0) * p - h).setScale(1 + Math.sin(p * Math.PI) * 0.8);
              shadow.setPosition(x0 + (x1 - x0) * p, y0 + (y1 - y0) * p).setScale(0.4 + p * 0.4);
            },
            onComplete: () => {
              shell.destroy();
              shadow.destroy();
            },
          });
          this.smoke.explode(3, x0, y0);
          this.sparks.explode(4, x0, y0);
          const t = this.turretSprites.get(ev.turret);
          if (t) sc.tweens.add({ targets: t.gun, scaleX: 0.7 / RES, duration: 70, yoyo: true });
          if (!q) audio.play('slam');
          break;
        }
        case 'boom': {
          const x = sx(ev.x), y = sy(ev.y);
          const ring = sc.add.image(x, y, 'ring').setDepth(8.7).setScale(0.1).setTint(0xffa040).setBlendMode(Phaser.BlendModes.ADD);
          sc.tweens.add({ targets: ring, scale: (ev.r * TILE * 2) / 64, alpha: 0, duration: 320, ease: 'Cubic.easeOut', onComplete: () => ring.destroy() });
          this.sparks.explode(16, x, y);
          this.smoke.explode(6, x, y);
          this.stampDecal(x, y, ev.r * 0.9, 0x000000);
          if (!q) {
            audio.play('death');
            this.onShake(90, 0.003);
          }
          break;
        }
        case 'zap': {
          this.zaps.push({ pts: ev.pts.map(([x, y]) => [sx(x), sy(y)]), life: 1, seed: Math.random() * 1000 });
          for (const [x, y] of ev.pts.slice(1)) this.blue.explode(4, sx(x), sy(y));
          for (const id of ev.targets) this.flash.set(id, 3);
          if (!q) audio.play('hit');
          break;
        }
        case 'death': {
          const sp = this.enemySprites.get(ev.id);
          const big = ev.kind === 'brute';
          const x = sx(ev.x), y = sy(ev.y);
          this.sparks.explode(big ? 34 : 12, x, y);
          this.shards.setParticleTint(KIND_COLOR[ev.kind]);
          this.shards.explode(big ? 22 : 7, x, y);
          this.smoke.explode(big ? 10 : 3, x, y);
          this.stampDecal(x, y, big ? 1.4 : ev.kind === 'swarmer' ? 0.45 : 0.75, KIND_COLOR[ev.kind]);
          if (sp) {
            this.enemySprites.delete(ev.id);
            sc.tweens.add({ targets: sp, scale: sp.scale * 1.7, alpha: 0, duration: 150, onComplete: () => sp.destroy() });
          }
          if (!q) {
            audio.play(big ? 'bigDeath' : 'death');
            this.onScrap(x, y, ev.scrap);
            if (big) {
              this.onShake(220, 0.008);
              this.onHitStop(90);
            }
          }
          break;
        }
        case 'coreHit': {
          const sp = this.enemySprites.get(ev.id);
          if (sp) {
            this.enemySprites.delete(ev.id);
            sp.destroy();
          }
          this.sparks.explode(22, sx(ev.x), sy(ev.y));
          this.coreBase.setTint(0xff4d5e);
          sc.time.delayedCall(140, () => this.coreBase.clearTint());
          if (!q) {
            audio.play('coreHit');
            this.onShake(240, 0.012);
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
            for (const t of tiles) this.sparks.explode(3, t.x, t.y);
            if (!q) {
              audio.play('slam');
              this.onShake(140, 0.008);
            }
          } else if (!q) {
            audio.play(ev.forced ? 'overheat' : 'open');
            if (ev.forced) this.onPopup(tiles[0].x, tiles[0].y - 20, 'OVERHEAT', '#ff4d5e');
          }
          break;
        }
        case 'build': {
          for (const t of ev.tiles) {
            const p = this.tileXY(t);
            this.smoke.explode(3, p.x, p.y);
            this.sparks.explode(4, p.x, p.y);
            const ring = sc.add.image(p.x, p.y, 'ring').setDepth(8.7).setScale(0.1).setTint(0x38d6ff).setBlendMode(Phaser.BlendModes.ADD);
            sc.tweens.add({ targets: ring, scale: 0.6, alpha: 0, duration: 350, onComplete: () => ring.destroy() });
          }
          if (!q) audio.play(ev.what === 'barricade' ? 'thunk' : 'build');
          if (!q && ev.what === 'barricade') this.onShake(70, 0.003);
          break;
        }
        case 'upgrade': {
          const t = this.sim.turrets.find((x) => x.id === ev.turret);
          if (t) {
            const ring = sc.add.image(sx(t.x), sy(t.y), 'ring').setDepth(8.7).setScale(0.2).setTint(0xffd166).setBlendMode(Phaser.BlendModes.ADD);
            sc.tweens.add({ targets: ring, scale: 0.9, alpha: 0, duration: 420, onComplete: () => ring.destroy() });
            this.sparks.explode(14, sx(t.x), sy(t.y));
            this.onPopup(sx(t.x), sy(t.y) - 14, `LV ${ev.level}`, '#ffd166');
          }
          if (!q) audio.play('waveClear');
          break;
        }
        case 'sell': {
          this.smoke.explode(6, sx(ev.x), sy(ev.y));
          this.onPopup(sx(ev.x), sy(ev.y) - 12, `+${ev.refund}`, '#ffd166');
          if (!q) audio.play('scrap');
          break;
        }
        case 'smash': {
          for (const t of ev.tiles) {
            const p = this.tileXY(t);
            this.sparks.explode(ev.destroyed ? 8 : 3, p.x, p.y);
            if (ev.destroyed) {
              this.shards.setParticleTint(0xf2b705);
              this.shards.explode(6, p.x, p.y);
              this.smoke.explode(4, p.x, p.y);
            }
          }
          const b = [...this.blockSprites.entries()].find(([bb]) => bb.tiles[0] === ev.tiles[0]);
          if (b && !ev.destroyed) for (const im of b[1]) sc.tweens.add({ targets: im, x: im.x + 1.5, duration: 40, yoyo: true, repeat: 1 });
          if (!q) {
            audio.play(ev.destroyed ? 'bigDeath' : 'hit');
            if (ev.destroyed) {
              const p = this.tileXY(ev.tiles[1] ?? ev.tiles[0]);
              this.onPopup(p.x, p.y - 12, 'SMASHED', '#b070ff');
              this.onShake(160, 0.006);
            }
          }
          break;
        }
        case 'denied':
          if (!q) audio.play('denied');
          break;
        default:
          break;
      }
    }
  }

  /** Persistent scorch/shard decal (capped so the board never turns to mud). */
  private stampDecal(x: number, y: number, scale: number, tint: number): void {
    if (this.decalCount > 450) return;
    this.decalCount++;
    const ang = Math.random() * 360;
    this.decals.stamp('scorch', undefined, x - MAP_X, y - MAP_Y, { angle: ang, scale, alpha: 0.55 });
    if (tint !== 0x000000) for (let k = 0; k < 3; k++) this.decals.stamp('shard', undefined, x - MAP_X + (Math.random() - 0.5) * 14, y - MAP_Y + (Math.random() - 0.5) * 14, { angle: Math.random() * 360, tint, alpha: 0.5, scale: 0.6 });
  }

  /** Mark tiles to flash (dirty region after a repair). */
  flashDirty(tiles: readonly number[]): void {
    this.dirtyFlash = { tiles, until: this.time + 600 };
  }

  update(dtMs: number): void {
    const { sim, scene } = this;
    this.time += dtMs;
    const g = sim.grid;
    // Blocks (barricades).
    const live = new Set(g.barricades);
    for (const [b, imgs] of this.blockSprites) {
      if (!live.has(b)) {
        for (const im of imgs) im.destroy();
        this.blockSprites.delete(b);
      }
    }
    for (const b of g.barricades) {
      if (b.kind !== 'barricade') continue;
      let imgs = this.blockSprites.get(b);
      if (!imgs) {
        imgs = b.tiles.map((t) => {
          const p = this.tileXY(t);
          const im = scene.add.image(p.x, p.y - 14, 'barricade').setDepth(2).setScale(1.5 / RES).setAlpha(0);
          scene.tweens.add({ targets: im, y: p.y, scale: 1 / RES, alpha: 1, duration: 200, ease: 'Quad.easeIn', onComplete: () => this.smoke.explode(2, p.x, p.y + 4) });
          return im;
        });
        this.blockSprites.set(b, imgs);
      }
      const dmg = 1 - (b.hp ?? 1) / (b.maxHp ?? 1);
      if (dmg > 0.01) for (const im of imgs) im.setTint(Phaser.Display.Color.GetColor(255, Math.round(255 - dmg * 140), Math.round(255 - dmg * 160)));
    }
    // Turrets.
    const ids = new Set(sim.turrets.map((t) => t.id));
    for (const [id, s] of this.turretSprites) {
      if (!ids.has(id)) {
        s.base.destroy();
        s.gun.destroy();
        this.turretSprites.delete(id);
      }
    }
    for (const t of sim.turrets) {
      let s = this.turretSprites.get(t.id);
      if (!s) {
        const base = scene.add.image(sx(t.x), sy(t.y), 'turretBase').setDepth(5).setScale(0);
        const gun = scene.add.image(sx(t.x), sy(t.y), HEAD[t.kind]).setDepth(5.5).setOrigin(t.kind === 'gatling' ? 0.32 : 0.5, 0.5).setScale(0).setAngle(-180);
        scene.tweens.add({ targets: base, scale: TURRET_SCALE / RES, duration: 220, ease: 'Back.easeOut' });
        scene.tweens.add({ targets: gun, scale: TURRET_SCALE / RES, angle: 0, delay: 180, duration: 260, ease: 'Back.easeOut', onComplete: () => this.sparks.explode(5, gun.x, gun.y) });
        s = { base, gun, level: t.level };
        this.turretSprites.set(t.id, s);
      }
      if (t.kind !== 'tesla') {
        const cur = s.gun.rotation;
        let d = t.angle - cur;
        while (d > Math.PI) d -= Math.PI * 2;
        while (d < -Math.PI) d += Math.PI * 2;
        s.gun.rotation = cur + d * 0.35;
      } else s.gun.rotation += dtMs * 0.004;
      s.gun.x += (sx(t.x) - s.gun.x) * 0.25;
      s.gun.y += (sy(t.y) - s.gun.y) * 0.25;
      if (t.level > 1) s.base.setTint(t.level === 2 ? 0xffe9a8 : 0xffc04d);
    }
    // Coloured base plates make the build layout readable at a glance.
    for (const [id, im] of this.plates) if (!ids.has(id)) (im.destroy(), this.plates.delete(id));
    for (const t of sim.turrets) {
      if (this.plates.has(t.id)) continue;
      const im = scene.add.image(sx(t.x), sy(t.y), 'plate').setDepth(4.9).setTint(PLATE[t.kind]).setScale(0);
      scene.tweens.add({ targets: im, scale: 1 / RES, duration: 200 });
      this.plates.set(t.id, im);
    }
    // Fading trails behind runners.
    this.frameNo++;
    if (this.frameNo % 3 === 0) for (const e of sim.enemies) if (e.kind === 'runner' && this.trails.length < 500) this.trails.push({ x: sx(e.x), y: sy(e.y), life: 1 });
    this.trailG.clear();
    for (const tr of this.trails) {
      const r = 2 * tr.life + 0.6;
      this.trailG.fillStyle(0xff3d5a, 0.22 * tr.life).fillRect(tr.x - r, tr.y - r, 2 * r, 2 * r);
      tr.life -= dtMs / 450;
    }
    this.trails = this.trails.filter((t) => t.life > 0);
    // Enemies + shadows.
    this.hpG.clear();
    for (const e of sim.enemies) {
      let sp = this.enemySprites.get(e.id);
      if (!sp) {
        sp = scene.add.image(sx(e.x), sy(e.y), `enemy_${e.kind}`).setDepth(6).setScale(this.enemyScale(e));
        this.enemySprites.set(e.id, sp);
      }
      const k = KIND_SCALE[e.kind];
      sp.setPosition(sx(e.x), sy(e.y));
      let sh = this.shadows.get(e.id);
      if (!sh) {
        sh = scene.add.image(0, 0, 'shadow').setDepth(5.8).setAlpha(0.8).setScale(0.36 * k, 0.4 * k);
        this.shadows.set(e.id, sh);
      }
      sh.setPosition(sx(e.x) + 2, sy(e.y) + 3.5);
      if (e.vx * e.vx + e.vy * e.vy > 0.05) {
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
      } else if (e.slowT > 0) sp.setTint(0x9fc0ff);
      else sp.clearTint();
      if (e.hp < e.maxHp) {
        const w = 10 * k, x = sx(e.x) - w / 2, y = sy(e.y) - 7 * k - 4;
        this.hpG.fillStyle(0x000000, 0.65).fillRect(x - 1, y - 1, w + 2, 4);
        this.hpG.fillStyle(e.hp / e.maxHp > 0.4 ? 0x4dff9a : 0xff4d5e).fillRect(x, y, (w * Math.max(0, e.hp)) / e.maxHp, 2);
      }
    }
    // Drop shadows of enemies that are gone.
    if (this.shadows.size > sim.enemies.length) {
      const alive = new Set(sim.enemies.map((e) => e.id));
      for (const [id, sh] of this.shadows) if (!alive.has(id)) (sh.destroy(), this.shadows.delete(id));
    }
    // Turret level pips.
    for (const t of sim.turrets) for (let l = 1; l < t.level; l++) this.hpG.fillStyle(0xffd166).fillRect(sx(t.x) - 6 + (l - 1) * 8, sy(t.y) + 8, 4, 4);
    // Doors (state sync; slam effects come from events) and their lamps.
    sim.grid.doors.forEach((d, i) => {
      const key = d.closed ? 'shutterClosed' : 'shutterOpen';
      for (const im of this.doorSprites[i]) if (im.texture.key !== key) im.setTexture(key);
      const col = sim.doors[i].overheated ? 0xffb020 : d.closed ? 0xff4d5e : 0x4dff9a;
      const pulse = 0.75 + 0.25 * Math.sin(this.time * (d.closed ? 0.012 : 0.004) + i);
      for (const l of this.lamps[i]) l.setTint(col).setAlpha(pulse);
    });
    this.coreRing.rotation += dtMs * 0.0012 * (1 + (1 - sim.coreHp / 100) * 2);
    // Door heat glow, tracers, lightning.
    this.fxG.clear();
    sim.grid.doors.forEach((d, i) => {
      const heat = sim.doors[i].heat / 100;
      if (heat <= 0.02) return;
      for (const s of this.doorSprites[i]) {
        this.fxG.fillStyle(0xff3020, heat * (d.closed ? 0.55 : 0.25) * (0.8 + 0.2 * Math.sin(this.time * 0.02)));
        this.fxG.fillRect(s.x - TILE / 2, s.y - TILE / 2, TILE, TILE);
      }
    });
    for (const tr of this.tracers) {
      this.fxG.lineStyle(2.4 * tr.life, 0xfff0a0, tr.life);
      this.fxG.lineBetween(tr.x0, tr.y0, tr.x1, tr.y1);
      tr.life -= dtMs / 70;
    }
    this.tracers = this.tracers.filter((t) => t.life > 0);
    for (const z of this.zaps) {
      for (const [w, a] of [[5, 0.25], [2, 0.95]] as const) {
        this.fxG.lineStyle(w * z.life, 0x9fc0ff, a * z.life);
        this.fxG.beginPath();
        z.pts.forEach(([x, y], i) => {
          if (i === 0) {
            this.fxG.moveTo(x, y);
            return;
          }
          const [px, py] = z.pts[i - 1];
          for (let k = 1; k <= 4; k++) {
            const f = k / 4, j = k === 4 ? 0 : Math.sin(z.seed + i * 7 + k * 3 + this.time * 0.05) * 4;
            this.fxG.lineTo(px + (x - px) * f + j, py + (y - py) * f - j);
          }
        });
        this.fxG.strokePath();
      }
      z.life -= dtMs / 160;
    }
    this.zaps = this.zaps.filter((z) => z.life > 0);
    this.drawOverlay();
  }

  /** Flow-field arrows from a distance field (used by F1, the tactical scan and the build preview). */
  drawField(o: Phaser.GameObjects.Graphics, field: Int32Array, color: number, alpha: number): void {
    const g = this.sim.grid;
    o.lineStyle(1, color, alpha);
    for (let i = 0; i < g.n; i++) {
      if (g.solid[i] || field[i] >= INF || g.isGoal(i)) continue;
      const x = i % g.w, y = (i / g.w) | 0;
      let best = -1, bv = INF;
      for (let k = 0; k < 8; k++) {
        if (!g.canMove(x, y, k)) continue;
        const v = field[(y + DY[k]) * g.w + x + DX[k]] + COST[k];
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
      o.fillStyle(color, alpha * 1.4).fillRect(ex - 1.2, ey - 1.2, 2.4, 2.4);
    }
  }

  private drawOverlay(): void {
    const o = this.overlayG;
    o.clear();
    const g = this.sim.grid;
    if (this.time < this.dirtyFlash.until) {
      o.fillStyle(0xf778ba, 0.3 * ((this.dirtyFlash.until - this.time) / 600));
      for (const t of this.dirtyFlash.tiles) o.fillRect(sx(t % g.w), sy(Math.floor(t / g.w)), TILE, TILE);
    }
    // Field arrows are only redrawn when the field changes (thousands of lines per redraw).
    const mode = this.scanField ? 'scan' : this.showOverlay ? 'overlay' : 'none';
    const key = `${mode}:${this.sim.gridChanges}`;
    if (key !== this.fieldKey) {
      this.fieldKey = key;
      this.fieldRT.clear();
      if (mode !== 'none') {
        const fg = this.fieldScratch;
        fg.clear();
        this.drawField(fg, this.sim.nav.field.dist, mode === 'scan' ? 0x38d6ff : 0x9fb3d1, mode === 'scan' ? 0.35 : 0.5);
        this.fieldRT.draw(fg, -MAP_X, -MAP_Y);
      }
    }
  }

  static shake(scene: Phaser.Scene, ms: number, intensity: number): void {
    if (settings.shake) scene.cameras.main.shake(ms, intensity);
  }

  static enemyName(kind: Enemy['kind']): string {
    return ENEMIES[kind].name;
  }
}

/** Bake floor, lighting, walls, zones and shadows of a map into one 2x canvas texture `map_<id>`. */
export function bakeMapTexture(scene: Phaser.Scene, sim: GameSim): void {
  const g = sim.grid;
  const key = `map_${sim.map.id}`;
  const T = TILE * RES;
  if (scene.textures.exists(key)) return;
    const tex = scene.textures.createCanvas(key, g.w * T, g.h * T)!;
    const c = tex.getContext();
    const img = (k: string) => scene.textures.get(k).getSourceImage() as CanvasImageSource;
    for (let i = 0; i < g.n; i++) {
      const x = i % g.w, y = (i / g.w) | 0;
      const h = (x * 73856093) ^ (y * 19349663);
      c.drawImage(img(`floor${Math.abs(h) % 4}`), x * T, y * T);
    }
    // Panel seams every 4 tiles (subtle large-scale structure).
    c.strokeStyle = 'rgba(0,0,0,0.28)';
    c.lineWidth = 2;
    for (let x = 0; x <= g.w; x += 4) c.strokeRect(x * T, 0, 0.1, g.h * T);
    for (let y = 0; y <= g.h; y += 4) c.strokeRect(0, y * T, g.w * T, 0.1);
    const pool = (x: number, y: number, r: number, col: string) => {
      const rg = c.createRadialGradient(x * T, y * T, 0, x * T, y * T, r * T);
      rg.addColorStop(0, col);
      rg.addColorStop(1, 'rgba(0,0,0,0)');
      c.fillStyle = rg;
      c.fillRect((x - r) * T, (y - r) * T, 2 * r * T, 2 * r * T);
    };
    // Set dressing: floor vents, cables and hazard bands in front of each doorway (seeded per map).
    let seed = [...sim.map.id].reduce((a, ch) => (a * 31 + ch.charCodeAt(0)) >>> 0, 7);
    const rnd = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296;
    const free = (x: number, y: number) => g.inBounds(x, y) && !g.wall[g.idx(x, y)] && !g.isDoorTile(g.idx(x, y)) && !sim.goal[g.idx(x, y)];
    for (let k = 0; k < 14; k++) {
      const x = 6 + Math.floor(rnd() * (g.w - 10)), y = 2 + Math.floor(rnd() * (g.h - 4));
      if (!free(x, y) || !free(x + 1, y)) continue;
      c.fillStyle = 'rgba(0,0,0,0.45)';
      c.fillRect(x * T + 3, y * T + 6, 2 * T - 6, T - 12);
      c.fillStyle = 'rgba(120,140,170,0.16)';
      for (let sl = 0; sl < 6; sl++) c.fillRect(x * T + 6 + sl * 9, y * T + 8, 4, T - 16);
    }
    c.lineCap = 'round';
    for (let k = 0; k < 7; k++) {
      const x0 = 6 + rnd() * (g.w - 12), y0 = 2 + rnd() * (g.h - 4), x1 = x0 + (rnd() - 0.5) * 14, y1 = y0 + (rnd() - 0.5) * 10;
      const mx = (x0 + x1) / 2 + (rnd() - 0.5) * 6, my = (y0 + y1) / 2 + (rnd() - 0.5) * 6;
      for (const [w, col] of [[7, 'rgba(0,0,0,0.5)'], [4, k % 3 === 0 ? 'rgba(170,60,40,0.55)' : 'rgba(40,52,70,0.9)'], [1.2, 'rgba(255,255,255,0.08)']] as const) {
        c.strokeStyle = col;
        c.lineWidth = w;
        c.beginPath();
        c.moveTo(x0 * T, y0 * T);
        c.quadraticCurveTo(mx * T, my * T, x1 * T, y1 * T);
        c.stroke();
      }
    }
    for (const d of g.doors) {
      const xs = d.tiles.map((t) => t % g.w), ys = d.tiles.map((t) => (t / g.w) | 0);
      const y0 = Math.min(...ys), y1 = Math.max(...ys);
      for (const bx of [Math.min(...xs) - 2, Math.max(...xs) + 2]) {
        c.save();
        c.globalAlpha = 0.28;
        c.beginPath();
        c.rect(bx * T + T * 0.25, y0 * T, T * 0.5, (y1 - y0 + 1) * T);
        c.clip();
        c.fillStyle = '#f2b705';
        c.fillRect(bx * T, y0 * T, T, (y1 - y0 + 1) * T);
        c.fillStyle = '#16181d';
        for (let k = y0 * T - T; k < (y1 + 2) * T; k += 12) {
          c.beginPath();
          c.moveTo(bx * T, k);
          c.lineTo(bx * T, k + 6);
          c.lineTo(bx * T + T, k + 6 + T);
          c.lineTo(bx * T + T, k + T);
          c.fill();
        }
        c.restore();
      }
    }
    // Spawn haze, core glow, light pools at each doorway.
    const s = sim.map.spawn;
    const grad = c.createLinearGradient(0, 0, (s.x1 + 4) * T, 0);
    grad.addColorStop(0, 'rgba(255,61,90,0.20)');
    grad.addColorStop(1, 'rgba(255,61,90,0)');
    c.fillStyle = grad;
    c.fillRect(0, 0, (s.x1 + 4) * T, g.h * T);
    const core = sim.map.core;
    pool(core.x + core.w / 2, core.y + core.h / 2, 16, 'rgba(56,214,255,0.17)');
    for (const d of g.doors) {
      const xs = d.tiles.map((t) => t % g.w), ys = d.tiles.map((t) => (t / g.w) | 0);
      const cx = (Math.min(...xs) + Math.max(...xs) + 1) / 2, cy = (Math.min(...ys) + Math.max(...ys) + 1) / 2;
      pool(cx - 3, cy, 6, 'rgba(255,190,90,0.10)');
      pool(cx + 3, cy, 6, 'rgba(120,220,255,0.10)');
    }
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
    // No-build ring around the core.
    c.strokeStyle = 'rgba(56,214,255,0.18)';
    c.setLineDash([10, 10]);
    c.lineWidth = 3;
    c.beginPath();
    c.arc((core.x + core.w / 2) * T, (core.y + core.h / 2) * T, 5.5 * T, 0, Math.PI * 2);
    c.stroke();
    c.setLineDash([]);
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
