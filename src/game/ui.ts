import Phaser from 'phaser';
import { audio } from './audio';
import { FONT } from './config';

export interface ButtonOpts {
  w?: number;
  h?: number;
  size?: number;
  primary?: boolean;
  disabled?: boolean;
  sub?: string;
}

/** Rounded neon button with hover lift, click squash and sounds. */
export function button(scene: Phaser.Scene, x: number, y: number, label: string, onClick: () => void, o: ButtonOpts = {}): Phaser.GameObjects.Container {
  const w = o.w ?? 260, h = o.h ?? 52;
  const c = scene.add.container(x, y);
  const g = scene.add.graphics();
  const draw = (hover: boolean) => {
    g.clear();
    const fill = o.disabled ? 0x1a2130 : o.primary ? (hover ? 0x46e0ff : 0x23b8e0) : hover ? 0x263149 : 0x1a2233;
    g.fillStyle(0x000000, 0.35).fillRoundedRect(-w / 2 + 3, -h / 2 + 5, w, h, 12);
    g.fillStyle(fill, 1).fillRoundedRect(-w / 2, -h / 2, w, h, 12);
    g.lineStyle(2, o.disabled ? 0x2a3446 : o.primary ? 0xb8f3ff : hover ? 0x38d6ff : 0x34425c, 1).strokeRoundedRect(-w / 2, -h / 2, w, h, 12);
  };
  draw(false);
  const t = scene.add
    .text(0, o.sub ? -8 : 0, label, { fontFamily: FONT, fontSize: `${o.size ?? 22}px`, fontStyle: 'bold', color: o.disabled ? '#5b667a' : o.primary ? '#06131a' : '#e8eef7' })
    .setOrigin(0.5);
  c.add([g, t]);
  if (o.sub) c.add(scene.add.text(0, 13, o.sub, { fontFamily: FONT, fontSize: '13px', color: o.primary ? '#0b3140' : '#8a96ab' }).setOrigin(0.5));
  c.setSize(w, h);
  if (!o.disabled) {
    c.setInteractive({ useHandCursor: true });
    c.on('pointerover', () => {
      draw(true);
      audio.play('hover');
      scene.tweens.add({ targets: c, scale: 1.04, duration: 120, ease: 'Quad.easeOut' });
    });
    c.on('pointerout', () => {
      draw(false);
      scene.tweens.add({ targets: c, scale: 1, duration: 120, ease: 'Quad.easeOut' });
    });
    c.on('pointerdown', () => {
      audio.unlock();
      audio.play('click');
      scene.tweens.add({ targets: c, scaleX: 0.95, scaleY: 0.92, duration: 60, yoyo: true, onComplete: onClick });
    });
  }
  return c;
}

/** Fade out, then start another scene (which fades in on create). */
export function goTo(scene: Phaser.Scene, key: string, data?: object): void {
  if ((scene as unknown as { _leaving?: boolean })._leaving) return;
  (scene as unknown as { _leaving?: boolean })._leaving = true;
  scene.cameras.main.fadeOut(260, 5, 8, 12);
  scene.cameras.main.once(Phaser.Cameras.Scene2D.Events.FADE_OUT_COMPLETE, () => scene.scene.start(key, data));
}

export function fadeIn(scene: Phaser.Scene): void {
  (scene as unknown as { _leaving?: boolean })._leaving = false;
  scene.cameras.main.fadeIn(320, 5, 8, 12);
}

export function setCurrentScene(key: string): void {
  window.__game.scene = key;
}
