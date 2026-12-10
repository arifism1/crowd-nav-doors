import type { Agent } from './nav/NavStrategy';

export const AGENT_RADIUS = 0.3;
const SEP_RADIUS = 0.85; // start separating before bodies touch
const HORIZON_S = 0.8; // velocity-obstacle look-ahead
const CONTACT = 2 * AGENT_RADIUS + 0.08;
const SEP_GAIN = 1.6;
const VO_GAIN = 0.9;

/**
 * Local avoidance: separation + a "velocity-obstacle-lite" sidestep.
 * For each pair closing within HORIZON_S whose predicted closest approach is under CONTACT,
 * the agent adds a sideways push away from the predicted contact point. O(n^2) over 60 agents
 * (1770 pairs) is cheaper than maintaining a spatial hash at this size.
 * Adjusts the desired velocities in place; deterministic (reads only current velocities of others).
 */
export function applyAvoidance(agents: readonly Agent[], dvx: Float64Array, dvy: Float64Array, maxSpeed: number): void {
  const n = agents.length;
  const ax = new Float64Array(n), ay = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const a = agents[i];
    let sx = 0, sy = 0, vx = 0, vy = 0;
    for (let j = 0; j < n; j++) {
      if (j === i) continue;
      const b = agents[j];
      const dx = a.x - b.x, dy = a.y - b.y;
      const d2 = dx * dx + dy * dy;
      if (d2 > 4) continue;
      const d = Math.sqrt(d2) + 1e-9;
      if (d < SEP_RADIUS) {
        const w = (SEP_RADIUS - d) / SEP_RADIUS;
        sx += (dx / d) * w;
        sy += (dy / d) * w;
      }
      const rvx = dvx[i] - b.vx, rvy = dvy[i] - b.vy;
      const px = -dx, py = -dy; // other relative to me
      const closing = px * rvx + py * rvy;
      if (closing <= 0) continue;
      const rv2 = rvx * rvx + rvy * rvy;
      if (rv2 < 1e-9) continue;
      const t = closing / rv2;
      if (t > HORIZON_S) continue;
      const cx = px - rvx * t, cy = py - rvy * t;
      const miss2 = cx * cx + cy * cy;
      if (miss2 >= CONTACT * CONTACT) continue;
      const miss = Math.sqrt(miss2);
      let nx: number, ny: number;
      if (miss > 1e-4) {
        nx = -cx / miss;
        ny = -cy / miss;
      } else {
        nx = py / d;
        ny = -px / d; // head-on: always sidestep to the same side
      }
      const w = (1 - t / HORIZON_S) * ((CONTACT - miss) / CONTACT);
      vx += nx * w;
      vy += ny * w;
    }
    ax[i] = (sx * SEP_GAIN + vx * VO_GAIN) * maxSpeed;
    ay[i] = (sy * SEP_GAIN + vy * VO_GAIN) * maxSpeed;
  }
  for (let i = 0; i < n; i++) {
    let x = dvx[i] + ax[i], y = dvy[i] + ay[i];
    const s = Math.hypot(x, y);
    if (s > maxSpeed) {
      x = (x / s) * maxSpeed;
      y = (y / s) * maxSpeed;
    }
    dvx[i] = x;
    dvy[i] = y;
  }
}

/** Number of agent pairs closer than one body width (2r). */
export function countOverlaps(agents: readonly Agent[]): number {
  const lim2 = (2 * AGENT_RADIUS) ** 2;
  let c = 0;
  for (let i = 0; i < agents.length; i++) {
    const a = agents[i];
    for (let j = i + 1; j < agents.length; j++) {
      const dx = a.x - agents[j].x, dy = a.y - agents[j].y;
      if (dx * dx + dy * dy < lim2) c++;
    }
  }
  return c;
}
