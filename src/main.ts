import Phaser from 'phaser';
import { CrowdScene, GAME_H, GAME_W } from './game/CrowdScene';

new Phaser.Game({
  type: Phaser.AUTO,
  parent: 'app',
  width: GAME_W,
  height: GAME_H,
  backgroundColor: '#0d1117',
  banner: false,
  scene: CrowdScene,
  scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH },
});
