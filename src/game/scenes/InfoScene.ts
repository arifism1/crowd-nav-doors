import Phaser from 'phaser';
import { COL, FONT, GAME_H, GAME_W, MONO } from '../config';
import { button, fadeIn, goTo, setCurrentScene } from '../ui';

const HOW: Array<[string, string]> = [
  ['GOAL', 'Waves pour in from the left and march on the reactor core. Survive every wave; stars for core HP left.'],
  ['BUILD', '1 Gatling · 2 Mortar · 3 Tesla · 4 Barricade (R rotates). Turrets and barricades are solid: the crowd re-routes around them live.'],
  ['SHUTTERS', 'Q / W / E or tap a doorway to slam a shutter (costs energy). The horde re-routes to the open doors. Holding builds heat — overheat forces it open.'],
  ['ENEMIES', 'Runners are fast, Grunts are tough, Swarmers come in clouds, Brutes ignore and smash barricades.'],
  ['ECONOMY', 'Kills drop scrap. SPACE calls a wave early for bonus scrap. Click a turret to upgrade [U] or sell [X].'],
  ['TOOLS', 'Hold SHIFT to scan the flow field and the routes the crowd will take. While placing, the green dashes show the new route.'],
  ['MORE', 'T toggles 2x speed · Esc/P pause · F1 engineering overlay (nav cost, flow field) · M mute.'],
];

const CREDITS: string[] = [
  'Design, code, art and audio: original work for this project.',
  'Art: procedural Canvas2D sprites drawn at boot (no external images).',
  'Audio: synthesized at runtime with the Web Audio API (no samples).',
  'Engine: Phaser 3.90 (MIT) · Build: Vite, TypeScript.',
  'Navigation: incremental Dijkstra flow field + local avoidance,',
  'chosen by seeded benchmarks (see the repository README).',
  '',
  'Built with Claude Code assistance.',
];

/** How to play / Credits. */
export class InfoScene extends Phaser.Scene {
  constructor() {
    super('Info');
  }

  create(data: { page: 'how' | 'credits' }): void {
    setCurrentScene(data.page === 'how' ? 'HowTo' : 'Credits');
    fadeIn(this);
    const bg = this.add.graphics();
    bg.fillGradientStyle(0x0b0e14, 0x0b0e14, 0x101826, 0x101826, 1).fillRect(0, 0, GAME_W, GAME_H);
    this.add
      .text(GAME_W / 2, 70, data.page === 'how' ? 'HOW TO PLAY' : 'CREDITS', { fontFamily: FONT, fontSize: '40px', fontStyle: 'bold', color: COL.text, padding: { x: 24, y: 24 } })
      .setOrigin(0.5)
      .setShadow(0, 0, 'rgba(56,214,255,0.5)', 16, true, true);
    if (data.page === 'how') {
      HOW.forEach(([h, body], i) => {
        const y = 140 + i * 68;
        const a = this.add.text(170, y, h, { fontFamily: MONO, fontSize: '15px', fontStyle: 'bold', color: COL.accent }).setOrigin(0, 0);
        const b = this.add.text(320, y, body, { fontFamily: FONT, fontSize: '17px', color: COL.text, wordWrap: { width: 800 }, lineSpacing: 4 }).setOrigin(0, 0);
        for (const t of [a, b]) {
          t.setAlpha(0);
          this.tweens.add({ targets: t, alpha: 1, x: t.x + 10, duration: 300, delay: 60 * i });
        }
      });
    } else {
      CREDITS.forEach((line, i) => this.add.text(GAME_W / 2, 170 + i * 40, line, { fontFamily: FONT, fontSize: '19px', color: i === CREDITS.length - 1 ? COL.accent : COL.text }).setOrigin(0.5));
    }
    button(this, GAME_W / 2, GAME_H - 56, 'BACK', () => goTo(this, 'Title'), { w: 200, h: 46, size: 18 });
    this.input.keyboard!.on('keydown-ESC', () => goTo(this, 'Title'));
    this.input.keyboard!.on('keydown-ENTER', () => goTo(this, 'Title'));
  }
}
