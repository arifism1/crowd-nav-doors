import Phaser from 'phaser';
import { DT, FPS } from '../../sim/grid';
import { BARRICADE, ENEMIES, MAPS, SHUTTER, TURRETS } from '../../sim/game/defs';
import { GameSim } from '../../sim/game/GameSim';
import { audio } from '../audio';
import { COL, FONT, GAME_H, GAME_W, MAP_Y, MONO, PANEL_X, TILE, sx, sy } from '../config';
import { recordRun, settings } from '../settings';
import { SimView } from '../SimView';
import { fadeIn, goTo, setCurrentScene } from '../ui';

type Mode = 'none' | 'turret' | 'barricade';

const TIPS = {
  start: 'BUILD PHASE — press 1 (or click GATLING) and place turrets near the doors. They pay for themselves in scrap.',
  slam: 'Press Q / E or click a doorway to SLAM its shutter. The whole crowd re-routes instantly. Holding it shut builds heat.',
  barricade: 'Press 2 to drop a barricade (R rotates). Bend the crowd into your turrets — you can never fully seal the path.',
  call: 'SPACE calls the next wave early for bonus scrap. Esc pauses, F1 shows the engineering overlay.',
};

export class GameScene extends Phaser.Scene {
  private sim!: GameSim;
  private view!: SimView;
  private mapId = MAPS[0].id;
  private acc = 0;
  private mode: Mode = 'none';
  private horizontal = true;
  private hoverTile = -1;
  private ghost!: Phaser.GameObjects.Graphics;
  private hud!: Phaser.GameObjects.Graphics;
  private texts: Record<string, Phaser.GameObjects.Text> = {};
  private cards: Array<{ zone: Phaser.GameObjects.Zone; mode: Mode; y: number }> = [];
  private tipText!: Phaser.GameObjects.Text;
  private tipsShown = new Set<string>();
  private overlayG!: Phaser.GameObjects.Graphics;
  private overlayText!: Phaser.GameObjects.Text;
  private ending = false;
  private endTimer = 0;
  private slowmo = 1;
  private onBlur = () => this.pauseGame();

  constructor() {
    super('Game');
  }

  init(data: { mapId?: string }): void {
    this.mapId = data.mapId && MAPS.some((m) => m.id === data.mapId) ? data.mapId : MAPS[0].id;
  }

  create(): void {
    setCurrentScene('Game');
    fadeIn(this);
    this.acc = 0;
    this.mode = 'none';
    this.ending = false;
    this.slowmo = 1;
    this.tipsShown = new Set();
    this.cards = [];
    const map = MAPS.find((m) => m.id === this.mapId)!;
    this.sim = new GameSim(map, (Date.now() & 0xffff) + 1);
    window.__game.sim = this.sim;
    this.view = new SimView(this, this.sim);
    this.view.showOverlay = settings.overlay;
    this.view.onShake = (ms, k) => SimView.shake(this, ms, k);
    this.view.onPopup = (x, y, text, color) => this.popup(x, y, text, color);
    this.ghost = this.add.graphics().setDepth(20);
    this.buildHud();
    this.overlayG = this.add.graphics().setDepth(40);
    this.overlayText = this.add.text(12, MAP_Y + 10, '', { fontFamily: MONO, fontSize: '12px', color: '#cfe3ff', lineSpacing: 2 }).setDepth(41);
    this.showTip('start');
    audio.setIntensity(0.3);

    this.input.mouse?.disableContextMenu();
    this.input.on('pointermove', (p: Phaser.Input.Pointer) => this.onMove(p));
    this.input.on('pointerdown', (p: Phaser.Input.Pointer) => this.onDown(p));
    const kb = this.input.keyboard!;
    kb.addCapture(['F1', 'SPACE', 'BACKTICK']);
    kb.on('keydown-ONE', () => this.setMode('turret'));
    kb.on('keydown-TWO', () => this.setMode('barricade'));
    kb.on('keydown-R', () => {
      this.horizontal = !this.horizontal;
      this.refreshGhost();
    });
    kb.on('keydown-Q', () => this.slam(0));
    kb.on('keydown-E', () => this.slam(1));
    kb.on('keydown-SPACE', () => this.callWave());
    kb.on('keydown-ESC', () => (this.mode !== 'none' ? this.setMode('none') : this.pauseGame()));
    kb.on('keydown-P', () => this.pauseGame());
    kb.on('keydown-F1', () => this.toggleOverlay());
    kb.on('keydown-BACKTICK', () => this.toggleOverlay());
    kb.on('keydown-M', () => audio.toggleMute());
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
    if (this.ending) return;
    if (p.rightButtonDown()) {
      if (this.mode === 'barricade') {
        this.horizontal = !this.horizontal;
        this.refreshGhost();
      } else this.setMode('none');
      return;
    }
    const card = this.cards.find((c) => c.zone.getBounds().contains(p.x, p.y));
    if (card) {
      this.setMode(this.mode === card.mode ? 'none' : card.mode);
      return;
    }
    const t = this.tileAt(p);
    if (!t) return;
    const tile = this.sim.grid.idx(t.tx, t.ty);
    const door = this.sim.grid.doors.findIndex((d) => d.tiles.includes(tile));
    if (door >= 0) {
      this.slam(door);
      return;
    }
    if (this.mode === 'turret') {
      if (this.sim.placeTurret(t.tx, t.ty)) this.afterBuild('turret');
    } else if (this.mode === 'barricade') {
      if (this.sim.placeBarricade(t.tx, t.ty, this.horizontal)) this.afterBuild('barricade');
    }
    this.refreshGhost();
  }

  private afterBuild(what: 'turret' | 'barricade'): void {
    if (what === 'turret') this.showTip('slam');
    else this.showTip('call');
  }

  private setMode(m: Mode): void {
    this.mode = m;
    audio.play('click');
    this.refreshGhost();
  }

  private slam(door: number): void {
    if (this.ending) return;
    audio.unlock();
    this.sim.toggleDoor(door);
    this.showTip('barricade');
  }

  private callWave(): void {
    if (this.sim.phase === 'build') this.sim.callWave();
  }

  private toggleOverlay(): void {
    settings.overlay = !settings.overlay;
    this.view.showOverlay = settings.overlay;
  }

  private pauseGame(): void {
    if (this.ending || !this.scene.isActive()) return;
    this.scene.pause();
    this.scene.launch('Pause', { mapId: this.mapId });
  }

  // ------------------------------------------------------------------ HUD

  private buildHud(): void {
    this.hud = this.add.graphics().setDepth(30);
    const t = (k: string, x: number, y: number, size: number, color: string, bold = false, origin = 0) =>
      (this.texts[k] = this.add.text(x, y, '', { fontFamily: FONT, fontSize: `${size}px`, color, fontStyle: bold ? 'bold' : 'normal' }).setOrigin(origin, 0.5).setDepth(31));
    t('wave', 16, 20, 20, COL.text, true);
    t('phase', 170, 20, 15, COL.muted);
    t('core', 860, 20, 14, COL.text, true, 0.5);
    t('scrap', PANEL_X + 58, 86, 30, COL.scrap, true);
    t('energy', PANEL_X + 58, 140, 14, COL.text, true);
    t('buildHdr', PANEL_X + 18, 184, 13, COL.muted, true);
    t('doorHdr', PANEL_X + 18, 384, 13, COL.muted, true);
    t('waveBtn', PANEL_X + 128, 606, 17, '#06131a', true, 0.5);
    t('waveSub', PANEL_X + 128, 628, 12, '#0b3140', false, 0.5);
    t('keys', PANEL_X + 128, 700, 11, COL.muted, false, 0.5);
    this.texts.buildHdr.setText('BUILD');
    this.texts.doorHdr.setText('SHUTTERS');
    this.texts.keys.setText('Esc pause · F1 overlay · M mute');
    this.add.image(PANEL_X + 34, 86, 'iconScrap').setDepth(31);
    this.add.image(PANEL_X + 34, 140, 'iconEnergy').setDepth(31).setScale(0.8);
    this.add.image(740, 20, 'iconCore').setDepth(31).setScale(0.8);
    const cardDefs: Array<[Mode, string, string, string]> = [
      ['turret', 'GATLING', `${TURRETS.gatling.cost}`, '1'],
      ['barricade', 'BARRICADE', `${BARRICADE.cost}`, '2'],
    ];
    cardDefs.forEach(([mode, name, cost, key], i) => {
      const y = 228 + i * 70;
      const zone = this.add.zone(PANEL_X + 128, y, 224, 60).setInteractive({ useHandCursor: true }).setDepth(32);
      zone.on('pointerover', () => audio.play('hover'));
      this.cards.push({ zone, mode, y });
      const icon = this.add.image(PANEL_X + 46, y, mode === 'turret' ? 'turretBase' : 'barricade').setDepth(32).setScale(mode === 'turret' ? 0.8 : 1);
      if (mode === 'turret') this.add.image(PANEL_X + 46, y, 'turretGun').setOrigin(0.32, 0.5).setDepth(32.5).setScale(0.8).setRotation(-0.5);
      void icon;
      this.add.text(PANEL_X + 80, y - 10, name, { fontFamily: FONT, fontSize: '16px', fontStyle: 'bold', color: COL.text }).setOrigin(0, 0.5).setDepth(32);
      this.add.text(PANEL_X + 80, y + 12, `${cost} scrap`, { fontFamily: FONT, fontSize: '13px', color: COL.scrap }).setOrigin(0, 0.5).setDepth(32);
      this.add.text(PANEL_X + 222, y, key, { fontFamily: MONO, fontSize: '14px', color: COL.muted }).setOrigin(0.5).setDepth(32);
    });
    ['A', 'B'].forEach((name, i) => {
      t(`door${i}`, PANEL_X + 18, 420 + i * 66, 15, COL.text, true);
      t(`doorKey${i}`, PANEL_X + 238, 420 + i * 66, 13, COL.muted, false, 1);
      this.texts[`doorKey${i}`].setText(i === 0 ? '[Q]' : '[E]');
      void name;
    });
    const waveZone = this.add.zone(PANEL_X + 128, 616, 224, 56).setInteractive({ useHandCursor: true }).setDepth(32);
    waveZone.on('pointerdown', () => this.callWave());
    this.tipText = this.add.text(16, GAME_H - 20, '', { fontFamily: FONT, fontSize: '15px', color: COL.text }).setOrigin(0, 0.5).setDepth(31);
  }

  private showTip(key: keyof typeof TIPS): void {
    if (this.tipsShown.has(key)) return;
    this.tipsShown.add(key);
    this.tipText.setText(TIPS[key]).setAlpha(0).setX(36);
    this.tweens.add({ targets: this.tipText, alpha: 1, x: 16, duration: 380, ease: 'Cubic.easeOut' });
  }

  private popup(x: number, y: number, text: string, color: string): void {
    const t = this.add.text(x, y, text, { fontFamily: FONT, fontSize: '14px', fontStyle: 'bold', color }).setOrigin(0.5).setDepth(35).setStroke('#05080c', 3);
    this.tweens.add({ targets: t, y: y - 22, alpha: 0, duration: 750, ease: 'Cubic.easeOut', onComplete: () => t.destroy() });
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

  private refreshGhost(): void {
    const g = this.ghost;
    g.clear();
    if (this.mode === 'none' || this.hoverTile < 0) return;
    const grid = this.sim.grid;
    const tx = this.hoverTile % grid.w, ty = Math.floor(this.hoverTile / grid.w);
    const tiles = this.mode === 'turret' ? [this.hoverTile] : this.sim.barricadeTiles(tx, ty, this.horizontal);
    const cost = this.mode === 'turret' ? TURRETS.gatling.cost : BARRICADE.cost;
    const why = tiles.length < (this.mode === 'turret' ? 1 : 3) ? 'Out of bounds' : this.sim.checkBuild(tiles, cost);
    const col = why ? COL.badN : COL.goodN;
    if (this.mode === 'turret') {
      g.fillStyle(col, 0.08).fillCircle(sx(tx + 0.5), sy(ty + 0.5), TURRETS.gatling.range * TILE);
      g.lineStyle(1.5, col, 0.6).strokeCircle(sx(tx + 0.5), sy(ty + 0.5), TURRETS.gatling.range * TILE);
    }
    for (const t of tiles) {
      g.fillStyle(col, 0.35).fillRect(sx(t % grid.w), sy(Math.floor(t / grid.w)), TILE, TILE);
      g.lineStyle(1, col, 0.9).strokeRect(sx(t % grid.w), sy(Math.floor(t / grid.w)), TILE, TILE);
    }
    if (why) {
      g.fillStyle(0x05080c, 0.8).fillRoundedRect(sx(tx) + 14, sy(ty) - 26, why.length * 7 + 14, 20, 6);
    }
    this.ghostWhy = why;
    this.ghostPos = { x: sx(tx) + 21, y: sy(ty) - 16 };
  }

  private ghostWhy: string | null = null;
  private ghostPos = { x: 0, y: 0 };
  private whyText?: Phaser.GameObjects.Text;

  private drawHud(): void {
    const s = this.sim;
    const g = this.hud;
    g.clear();
    // Bars.
    g.fillStyle(0x0d121b, 0.96).fillRect(0, 0, PANEL_X, MAP_Y);
    g.fillStyle(0x0d121b, 0.96).fillRect(0, MAP_Y + s.grid.h * TILE, PANEL_X, GAME_H - MAP_Y - s.grid.h * TILE);
    g.fillStyle(0x111723, 1).fillRect(PANEL_X, 0, GAME_W - PANEL_X, GAME_H);
    g.lineStyle(2, 0x222c3d).lineBetween(PANEL_X, 0, PANEL_X, GAME_H);
    // Core HP bar.
    const hp = s.coreHp / 100;
    g.fillStyle(0x1a2130).fillRoundedRect(760, 11, 200, 18, 9);
    g.fillStyle(hp > 0.5 ? COL.accentN : hp > 0.25 ? COL.warnN : COL.badN).fillRoundedRect(760, 11, Math.max(18, 200 * hp), 18, 9);
    this.texts.core.setText(`CORE ${Math.ceil(s.coreHp)}`);
    // Wave.
    this.texts.wave.setText(`WAVE ${Math.max(1, s.wave)}/${s.totalWaves}`);
    let next = '';
    if (s.phase === 'build' && s.wave < s.totalWaves) {
      const counts = new Map<string, number>();
      for (const gr of s.map.waves[s.wave]) counts.set(ENEMIES[gr.kind].name, (counts.get(ENEMIES[gr.kind].name) ?? 0) + gr.count);
      next = '  —  ' + [...counts].map(([n, c]) => `${c} ${n}${c > 1 ? 's' : ''}`).join(' · ');
    }
    this.texts.phase.setText(
      s.phase === 'build' ? `${s.wave === 0 ? 'First wave' : 'Next wave'} in ${Math.ceil(s.buildTimerF / FPS)}s${next}` : s.phase === 'wave' ? `${s.enemies.length} hostiles inbound` : '',
    );
    // Scrap + energy.
    this.texts.scrap.setText(`${s.scrap}`);
    const e = s.energy / SHUTTER.energyMax;
    g.fillStyle(0x1a2130).fillRoundedRect(PANEL_X + 58, 150, 180, 10, 5);
    g.fillStyle(e * SHUTTER.energyMax >= SHUTTER.slamCost ? COL.accentN : 0x3a6a80).fillRoundedRect(PANEL_X + 58, 150, Math.max(10, 180 * e), 10, 5);
    this.texts.energy.setText(`ENERGY ${Math.floor(s.energy)}  ·  slam ${SHUTTER.slamCost}`);
    // Build cards.
    for (const c of this.cards) {
      const sel = this.mode === c.mode;
      const cost = c.mode === 'turret' ? TURRETS.gatling.cost : BARRICADE.cost;
      const afford = s.scrap >= cost;
      g.fillStyle(sel ? 0x1d3a4d : 0x182030, 1).fillRoundedRect(PANEL_X + 16, c.y - 30, 224, 60, 10);
      g.lineStyle(2, sel ? COL.accentN : afford ? 0x2e3b52 : 0x3a2530, 1).strokeRoundedRect(PANEL_X + 16, c.y - 30, 224, 60, 10);
    }
    // Doors.
    s.grid.doors.forEach((d, i) => {
      const st = s.doors[i];
      const y = 420 + i * 66;
      const label = st.overheated ? 'OVERHEATED' : d.closed ? 'SEALED' : 'OPEN';
      this.texts[`door${i}`].setText(`DOOR ${i === 0 ? 'A' : 'B'}  ${label}`).setColor(st.overheated ? COL.bad : d.closed ? COL.warn : COL.good);
      g.fillStyle(0x1a2130).fillRoundedRect(PANEL_X + 18, y + 16, 220, 8, 4);
      g.fillStyle(st.heat > 70 ? COL.badN : COL.warnN).fillRoundedRect(PANEL_X + 18, y + 16, Math.max(8, 2.2 * st.heat), 8, 4);
    });
    // Wave button.
    const canCall = s.phase === 'build';
    g.fillStyle(canCall ? 0x23b8e0 : 0x1a2130).fillRoundedRect(PANEL_X + 16, 588, 224, 56, 12);
    this.texts.waveBtn.setText(canCall ? 'CALL WAVE  [SPACE]' : s.phase === 'wave' ? 'WAVE IN PROGRESS' : '').setColor(canCall ? '#06131a' : COL.muted);
    this.texts.waveSub.setText(canCall && s.wave > 0 ? `+${Math.floor((s.buildTimerF / FPS) * 2)} scrap for calling early` : '');
    // Ghost reason.
    if (this.ghostWhy && this.mode !== 'none') {
      if (!this.whyText) this.whyText = this.add.text(0, 0, '', { fontFamily: FONT, fontSize: '12px', color: COL.bad }).setDepth(21).setOrigin(0, 0.5);
      this.whyText.setText(this.ghostWhy).setPosition(this.ghostPos.x, this.ghostPos.y).setVisible(true);
    } else this.whyText?.setVisible(false);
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
    g.fillStyle(0x05080c, 0.82).fillRoundedRect(8, MAP_Y + 6, 300, 150, 8);
    g.lineStyle(1, 0x2a3446).strokeRoundedRect(8, MAP_Y + 6, 300, 150, 8);
    const x0 = 18, y0 = MAP_Y + 96, w = 280, h = 50;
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
        `field tiles relaxed ${s.nav.counters.tilesRelaxed}  grid changes ${s.gridChanges}`,
        `enemies ${s.enemies.length}  turrets ${s.turrets.length}  frame ${s.frame}`,
        'arrows: flow field · pink: last repair',
      ]);
  }

  // ------------------------------------------------------------------ loop

  update(_t: number, delta: number): void {
    window.__game.simFrame = this.sim.frame;
    this.acc += (Math.min(delta, 100) / 1000) * this.slowmo;
    let steps = 0;
    while (this.acc >= DT && steps < 5) {
      this.acc -= DT;
      steps++;
      const before = this.sim.gridChanges;
      this.sim.step();
      if (this.sim.gridChanges !== before) {
        const d = this.sim.nav.debugDirty();
        this.view.flashDirty(d.length ? [...d] : [...this.sim.lastDirty]);
      }
      this.handleEvents();
    }
    this.view.update(delta);
    this.drawHud();
    this.drawOverlayPanel();
    if (this.ending) {
      this.endTimer -= delta;
      if (this.endTimer <= 0) this.finish();
    }
  }

  private handleEvents(): void {
    const evs = this.sim.events;
    this.view.handleEvents(evs);
    for (const ev of evs) {
      if (ev.t === 'waveStart') {
        audio.play('waveStart');
        audio.setIntensity(0.85);
        const kinds = [...new Set(MAPS.find((m) => m.id === this.mapId)!.waves[ev.wave - 1].map((g) => ENEMIES[g.kind].name))];
        this.banner(`WAVE ${ev.wave}`, kinds.join(' · '), COL.warn);
        if (ev.wave === 1) this.time.delayedCall(4000, () => this.showTip('slam'));
      } else if (ev.t === 'waveClear') {
        audio.play('waveClear');
        audio.setIntensity(0.3);
        if (ev.wave < this.sim.totalWaves) this.banner('WAVE CLEARED', `+${ev.bonus} scrap`, COL.good);
        if (ev.wave === 1) this.showTip('barricade');
        if (ev.wave === 2) this.showTip('call');
      } else if (ev.t === 'denied') {
        this.popup(this.input.activePointer.x, this.input.activePointer.y - 14, ev.reason, COL.bad);
      } else if (ev.t === 'won' || ev.t === 'lost') {
        this.ending = true;
        this.endTimer = 1600;
        this.slowmo = 0.35;
        this.mode = 'none';
        this.ghost.clear();
        audio.play(ev.t === 'won' ? 'win' : 'lose');
        audio.setIntensity(0.1);
        SimView.shake(this, 500, ev.t === 'won' ? 0.004 : 0.02);
        this.banner(ev.t === 'won' ? 'SECTOR HELD' : 'CORE BREACHED', '', ev.t === 'won' ? COL.good : COL.bad);
      }
    }
    this.sim.events = [];
  }

  private finish(): void {
    if (!this.ending) return;
    this.ending = false;
    const s = this.sim;
    const won = s.phase === 'won';
    const stars = s.stars();
    const best = recordRun(this.mapId, won, stars, s.coreHp, s.stats.timeS);
    goTo(this, 'End', { mapId: this.mapId, won, stars, best, wave: s.wave, total: s.totalWaves, coreHp: s.coreHp, stats: { ...s.stats } });
  }
}
