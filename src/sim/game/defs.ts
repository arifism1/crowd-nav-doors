import { createLevel, type Grid } from '../grid';

export type EnemyKind = 'runner' | 'grunt' | 'brute' | 'swarmer';

export interface EnemyDef {
  name: string;
  hp: number;
  speed: number; // tiles per second
  radius: number; // tiles
  scrap: number; // reward on kill
  coreDamage: number;
}

export const ENEMIES: Record<EnemyKind, EnemyDef> = {
  runner: { name: 'Runner', hp: 22, speed: 6.2, radius: 0.27, scrap: 3, coreDamage: 4 },
  grunt: { name: 'Grunt', hp: 64, speed: 4.0, radius: 0.33, scrap: 5, coreDamage: 8 },
  brute: { name: 'Brute', hp: 320, speed: 2.6, radius: 0.44, scrap: 18, coreDamage: 20 },
  swarmer: { name: 'Swarmer', hp: 10, speed: 5.4, radius: 0.22, scrap: 1, coreDamage: 2 },
};

export type TurretKind = 'gatling';

export interface TurretDef {
  name: string;
  cost: number;
  range: number; // tiles
  cooldownS: number;
  damage: number;
}

export const TURRETS: Record<TurretKind, TurretDef> = {
  gatling: { name: 'Gatling', cost: 40, range: 4.6, cooldownS: 0.16, damage: 7 },
};

export const BARRICADE = { cost: 10, hp: 200, length: 3 };

export const ECONOMY = {
  startScrap: 110,
  waveClearBonus: 20,
  waveBonusPerWave: 4,
  earlyCallBonusPerS: 2,
};

export const SHUTTER = {
  energyMax: 100,
  energyRegenPerS: 9,
  slamCost: 25,
  heatPerS: 24, // while closed
  coolPerS: 16, // while open
  unlockBelow: 35, // an overheated door stays forced open until it cools below this
};

export const CORE_MAX_HP = 100;

export interface WaveGroup {
  kind: EnemyKind;
  count: number;
  intervalS: number;
  delayS?: number;
}

export interface MapDef {
  id: string;
  name: string;
  blurb: string;
  build(): Grid;
  core: { x: number; y: number; w: number; h: number };
  spawn: { x0: number; x1: number; y0: number; y1: number };
  waves: WaveGroup[][];
  /** Tiles where the player may not build (spawn strip). */
  noBuildX: number;
}

const g = (kind: EnemyKind, count: number, intervalS: number, delayS = 0): WaveGroup => ({ kind, count, intervalS, delayS });

export const MAPS: MapDef[] = [
  {
    id: 'twin-gates',
    name: 'Twin Gates',
    blurb: 'Two shuttered doors, one reactor. Learn to slam, funnel and build.',
    build: () => {
      const grid = createLevel();
      for (const d of grid.doors) d.manual = true;
      return grid;
    },
    core: { x: 54, y: 18, w: 4, h: 4 },
    spawn: { x0: 1, x1: 3, y0: 2, y1: 37 },
    noBuildX: 5,
    waves: [
      [g('grunt', 8, 1.0)],
      [g('runner', 12, 0.45), g('grunt', 4, 1.2, 4)],
      [g('grunt', 14, 0.7), g('runner', 10, 0.4, 5)],
      [g('runner', 24, 0.25), g('grunt', 8, 0.8, 3)],
      [g('grunt', 20, 0.45), g('runner', 16, 0.3, 6)],
      [g('brute', 2, 3.0), g('grunt', 16, 0.6, 1), g('runner', 20, 0.25, 8)],
      [g('runner', 40, 0.15), g('grunt', 20, 0.4, 4)],
      [g('brute', 4, 2.5), g('grunt', 24, 0.35, 2), g('runner', 30, 0.18, 9)],
    ],
  },
];
