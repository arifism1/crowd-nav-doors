import Phaser from 'phaser';
import { installAudioUnlock } from './game/audio';
import { GAME_H, GAME_W } from './game/config';
import { BootScene } from './game/scenes/BootScene';
import { EndScene } from './game/scenes/EndScene';
import { GameScene } from './game/scenes/GameScene';
import { InfoScene } from './game/scenes/InfoScene';
import { MapSelectScene } from './game/scenes/MapSelectScene';
import { PauseScene } from './game/scenes/PauseScene';
import { SettingsScene } from './game/scenes/SettingsScene';
import { TitleScene } from './game/scenes/TitleScene';
import type { GameSim } from './sim/game/GameSim';

declare global {
  interface Window {
    __game: { frame: number; simFrame: number; scene: string; paused: boolean; sim?: GameSim; autoplay?: (skill?: 'novice' | 'average' | 'expert') => void };
  }
}

window.__game = { frame: 0, simFrame: 0, scene: 'Boot', paused: false };
installAudioUnlock();

const game = new Phaser.Game({
  type: Phaser.AUTO,
  parent: 'app',
  width: GAME_W,
  height: GAME_H,
  backgroundColor: '#0b0e14',
  banner: false,
  antialias: true,
  scene: [BootScene, TitleScene, MapSelectScene, GameScene, PauseScene, SettingsScene, EndScene, InfoScene],
  scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH },
});
game.events.on(Phaser.Core.Events.STEP, () => {
  window.__game.frame++;
});
