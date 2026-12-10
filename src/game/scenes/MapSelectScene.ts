import Phaser from 'phaser';
import { MAPS } from '../../sim/game/defs';
import { COL, FONT, GAME_H, GAME_W } from '../config';
import { getProgress } from '../settings';
import { GameSim } from '../../sim/game/GameSim';
import { bakeMapTexture } from '../SimView';
import { button, fadeIn, goTo, setCurrentScene } from '../ui';


export class MapSelectScene extends Phaser.Scene {
  constructor() {
    super('MapSelect');
  }

  create(): void {
    setCurrentScene('MapSelect');
    fadeIn(this);
    const bg = this.add.graphics();
    bg.fillGradientStyle(0x0b0e14, 0x0b0e14, 0x101826, 0x101826, 1);
    bg.fillRect(0, 0, GAME_W, GAME_H);
    for (let x = 0; x < GAME_W; x += 32) bg.lineStyle(1, 0x182030, 0.6).lineBetween(x, 0, x, GAME_H);
    for (let y = 0; y < GAME_H; y += 32) bg.lineStyle(1, 0x182030, 0.6).lineBetween(0, y, GAME_W, y);
    this.add.text(GAME_W / 2, 84, 'CHOOSE A SECTOR', { fontFamily: FONT, fontSize: '40px', fontStyle: 'bold', color: COL.text, padding: { x: 24, y: 24 } }).setOrigin(0.5).setShadow(0, 0, 'rgba(56,214,255,0.5)', 16, true, true);
    for (const m of MAPS) bakeMapTexture(this, new GameSim(m, 1));
    const prog = getProgress();
    const cards = MAPS.map((m, i) => ({ id: m.id, name: m.name, blurb: m.blurb, locked: false, endless: !!m.endless, tag: m.endless ? 'ENDLESS' : `SECTOR ${i + 1}` }));
    cards.forEach((c, i) => {
      const x = GAME_W / 2 + (i - 1.5) * 300, y = 360;
      const card = this.add.container(x, y + 30).setAlpha(0);
      const g = this.add.graphics();
      g.fillStyle(0x000000, 0.4).fillRoundedRect(-140 + 4, -190 + 6, 280, 380, 18);
      g.fillStyle(c.endless ? 0x1d1630 : 0x162033).fillRoundedRect(-140, -190, 280, 380, 18);
      g.lineStyle(2, c.endless ? 0xb070ff : 0x38d6ff, 1).strokeRoundedRect(-140, -190, 280, 380, 18);
      card.add(g);
      if (!c.locked) {
        const thumb = this.add.image(0, -80, `map_${c.id}`);
        if (this.textures.exists(`map_${c.id}`)) thumb.setDisplaySize(248, 155);
        else thumb.setVisible(false);
        card.add(thumb);
      } else {
        card.add(this.add.text(0, -80, 'LOCKED', { fontFamily: FONT, fontSize: '28px', fontStyle: 'bold', color: '#3a4558' }).setOrigin(0.5));
      }
      card.add(this.add.text(0, -174, c.tag, { fontFamily: FONT, fontSize: '12px', fontStyle: 'bold', color: COL.muted }).setOrigin(0.5));
      card.add(this.add.text(0, 30, c.name, { fontFamily: FONT, fontSize: '28px', fontStyle: 'bold', color: c.locked ? '#5b667a' : COL.text }).setOrigin(0.5));
      card.add(this.add.text(0, 72, c.blurb, { fontFamily: FONT, fontSize: '15px', color: COL.muted, align: 'center', wordWrap: { width: 240 } }).setOrigin(0.5));
      if (!c.locked) {
        if (c.endless) card.add(this.add.text(0, 122, `BEST: ${prog[c.id]?.bestWave ?? 0} WAVES`, { fontFamily: FONT, fontSize: '16px', fontStyle: 'bold', color: COL.scrap }).setOrigin(0.5));
        else {
          const stars = prog[c.id]?.stars ?? 0;
          for (let k = 0; k < 3; k++) card.add(this.add.image(-40 + k * 40, 122, k < stars ? 'star' : 'starEmpty').setScale(0.6));
        }
        const b = button(this, 0, 166, 'DEPLOY', () => goTo(this, 'Game', { mapId: c.id }), { primary: true, w: 200, h: 44, size: 20 });
        card.add(b);
      }
      this.tweens.add({ targets: card, y, alpha: 1, duration: 420, delay: 80 * i, ease: 'Cubic.easeOut' });
    });
    button(this, 120, GAME_H - 50, '← BACK', () => goTo(this, 'Title'), { w: 160, h: 42, size: 18 });
    const kb = this.input.keyboard!;
    kb.on('keydown-ENTER', () => goTo(this, 'Game', { mapId: MAPS[0].id }));
    kb.on('keydown-SPACE', () => goTo(this, 'Game', { mapId: MAPS[0].id }));
    kb.on('keydown-ESC', () => goTo(this, 'Title'));
  }
}
