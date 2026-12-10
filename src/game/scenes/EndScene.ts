import Phaser from 'phaser';
import type { GameStats } from '../../sim/game/GameSim';
import { audio } from '../audio';
import { COL, FONT, GAME_H, GAME_W, MONO } from '../config';
import { getProgress } from '../settings';
import { button, fadeIn, goTo, setCurrentScene } from '../ui';

interface EndData {
  mapId: string;
  won: boolean;
  stars: number;
  best: boolean;
  wave: number;
  total: number;
  coreHp: number;
  stats: GameStats;
  endless?: boolean;
}

export class EndScene extends Phaser.Scene {
  constructor() {
    super('End');
  }

  create(d: EndData): void {
    setCurrentScene('End');
    fadeIn(this);
    const bg = this.add.graphics();
    bg.fillGradientStyle(0x05080c, 0x05080c, d.won ? 0x0c2030 : 0x2a0c14, d.won ? 0x0c2030 : 0x2a0c14, 1);
    bg.fillRect(0, 0, GAME_W, GAME_H);
    const color = d.won ? COL.good : COL.bad;
    const title = this.add.text(GAME_W / 2, 120, d.won ? 'SECTOR HELD' : 'CORE BREACHED', { fontFamily: FONT, fontSize: '72px', fontStyle: 'bold', color, padding: { x: 30, y: 30 } }).setOrigin(0.5);
    title.setShadow(0, 0, color, 24, true, true).setScale(0.7).setAlpha(0);
    this.tweens.add({ targets: title, scale: 1, alpha: 1, duration: 420, ease: 'Back.easeOut' });
    this.add.text(GAME_W / 2, 184, d.endless ? `Survived ${d.wave - 1} waves` : d.won ? `All ${d.total} waves repelled` : `Fell on wave ${d.wave} of ${d.total}`, { fontFamily: FONT, fontSize: '20px', color: COL.muted }).setOrigin(0.5);
    if (d.won) {
      for (let k = 0; k < 3; k++) {
        const st = this.add.image(GAME_W / 2 - 70 + k * 70, 250, k < d.stars ? 'star' : 'starEmpty').setScale(0);
        this.tweens.add({
          targets: st,
          scale: 1.1,
          duration: 300,
          delay: 400 + k * 220,
          ease: 'Back.easeOut',
          onStart: () => k < d.stars && audio.play('scrap'),
        });
      }
    }
    const rows: Array<[string, string]> = [
      ['Core integrity', `${Math.ceil(d.coreHp)}%`],
      ['Hostiles destroyed', `${d.stats.kills}`],
      ['Leaks into the core', `${d.stats.leaks}`],
      ['Scrap earned', `${d.stats.scrapEarned}`],
      ['Turrets built', `${d.stats.turretsBuilt}`],
      ['Barricades dropped / smashed', `${d.stats.barricadesBuilt} / ${d.stats.barricadesSmashed}`],
      ['Shutter slams', `${d.stats.slams}`],
      ['Time', `${Math.floor(d.stats.timeS / 60)}:${String(Math.floor(d.stats.timeS % 60)).padStart(2, '0')}`],
    ];
    const panel = this.add.graphics();
    panel.fillStyle(0x121722, 0.92).fillRoundedRect(GAME_W / 2 - 260, 300, 520, 270, 16);
    panel.lineStyle(2, 0x2a3446).strokeRoundedRect(GAME_W / 2 - 260, 300, 520, 270, 16);
    rows.forEach(([k, v], i) => {
      const y = 330 + i * 30;
      const a = this.add.text(GAME_W / 2 - 230, y, k, { fontFamily: FONT, fontSize: '17px', color: COL.muted }).setOrigin(0, 0.5).setAlpha(0);
      const b = this.add.text(GAME_W / 2 + 230, y, v, { fontFamily: MONO, fontSize: '17px', color: COL.text }).setOrigin(1, 0.5).setAlpha(0);
      this.tweens.add({ targets: [a, b], alpha: 1, x: '+=0', duration: 250, delay: 200 + i * 60 });
    });
    const prog = getProgress()[d.mapId];
    const bestLine = d.best ? 'NEW PERSONAL BEST' : d.endless ? `Best: ${prog?.bestWave ?? 0} waves` : prog && prog.stars > 0 ? `Best: ${prog.stars}★ · core ${Math.ceil(prog.bestHp)}%` : '';
    if (bestLine) this.add.text(GAME_W / 2, 596, bestLine, { fontFamily: FONT, fontSize: '16px', fontStyle: 'bold', color: d.best ? COL.scrap : COL.muted }).setOrigin(0.5);
    button(this, GAME_W / 2 - 200, 652, 'RETRY  [R]', () => goTo(this, 'Game', { mapId: d.mapId }), { primary: true, w: 220, h: 50, size: 19 });
    button(this, GAME_W / 2 + 40, 652, 'SECTORS', () => goTo(this, 'MapSelect'), { w: 200, h: 50, size: 18 });
    button(this, GAME_W / 2 + 250, 652, 'TITLE', () => goTo(this, 'Title'), { w: 160, h: 50, size: 18 });
    const kb = this.input.keyboard!;
    kb.on('keydown-R', () => goTo(this, 'Game', { mapId: d.mapId }));
    kb.on('keydown-ENTER', () => goTo(this, 'Game', { mapId: d.mapId }));
    kb.on('keydown-ESC', () => goTo(this, 'Title'));
  }
}
