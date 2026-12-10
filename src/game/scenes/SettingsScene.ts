import Phaser from 'phaser';
import { audio } from '../audio';
import { COL, FONT, GAME_H, GAME_W } from '../config';
import { saveSettings, settings, type Settings } from '../settings';
import { button, fadeIn, goTo, setCurrentScene } from '../ui';

/** Volumes, screen shake, overlay, fullscreen. Saved to localStorage. Can also run as an overlay over Pause. */
export class SettingsScene extends Phaser.Scene {
  private back = 'Title';
  private overlay = false;

  constructor() {
    super('Settings');
  }

  init(data: { back?: string; overlay?: boolean }): void {
    this.back = data.back ?? 'Title';
    this.overlay = !!data.overlay;
  }

  create(): void {
    if (!this.overlay) setCurrentScene('Settings');
    fadeIn(this);
    const bg = this.add.graphics();
    bg.fillStyle(0x05080c, this.overlay ? 0.92 : 1).fillRect(0, 0, GAME_W, GAME_H);
    const panel = this.add.graphics();
    panel.fillStyle(0x121722).fillRoundedRect(GAME_W / 2 - 300, 110, 600, 500, 20);
    panel.lineStyle(2, 0x2a3446).strokeRoundedRect(GAME_W / 2 - 300, 110, 600, 500, 20);
    this.add.text(GAME_W / 2, 160, 'SETTINGS', { fontFamily: FONT, fontSize: '36px', fontStyle: 'bold', color: COL.text }).setOrigin(0.5);
    const sliders: Array<[keyof Settings, string]> = [
      ['master', 'Master volume'],
      ['music', 'Music'],
      ['sfx', 'Sound effects'],
    ];
    sliders.forEach(([k, label], i) => this.slider(240 + i * 64, label, k));
    this.toggle(436, 'Screen shake', 'shake');
    this.toggle(496, 'Engineering overlay (F1)', 'overlay');
    button(this, GAME_W / 2 - 130, 572, 'FULLSCREEN', () => this.scale.toggleFullscreen(), { w: 220, h: 44, size: 17 });
    button(this, GAME_W / 2 + 130, 572, 'DONE', () => this.close(), { primary: true, w: 220, h: 44, size: 18 });
    this.input.keyboard!.on('keydown-ESC', () => this.close());
  }

  private close(): void {
    saveSettings();
    if (this.overlay) {
      this.scene.stop();
      this.scene.resume(this.back);
    } else goTo(this, this.back);
  }

  private slider(y: number, label: string, key: keyof Settings): void {
    const x0 = GAME_W / 2 - 60, w = 300;
    this.add.text(GAME_W / 2 - 260, y, label, { fontFamily: FONT, fontSize: '18px', color: COL.text }).setOrigin(0, 0.5);
    const g = this.add.graphics();
    const val = this.add.text(x0 + w + 20, y, '', { fontFamily: FONT, fontSize: '16px', color: COL.muted }).setOrigin(0, 0.5);
    const draw = () => {
      const v = settings[key] as number;
      g.clear();
      g.fillStyle(0x1a2130).fillRoundedRect(x0, y - 5, w, 10, 5);
      g.fillStyle(COL.accentN).fillRoundedRect(x0, y - 5, Math.max(10, w * v), 10, 5);
      g.fillStyle(0xe8eef7).fillCircle(x0 + w * v, y, 11);
      val.setText(`${Math.round(v * 100)}%`);
    };
    draw();
    const zone = this.add.zone(x0 + w / 2, y, w + 24, 36).setInteractive({ useHandCursor: true, draggable: true });
    const set = (px: number) => {
      (settings[key] as number) = Phaser.Math.Clamp((px - x0) / w, 0, 1);
      audio.applyVolumes();
      draw();
    };
    zone.on('pointerdown', (p: Phaser.Input.Pointer) => set(p.x));
    zone.on('drag', (p: Phaser.Input.Pointer) => set(p.x));
    zone.on('pointerup', () => audio.play('click'));
  }

  private toggle(y: number, label: string, key: keyof Settings): void {
    this.add.text(GAME_W / 2 - 260, y, label, { fontFamily: FONT, fontSize: '18px', color: COL.text }).setOrigin(0, 0.5);
    const g = this.add.graphics();
    const x = GAME_W / 2 + 180;
    const draw = () => {
      const on = settings[key] as boolean;
      g.clear();
      g.fillStyle(on ? COL.accentN : 0x2a3446).fillRoundedRect(x, y - 14, 56, 28, 14);
      g.fillStyle(0xffffff).fillCircle(on ? x + 42 : x + 14, y, 11);
    };
    draw();
    this.add
      .zone(x + 28, y, 70, 36)
      .setInteractive({ useHandCursor: true })
      .on('pointerdown', () => {
        (settings[key] as boolean) = !settings[key];
        audio.play('click');
        draw();
      });
  }
}
