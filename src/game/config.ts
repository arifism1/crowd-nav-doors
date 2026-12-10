export const GAME_W = 1280;
export const GAME_H = 720;
export const TILE = 16; // screen px per sim tile
export const RES = 2; // textures are drawn at 2x for crisp full-screen scaling
export const MAP_X = 0;
export const MAP_Y = 40;
export const PANEL_X = 1024;

export const FONT = "'Trebuchet MS', 'Segoe UI', system-ui, -apple-system, sans-serif";
export const MONO = "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace";

export const COL = {
  bg: 0x0b0e14,
  panel: 0x121722,
  panel2: 0x1a2130,
  line: 0x2a3446,
  text: '#e8eef7',
  muted: '#8a96ab',
  accent: '#38d6ff',
  accentN: 0x38d6ff,
  warn: '#ffb020',
  warnN: 0xffb020,
  bad: '#ff4d5e',
  badN: 0xff4d5e,
  good: '#4dff9a',
  goodN: 0x4dff9a,
  scrap: '#ffd166',
};

export const sx = (tileX: number): number => MAP_X + tileX * TILE;
export const sy = (tileY: number): number => MAP_Y + tileY * TILE;
