import Phaser from 'phaser';
import { COL, FONT, GAME_H, GAME_W } from '../config';
import { textureJobs } from '../textures';
import { setCurrentScene } from '../ui';

/** Generates all procedural textures a few per frame, with a real progress bar. */
export class BootScene extends Phaser.Scene {
  private jobs: Array<() => void> = [];
  private done = 0;
  private leaving = false;
  private bar!: Phaser.GameObjects.Graphics;
  private label!: Phaser.GameObjects.Text;

  constructor() {
    super('Boot');
  }

  create(): void {
    setCurrentScene('Boot');
    this.jobs = textureJobs(this);
    this.add.text(GAME_W / 2, GAME_H / 2 - 40, 'SHUTTER SIEGE', { fontFamily: FONT, fontSize: '28px', fontStyle: 'bold', color: COL.text }).setOrigin(0.5).setAlpha(0.85);
    this.bar = this.add.graphics();
    this.label = this.add.text(GAME_W / 2, GAME_H / 2 + 34, '', { fontFamily: FONT, fontSize: '14px', color: COL.muted }).setOrigin(0.5);
  }

  update(): void {
    if (this.leaving) return;
    for (let k = 0; k < 3 && this.done < this.jobs.length; k++) this.jobs[this.done++]();
    const p = this.done / this.jobs.length;
    const w = 420, x = GAME_W / 2 - w / 2, y = GAME_H / 2;
    this.bar.clear();
    this.bar.fillStyle(0x1a2130).fillRoundedRect(x, y, w, 10, 5);
    this.bar.fillStyle(COL.accentN).fillRoundedRect(x, y, Math.max(10, w * p), 10, 5);
    this.label.setText(`Forging shutters… ${Math.round(p * 100)}%`);
    if (this.done >= this.jobs.length) {
      const q = new URLSearchParams(window.location.search);
      const play = q.get('play');
      const attract = q.get('attract') === '1';
      this.cameras.main.fadeOut(200, 5, 8, 12);
      this.cameras.main.once(Phaser.Cameras.Scene2D.Events.FADE_OUT_COMPLETE, () =>
        attract ? this.scene.start('Game', { mapId: play ?? 'twin-gates', attract: true }) : this.scene.start(play ? 'Game' : 'Title', play ? { mapId: play } : undefined),
      );
      this.leaving = true;
    }
  }
}
