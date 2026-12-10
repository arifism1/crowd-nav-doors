import { describe, expect, it } from 'vitest';
import { createLevel, FPS, SHUTTER_PERIOD_F, shutterClosedAt } from '../src/sim/grid';

describe('shutters', () => {
  it('each door is closed exactly 4 s of every 12, offset by 6 s', () => {
    for (let f = 0; f < 3 * SHUTTER_PERIOD_F; f++) {
      const t = (f / FPS) % 12;
      expect(shutterClosedAt(f, 0)).toBe(t >= 8);
      expect(shutterClosedAt(f, 6 * FPS)).toBe(t >= 2 && t < 6);
    }
  });

  it('one door is always open and change events land on the expected frames', () => {
    const g = createLevel();
    const events: number[] = [];
    for (let f = 0; f <= 24 * FPS; f++) {
      g.update(f);
      const c = g.flushChanges();
      if (c.shutterEvent) {
        events.push(f);
        expect(c.dirty.length).toBe(6); // a 3x2 shutter flips
      }
      expect(g.doors.some((d) => !d.closed)).toBe(true);
    }
    expect(events).toEqual([2, 6, 8, 12, 14, 18, 20, 24].map((s) => s * FPS));
  });

  it('barricades block tiles, report them dirty, and expire', () => {
    const g = createLevel();
    const i = g.idx(20, 20);
    expect(g.addBarricade([i], 30)).toEqual([i]);
    expect(g.flushChanges().dirty).toEqual([i]);
    expect(g.solid[i]).toBe(1);
    g.update(30);
    expect(g.flushChanges().dirty).toEqual([i]);
    expect(g.solid[i]).toBe(0);
  });
});
