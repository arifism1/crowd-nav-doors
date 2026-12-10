import Phaser from 'phaser';
import type { GameStats } from '../../sim/game/GameSim';
import { audio } from '../audio';
import { COL, FONT, GAME_H, GAME_W, MONO } from '../config';
import { addToBoard, boardRank, getProgress, leaderboard } from '../settings';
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
  daily?: boolean;
  seed?: number;
}

export class EndScene extends Phaser.Scene {
  private typing = false;

  constructor() {
    super('End');
  }

  create(d: EndData): void {
    setCurrentScene('End');
    audio.setMode('title');
    fadeIn(this);
    this.typing = false;
    const bg = this.add.graphics();
    bg.fillGradientStyle(0x05080c, 0x05080c, d.won ? 0x0c2030 : 0x2a0c14, d.won ? 0x0c2030 : 0x2a0c14, 1);
    bg.fillRect(0, 0, GAME_W, GAME_H);
    const color = d.won ? COL.good : COL.bad;
    const title = this.add.text(GAME_W / 2, 110, d.won ? 'SECTOR HELD' : 'CORE BREACHED', { fontFamily: FONT, fontSize: '72px', fontStyle: 'bold', color, padding: { x: 30, y: 30 } }).setOrigin(0.5);
    title.setShadow(0, 0, color, 24, true, true).setScale(0.7).setAlpha(0);
    this.tweens.add({ targets: title, scale: 1, alpha: 1, duration: 420, ease: 'Back.easeOut' });
    const survived = d.wave - 1;
    this.add
      .text(GAME_W / 2, 174, d.endless ? `${d.daily ? 'Daily run · ' : ''}Survived ${survived} waves` : d.won ? `All ${d.total} waves repelled` : `Fell on wave ${d.wave} of ${d.total}`, { fontFamily: FONT, fontSize: '20px', color: COL.muted })
      .setOrigin(0.5);
    // Stars stamp in one by one.
    if (d.won) {
      for (let k = 0; k < 3; k++) {
        const on = k < d.stars;
        const st = this.add.image(GAME_W / 2 - 70 + k * 70, 236, on ? 'star' : 'starEmpty').setScale(3).setAlpha(0);
        this.tweens.add({
          targets: st,
          scale: 1.1,
          alpha: 1,
          duration: 260,
          delay: 500 + k * 380,
          ease: 'Cubic.easeIn',
          onComplete: () => {
            if (on) {
              audio.play('thunk');
              this.cameras.main.shake(90, 0.006);
              const ring = this.add.image(st.x, st.y, 'ring').setTint(0xffd166).setScale(0.3).setBlendMode(Phaser.BlendModes.ADD);
              this.tweens.add({ targets: ring, scale: 1.6, alpha: 0, duration: 400, onComplete: () => ring.destroy() });
            }
          },
        });
      }
    }
    // Stats count up.
    const time = `${Math.floor(d.stats.timeS / 60)}:${String(Math.floor(d.stats.timeS % 60)).padStart(2, '0')}`;
    const rows: Array<[string, number | string, string]> = [
      ['Core integrity', Math.ceil(d.coreHp), '%'],
      ['Hostiles destroyed', d.stats.kills, ''],
      ['Leaks into the core', d.stats.leaks, ''],
      ['Scrap earned', d.stats.scrapEarned, ''],
      ['Turrets built / upgrades', `${d.stats.turretsBuilt} / ${d.stats.upgrades}`, ''],
      ['Barricades dropped / smashed', `${d.stats.barricadesBuilt} / ${d.stats.barricadesSmashed}`, ''],
      ['Shutter slams', d.stats.slams, ''],
      ['Time', time, ''],
    ];
    const left = d.endless ? GAME_W / 2 - 290 : GAME_W / 2;
    const panel = this.add.graphics();
    panel.fillStyle(0x121722, 0.92).fillRoundedRect(left - 260, 290, 520, 270, 16);
    panel.lineStyle(2, 0x2a3446).strokeRoundedRect(left - 260, 290, 520, 270, 16);
    rows.forEach(([k, v, unit], i) => {
      const y = 320 + i * 30;
      const a = this.add.text(left - 230, y, k, { fontFamily: FONT, fontSize: '17px', color: COL.muted }).setOrigin(0, 0.5).setAlpha(0);
      const b = this.add.text(left + 230, y, typeof v === 'number' ? `0${unit}` : v, { fontFamily: MONO, fontSize: '17px', color: COL.text }).setOrigin(1, 0.5).setAlpha(0);
      this.tweens.add({ targets: [a, b], alpha: 1, duration: 250, delay: 200 + i * 70 });
      if (typeof v === 'number') {
        const c = { n: 0 };
        this.tweens.add({ targets: c, n: v, duration: 900, delay: 300 + i * 70, ease: 'Cubic.easeOut', onUpdate: () => b.setText(`${Math.round(c.n)}${unit}`) });
      }
    });
    const prog = getProgress()[d.mapId];
    if (!d.endless) {
      const bestLine = d.best ? 'NEW PERSONAL BEST' : prog && prog.stars > 0 ? `Best: ${prog.stars}★ · core ${Math.ceil(prog.bestHp)}%` : '';
      if (bestLine) this.add.text(GAME_W / 2, 588, bestLine, { fontFamily: FONT, fontSize: '16px', fontStyle: 'bold', color: d.best ? COL.scrap : COL.muted }).setOrigin(0.5);
    } else this.leaderboard(d, survived);
    button(this, GAME_W / 2 - 200, 652, 'RETRY  [R]', () => this.retry(d), { primary: true, w: 220, h: 50, size: 19 });
    button(this, GAME_W / 2 + 40, 652, 'SECTORS', () => goTo(this, 'MapSelect'), { w: 200, h: 50, size: 18 });
    button(this, GAME_W / 2 + 250, 652, 'TITLE', () => goTo(this, 'Title'), { w: 160, h: 50, size: 18 });
    const kb = this.input.keyboard!;
    kb.on('keydown-R', () => !this.typing && this.retry(d));
    kb.on('keydown-ENTER', () => !this.typing && this.retry(d));
    kb.on('keydown-ESC', () => !this.typing && goTo(this, 'Title'));
  }

  private retry(d: EndData): void {
    goTo(this, 'Game', { mapId: d.mapId, seed: d.daily ? d.seed : undefined, daily: d.daily });
  }

  /** Endless: local top 10 (separate board per daily seed) with 3-letter initials entry. */
  private leaderboard(d: EndData, survived: number): void {
    const board = d.daily ? `daily-${d.seed}` : 'endless';
    const x = GAME_W / 2 + 290;
    const panel = this.add.graphics();
    panel.fillStyle(0x121722, 0.92).fillRoundedRect(x - 230, 290, 460, 300, 16);
    panel.lineStyle(2, 0xb070ff).strokeRoundedRect(x - 230, 290, 460, 300, 16);
    this.add.text(x, 312, d.daily ? `DAILY ${d.seed} · TOP 10` : 'ENDLESS · TOP 10', { fontFamily: FONT, fontSize: '15px', fontStyle: 'bold', color: '#c9a2ff' }).setOrigin(0.5);
    const lines: Phaser.GameObjects.Text[] = [];
    for (let k = 0; k < 10; k++) lines.push(this.add.text(x - 200, 340 + k * 24, '', { fontFamily: MONO, fontSize: '15px', color: COL.text }).setOrigin(0, 0.5));
    const render = (pending?: { rank: number; name: string }) => {
      const list = leaderboard(board).map((e) => ({ ...e }));
      if (pending) list.splice(pending.rank, 0, { name: pending.name.padEnd(3, '_'), wave: survived, kills: d.stats.kills, date: '' });
      lines.forEach((t, k) => {
        const e = list[k];
        t.setText(e ? `${String(k + 1).padStart(2)}. ${e.name.padEnd(4)} wave ${String(e.wave).padStart(3)}  ${String(e.kills).padStart(5)} kills` : `${String(k + 1).padStart(2)}. ---`);
        t.setColor(pending && k === pending.rank ? COL.scrap : COL.text);
      });
    };
    const rank = boardRank(board, survived, d.stats.kills);
    if (rank < 0 || survived <= 0) {
      render();
      return;
    }
    this.typing = true;
    let name = '';
    const prompt = this.add.text(x, 600, 'NEW HIGH SCORE — type your initials, ENTER to save', { fontFamily: FONT, fontSize: '14px', color: COL.scrap }).setOrigin(0.5);
    render({ rank, name });
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key === 'Enter') {
        addToBoard(board, { name: (name || 'YOU').toUpperCase(), wave: survived, kills: d.stats.kills, date: new Date().toISOString() });
        this.input.keyboard!.off('keydown', onKey);
        prompt.setText('Saved.');
        render();
        this.time.delayedCall(200, () => (this.typing = false));
        audio.play('build');
      } else if (ev.key === 'Backspace') name = name.slice(0, -1);
      else if (/^[a-z0-9]$/i.test(ev.key) && name.length < 3) {
        name += ev.key.toUpperCase();
        audio.play('click');
      }
      if (this.typing) render({ rank, name });
    };
    this.input.keyboard!.on('keydown', onKey);
  }
}
