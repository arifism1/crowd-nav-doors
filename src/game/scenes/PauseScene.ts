import Phaser from 'phaser';
import { COL, FONT, GAME_H, GAME_W } from '../config';
import { button } from '../ui';

/** Overlay on top of a paused Game scene. */
export class PauseScene extends Phaser.Scene {
  constructor() {
    super('Pause');
  }

  create(data: { mapId: string }): void {
    window.__game.paused = true;
    const g = this.add.graphics();
    g.fillStyle(0x05080c, 0.78).fillRect(0, 0, GAME_W, GAME_H);
    const t = this.add.text(GAME_W / 2, 200, 'PAUSED', { fontFamily: FONT, fontSize: '64px', fontStyle: 'bold', color: COL.text, padding: { x: 30, y: 30 } }).setOrigin(0.5);
    t.setShadow(0, 0, 'rgba(56,214,255,0.6)', 20, true, true);
    const resume = () => {
      window.__game.paused = false;
      this.scene.stop();
      this.scene.resume('Game');
    };
    button(this, GAME_W / 2, 320, 'RESUME', resume, { primary: true });
    button(this, GAME_W / 2, 390, 'RESTART', () => {
      window.__game.paused = false;
      this.scene.stop();
      this.scene.get('Game').scene.restart({ mapId: data.mapId });
    });
    button(this, GAME_W / 2, 460, 'SETTINGS', () => {
      this.scene.pause();
      this.scene.launch('Settings', { back: 'Pause', overlay: true });
    });
    button(this, GAME_W / 2, 530, 'QUIT TO TITLE', () => {
      window.__game.paused = false;
      this.scene.stop('Game');
      this.scene.start('Title');
    });
    const kb = this.input.keyboard!;
    kb.on('keydown-ESC', resume);
    kb.on('keydown-P', resume);
  }
}
