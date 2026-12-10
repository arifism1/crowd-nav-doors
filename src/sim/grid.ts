/**
 * Tile grid with static walls, two shuttered doorways and temporary barricades.
 * Every change to tile solidity is collected into a dirty list that the nav strategies consume.
 * All timing is in integer frames (fixed dt 1/60), so shutter timing is exact.
 */
export const FPS = 60;
export const DT = 1 / FPS;

export const SHUTTER_PERIOD_F = 12 * FPS; // a full open/close cycle
export const SHUTTER_CLOSED_F = 4 * FPS; // closed for 4 s of every 12
export const SHUTTER_PHASE_F = 6 * FPS; // door k is offset by k * 6 s, so one door is always open

/** Octile move costs as integers, so incremental and full rebuilds compare exactly. */
export const STRAIGHT = 10;
export const DIAG = 14;
export const INF = 0x3fffffff;

/** 8 neighbour directions: 4 orthogonal first, then diagonals. */
export const DX = [1, -1, 0, 0, 1, 1, -1, -1] as const;
export const DY = [0, 0, 1, -1, 1, -1, 1, -1] as const;
export const COST = [STRAIGHT, STRAIGHT, STRAIGHT, STRAIGHT, DIAG, DIAG, DIAG, DIAG] as const;

export interface Door {
  id: number;
  tiles: number[];
  phaseF: number;
  closed: boolean;
  /** Manual doors ignore the timed schedule; the game opens/closes them via setDoorClosed. */
  manual?: boolean;
}

export interface Barricade {
  tiles: number[];
  expireF: number;
  /** Game-only extras (benchmarks never set these). */
  kind?: 'barricade' | 'turret';
  hp?: number;
  maxHp?: number;
}

export interface GridChange {
  /** Tiles whose solidity flipped this frame (deduplicated). */
  dirty: number[];
  /** True if a shutter opened or closed this frame. */
  shutterEvent: boolean;
}

/** Is a door with phase offset `phaseF` closed at `frame`? */
export function shutterClosedAt(frame: number, phaseF: number): boolean {
  return (frame + phaseF) % SHUTTER_PERIOD_F >= SHUTTER_PERIOD_F - SHUTTER_CLOSED_F;
}

export class Grid {
  readonly n: number;
  /** Static walls. */
  readonly wall: Uint8Array;
  /** Current solidity (wall | closed shutter | barricade). The only thing nav reads. */
  readonly solid: Uint8Array;
  readonly shutterClosed: Uint8Array;
  private readonly barricadeCount: Uint8Array;
  private readonly dirtyMark: Uint8Array;
  private readonly prevSolid: Uint8Array;
  private touched: number[] = [];
  private shutterEventPending = false;
  doors: Door[] = [];
  barricades: Barricade[] = [];

  constructor(
    readonly w: number,
    readonly h: number,
    /** Tiles with x >= arenaX are the goal region. */
    readonly arenaX: number,
  ) {
    this.n = w * h;
    this.wall = new Uint8Array(this.n);
    this.solid = new Uint8Array(this.n);
    this.shutterClosed = new Uint8Array(this.n);
    this.barricadeCount = new Uint8Array(this.n);
    this.dirtyMark = new Uint8Array(this.n);
    this.prevSolid = new Uint8Array(this.n);
  }

  idx(x: number, y: number): number {
    return y * this.w + x;
  }

  inBounds(x: number, y: number): boolean {
    return x >= 0 && y >= 0 && x < this.w && y < this.h;
  }

  /** Optional explicit goal tiles (the game's reactor core). Default: every tile with x >= arenaX. */
  goalMask: Uint8Array | null = null;

  isGoal(i: number): boolean {
    if (this.goalMask) return this.goalMask[i] === 1 && !this.solid[i];
    return i % this.w >= this.arenaX && !this.solid[i];
  }

  /** Static wall setup (before the sim starts; not reported as a change). */
  setWall(x: number, y: number, on = true): void {
    const i = this.idx(x, y);
    this.wall[i] = on ? 1 : 0;
    this.solid[i] = this.wall[i] | this.shutterClosed[i] | (this.barricadeCount[i] > 0 ? 1 : 0);
  }

  fillWall(x0: number, y0: number, x1: number, y1: number): void {
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) this.setWall(x, y);
  }

  addDoor(tiles: number[], phaseF: number): Door {
    const d: Door = { id: this.doors.length, tiles, phaseF, closed: false };
    this.doors.push(d);
    return d;
  }

  /** Can an agent move from tile i in direction k? Diagonals may not cut wall corners. */
  canMove(x: number, y: number, k: number): boolean {
    const nx = x + DX[k], ny = y + DY[k];
    if (!this.inBounds(nx, ny) || this.solid[ny * this.w + nx]) return false;
    if (k >= 4) {
      if (this.solid[y * this.w + nx] || this.solid[ny * this.w + x]) return false;
    }
    return true;
  }

  private touch(i: number): void {
    if (!this.dirtyMark[i]) {
      this.dirtyMark[i] = 1;
      this.prevSolid[i] = this.solid[i];
      this.touched.push(i);
    }
    this.solid[i] = this.wall[i] | this.shutterClosed[i] | (this.barricadeCount[i] > 0 ? 1 : 0);
  }

  /** Advance shutters and barricade lifetimes to `frame`. Changes accumulate until flushChanges(). */
  update(frame: number): void {
    for (const d of this.doors) {
      if (d.manual) continue;
      const closed = shutterClosedAt(frame, d.phaseF);
      if (closed !== d.closed) {
        d.closed = closed;
        this.shutterEventPending = true;
        for (const i of d.tiles) {
          this.shutterClosed[i] = closed ? 1 : 0;
          this.touch(i);
        }
      }
    }
    if (this.barricades.length) {
      const keep: Barricade[] = [];
      for (const b of this.barricades) {
        if (b.expireF <= frame) {
          for (const i of b.tiles) {
            this.barricadeCount[i]--;
            this.touch(i);
          }
        } else keep.push(b);
      }
      this.barricades = keep;
    }
  }

  /** Drop a barricade on the given tiles (walls and the arena are skipped). Returns tiles actually covered. */
  addBarricade(tiles: number[], expireF: number, anywhere = false): number[] {
    const ok = tiles.filter((i) => i >= 0 && i < this.n && !this.wall[i] && (anywhere || i % this.w < this.arenaX) && !this.isDoorTile(i));
    if (!ok.length) return ok;
    for (const i of ok) {
      this.barricadeCount[i]++;
      this.touch(i);
    }
    this.barricades.push({ tiles: ok, expireF });
    return ok;
  }

  /** Game: add a permanent block and return its record (null if nothing could be placed). */
  addBlock(tiles: number[], kind: 'barricade' | 'turret', hp: number): Barricade | null {
    const ok = this.addBarricade(tiles, Infinity, true);
    if (!ok.length) return null;
    const b = this.barricades[this.barricades.length - 1];
    b.kind = kind;
    b.hp = b.maxHp = hp;
    return b;
  }

  /** Game: remove a block (smashed barricade, sold turret). */
  removeBlock(b: Barricade): void {
    const k = this.barricades.indexOf(b);
    if (k < 0) return;
    this.barricades.splice(k, 1);
    for (const i of b.tiles) {
      this.barricadeCount[i]--;
      this.touch(i);
    }
  }

  /** Game: open or close a manual door now. */
  setDoorClosed(id: number, closed: boolean): void {
    const d = this.doors[id];
    if (!d || d.closed === closed) return;
    d.closed = closed;
    this.shutterEventPending = true;
    for (const i of d.tiles) {
      this.shutterClosed[i] = closed ? 1 : 0;
      this.touch(i);
    }
  }

  /** Static wall or barricade/turret (ignores shutters). */
  isBlockedIgnoringDoors(i: number): boolean {
    return this.wall[i] === 1 || this.barricadeCount[i] > 0;
  }

  isDoorTile(i: number): boolean {
    for (const d of this.doors) if (d.tiles.includes(i)) return true;
    return false;
  }

  /** Returns tiles whose solidity actually flipped since the last flush, and clears the buffer. */
  flushChanges(): GridChange {
    const dirty: number[] = [];
    for (const i of this.touched) {
      this.dirtyMark[i] = 0;
      if (this.prevSolid[i] !== this.solid[i]) dirty.push(i);
    }
    this.touched = [];
    const shutterEvent = this.shutterEventPending;
    this.shutterEventPending = false;
    return { dirty, shutterEvent };
  }

  /** Test helper: flip a tile's barricade state directly (counts as a change). */
  toggleBlock(i: number): void {
    if (this.wall[i]) return;
    this.barricadeCount[i] = this.barricadeCount[i] > 0 ? 0 : 1;
    this.touch(i);
  }
}

/** Level layout used by the sim, demo and benchmarks: 64x40, arena on the right. */
export const LEVEL = {
  W: 64,
  H: 40,
  ARENA_X: 46,
  WALL_X: 40, // dividing wall occupies x = 40..41
  DOOR_ROWS: [
    [8, 10],
    [29, 31],
  ] as const,
  SPAWN: { x0: 2, x1: 11, y0: 2, y1: 37 },
  BARRICADE_ZONE: { x0: 14, x1: 38, y0: 2, y1: 37 },
};

export function createLevel(): Grid {
  const { W, H, ARENA_X, WALL_X, DOOR_ROWS } = LEVEL;
  const g = new Grid(W, H, ARENA_X);
  // Border.
  g.fillWall(0, 0, W - 1, 0);
  g.fillWall(0, H - 1, W - 1, H - 1);
  g.fillWall(0, 0, 0, H - 1);
  g.fillWall(W - 1, 0, W - 1, H - 1);
  // Dividing wall with two doorway gaps.
  for (let y = 1; y < H - 1; y++) {
    const inDoor = DOOR_ROWS.some(([a, b]) => y >= a && y <= b);
    if (!inDoor) {
      g.setWall(WALL_X, y);
      g.setWall(WALL_X + 1, y);
    }
  }
  // Interior obstacles on the spawn side: two long walls with a central gap, a bar and pillars.
  g.fillWall(16, 4, 17, 15);
  g.fillWall(16, 24, 17, 35);
  g.fillWall(26, 19, 33, 20);
  for (const [x, y] of [
    [23, 8],
    [23, 30],
    [30, 12],
    [30, 26],
    [35, 5],
    [35, 33],
    [21, 19],
  ] as const) {
    g.fillWall(x, y, x + 1, y + 1);
  }
  // Shutters fill the doorway gaps (2 tiles thick).
  DOOR_ROWS.forEach(([a, b], k) => {
    const tiles: number[] = [];
    for (let y = a; y <= b; y++) for (let x = WALL_X; x <= WALL_X + 1; x++) tiles.push(g.idx(x, y));
    g.addDoor(tiles, k * SHUTTER_PHASE_F);
  });
  return g;
}

/**
 * The same level with every tile replaced by an s x s block (used only by the map-size scaling
 * benchmark; the game and the main benchmark always run at scale 1).
 */
export function createScaledLevel(s: number): Grid {
  const base = createLevel();
  if (s === 1) return base;
  const g = new Grid(base.w * s, base.h * s, base.arenaX * s);
  for (let i = 0; i < base.n; i++) {
    if (!base.wall[i]) continue;
    const x = i % base.w, y = Math.floor(i / base.w);
    g.fillWall(x * s, y * s, x * s + s - 1, y * s + s - 1);
  }
  for (const d of base.doors) {
    const tiles: number[] = [];
    for (const i of d.tiles) {
      const x = i % base.w, y = Math.floor(i / base.w);
      for (let dy = 0; dy < s; dy++) for (let dx = 0; dx < s; dx++) tiles.push(g.idx(x * s + dx, y * s + dy));
    }
    g.addDoor(tiles, d.phaseF);
  }
  return g;
}
