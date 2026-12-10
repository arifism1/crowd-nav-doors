import Phaser from 'phaser';
import { DT, FPS } from '../../sim/grid';
import { BARRICADE, DOOR_KEYS, ENEMIES, MAPS, SHUTTER, TURRETS, type EnemyKind, type TurretKind } from '../../sim/game/defs';
import { ScriptedDefender } from '../../sim/game/defender';
import { GameSim, type Turret } from '../../sim/game/GameSim';
import { previewField, routeStarts, traceRoutes } from '../../sim/game/routes';
import { audio } from '../audio';
import { COL, FONT, GAME_H, GAME_W, MAP_Y, MONO, PANEL_X, TILE, sx, sy } from '../config';
import { recordEndless, recordRun, settings, hasAchievement, unlockAchievement, getProgress } from '../settings';
import { ACHIEVEMENTS, AchievementTracker } from '../../sim/game/achievements';
import { SimView } from '../SimView';
import { fadeIn, goTo, setCurrentScene, toast } from '../ui';

type Mode = 'none' | TurretKind | 'barricade';
const BUILD: Array<{ mode: Exclude<Mode, 'none'>; key: string; name: string; cost: number }> = [
  { mode: 'gatling', key: '1', name: 'GATLING', cost: TURRETS.gatling.cost },
  { mode: 'mortar', key: '2', name: 'MORTAR', cost: TURRETS.mortar.cost },
  { mode: 'tesla', key: '3', name: 'TESLA', cost: TURRETS.tesla.cost },
  { mode: 'barricade', key: '4', name: 'BARRICADE', cost: BARRICADE.cost },
];
const ENEMY_ICON_COLOR: Record<EnemyKind, string> = { runner: '#ff3d5a', grunt: '#ffa040', brute: '#b070ff', swarmer: '#5dff9b' };

const TIPS: Record<string, string> = {
  build: 'Press 1 (or tap GATLING) and place a turret beside a doorway. Kills pay scrap.',
  barricade: 'Press 4 and drop a BARRICADE in their path — watch the whole crowd bend around it. Hold SHIFT to scan routes.',
  slam: 'Press Q / W (or tap a doorway) to SLAM a shutter. The horde re-routes to the other door. Holding builds heat.',
  more: 'MORTARS (2) splash crowds, TESLAS (3) chain and slow. Click a turret to upgrade [U] or sell [X].',
  brute: 'BRUTES smash barricades. Kill them fast — or slam a door in their face.',
  call: 'SPACE calls the next wave early for bonus scrap. T toggles 2x speed.',
};

export class GameScene extends Phaser.Scene {
  private sim!: GameSim;
  private view!: SimView;
  private mapId = MAPS[0].id;
  private attract = false;
  private seedOverride: number | null = null;
  private daily = false;
  private tracker!: AchievementTracker;
  private toasts = 0;
  private attractClock = 0;
  private defender: ScriptedDefender | null = null;
  private acc = 0;
  private mode: Mode = 'none';
  private horizontal = true;
  private hoverTile = -1;
  private lastTap = -1;
  private selected: Turret | null = null;
  private speed = 1;
  private scanHeld = false;
  private scanToggle = false;
  private hitStop = 0;
  private ghost!: Phaser.GameObjects.Graphics;
  private routeG!: Phaser.GameObjects.Graphics;
  private hud!: Phaser.GameObjects.Graphics;
  private doorG!: Phaser.GameObjects.Graphics;
  private texts: Record<string, Phaser.GameObjects.Text> = {};
  private zones: Array<{ zone: Phaser.GameObjects.Zone; act: () => void }> = [];
  private cardObjs: Array<{ icons: Phaser.GameObjects.Image[]; name: Phaser.GameObjects.Text; desc: Phaser.GameObjects.Text; key: Phaser.GameObjects.Text; lock: Phaser.GameObjects.Image; descText: string; locked: boolean }> = [];
  private tipText!: Phaser.GameObjects.Text;
  private tipsShown = new Set<string>();
  private overlayG!: Phaser.GameObjects.Graphics;
  private overlayText!: Phaser.GameObjects.Text;
  private redVig!: Phaser.GameObjects.Image;
  private previewKey = '';
  private previewRoutes: Array<Array<[number, number]>> = [];
  private currentRoutes: Array<Array<[number, number]>> = [];
  private routesAge = 0;
  private ghostWhy: string | null = null;
  private whyText?: Phaser.GameObjects.Text;
  private ending = false;
  private endTimer = 0;
  private slowmo = 1;
  private onBlur = () => this.pauseGame();

  constructor() {
    super('Game');
  }

  init(data: { mapId?: string; attract?: boolean; seed?: number; daily?: boolean }): void {
    this.mapId = data.mapId && MAPS.some((m) => m.id === data.mapId) ? data.mapId : MAPS[0].id;
    this.attract = !!data.attract;
    this.seedOverride = data.seed ?? null;
    this.daily = !!data.daily;
  }

  create(): void {
    setCurrentScene('Game');
    fadeIn(this);
    Object.assign(this, { acc: 0, mode: 'none', ending: false, slowmo: 1, speed: 1, hitStop: 0, selected: null, scanHeld: false, scanToggle: false, previewKey: '' });
    this.tipsShown = new Set();
    this.zones = [];
    this.cardObjs = [];
    this.texts = {};
    this.whyText = undefined;
    const map = MAPS.find((m) => m.id === this.mapId)!;
    this.sim = new GameSim(map, this.seedOverride ?? (Date.now() & 0xffff) + 1);
    this.tracker = new AchievementTracker((id) => hasAchievement(id) || this.attract, this.sim);
    this.toasts = 0;
    this.attractClock = 0;
    audio.setMode('game');
    this.defender = this.attract ? new ScriptedDefender(this.sim, 'fortify', this.sim.seed) : null;
    if (this.attract) {
      // Trailer mode: skip the tutorial waves and start with a built-up defence.
      this.sim.scrap += 500;
      this.sim.wave = 3;
      this.sim.buildTimerF = 2 * FPS;
      // Start mid-action: fast-forward until the crowd is on the board.
      for (let f = 0; f < 14 * FPS && this.sim.phase !== 'won' && this.sim.phase !== 'lost'; f++) {
        this.defender!.act();
        this.sim.step();
        this.sim.events = [];
      }
    }
    window.__game.sim = this.sim;
    // Test/trailer hook: let the scripted defender finish this run instantly (real rules, real stats).
    window.__game.autoplay = (skill: 'scatter' | 'guard' | 'fortify' = 'fortify') => {
      const d = new ScriptedDefender(this.sim, skill, this.sim.seed);
      for (let f = 0; f < 60 * 60 * 30 && this.sim.phase !== 'won' && this.sim.phase !== 'lost'; f++) {
        if (!this.attract) for (const id of this.tracker.onEvents(this.sim.events)) unlockAchievement(id);
        this.sim.events = [];
        d.act();
        this.sim.step();
      }
    };
    this.view = new SimView(this, this.sim);
    this.view.showOverlay = settings.overlay;
    this.view.onShake = (ms, k) => SimView.shake(this, ms, k);
    this.view.onPopup = (x, y, text, color) => this.popup(x, y, text, color);
    this.view.onScrap = (x, y, n) => this.flyScrap(x, y, n);
    this.view.onHitStop = (ms) => (this.hitStop = Math.max(this.hitStop, ms));
    this.routeG = this.add.graphics().setDepth(2.6);
    this.ghost = this.add.graphics().setDepth(20);
    this.doorG = this.add.graphics().setDepth(9.5);
    this.redVig = this.add.image(0, MAP_Y, 'redVignette').setOrigin(0).setDisplaySize(PANEL_X, this.sim.grid.h * TILE).setDepth(29).setAlpha(0);
    this.buildHud();
    this.overlayG = this.add.graphics().setDepth(40);
    this.overlayText = this.add.text(12, MAP_Y + 10, '', { fontFamily: MONO, fontSize: '12px', color: '#cfe3ff', lineSpacing: 2 }).setDepth(41);
    if (!this.attract) this.showTip('build');
    audio.setIntensity(0.3);
    if (this.attract) this.speed = 1;

    this.input.mouse?.disableContextMenu();
    this.input.on('pointermove', (p: Phaser.Input.Pointer) => this.onMove(p));
    this.input.on('pointerdown', (p: Phaser.Input.Pointer) => this.onDown(p));
    const kb = this.input.keyboard!;
    kb.addCapture(['F1', 'SPACE', 'BACKTICK', 'SHIFT']);
    BUILD.forEach((b) => kb.on(`keydown-${['ONE', 'TWO', 'THREE', 'FOUR'][Number(b.key) - 1]}`, () => this.selectBuild(b.mode)));
    kb.on('keydown-B', () => this.setMode('barricade'));
    kb.on('keydown-R', () => this.rotate());
    DOOR_KEYS.forEach((k, i) => kb.on(`keydown-${k}`, () => this.slam(i)));
    kb.on('keydown-SPACE', () => this.callWave());
    kb.on('keydown-ESC', () => (this.mode !== 'none' || this.selected ? (this.setMode('none'), (this.selected = null)) : this.pauseGame()));
    kb.on('keydown-P', () => this.pauseGame());
    kb.on('keydown-F1', () => this.toggleOverlay());
    kb.on('keydown-BACKTICK', () => this.toggleOverlay());
    kb.on('keydown-M', () => audio.toggleMute());
    kb.on('keydown-T', () => this.toggleSpeed());
    kb.on('keydown-U', () => this.upgradeSelected());
    kb.on('keydown-X', () => this.sellSelected());
    kb.on('keydown-SHIFT', () => (this.scanHeld = true));
    kb.on('keyup-SHIFT', () => (this.scanHeld = false));
    this.game.events.on(Phaser.Core.Events.BLUR, this.onBlur);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.game.events.off(Phaser.Core.Events.BLUR, this.onBlur));
  }

  // ------------------------------------------------------------------ input

  private tileAt(p: Phaser.Input.Pointer): { tx: number; ty: number } | null {
    if (p.x >= PANEL_X || p.y < MAP_Y || p.y >= MAP_Y + this.sim.grid.h * TILE) return null;
    return { tx: Math.floor(p.x / TILE), ty: Math.floor((p.y - MAP_Y) / TILE) };
  }

  private onMove(p: Phaser.Input.Pointer): void {
    const t = this.tileAt(p);
    this.hoverTile = t ? this.sim.grid.idx(t.tx, t.ty) : -1;
    this.refreshGhost();
  }

  private onDown(p: Phaser.Input.Pointer): void {
    audio.unlock();
    if (this.ending || this.attract) return;
    if (p.rightButtonDown()) {
      if (this.mode === 'barricade') this.rotate();
      else {
        this.setMode('none');
        this.selected = null;
      }
      return;
    }
    const z = this.zones.find((q) => q.zone.getBounds().contains(p.x, p.y));
    if (z) {
      z.act();
      return;
    }
    const t = this.tileAt(p);
    if (!t) return;
    this.onMove(p);
    const tile = this.sim.grid.idx(t.tx, t.ty);
    const door = this.sim.grid.doors.findIndex((d) => d.tiles.includes(tile));
    if (door >= 0) {
      this.slam(door);
      return;
    }
    if (this.mode === 'none') {
      this.selected = this.sim.turretAt(tile) ?? null;
      if (this.selected) audio.play('click');
      return;
    }
    // Touch: the first tap shows the ghost and the re-route preview, a second tap on the same tile builds.
    if (p.wasTouch && this.lastTap !== tile) {
      this.lastTap = tile;
      this.refreshGhost();
      return;
    }
    this.lastTap = -1;
    if (this.mode === 'barricade') {
      if (this.sim.placeBarricade(t.tx, t.ty, this.horizontal)) this.afterBuild('barricade');
    } else if (this.sim.placeTurret(t.tx, t.ty, this.mode)) this.afterBuild(this.mode);
    this.previewKey = '';
    this.refreshGhost();
  }

  private afterBuild(what: Exclude<Mode, 'none'>): void {
    if (!this.sim.map.tutorial) return;
    if (what !== 'barricade' && this.sim.wave <= 1) this.time.delayedCall(800, () => this.tipText.text === TIPS.build && this.tipText.setText('Nice. Build another, or press SPACE to start the wave early.'));
  }

  private selectBuild(m: Exclude<Mode, 'none'>): void {
    if (m !== 'barricade' && !this.sim.isUnlocked(m)) {
      audio.play('denied');
      this.popup(PANEL_X - 120, MAP_Y + 30, `${TURRETS[m].name} unlocks on wave ${this.sim.map.turretUnlockWave?.[m]}`, COL.warn);
      return;
    }
    this.setMode(this.mode === m ? 'none' : m);
  }

  private setMode(m: Mode): void {
    this.mode = m;
    if (m !== 'none') this.selected = null;
    this.previewKey = '';
    audio.play('click');
    this.refreshGhost();
  }

  private rotate(): void {
    this.horizontal = !this.horizontal;
    this.previewKey = '';
    this.refreshGhost();
  }

  private slam(door: number): void {
    if (this.ending || this.attract || door >= this.sim.grid.doors.length) return;
    audio.unlock();
    this.sim.toggleDoor(door);
  }

  private callWave(): void {
    if (this.sim.phase === 'build' && !this.attract) this.sim.callWave();
  }

  private toggleSpeed(): void {
    this.speed = this.speed === 1 ? 2 : 1;
    audio.play('click');
  }

  private toggleOverlay(): void {
    settings.overlay = !settings.overlay;
    this.view.showOverlay = settings.overlay;
  }

  private upgradeSelected(): void {
    if (this.selected && !this.attract) this.sim.upgradeTurret(this.selected.id);
  }

  private sellSelected(): void {
    if (this.selected && !this.attract && this.sim.sellTurret(this.selected.id)) this.selected = null;
  }

  private pauseGame(): void {
    if (this.ending || !this.scene.isActive() || this.attract) return;
    this.scene.pause();
    this.scene.launch('Pause', { mapId: this.mapId });
  }

  // ------------------------------------------------------------------ HUD

  private zone(x: number, y: number, w: number, h: number, act: () => void): void {
    const z = this.add.zone(x, y, w, h).setOrigin(0).setInteractive({ useHandCursor: true }).setDepth(32);
    z.on('pointerover', () => audio.play('hover'));
    this.zones.push({ zone: z, act });
  }

  private txt(k: string, x: number, y: number, size: number, color: string, bold = false, origin = 0, font = FONT): Phaser.GameObjects.Text {
    return (this.texts[k] = this.add.text(x, y, '', { fontFamily: font, fontSize: `${size}px`, color, fontStyle: bold ? 'bold' : 'normal' }).setOrigin(origin, 0.5).setDepth(31));
  }

  private buildHud(): void {
    this.hud = this.add.graphics().setDepth(30);
    const X = PANEL_X;
    this.txt('wave', 16, 20, 20, COL.text, true);
    this.txt('phase', 150, 20, 14, COL.muted);
    this.txt('core', 860, 20, 14, COL.text, true, 0.5);
    this.add.image(740, 20, 'iconCore').setDepth(31).setScale(0.8);
    this.txt('mapName', X + 18, 22, 13, COL.muted, true).setText(this.sim.map.name.toUpperCase() + (this.attract ? '  ·  DEMO' : ''));
    this.add.image(X + 34, 64, 'iconScrap').setDepth(31);
    this.txt('scrap', X + 58, 64, 30, COL.scrap, true);
    this.add.image(X + 34, 106, 'iconEnergy').setDepth(31).setScale(0.75);
    this.txt('energy', X + 58, 100, 13, COL.text, true);
    this.txt('buildHdr', X + 18, 140, 12, COL.muted, true).setText('BUILD');
    BUILD.forEach((b, i) => {
      const y = 152 + i * 52;
      this.zone(X + 16, y, 224, 46, () => this.selectBuild(b.mode));
      const icons: Phaser.GameObjects.Image[] = [];
      if (b.mode === 'barricade') icons.push(this.add.image(X + 40, y + 23, 'barricade').setDepth(32).setScale(0.9));
      else {
        icons.push(this.add.image(X + 40, y + 23, 'turretBase').setDepth(32).setScale(0.7));
        icons.push(this.add.image(X + 40, y + 23, b.mode === 'gatling' ? 'turretGun' : b.mode === 'mortar' ? 'turretMortar' : 'turretTesla').setOrigin(b.mode === 'gatling' ? 0.32 : 0.5, 0.5).setDepth(32.5).setScale(0.7).setRotation(-0.5));
      }
      const name = this.add.text(X + 66, y + 14, b.name, { fontFamily: FONT, fontSize: '15px', fontStyle: 'bold', color: COL.text }).setOrigin(0, 0.5).setDepth(32);
      const descText = b.mode === 'barricade' ? `${b.cost} · re-routes the crowd` : `${b.cost} · ${TURRETS[b.mode].blurb}`;
      const desc = this.add.text(X + 66, y + 32, descText, { fontFamily: FONT, fontSize: '11px', color: COL.scrap }).setOrigin(0, 0.5).setDepth(32);
      const key = this.add.text(X + 228, y + 14, b.key, { fontFamily: MONO, fontSize: '13px', color: COL.muted }).setOrigin(0.5).setDepth(32);
      const lock = this.add.image(X + 228, y + 31, 'lock').setDepth(33).setScale(0.55).setVisible(false);
      this.cardObjs[i] = { icons, name, desc, key, lock, descText, locked: false };
    });
    // Info panel (selection or next wave).
    this.txt('infoHdr', X + 18, 372, 12, COL.muted, true);
    for (let k = 0; k < 6; k++) this.txt(`info${k}`, X + 22, 396 + k * 22, 14, COL.text, false);
    this.txt('btnA', X + 72, 528, 13, COL.text, true, 0.5);
    this.txt('btnB', X + 184, 528, 13, COL.text, true, 0.5);
    this.zone(X + 16, 512, 112, 32, () => this.upgradeSelected());
    this.zone(X + 128, 512, 112, 32, () => this.sellSelected());
    // Utility row.
    const util: Array<[string, () => void]> = [
      ['SPEED [T]', () => this.toggleSpeed()],
      ['SCAN [⇧]', () => (this.scanToggle = !this.scanToggle)],
      ['ROTATE [R]', () => this.rotate()],
    ];
    util.forEach(([label, act], i) => {
      this.zone(X + 16 + i * 76, 556, 72, 30, act);
      this.txt(`util${i}`, X + 52 + i * 76, 571, 11, COL.text, true, 0.5).setText(label);
    });
    this.zone(X + 16, 600, 224, 50, () => this.callWave());
    this.txt('waveBtn', X + 128, 618, 16, '#06131a', true, 0.5);
    this.txt('waveSub', X + 128, 638, 11, '#0b3140', false, 0.5);
    this.txt('keys', X + 128, 700, 10, COL.muted, false, 0.5).setText('Esc pause · F1 engineering · M mute');
    // Door labels on the map.
    this.sim.grid.doors.forEach((d, i) => {
      const ys = d.tiles.map((t) => Math.floor(t / this.sim.grid.w)), xs = d.tiles.map((t) => t % this.sim.grid.w);
      this.txt(`doorKey${i}`, sx(Math.min(...xs) + 1), sy(Math.min(...ys) - 1) - 12, 12, '#06131a', true, 0.5, MONO).setText(DOOR_KEYS[i]).setDepth(10);
    });
    this.tipText = this.add.text(16, GAME_H - 20, '', { fontFamily: FONT, fontSize: '15px', color: COL.text }).setOrigin(0, 0.5).setDepth(31);
  }

  private showTip(key: string): void {
    if (this.tipsShown.has(key) || this.attract) return;
    this.tipsShown.add(key);
    this.tipText.setText(TIPS[key]).setAlpha(0).setX(36);
    this.tweens.add({ targets: this.tipText, alpha: 1, x: 16, duration: 380, ease: 'Cubic.easeOut' });
  }

  private popup(x: number, y: number, text: string, color: string): void {
    const t = this.add.text(x, y, text, { fontFamily: FONT, fontSize: '14px', fontStyle: 'bold', color }).setOrigin(0.5).setDepth(35).setStroke('#05080c', 3);
    this.tweens.add({ targets: t, y: y - 22, alpha: 0, duration: 750, ease: 'Cubic.easeOut', onComplete: () => t.destroy() });
  }

  private flyScrap(x: number, y: number, n: number): void {
    const count = Math.min(3, n);
    for (let k = 0; k < count; k++) {
      const ic = this.add.image(x, y, 'iconScrap').setDepth(36).setScale(0.35);
      const tx = PANEL_X + 34, ty = 64;
      const mx = x + (Math.random() - 0.5) * 60, my = y - 30 - Math.random() * 30;
      const prog = { p: 0 };
      this.tweens.add({
        targets: prog,
        p: 1,
        delay: k * 60,
        duration: 650,
        ease: 'Cubic.easeIn',
        onUpdate: () => {
          const p = prog.p, a = (1 - p) * (1 - p), b = 2 * (1 - p) * p, c = p * p;
          ic.setPosition(a * x + b * mx + c * tx, a * y + b * my + c * ty).setRotation(p * 6);
        },
        onComplete: () => {
          ic.destroy();
          if (k === 0) {
            audio.play('scrap');
            this.tweens.add({ targets: this.texts.scrap, scale: 1.18, duration: 70, yoyo: true });
          }
        },
      });
    }
  }

  private waveCard(wave: number): void {
    const groups = this.sim.waveGroups(wave);
    const counts = new Map<EnemyKind, number>();
    for (const g of groups) counts.set(g.kind, (counts.get(g.kind) ?? 0) + g.count);
    const c = this.add.container(512, MAP_Y + 260).setDepth(50);
    const h = 120 + counts.size * 30;
    const bg = this.add.graphics();
    bg.fillStyle(0x05080c, 0.85).fillRoundedRect(-190, -60, 380, h, 16);
    bg.lineStyle(2, COL.warnN, 0.9).strokeRoundedRect(-190, -60, 380, h, 16);
    const big = this.add.text(0, -24, `WAVE ${wave}`, { fontFamily: FONT, fontSize: '48px', fontStyle: 'bold', color: COL.warn, padding: { x: 20, y: 20 } }).setOrigin(0.5).setStroke('#05080c', 6);
    big.setShadow(0, 0, COL.warn, 16, true, true);
    c.add([bg, big]);
    let y = 30;
    for (const [kind, n] of counts) {
      c.add(this.add.image(-90, y, `enemy_${kind}`).setScale(0.6));
      c.add(this.add.text(-60, y, `${n} × ${ENEMIES[kind].name}`, { fontFamily: FONT, fontSize: '18px', color: ENEMY_ICON_COLOR[kind] }).setOrigin(0, 0.5));
      y += 30;
    }
    c.setScale(0.7).setAlpha(0);
    this.tweens.add({ targets: c, scale: 1, alpha: 1, duration: 280, ease: 'Back.easeOut' });
    this.tweens.add({ targets: c, alpha: 0, y: c.y - 30, delay: 1900, duration: 400, onComplete: () => c.destroy() });
  }

  private banner(text: string, sub: string, color: string): void {
    const c = this.add.container(512, MAP_Y + 300).setDepth(50);
    const big = this.add.text(0, 0, text, { fontFamily: FONT, fontSize: '56px', fontStyle: 'bold', color, padding: { x: 24, y: 24 } }).setOrigin(0.5).setStroke('#05080c', 8);
    big.setShadow(0, 0, color, 18, true, true);
    const small = this.add.text(0, 46, sub, { fontFamily: FONT, fontSize: '18px', color: COL.text }).setOrigin(0.5).setStroke('#05080c', 4);
    c.add([big, small]);
    c.setScale(0.6).setAlpha(0);
    this.tweens.add({ targets: c, scale: 1, alpha: 1, duration: 260, ease: 'Back.easeOut' });
    this.tweens.add({ targets: c, alpha: 0, y: c.y - 30, delay: 1300, duration: 400, onComplete: () => c.destroy() });
  }

  private buildTiles(): number[] {
    const grid = this.sim.grid;
    if (this.mode === 'none' || this.hoverTile < 0) return [];
    const tx = this.hoverTile % grid.w, ty = Math.floor(this.hoverTile / grid.w);
    return this.mode === 'barricade' ? this.sim.barricadeTiles(tx, ty, this.horizontal) : [this.hoverTile];
  }

  private refreshGhost(): void {
    const g = this.ghost;
    g.clear();
    this.ghostWhy = null;
    if (this.mode === 'none' || this.hoverTile < 0 || this.attract) return;
    const grid = this.sim.grid;
    const tx = this.hoverTile % grid.w, ty = Math.floor(this.hoverTile / grid.w);
    const tiles = this.buildTiles();
    const cost = this.mode === 'barricade' ? BARRICADE.cost : TURRETS[this.mode].cost;
    const why = tiles.length < (this.mode === 'barricade' ? 3 : 1) ? 'Out of bounds' : this.sim.checkBuild(tiles, cost);
    const col = why ? COL.badN : COL.goodN;
    if (this.mode !== 'barricade') {
      const r = TURRETS[this.mode].range * TILE;
      g.fillStyle(col, 0.07).fillCircle(sx(tx + 0.5), sy(ty + 0.5), r);
      g.lineStyle(1.5, col, 0.6).strokeCircle(sx(tx + 0.5), sy(ty + 0.5), r);
      if (TURRETS[this.mode].minRange) g.lineStyle(1, col, 0.4).strokeCircle(sx(tx + 0.5), sy(ty + 0.5), TURRETS[this.mode].minRange * TILE);
    }
    for (const t of tiles) {
      g.fillStyle(col, 0.35).fillRect(sx(t % grid.w), sy(Math.floor(t / grid.w)), TILE, TILE);
      g.lineStyle(1, col, 0.9).strokeRect(sx(t % grid.w), sy(Math.floor(t / grid.w)), TILE, TILE);
    }
    if (why) g.fillStyle(0x05080c, 0.85).fillRoundedRect(sx(tx) + 14, sy(ty) - 26, why.length * 7 + 14, 20, 6);
    this.ghostWhy = why;
    if (!this.whyText) this.whyText = this.add.text(0, 0, '', { fontFamily: FONT, fontSize: '12px', color: COL.bad }).setDepth(21).setOrigin(0, 0.5);
    this.whyText.setText(why ?? '').setPosition(sx(tx) + 21, sy(ty) - 16);
    // Re-route preview: what the crowd would do if this were built.
    const key = `${this.mode}:${tiles.join(',')}:${this.sim.gridChanges}`;
    if (!why && key !== this.previewKey) {
      this.previewKey = key;
      const field = previewField(this.sim, tiles);
      this.previewRoutes = traceRoutes(this.sim.grid, field, routeStarts(this.sim, 8), tiles);
    } else if (why) this.previewRoutes = [];
  }

  private drawRoutes(): void {
    const g = this.routeG;
    g.clear();
    const scanning = this.scanHeld || this.scanToggle;
    this.view.scanField = scanning;
    const previewing = this.mode !== 'none' && !this.ghostWhy && this.hoverTile >= 0 && !this.attract;
    if (!scanning && !previewing) return;
    this.routesAge -= 1;
    if (this.routesAge <= 0) {
      this.currentRoutes = traceRoutes(this.sim.grid, this.sim.nav.field.dist, routeStarts(this.sim, 8));
      this.routesAge = 10;
    }

    const line = (pts: Array<[number, number]>, w: number, col: number, a: number, dash: boolean) => {
      g.lineStyle(w, col, a);
      for (let i = 1; i < pts.length; i++) {
        if (dash && i % 2 === 0) continue;
        g.lineBetween(sx(pts[i - 1][0]), sy(pts[i - 1][1]), sx(pts[i][0]), sy(pts[i][1]));
      }
    };
    for (const r of this.currentRoutes) line(r, previewing ? 1.5 : 2, previewing ? 0xffffff : 0x38d6ff, previewing ? 0.18 : 0.6, false);
    if (previewing) for (const r of this.previewRoutes) line(r, 2.5, 0x4dff9a, 0.75, true);
  }

  private drawHud(): void {
    const s = this.sim;
    const g = this.hud;
    const X = PANEL_X;
    g.clear();
    g.fillStyle(0x0d121b, 0.96).fillRect(0, 0, PANEL_X, MAP_Y);
    g.fillStyle(0x0d121b, 0.96).fillRect(0, MAP_Y + s.grid.h * TILE, PANEL_X, GAME_H - MAP_Y - s.grid.h * TILE);
    g.fillStyle(0x111723, 1).fillRect(X, 0, GAME_W - X, GAME_H);
    g.lineStyle(2, 0x222c3d).lineBetween(X, 0, X, GAME_H);
    // Core HP.
    const hp = s.coreHp / 100;
    g.fillStyle(0x1a2130).fillRoundedRect(760, 11, 200, 18, 9);
    g.fillStyle(hp > 0.5 ? COL.accentN : hp > 0.25 ? COL.warnN : COL.badN).fillRoundedRect(760, 11, Math.max(18, 200 * hp), 18, 9);
    this.texts.core.setText(`CORE ${Math.ceil(s.coreHp)}`);
    // Wave + phase.
    const endless = !Number.isFinite(s.totalWaves);
    this.texts.wave.setText(endless ? `WAVE ${Math.max(1, s.wave)}` : `WAVE ${Math.max(1, s.wave)}/${s.totalWaves}`);
    this.texts.phase.setText(
      s.phase === 'build' ? `${s.wave === 0 ? 'First wave' : 'Next wave'} in ${Math.ceil(s.buildTimerF / FPS)}s` : s.phase === 'wave' ? `${s.enemies.length} hostiles inbound` : '',
    );
    // Scrap + energy.
    this.texts.scrap.setText(`${s.scrap}`);
    const e = s.energy / SHUTTER.energyMax;
    g.fillStyle(0x1a2130).fillRoundedRect(X + 58, 110, 180, 8, 4);
    g.fillStyle(s.energy >= SHUTTER.slamCost ? COL.accentN : 0x3a6a80).fillRoundedRect(X + 58, 110, Math.max(8, 180 * e), 8, 4);
    this.texts.energy.setText(`ENERGY ${Math.floor(s.energy)}  ·  slam ${SHUTTER.slamCost}`);
    // Build cards.
    BUILD.forEach((b, i) => {
      const y = 152 + i * 52;
      const sel = this.mode === b.mode;
      const afford = s.scrap >= b.cost;
      g.fillStyle(sel ? 0x1d3a4d : 0x182030, 1).fillRoundedRect(X + 16, y, 224, 46, 9);
      g.lineStyle(2, sel ? COL.accentN : afford ? 0x2e3b52 : 0x3a2530, 1).strokeRoundedRect(X + 16, y, 224, 46, 9);
      if (!afford) g.fillStyle(0x000000, 0.35).fillRoundedRect(X + 16, y, 224, 46, 9);
      // Locked turret: dimmed card, lock icon, readable name; the description says when it unlocks.
      const locked = b.mode !== 'barricade' && !s.isUnlocked(b.mode);
      if (locked) g.fillStyle(0x05080c, 0.45).fillRoundedRect(X + 16, y, 224, 46, 9);
      const c = this.cardObjs[i];
      if (c && c.locked !== locked) {
        c.locked = locked;
        for (const im of c.icons) im.setAlpha(locked ? 0.3 : 1);
        c.name.setAlpha(locked ? 0.6 : 1);
        c.key.setAlpha(locked ? 0.4 : 1);
        c.lock.setVisible(locked);
        c.desc.setText(locked ? `Unlocks on wave ${s.map.turretUnlockWave?.[b.mode as TurretKind]}` : c.descText).setColor(locked ? COL.warn : COL.scrap);
      }
    });
    // Info panel.
    g.fillStyle(0x161d2b, 1).fillRoundedRect(X + 16, 360, 224, 188, 10);
    const lines: Array<[string, string]> = [];
    let btnA = '', btnB = '';
    if (this.selected && s.turrets.includes(this.selected)) {
      const t = this.selected;
      const st = s.turretStats(t);
      this.texts.infoHdr.setText(`${TURRETS[t.kind].name.toUpperCase()}  ·  LEVEL ${t.level}`);
      lines.push([`Damage ${st.damage.toFixed(0)}  ·  range ${st.range.toFixed(1)}`, COL.text], [`Fires every ${st.cooldownS.toFixed(2)}s`, COL.muted], [`Kills ${t.kills}`, COL.text]);
      const up = s.upgradeCost(t);
      btnA = up === null ? 'MAX LEVEL' : `UPGRADE ${up} [U]`;
      btnB = `SELL +${Math.floor(t.invested * 0.7)} [X]`;
      g.fillStyle(up !== null && s.scrap >= up ? 0x23b8e0 : 0x232c3d).fillRoundedRect(X + 20, 512, 104, 32, 8);
      g.fillStyle(0x3a2530).fillRoundedRect(X + 132, 512, 104, 32, 8);
      const r = st.range * TILE;
      g.lineStyle(1.5, COL.accentN, 0.7).strokeCircle(sx(t.x), sy(t.y), r);
    } else {
      this.selected = null;
      const nextWave = s.phase === 'build' ? s.wave + 1 : s.wave;
      this.texts.infoHdr.setText(s.phase === 'build' ? `NEXT: WAVE ${nextWave}` : `WAVE ${nextWave}`);
      const counts = new Map<EnemyKind, number>();
      for (const gr of s.waveGroups(nextWave)) counts.set(gr.kind, (counts.get(gr.kind) ?? 0) + gr.count);
      for (const [k, n] of counts) lines.push([`${n} × ${ENEMIES[k].name}`, ENEMY_ICON_COLOR[k]]);
      if (!counts.size) lines.push(['—', COL.muted]);
    }
    for (let k = 0; k < 6; k++) {
      const [t, c] = lines[k] ?? ['', COL.text];
      this.texts[`info${k}`].setText(t).setColor(c);
    }
    this.texts.btnA.setText(btnA).setColor(btnA.startsWith('UPGRADE') && s.scrap >= (this.selected ? s.upgradeCost(this.selected) ?? 1e9 : 1e9) ? '#06131a' : COL.text);
    this.texts.btnB.setText(btnB);
    // Utility row.
    const util = [this.speed === 2, this.scanHeld || this.scanToggle, !this.horizontal];
    util.forEach((on, i) => {
      g.fillStyle(on ? 0x1d3a4d : 0x182030).fillRoundedRect(X + 16 + i * 76, 556, 72, 30, 8);
      g.lineStyle(1.5, on ? COL.accentN : 0x2e3b52).strokeRoundedRect(X + 16 + i * 76, 556, 72, 30, 8);
    });
    this.texts.util0.setText(this.speed === 2 ? 'SPEED 2x' : 'SPEED 1x');
    // Wave button.
    const canCall = s.phase === 'build' && !this.attract;
    g.fillStyle(canCall ? 0x23b8e0 : 0x1a2130).fillRoundedRect(X + 16, 600, 224, 50, 12);
    this.texts.waveBtn.setText(canCall ? 'CALL WAVE  [SPACE]' : s.phase === 'wave' ? 'WAVE IN PROGRESS' : '').setColor(canCall ? '#06131a' : COL.muted);
    this.texts.waveSub.setText(canCall && s.wave > 0 ? `+${Math.floor((s.buildTimerF / FPS) * 2)} scrap for calling early` : '');
    if (this.whyText) this.whyText.setVisible(!!this.ghostWhy && this.mode !== 'none');
    // Door badges + heat bars on the map.
    const d = this.doorG;
    d.clear();
    s.grid.doors.forEach((door, i) => {
      const xs = door.tiles.map((t) => t % s.grid.w), ys = door.tiles.map((t) => Math.floor(t / s.grid.w));
      const cx = sx(Math.min(...xs) + 1), top = sy(Math.min(...ys) - 1) - 12;
      const st = s.doors[i];
      const col = st.overheated ? COL.badN : door.closed ? COL.warnN : COL.goodN;
      d.fillStyle(col, 1).fillRoundedRect(cx - 9, top - 8, 18, 16, 4);
      d.fillStyle(0x05080c, 0.85).fillRect(cx - 14, top + 10, 28, 4);
      d.fillStyle(st.heat > 70 ? COL.badN : COL.warnN).fillRect(cx - 14, top + 10, (28 * st.heat) / 100, 4);
    });
  }

  private drawOverlayPanel(): void {
    const g = this.overlayG;
    g.clear();
    if (!settings.overlay) {
      this.overlayText.setVisible(false);
      return;
    }
    const s = this.sim;
    const ms = s.navMs;
    const last = ms[ms.length - 1] ?? 0;
    const peak = Math.max(0, ...ms);
    g.fillStyle(0x05080c, 0.82).fillRoundedRect(8, MAP_Y + 6, 320, 150, 8);
    g.lineStyle(1, 0x2a3446).strokeRoundedRect(8, MAP_Y + 6, 320, 150, 8);
    const x0 = 18, y0 = MAP_Y + 96, w = 300, h = 50;
    const top = Math.max(1.25, peak * 1.1);
    g.fillStyle(0x0b0e14).fillRect(x0, y0, w, h);
    g.lineStyle(1, COL.badN, 0.9).lineBetween(x0, y0 + h - (1 / top) * h, x0 + w, y0 + h - (1 / top) * h);
    g.lineStyle(1.5, COL.accentN);
    g.beginPath();
    ms.forEach((v, i) => {
      const x = x0 + (i / 179) * w, y = y0 + h - (Math.min(v, top) / top) * h;
      if (i === 0) g.moveTo(x, y);
      else g.lineTo(x, y);
    });
    g.strokePath();
    this.overlayText
      .setVisible(true)
      .setText([
        'ENGINEERING · nav B (incremental field) + avoidance',
        `nav ms  now ${last.toFixed(3)}  peak(3s) ${peak.toFixed(3)}  budget 1.000`,
        `field tiles relaxed ${s.nav.counters.tilesRelaxed + s.bruteNav.counters.tilesRelaxed}  grid changes ${s.gridChanges}`,
        `enemies ${s.enemies.length}  turrets ${s.turrets.length}  frame ${s.frame}`,
        'arrows: flow field · pink: last repair',
      ]);
  }

  // ------------------------------------------------------------------ loop

  update(_t: number, delta: number): void {
    window.__game.simFrame = this.sim.frame;
    const dt = Math.min(delta, 100);
    if (this.hitStop > 0) this.hitStop -= dt;
    else this.acc += (dt / 1000) * this.slowmo * this.speed;
    let steps = 0;
    while (this.acc >= DT && steps < 8) {
      this.acc -= DT;
      steps++;
      if (this.defender) this.defender.act();
      const before = this.sim.gridChanges;
      this.sim.step();
      if (this.sim.gridChanges !== before) {
        const d = this.sim.nav.debugDirty();
        this.view.flashDirty(d.length ? [...d] : [...this.sim.lastDirty]);
        this.previewKey = '';
      }
      this.handleEvents();
    }
    if (steps && this.mode !== 'none') this.refreshGhost();
    if (steps) {
      const brutes = this.sim.enemies.some((e) => e.kind === 'brute');
      audio.setIntensity(this.sim.phase === 'wave' ? Math.min(1, 0.55 + this.sim.enemies.length / 120 + (brutes ? 0.3 : 0)) : 0.3);
      audio.setBoss(brutes);
    }
    if (this.attract) {
      // Trailer: show the tactical scan for 5 s out of every 12 s, starting half a second in.
      this.attractClock += delta;
      const t = (this.attractClock / 1000) % 12;
      this.scanToggle = t > 0.5 && t < 5.5;
    }
    this.view.update(delta);
    this.drawRoutes();
    this.drawHud();
    this.drawOverlayPanel();
    if (this.ending) {
      this.endTimer -= delta;
      if (this.endTimer <= 0) this.finish();
    }
  }

  private earn(ids: string[]): void {
    for (const id of ids) {
      if (!unlockAchievement(id)) continue;
      const a = ACHIEVEMENTS.find((q) => q.id === id)!;
      toast(this, a.name, a.desc, this.toasts++ % 3);
      this.time.delayedCall(4500, () => (this.toasts = Math.max(0, this.toasts - 1)));
    }
  }

  private handleEvents(): void {
    const evs = this.sim.events;
    this.view.handleEvents(evs);
    if (!this.attract) this.earn(this.tracker.onEvents(evs));
    const tut = this.sim.map.tutorial;
    for (const ev of evs) {
      if (ev.t === 'waveStart') {
        audio.play('waveStart');
        audio.setIntensity(0.75);
        this.waveCard(ev.wave);
        if (tut && ev.wave === 2) this.showTip('barricade');
        if ((tut && ev.wave === 3) || (!tut && ev.wave === 1)) this.showTip('slam');
        if (tut && ev.wave === 4) this.showTip('more');
        if (this.sim.waveGroups(ev.wave).some((g) => g.kind === 'brute')) this.time.delayedCall(2500, () => this.showTip('brute'));
      } else if (ev.t === 'waveClear') {
        audio.play('waveClear');
        audio.setIntensity(0.3);
        if (ev.wave < this.sim.totalWaves) this.banner('WAVE CLEARED', `+${ev.bonus} scrap`, COL.good);
        if (ev.wave === 1) this.time.delayedCall(1500, () => this.showTip('call'));
      } else if (ev.t === 'unlock') {
        this.banner(`NEW: ${TURRETS[ev.kind].name.toUpperCase()}`, `Press ${BUILD.find((b) => b.mode === ev.kind)!.key} — ${TURRETS[ev.kind].blurb}`, COL.accent);
        audio.play('waveClear');
      } else if (ev.t === 'bend' && ev.count >= 8 && !this.attract) {
        this.popup(this.input.activePointer.x, this.input.activePointer.y - 26, `${ev.count} re-routed`, COL.good);
      } else if (ev.t === 'coreHit') {
        this.redVig.setAlpha(0.85);
        this.tweens.killTweensOf(this.redVig);
        this.tweens.add({ targets: this.redVig, alpha: 0, duration: 600, ease: 'Quad.easeOut' });
      } else if (ev.t === 'denied' && !this.attract) {
        this.popup(this.input.activePointer.x, this.input.activePointer.y - 14, ev.reason, COL.bad);
      } else if (ev.t === 'death' && ev.last) {
        this.slowmo = 0.25;
        SimView.shake(this, 300, 0.006);
      } else if (ev.t === 'won' || ev.t === 'lost') {
        this.ending = true;
        this.endTimer = ev.t === 'won' ? 1800 : 1600;
        this.slowmo = 0.35;
        this.mode = 'none';
        this.ghost.clear();
        audio.play(ev.t === 'won' ? 'win' : 'lose');
        audio.setIntensity(0.1);
        SimView.shake(this, 500, ev.t === 'won' ? 0.004 : 0.02);
        const endless = !Number.isFinite(this.sim.totalWaves);
        this.banner(ev.t === 'won' ? 'SECTOR HELD' : 'CORE BREACHED', endless ? `Survived ${this.sim.wave - 1} waves` : '', ev.t === 'won' ? COL.good : COL.bad);
      }
    }
    this.sim.events = [];
  }

  private finish(): void {
    if (!this.ending) return;
    this.ending = false;
    const s = this.sim;
    if (this.attract) {
      const i = MAPS.findIndex((m) => m.id === this.mapId);
      this.scene.restart({ mapId: MAPS[(i + 1) % (MAPS.length - 1)].id, attract: true });
      return;
    }
    const won = s.phase === 'won';
    const endless = !Number.isFinite(s.totalWaves);
    const stars = s.stars();
    const best = endless ? recordEndless(this.mapId, s.wave - 1) : recordRun(this.mapId, won, stars, s.coreHp, s.stats.timeS);
    const prog = getProgress();
    if (MAPS.filter((m) => !m.endless).every((m) => (prog[m.id]?.stars ?? 0) >= 3)) unlockAchievement('commander');
    goTo(this, 'End', { mapId: this.mapId, won, stars, best, wave: s.wave, total: endless ? 0 : s.totalWaves, coreHp: s.coreHp, stats: { ...s.stats }, endless, daily: this.daily, seed: s.seed });
  }
}
