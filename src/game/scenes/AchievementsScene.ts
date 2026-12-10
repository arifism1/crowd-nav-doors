import Phaser from 'phaser';
import { ACHIEVEMENTS } from '../../sim/game/achievements';
import { COL, FONT, GAME_H, GAME_W } from '../config';
import { achievements } from '../settings';
import { button, fadeIn, goTo, setCurrentScene } from '../ui';

export class AchievementsScene extends Phaser.Scene {
  constructor() {
    super('Achievements');
  }

  create(): void {
    setCurrentScene('Achievements');
    fadeIn(this);
    const got = achievements();
    const bg = this.add.graphics();
    bg.fillGradientStyle(0x0b0e14, 0x0b0e14, 0x101826, 0x101826, 1).fillRect(0, 0, GAME_W, GAME_H);
    const n = ACHIEVEMENTS.filter((a) => a.id in got).length;
    this.add
      .text(GAME_W / 2, 64, 'ACHIEVEMENTS', { fontFamily: FONT, fontSize: '40px', fontStyle: 'bold', color: COL.text, padding: { x: 24, y: 24 } })
      .setOrigin(0.5)
      .setShadow(0, 0, 'rgba(255,209,102,0.5)', 16, true, true);
    this.add.text(GAME_W / 2, 108, `${n} / ${ACHIEVEMENTS.length} unlocked`, { fontFamily: FONT, fontSize: '16px', color: COL.scrap }).setOrigin(0.5);
    ACHIEVEMENTS.forEach((a, i) => {
      const col = i % 3, row = Math.floor(i / 3);
      const x = GAME_W / 2 + (col - 1) * 400, y = 172 + row * 104;
      const on = a.id in got;
      const c = this.add.container(x, y + 20).setAlpha(0);
      const g = this.add.graphics();
      g.fillStyle(on ? 0x1c2638 : 0x121722).fillRoundedRect(-185, -40, 370, 84, 12);
      g.lineStyle(2, on ? 0xffd166 : 0x222a38).strokeRoundedRect(-185, -40, 370, 84, 12);
      c.add(g);
      c.add(this.add.image(-150, 2, on ? 'star' : 'starEmpty').setScale(0.75));
      c.add(this.add.text(-115, -14, a.name, { fontFamily: FONT, fontSize: '18px', fontStyle: 'bold', color: on ? COL.text : '#5b667a' }).setOrigin(0, 0.5));
      c.add(this.add.text(-115, 12, a.desc, { fontFamily: FONT, fontSize: '13px', color: on ? COL.muted : '#4a5468', wordWrap: { width: 285 } }).setOrigin(0, 0.5));
      this.tweens.add({ targets: c, y, alpha: 1, duration: 300, delay: 40 * i, ease: 'Cubic.easeOut' });
    });
    button(this, GAME_W / 2, GAME_H - 44, 'BACK', () => goTo(this, 'Title'), { w: 200, h: 44, size: 18 });
    this.input.keyboard!.on('keydown-ESC', () => goTo(this, 'Title'));
  }
}
