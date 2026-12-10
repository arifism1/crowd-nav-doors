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
