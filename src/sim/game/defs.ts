import { createLevel, Grid } from '../grid';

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
  brute: { name: 'Brute', hp: 340, speed: 2.6, radius: 0.44, scrap: 18, coreDamage: 20 },
  swarmer: { name: 'Swarmer', hp: 10, speed: 5.4, radius: 0.22, scrap: 1, coreDamage: 2 },
};

/** Brutes walk through barricades (their own flow field ignores them) and smash them on contact. */
export const BRUTE_SMASH_DPS = 90;

export type TurretKind = 'gatling' | 'mortar' | 'tesla';

export interface TurretDef {
  name: string;
  blurb: string;
  cost: number;
  range: number; // tiles
  minRange: number;
  cooldownS: number;
  damage: number;
  splash: number; // mortar blast radius (tiles)
  flightS: number; // mortar shell flight time
  chain: number; // tesla: max targets
  chainRange: number;
  slowS: number; // tesla slow duration
  upgrade: [number, number]; // cost to reach level 2 and 3
}

export const TURRETS: Record<TurretKind, TurretDef> = {
  gatling: { name: 'Gatling', blurb: 'Fast single-target fire', cost: 40, range: 4.6, minRange: 0, cooldownS: 0.16, damage: 7, splash: 0, flightS: 0, chain: 0, chainRange: 0, slowS: 0, upgrade: [35, 60] },
  mortar: { name: 'Mortar', blurb: 'Slow shells, big splash', cost: 70, range: 7.5, minRange: 2, cooldownS: 1.7, damage: 42, splash: 1.7, flightS: 0.75, chain: 0, chainRange: 0, slowS: 0, upgrade: [55, 90] },
  tesla: { name: 'Tesla', blurb: 'Chains and slows crowds', cost: 60, range: 3.8, minRange: 0, cooldownS: 0.75, damage: 15, splash: 0, flightS: 0, chain: 4, chainRange: 2.3, slowS: 1.2, upgrade: [45, 75] },
};

export const TURRET_LEVEL = {
  damage: [1, 1.6, 2.4],
  range: [0, 0.5, 1.0],
  cooldown: [1, 0.9, 0.8],
};
export const SELL_REFUND = 0.7;
export const SLOW_FACTOR = 0.55;

export const BARRICADE = { cost: 10, hp: 200, length: 3 };

export const ECONOMY = {
  startScrap: 120,
  waveClearBonus: 20,
  waveBonusPerWave: 4,
  earlyCallBonusPerS: 2,
};

export const SHUTTER = {
  energyMax: 100,
  energyRegenPerS: 8,
  reslamDelayS: 3, // a door that was just opened cannot be slammed again for this long
  slamCost: 25,
  heatPerS: 24, // while closed
  coolPerS: 16, // while open
  unlockBelow: 35, // an overheated door stays forced open until it cools below this
};

export const CORE_MAX_HP = 100;
/** No building within this many tiles of the core's centre: defend forward, at the doors. */
export const CORE_NO_BUILD_R = 5.5;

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
  /** Tiles with x < noBuildX are the spawn strip. */
  noBuildX: number;
  /** Endless: waves are generated (see endlessWave) and never run out. */
  endless?: boolean;
  /** Tutorial tips are tied to the first waves of the first map. */
  tutorial?: boolean;
  /** Overrides ECONOMY.startScrap. */
  startScrap?: number;
  /** Turrets that only become available from a given wave (the tutorial teaches the Gatling first). */
  turretUnlockWave?: Partial<Record<TurretKind, number>>;
  /** Total stars (across all sectors) needed to unlock this map. */
  unlockStars?: number;
}

const g = (kind: EnemyKind, count: number, intervalS: number, delayS = 0): WaveGroup => ({ kind, count, intervalS, delayS });

interface LevelSpec {
  walls: Array<[number, number, number, number]>; // x0, y0, x1, y1 inclusive
  /** Vertical dividing walls (2 thick) at x with door gaps [y0, y1]. */
  dividers: Array<{ x: number; doors: Array<[number, number]> }>;
}

function levelFrom(spec: LevelSpec): Grid {
  const W = 64, H = 40;
  const grid = new Grid(W, H, 60);
  grid.fillWall(0, 0, W - 1, 0);
  grid.fillWall(0, H - 1, W - 1, H - 1);
  grid.fillWall(0, 0, 0, H - 1);
  grid.fillWall(W - 1, 0, W - 1, H - 1);
  for (const d of spec.dividers) {
    for (let y = 1; y < H - 1; y++) {
      if (!d.doors.some(([a, b]) => y >= a && y <= b)) {
        grid.setWall(d.x, y);
        grid.setWall(d.x + 1, y);
      }
    }
  }
  for (const [x0, y0, x1, y1] of spec.walls) grid.fillWall(x0, y0, x1, y1);
  for (const d of spec.dividers) {
    for (const [a, b] of d.doors) {
      const tiles: number[] = [];
      for (let y = a; y <= b; y++) for (let x = d.x; x <= d.x + 1; x++) tiles.push(grid.idx(x, y));
      const door = grid.addDoor(tiles, 0);
      door.manual = true;
    }
  }
  return grid;
}

/** Endless waves: a rotating mix that grows in count; enemy HP also scales (see endlessHpScale). */
export function endlessWave(n: number): WaveGroup[] {
  const k = n - 1;
  const groups: WaveGroup[] = [g('grunt', 6 + 2 * k, Math.max(0.25, 0.9 - 0.04 * k))];
  if (n >= 2) groups.push(g('runner', 6 + 3 * k, Math.max(0.12, 0.45 - 0.02 * k), 3));
  if (n >= 4) groups.push(g('swarmer', 10 + 4 * k, 0.12, 6));
  if (n >= 5) groups.push(g('brute', 1 + Math.floor((n - 5) / 2), 3, 2));
  return groups;
}
export const endlessHpScale = (n: number): number => 1 + 0.1 * Math.max(0, n - 3);

const TWIN_GATES_WAVES: WaveGroup[][] = [
  [g('grunt', 5, 1.6)],
  [g('grunt', 8, 1.1), g('runner', 4, 0.8, 6)],
  [g('runner', 8, 0.6), g('grunt', 5, 1.1, 3)],
  [g('grunt', 10, 0.8), g('swarmer', 12, 0.18, 6), g('runner', 8, 0.45, 10)],
  [g('brute', 1, 1), g('grunt', 14, 0.6, 2), g('runner', 14, 0.35, 8)],
  [g('swarmer', 30, 0.12), g('grunt', 16, 0.5, 3), g('runner', 12, 0.3, 9)],
  [g('brute', 2, 3.0), g('runner', 28, 0.2, 2), g('grunt', 16, 0.45, 6)],
  [g('brute', 3, 2.5), g('grunt', 22, 0.35, 2), g('swarmer', 30, 0.1, 8), g('runner', 24, 0.18, 12)],
];

const twinGates = (): Grid => {
  const grid = createLevel();
  for (const d of grid.doors) d.manual = true;
  return grid;
};

export const MAPS: MapDef[] = [
  {
    id: 'twin-gates',
    name: 'Twin Gates',
    blurb: 'Two shuttered doors, one reactor. Learn to build, bend and slam.',
    build: twinGates,
    core: { x: 54, y: 18, w: 4, h: 4 },
    spawn: { x0: 1, x1: 3, y0: 2, y1: 37 },
    noBuildX: 5,
    tutorial: true,
    startScrap: 150,
    turretUnlockWave: { mortar: 4, tesla: 5 },
    waves: TWIN_GATES_WAVES,
  },
  {
    id: 'gauntlet',
    name: 'The Gauntlet',
    blurb: 'Two walls deep. Hold the outer gates, then the last door.',
    unlockStars: 1,
    build: () =>
      levelFrom({
        dividers: [
          { x: 24, doors: [[7, 9], [30, 32]] },
          { x: 44, doors: [[18, 21]] },
        ],
        walls: [
          [10, 12, 11, 27],
          [32, 6, 33, 15],
          [32, 24, 33, 33],
          [52, 8, 55, 9],
          [52, 30, 55, 31],
        ],
      }),
    core: { x: 55, y: 18, w: 4, h: 4 },
    spawn: { x0: 1, x1: 3, y0: 2, y1: 37 },
    noBuildX: 5,
    waves: [
      [g('grunt', 8, 1.0), g('runner', 6, 0.5, 6)],
      [g('runner', 16, 0.35), g('grunt', 10, 0.7, 4)],
      [g('swarmer', 30, 0.1), g('grunt', 14, 0.5, 3)],
      [g('brute', 2, 2), g('grunt', 18, 0.45, 2), g('runner', 18, 0.25, 7)],
      [g('runner', 36, 0.15), g('swarmer', 30, 0.08, 5), g('grunt', 12, 0.5, 9)],
      [g('brute', 3, 2), g('grunt', 24, 0.35, 1), g('swarmer', 36, 0.08, 8)],
      [g('grunt', 30, 0.25), g('runner', 36, 0.15, 6), g('brute', 3, 2.5, 10)],
      [g('brute', 4, 1.8), g('swarmer', 48, 0.07, 3), g('runner', 36, 0.12, 8), g('grunt', 28, 0.25, 12)],
      [g('brute', 6, 1.5), g('grunt', 34, 0.22, 4), g('runner', 40, 0.1, 10), g('swarmer', 50, 0.07, 14)],
      [g('brute', 8, 1.2), g('grunt', 40, 0.2, 3), g('runner', 44, 0.1, 9), g('swarmer', 60, 0.06, 13)],
    ],
  },
  {
    id: 'crossfire',
    name: 'Crossfire',
    blurb: 'Three doors split the horde. Close one and the others flood.',
    unlockStars: 3,
    startScrap: 200,
    build: () =>
      levelFrom({
        dividers: [{ x: 36, doors: [[5, 7], [18, 21], [32, 34]] }],
        walls: [
          [12, 8, 24, 9],
          [12, 30, 24, 31],
          [20, 16, 21, 23],
          [29, 3, 30, 12],
          [29, 27, 30, 36],
          [46, 10, 49, 11],
          [46, 28, 49, 29],
        ],
      }),
    core: { x: 54, y: 18, w: 4, h: 4 },
    spawn: { x0: 1, x1: 3, y0: 2, y1: 37 },
    noBuildX: 5,
    waves: [
      [g('grunt', 8, 1.1), g('runner', 4, 0.6, 6)],
      [g('runner', 10, 0.5), g('grunt', 6, 0.9, 4)],
      [g('swarmer', 24, 0.12), g('grunt', 12, 0.6, 3)],
      [g('brute', 1, 1), g('grunt', 16, 0.5, 2), g('runner', 16, 0.3, 7)],
      [g('runner', 30, 0.2), g('swarmer', 24, 0.1, 5)],
      [g('brute', 2, 2.5), g('grunt', 20, 0.4, 1), g('swarmer', 30, 0.1, 8)],
      [g('grunt', 26, 0.3), g('runner', 30, 0.18, 6), g('brute', 2, 3, 10)],
      [g('brute', 3, 2), g('swarmer', 40, 0.08, 3), g('runner', 30, 0.15, 8), g('grunt', 24, 0.3, 12)],
      [g('brute', 5, 1.8), g('grunt', 30, 0.25, 4), g('runner', 36, 0.12, 10), g('swarmer', 40, 0.08, 14)],
    ],
  },
  {
    id: 'endless',
    name: 'Endless',
    blurb: 'Twin Gates, no last wave. How long can the core hold?',
    unlockStars: 1,
    build: twinGates,
    core: { x: 54, y: 18, w: 4, h: 4 },
    spawn: { x0: 1, x1: 3, y0: 2, y1: 37 },
    noBuildX: 5,
    endless: true,
    waves: [],
  },
];

export const DOOR_KEYS = ['Q', 'W', 'E'];
