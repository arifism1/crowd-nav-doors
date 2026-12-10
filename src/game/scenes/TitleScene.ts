import Phaser from 'phaser';
import { DT } from '../../sim/grid';
import { MAPS } from '../../sim/game/defs';
import { GameSim } from '../../sim/game/GameSim';
import { audio } from '../audio';
import { COL, FONT, GAME_H, GAME_W, MONO } from '../config';
import { SimView } from '../SimView';
import { button, fadeIn, goTo, setCurrentScene } from '../ui';

/** Title: wordmark over a live attract-mode siege (the real sim and nav, dimmed). */
export class TitleScene extends Phaser.Scene {
  private sim!: GameSim;
  private view!: SimView;
  private acc = 0;
  private doorClock = 0;

  constructor() {
    super('Title');
  }

  private newAttract(): void {
    this.sim = new GameSim(MAPS[0], 7);
    this.sim.scrap = 99999;
    for (const [x, y] of [[44, 6], [44, 13], [44, 27], [44, 34], [50, 16], [50, 24], [36, 9], [36, 30]]) this.sim.placeTurret(x, y);
    this.sim.placeBarricade(30, 16, false);
    this.sim.placeBarricade(26, 30, true);
    this.sim.wave = 3; // attract mode starts on a busy wave
    this.sim.callWave();
    for (let k = 0; k < 9 * 60; k++) {
      this.sim.coreHp = 100;
      this.sim.step();
    }
    this.sim.events = [];
  }

  create(): void {
    setCurrentScene('Title');
    fadeIn(this);
    this.newAttract();
    this.view = new SimView(this, this.sim);
    this.view.quiet = true;
    const cam = this.cameras.main;
    cam.setBounds(0, 40, 1024, 640);
    cam.setZoom(1.35);
    cam.centerOn(380, 360);
    this.tweens.add({ targets: cam, scrollX: '+=260', scrollY: '+=60', duration: 16000, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });

    // UI lives in a second camera so the zoomed backdrop does not affect it.
    const ui = this.add.container(0, 0).setDepth(100);
    const shade = this.add.graphics();
    shade.fillGradientStyle(0x05080c, 0x05080c, 0x05080c, 0x05080c, 0.92, 0.35, 0.92, 0.35);
    shade.fillRect(0, 0, GAME_W, GAME_H);
    ui.add(shade);
    const title = this.add.text(80, 140, 'SHUTTER', { fontFamily: FONT, fontSize: '96px', fontStyle: 'bold', color: '#e8eef7', padding: { x: 30, y: 30 } });
    const title2 = this.add.text(80, 232, 'SIEGE', { fontFamily: FONT, fontSize: '96px', fontStyle: 'bold', color: COL.accent, padding: { x: 30, y: 30 } });
    for (const t of [title, title2]) {
      t.setShadow(0, 0, 'rgba(56,214,255,0.65)', 24, true, true);
      t.setStroke('#05080c', 6);
    }
    const stripe = this.add.graphics();
    stripe.fillStyle(0xf2b705).fillRect(114, 372, 330, 8);
    stripe.fillStyle(0x16181d);
    for (let k = 0; k < 330; k += 16) stripe.fillTriangle(114 + k, 380, 122 + k, 380, 130 + k, 372).fillTriangle(114 + k, 380, 122 + k, 372, 130 + k, 372);
    const tag = this.add.text(114, 394, 'Hold the doors. Bend the crowd. Save the core.', { fontFamily: FONT, fontSize: '20px', color: COL.muted });
    ui.add([title, title2, stripe, tag]);
    const play = button(this, 240, 476, 'PLAY', () => goTo(this, 'MapSelect'), { primary: true, w: 260, h: 60, size: 26 });
    const how = button(this, 240, 546, 'HOW TO PLAY', () => goTo(this, 'Info', { page: 'how' }), { w: 260, h: 44, size: 17 });
    const sets = button(this, 175, 604, 'SETTINGS', () => goTo(this, 'Settings', { back: 'Title' }), { w: 126, h: 40, size: 14 });
    const cred = button(this, 305, 604, 'CREDITS', () => goTo(this, 'Info', { page: 'credits' }), { w: 126, h: 40, size: 14 });
    ui.add([play, how, sets, cred]);
    const foot = this.add.text(GAME_W - 24, GAME_H - 22, 'ENTER to play  ·  F to toggle fullscreen  ·  M to mute', { fontFamily: MONO, fontSize: '12px', color: COL.muted }).setOrigin(1, 0.5);
    ui.add(foot);
    this.tweens.add({ targets: [title, title2], y: '-=6', duration: 2200, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
    this.tweens.add({ targets: [play], scale: 1.03, duration: 900, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });

    const uiCam = this.cameras.add(0, 0, GAME_W, GAME_H);
    uiCam.ignore(this.children.list.filter((o) => o !== ui));
    this.cameras.main.ignore(ui);
    uiCam.fadeIn(320, 5, 8, 12);

    const kb = this.input.keyboard!;
    kb.on('keydown-ENTER', () => goTo(this, 'MapSelect'));
    kb.on('keydown-SPACE', () => goTo(this, 'MapSelect'));
    kb.on('keydown-F', () => this.scale.toggleFullscreen());
    kb.on('keydown-M', () => audio.toggleMute());
    audio.setIntensity(0.2);
    this.uiCam = uiCam;
  }

  private uiCam!: Phaser.Cameras.Scene2D.Camera;

  update(_t: number, delta: number): void {
    this.acc += Math.min(delta, 100) / 1000;
    while (this.acc >= DT) {
      this.acc -= DT;
      const s = this.sim;
      if (s.phase === 'build') s.callWave();
      s.coreHp = 100;
      this.doorClock += DT;
      if (this.doorClock > 4.5) {
        this.doorClock = 0;
        const closed = s.grid.doors.findIndex((d) => d.closed);
        if (closed >= 0) s.toggleDoor(closed);
        else s.toggleDoor(Math.floor(s.frame / 300) % 2);
      }
      s.step();
      if (s.phase === 'won') {
        this.scene.restart();
        return;
      }
      this.view.handleEvents(s.events);
      s.events = [];
    }
    this.view.update(delta);
    // New sprites from the view must not render on the UI camera.
    this.uiCam.ignore(this.children.list.filter((o) => (o as Phaser.GameObjects.GameObject & { depth: number }).depth < 100));
  }
}
