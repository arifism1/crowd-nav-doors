export interface Settings {
  master: number;
  music: number;
  sfx: number;
  shake: boolean;
  overlay: boolean;
}

const KEY = 'shutter-siege.settings.v1';
const PROGRESS = 'shutter-siege.progress.v1';
const DEFAULTS: Settings = { master: 0.8, music: 0.6, sfx: 0.8, shake: true, overlay: false };

function load(): Settings {
  try {
    return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(KEY) ?? '{}') };
  } catch {
    return { ...DEFAULTS };
  }
}

export const settings: Settings = load();

export function saveSettings(): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(settings));
  } catch {
    /* private mode */
  }
}

export interface MapProgress {
  stars: number;
  bestHp: number;
  bestTimeS: number | null;
  bestWave?: number;
}

export function getProgress(): Record<string, MapProgress> {
  try {
    return JSON.parse(localStorage.getItem(PROGRESS) ?? '{}');
  } catch {
    return {};
  }
}

/** Store a finished run; returns true if it is a new best. */
export function recordRun(mapId: string, won: boolean, stars: number, coreHp: number, timeS: number): boolean {
  const all = getProgress();
  const prev = all[mapId] ?? { stars: 0, bestHp: 0, bestTimeS: null };
  const better = won && (stars > prev.stars || coreHp > prev.bestHp);
  const next: MapProgress = {
    stars: Math.max(prev.stars, won ? stars : 0),
    bestHp: Math.max(prev.bestHp, won ? coreHp : 0),
    bestTimeS: won ? (prev.bestTimeS === null ? timeS : Math.min(prev.bestTimeS, timeS)) : prev.bestTimeS,
  };
  all[mapId] = next;
  try {
    localStorage.setItem(PROGRESS, JSON.stringify(all));
  } catch {
    /* ignore */
  }
  return better;
}

/** Endless: store the best wave reached; returns true if it is a new best. */
export function recordEndless(mapId: string, wave: number): boolean {
  const all = getProgress();
  const prev = all[mapId] ?? { stars: 0, bestHp: 0, bestTimeS: null, bestWave: 0 };
  const better = wave > (prev.bestWave ?? 0);
  all[mapId] = { ...prev, bestWave: Math.max(prev.bestWave ?? 0, wave) };
  try {
    localStorage.setItem(PROGRESS, JSON.stringify(all));
  } catch {
    /* ignore */
  }
  return better;
}

// ---------------------------------------------------------------- achievements & leaderboards

const ACH = 'shutter-siege.achievements.v1';
const BOARD = 'shutter-siege.leaderboard.v1';

function readJson<T>(key: string, fallback: T): T {
  try {
    return { ...fallback, ...JSON.parse(localStorage.getItem(key) ?? '{}') };
  } catch {
    return fallback;
  }
}

function writeJson(key: string, v: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(v));
  } catch {
    /* ignore */
  }
}

export function achievements(): Record<string, string> {
  return readJson<Record<string, string>>(ACH, {});
}

export function hasAchievement(id: string): boolean {
  return id in achievements();
}

export function unlockAchievement(id: string): boolean {
  const all = achievements();
  if (id in all) return false;
  all[id] = new Date().toISOString();
  writeJson(ACH, all);
  return true;
}

export function totalStars(): number {
  return Object.values(getProgress()).reduce((s, p) => s + (p.stars ?? 0), 0);
}

export interface BoardEntry {
  name: string;
  wave: number;
  kills: number;
  date: string;
}

export function leaderboard(board: string): BoardEntry[] {
  return readJson<Record<string, BoardEntry[]>>(BOARD, {})[board] ?? [];
}

/** Rank a result would get (0-based), or -1 if it would not make the top 10. */
export function boardRank(board: string, wave: number, kills: number): number {
  const list = leaderboard(board);
  const i = list.findIndex((e) => wave > e.wave || (wave === e.wave && kills > e.kills));
  if (i >= 0) return i;
  return list.length < 10 ? list.length : -1;
}

export function addToBoard(board: string, entry: BoardEntry): void {
  const all = readJson<Record<string, BoardEntry[]>>(BOARD, {});
  const list = [...(all[board] ?? []), entry].sort((a, b) => b.wave - a.wave || b.kills - a.kills).slice(0, 10);
  all[board] = list;
  writeJson(BOARD, all);
}

export const dailySeed = (): number => {
  const d = new Date();
  return d.getUTCFullYear() * 10000 + (d.getUTCMonth() + 1) * 100 + d.getUTCDate();
};
