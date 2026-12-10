import Phaser from 'phaser';
import { RES, TILE } from './config';

/**
 * Original procedural art, drawn with Canvas2D at 2x resolution during boot.
 * Each entry is one texture; Boot runs them a few per frame to drive the progress bar.
 */
type Ctx = CanvasRenderingContext2D;
type Painter = (c: Ctx, w: number, h: number) => void;

const T = TILE * RES; // 32 px per tile in texture space

function make(scene: Phaser.Scene, key: string, w: number, h: number, paint: Painter): void {
  if (scene.textures.exists(key)) scene.textures.remove(key);
  const tex = scene.textures.createCanvas(key, w, h)!;
  const c = tex.getContext();
  paint(c, w, h);
  tex.refresh();
}

function glow(c: Ctx, x: number, y: number, r: number, color: string, alpha = 1): void {
  const g = c.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, color);
  g.addColorStop(1, 'rgba(0,0,0,0)');
  c.globalAlpha = alpha;
  c.fillStyle = g;
  c.beginPath();
  c.arc(x, y, r, 0, Math.PI * 2);
  c.fill();
  c.globalAlpha = 1;
}

function rr(c: Ctx, x: number, y: number, w: number, h: number, r: number): void {
  c.beginPath();
  c.moveTo(x + r, y);
  c.arcTo(x + w, y, x + w, y + h, r);
  c.arcTo(x + w, y + h, x, y + h, r);
  c.arcTo(x, y + h, x, y, r);
  c.arcTo(x, y, x + w, y, r);
  c.closePath();
}

function hazard(c: Ctx, x: number, y: number, w: number, h: number, stripe = 8): void {
  c.save();
  c.beginPath();
  c.rect(x, y, w, h);
  c.clip();
  c.fillStyle = '#f2b705';
  c.fillRect(x, y, w, h);
  c.fillStyle = '#16181d';
  for (let k = -h; k < w + h; k += stripe * 2) {
    c.beginPath();
    c.moveTo(x + k, y + h);
    c.lineTo(x + k + stripe, y + h);
    c.lineTo(x + k + stripe + h, y);
    c.lineTo(x + k + h, y);
    c.fill();
  }
  c.restore();
}

/** Enemy bodies face +x. */
const enemyPainters: Record<string, Painter> = {
  runner: (c, w, h) => {
    const cx = w / 2, cy = h / 2;
    glow(c, cx, cy, w * 0.5, 'rgba(255,60,80,0.45)');
    c.fillStyle = '#ff3d5a';
    c.strokeStyle = '#2a0710';
    c.lineWidth = 2.5;
    c.beginPath();
    c.moveTo(cx + 13, cy);
    c.lineTo(cx - 9, cy - 10);
    c.lineTo(cx - 4, cy);
    c.lineTo(cx - 9, cy + 10);
    c.closePath();
    c.fill();
    c.stroke();
    c.fillStyle = '#ffe14d';
    c.beginPath();
    c.arc(cx + 4, cy, 2.6, 0, Math.PI * 2);
    c.fill();
  },
  grunt: (c, w, h) => {
    const cx = w / 2, cy = h / 2;
    glow(c, cx, cy, w * 0.5, 'rgba(255,140,40,0.35)');
    const g = c.createLinearGradient(0, cy - 12, 0, cy + 12);
    g.addColorStop(0, '#ffb057');
    g.addColorStop(1, '#c45a12');
    c.fillStyle = g;
    c.strokeStyle = '#2b1204';
    c.lineWidth = 2.5;
    rr(c, cx - 11, cy - 10, 22, 20, 8);
    c.fill();
    c.stroke();
    c.strokeStyle = 'rgba(43,18,4,0.7)';
    c.lineWidth = 1.5;
    c.beginPath();
    c.moveTo(cx - 3, cy - 10);
    c.lineTo(cx - 3, cy + 10);
    c.moveTo(cx + 4, cy - 9);
    c.lineTo(cx + 4, cy + 9);
    c.stroke();
    c.fillStyle = '#fff1c2';
    c.fillRect(cx + 7, cy - 5, 3, 3);
    c.fillRect(cx + 7, cy + 2, 3, 3);
  },
  brute: (c, w, h) => {
    const cx = w / 2, cy = h / 2;
    glow(c, cx, cy, w * 0.5, 'rgba(170,90,255,0.45)');
    const g = c.createRadialGradient(cx - 4, cy - 6, 2, cx, cy, 20);
    g.addColorStop(0, '#c99bff');
    g.addColorStop(1, '#5a24a8');
    c.fillStyle = g;
    c.strokeStyle = '#1a0733';
    c.lineWidth = 3;
    c.beginPath();
    c.moveTo(cx + 18, cy);
    c.lineTo(cx + 8, cy - 17);
    c.lineTo(cx - 14, cy - 15);
    c.lineTo(cx - 19, cy);
    c.lineTo(cx - 14, cy + 15);
    c.lineTo(cx + 8, cy + 17);
    c.closePath();
    c.fill();
    c.stroke();
    c.fillStyle = '#2a0d52';
    c.fillRect(cx + 9, cy - 9, 6, 18);
    c.fillStyle = '#ff5af0';
    c.fillRect(cx + 11, cy - 6, 3, 3);
    c.fillRect(cx + 11, cy + 3, 3, 3);
  },
  swarmer: (c, w, h) => {
    const cx = w / 2, cy = h / 2;
    glow(c, cx, cy, w * 0.5, 'rgba(80,255,140,0.45)');
    c.fillStyle = '#5dff9b';
    c.strokeStyle = '#06331a';
    c.lineWidth = 2;
    c.beginPath();
    c.ellipse(cx, cy, 8, 6, 0, 0, Math.PI * 2);
    c.fill();
    c.stroke();
    c.fillStyle = '#06331a';
    c.beginPath();
    c.arc(cx + 4, cy, 1.8, 0, Math.PI * 2);
    c.fill();
  },
};

export function textureJobs(scene: Phaser.Scene): Array<() => void> {
  const jobs: Array<() => void> = [];
  // Floor tiles (variants) and walls.
  for (let v = 0; v < 4; v++) {
    jobs.push(() =>
      make(scene, `floor${v}`, T, T, (c) => {
        c.fillStyle = '#161b25';
        c.fillRect(0, 0, T, T);
        const g = c.createLinearGradient(0, 0, T, T);
        g.addColorStop(0, 'rgba(255,255,255,0.035)');
        g.addColorStop(1, 'rgba(0,0,0,0.12)');
        c.fillStyle = g;
        c.fillRect(0, 0, T, T);
        c.strokeStyle = 'rgba(0,0,0,0.18)';
        c.lineWidth = 1;
        c.strokeRect(0.5, 0.5, T - 1, T - 1);
        let s = v * 977 + 13;
        for (let k = 0; k < 14; k++) {
          s = (s * 1103515245 + 12345) >>> 0;
          const x = (s >>> 8) % T, y = (s >>> 16) % T;
          c.fillStyle = k % 2 ? 'rgba(255,255,255,0.04)' : 'rgba(0,0,0,0.18)';
          c.fillRect(x, y, 2, 2);
        }
        if (v === 1) {
          c.fillStyle = 'rgba(255,255,255,0.07)';
          for (const [x, y] of [[5, 5], [T - 6, 5], [5, T - 6], [T - 6, T - 6]]) c.fillRect(x - 1, y - 1, 2, 2);
        }
        if (v === 3) {
          c.strokeStyle = 'rgba(0,0,0,0.35)';
          c.beginPath();
          c.moveTo(T / 2, 3);
          c.lineTo(T / 2, T - 3);
          c.stroke();
        }
      }),
    );
  }
  jobs.push(() =>
    make(scene, 'wall', T, T, (c) => {
      const g = c.createLinearGradient(0, 0, 0, T);
      g.addColorStop(0, '#4a5568');
      g.addColorStop(1, '#2d3646');
      c.fillStyle = g;
      c.fillRect(0, 0, T, T);
      c.fillStyle = 'rgba(255,255,255,0.12)';
      c.fillRect(0, 0, T, 3);
      c.fillStyle = 'rgba(0,0,0,0.35)';
      c.fillRect(0, T - 3, T, 3);
      c.strokeStyle = 'rgba(0,0,0,0.3)';
      c.strokeRect(0.5, 0.5, T - 1, T - 1);
    }),
  );
  // Doors: closed shutter (hazard slats) and open rail.
  jobs.push(() =>
    make(scene, 'shutterClosed', T, T, (c) => {
      c.fillStyle = '#2a2f3a';
      c.fillRect(0, 0, T, T);
      hazard(c, 2, 2, T - 4, T - 4, 6);
      c.fillStyle = 'rgba(0,0,0,0.35)';
      for (let y = 6; y < T; y += 8) c.fillRect(2, y, T - 4, 2);
      c.strokeStyle = '#ff4d5e';
      c.lineWidth = 2;
      c.strokeRect(1, 1, T - 2, T - 2);
    }),
  );
  jobs.push(() =>
    make(scene, 'shutterOpen', T, T, (c) => {
      c.fillStyle = 'rgba(77,255,154,0.07)';
      c.fillRect(0, 0, T, T);
      c.fillStyle = 'rgba(77,255,154,0.55)';
      c.fillRect(0, 0, T, 2);
      c.fillRect(0, T - 2, T, 2);
    }),
  );
  jobs.push(() =>
    make(scene, 'barricade', T, T, (c) => {
      c.fillStyle = 'rgba(0,0,0,0.4)';
      c.fillRect(3, 5, T - 4, T - 4);
      const g = c.createLinearGradient(0, 0, 0, T);
      g.addColorStop(0, '#8a93a3');
      g.addColorStop(1, '#4b5263');
      c.fillStyle = g;
      rr(c, 2, 2, T - 4, T - 4, 3);
      c.fill();
      c.strokeStyle = '#1e222b';
      c.lineWidth = 2;
      c.stroke();
      c.strokeStyle = '#f2b705';
      c.lineWidth = 3;
      c.beginPath();
      c.moveTo(6, 6);
      c.lineTo(T - 6, T - 6);
      c.moveTo(T - 6, 6);
      c.lineTo(6, T - 6);
      c.stroke();
    }),
  );
  // Turret base and barrel.
  jobs.push(() =>
    make(scene, 'turretBase', T * 1.5, T * 1.5, (c, w, h) => {
      const cx = w / 2, cy = h / 2, r = w * 0.42;
      c.fillStyle = 'rgba(0,0,0,0.45)';
      c.beginPath();
      c.arc(cx + 2, cy + 3, r, 0, Math.PI * 2);
      c.fill();
      c.beginPath();
      for (let k = 0; k < 8; k++) {
        const a = (k / 8) * Math.PI * 2 + Math.PI / 8;
        c.lineTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
      }
      c.closePath();
      const g = c.createLinearGradient(0, cy - r, 0, cy + r);
      g.addColorStop(0, '#5d6b80');
      g.addColorStop(1, '#2b3341');
      c.fillStyle = g;
      c.fill();
      c.strokeStyle = '#141820';
      c.lineWidth = 2.5;
      c.stroke();
      c.fillStyle = '#38d6ff';
      for (let k = 0; k < 4; k++) {
        const a = (k / 4) * Math.PI * 2 + Math.PI / 4;
        c.beginPath();
        c.arc(cx + Math.cos(a) * r * 0.72, cy + Math.sin(a) * r * 0.72, 2, 0, Math.PI * 2);
        c.fill();
      }
    }),
  );
  jobs.push(() =>
    make(scene, 'turretGun', T * 1.6, T, (c, w, h) => {
      const cy = h / 2, px = w * 0.32;
      c.fillStyle = '#1b2029';
      c.fillRect(px, cy - 6, w * 0.62, 4);
      c.fillRect(px, cy + 2, w * 0.62, 4);
      c.fillStyle = '#9aa7bb';
      c.fillRect(px, cy - 5, w * 0.6, 2);
      c.fillRect(px, cy + 3, w * 0.6, 2);
      const g = c.createRadialGradient(px - 2, cy - 3, 1, px, cy, 11);
      g.addColorStop(0, '#d7e1ef');
      g.addColorStop(1, '#4d5a6e');
      c.fillStyle = g;
      c.beginPath();
      c.arc(px, cy, 10, 0, Math.PI * 2);
      c.fill();
      c.strokeStyle = '#141820';
      c.lineWidth = 2;
      c.stroke();
      c.fillStyle = '#38d6ff';
      c.beginPath();
      c.arc(px, cy, 3, 0, Math.PI * 2);
      c.fill();
    }),
  );
  // Core: base plate, spinning ring, glow.
  jobs.push(() =>
    make(scene, 'coreBase', T * 5, T * 5, (c, w, h) => {
      const cx = w / 2, cy = h / 2;
      glow(c, cx, cy, w * 0.5, 'rgba(56,214,255,0.35)');
      c.fillStyle = '#10151f';
      c.beginPath();
      c.arc(cx, cy, w * 0.36, 0, Math.PI * 2);
      c.fill();
      c.strokeStyle = '#38d6ff';
      c.lineWidth = 3;
      c.stroke();
      for (let k = 0; k < 8; k++) {
        const a = (k / 8) * Math.PI * 2;
        hazardWedge(c, cx, cy, w * 0.37, w * 0.44, a, a + 0.25);
      }
    }),
  );
  jobs.push(() =>
    make(scene, 'coreRing', T * 4, T * 4, (c, w, h) => {
      const cx = w / 2, cy = h / 2;
      c.lineWidth = 5;
      for (let k = 0; k < 6; k++) {
        const a = (k / 6) * Math.PI * 2;
        c.strokeStyle = k % 2 ? '#38d6ff' : '#9cf0ff';
        c.beginPath();
        c.arc(cx, cy, w * 0.38, a, a + 0.7);
        c.stroke();
      }
    }),
  );
  jobs.push(() =>
    make(scene, 'coreHeart', T * 2, T * 2, (c, w, h) => {
      const cx = w / 2, cy = h / 2;
      glow(c, cx, cy, w * 0.5, 'rgba(160,245,255,0.9)');
      c.fillStyle = '#e9fdff';
      c.beginPath();
      c.arc(cx, cy, w * 0.2, 0, Math.PI * 2);
      c.fill();
    }),
  );
  // Enemies (2x tile size canvases).
  for (const [k, p] of Object.entries(enemyPainters)) jobs.push(() => make(scene, `enemy_${k}`, T * 1.6, T * 1.6, p));
  // Particles and icons.
  jobs.push(() => make(scene, 'spark', 16, 16, (c) => glow(c, 8, 8, 8, 'rgba(255,240,180,1)')));
  jobs.push(() => make(scene, 'glow', 64, 64, (c) => glow(c, 32, 32, 32, 'rgba(255,255,255,0.9)')));
  jobs.push(() =>
    make(scene, 'smoke', 32, 32, (c) => {
      glow(c, 16, 16, 16, 'rgba(120,130,150,0.6)');
    }),
  );
  jobs.push(() =>
    make(scene, 'shard', 8, 8, (c) => {
      c.fillStyle = '#ffffff';
      c.fillRect(1, 2, 6, 4);
    }),
  );
  jobs.push(() =>
    make(scene, 'iconScrap', 32, 32, (c) => {
      c.translate(16, 16);
      c.fillStyle = '#ffd166';
      for (let k = 0; k < 8; k++) {
        c.rotate(Math.PI / 4);
        c.fillRect(-3, -14, 6, 6);
      }
      c.beginPath();
      c.arc(0, 0, 9, 0, Math.PI * 2);
      c.fill();
      c.fillStyle = '#121722';
      c.beginPath();
      c.arc(0, 0, 4, 0, Math.PI * 2);
      c.fill();
    }),
  );
  jobs.push(() =>
    make(scene, 'iconEnergy', 32, 32, (c) => {
      c.fillStyle = '#38d6ff';
      c.beginPath();
      c.moveTo(18, 2);
      c.lineTo(6, 18);
      c.lineTo(15, 18);
      c.lineTo(12, 30);
      c.lineTo(26, 12);
      c.lineTo(17, 12);
      c.closePath();
      c.fill();
    }),
  );
  jobs.push(() =>
    make(scene, 'iconCore', 32, 32, (c) => {
      glow(c, 16, 16, 16, 'rgba(56,214,255,0.6)');
      c.strokeStyle = '#9cf0ff';
      c.lineWidth = 3;
      c.beginPath();
      c.arc(16, 16, 9, 0, Math.PI * 2);
      c.stroke();
      c.fillStyle = '#e9fdff';
      c.beginPath();
      c.arc(16, 16, 4, 0, Math.PI * 2);
      c.fill();
    }),
  );
  jobs.push(() =>
    make(scene, 'star', 48, 48, (c) => {
      c.translate(24, 24);
      c.beginPath();
      for (let k = 0; k < 10; k++) {
        const r = k % 2 ? 9 : 21;
        const a = (k / 10) * Math.PI * 2 - Math.PI / 2;
        c.lineTo(Math.cos(a) * r, Math.sin(a) * r);
      }
      c.closePath();
      c.fillStyle = '#ffd166';
      c.fill();
      c.strokeStyle = '#7a5300';
      c.lineWidth = 2.5;
      c.stroke();
    }),
  );
  jobs.push(() =>
    make(scene, 'starEmpty', 48, 48, (c) => {
      c.translate(24, 24);
      c.beginPath();
      for (let k = 0; k < 10; k++) {
        const r = k % 2 ? 9 : 21;
        const a = (k / 10) * Math.PI * 2 - Math.PI / 2;
        c.lineTo(Math.cos(a) * r, Math.sin(a) * r);
      }
      c.closePath();
      c.fillStyle = 'rgba(255,255,255,0.08)';
      c.fill();
      c.strokeStyle = 'rgba(255,255,255,0.3)';
      c.lineWidth = 2.5;
      c.stroke();
    }),
  );
  jobs.push(() => make(scene, 'shadow', 32, 20, (c) => {
    const g = c.createRadialGradient(16, 10, 0, 16, 10, 16);
    g.addColorStop(0, 'rgba(0,0,0,0.55)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    c.fillStyle = g;
    c.scale(1, 0.62);
    c.beginPath();
    c.arc(16, 16, 16, 0, Math.PI * 2);
    c.fill();
  }));
  jobs.push(() => make(scene, 'muzzle', 32, 32, (c) => {
    glow(c, 16, 16, 16, 'rgba(255,230,150,0.9)');
    c.fillStyle = '#fff8d8';
    c.beginPath();
    for (let k = 0; k < 10; k++) {
      const r = k % 2 ? 4 : 14;
      const a = (k / 10) * Math.PI * 2;
      c.lineTo(16 + Math.cos(a) * r, 16 + Math.sin(a) * r);
    }
    c.fill();
  }));
  jobs.push(() => make(scene, 'casing', 6, 3, (c) => {
    c.fillStyle = '#e0b040';
    c.fillRect(0, 0, 6, 3);
  }));
  jobs.push(() => make(scene, 'shell', 16, 16, (c) => {
    glow(c, 8, 8, 8, 'rgba(255,140,60,0.8)');
    c.fillStyle = '#2b2f38';
    c.beginPath();
    c.arc(8, 8, 4, 0, Math.PI * 2);
    c.fill();
  }));
  jobs.push(() => make(scene, 'ring', 64, 64, (c) => {
    c.strokeStyle = 'rgba(255,255,255,0.95)';
    c.lineWidth = 4;
    c.beginPath();
    c.arc(32, 32, 28, 0, Math.PI * 2);
    c.stroke();
  }));
  jobs.push(() => make(scene, 'vignette', 512, 288, (c, w, h) => {
    const g = c.createRadialGradient(w / 2, h / 2, h * 0.35, w / 2, h / 2, w * 0.62);
    g.addColorStop(0, 'rgba(0,0,0,0)');
    g.addColorStop(1, 'rgba(0,0,0,0.55)');
    c.fillStyle = g;
    c.fillRect(0, 0, w, h);
  }));
  jobs.push(() => make(scene, 'redVignette', 512, 288, (c, w, h) => {
    const g = c.createRadialGradient(w / 2, h / 2, h * 0.3, w / 2, h / 2, w * 0.6);
    g.addColorStop(0, 'rgba(255,0,30,0)');
    g.addColorStop(1, 'rgba(255,20,50,0.75)');
    c.fillStyle = g;
    c.fillRect(0, 0, w, h);
  }));
  // Mortar and tesla turret heads.
  jobs.push(() => make(scene, 'turretMortar', T * 1.6, T * 1.6, (c, w, h) => {
    const cx = w / 2, cy = h / 2;
    c.fillStyle = '#20252f';
    c.beginPath();
    c.arc(cx, cy, 13, 0, Math.PI * 2);
    c.fill();
    const g = c.createRadialGradient(cx - 3, cy - 3, 2, cx, cy, 12);
    g.addColorStop(0, '#ffb877');
    g.addColorStop(1, '#8a4a1c');
    c.fillStyle = g;
    c.beginPath();
    c.arc(cx, cy, 11, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = '#16181d';
    c.fillRect(cx, cy - 5, 16, 10);
    c.fillStyle = '#5a3a1a';
    c.fillRect(cx + 12, cy - 6, 5, 12);
    c.strokeStyle = '#141820';
    c.lineWidth = 2;
    c.beginPath();
    c.arc(cx, cy, 11, 0, Math.PI * 2);
    c.stroke();
  }));
  jobs.push(() => make(scene, 'turretTesla', T * 1.6, T * 1.6, (c, w, h) => {
    const cx = w / 2, cy = h / 2;
    glow(c, cx, cy, 20, 'rgba(120,170,255,0.6)');
    c.fillStyle = '#1c2340';
    c.beginPath();
    c.arc(cx, cy, 11, 0, Math.PI * 2);
    c.fill();
    c.strokeStyle = '#8fb6ff';
    c.lineWidth = 2.5;
    for (let r = 4; r <= 10; r += 3) {
      c.beginPath();
      c.arc(cx, cy, r, 0, Math.PI * 2);
      c.stroke();
    }
    c.fillStyle = '#e8f0ff';
    c.beginPath();
    c.arc(cx, cy, 3, 0, Math.PI * 2);
    c.fill();
  }));
  jobs.push(() => make(scene, 'scorch', 48, 48, (c) => {
    const g = c.createRadialGradient(24, 24, 2, 24, 24, 22);
    g.addColorStop(0, 'rgba(8,6,6,0.75)');
    g.addColorStop(0.6, 'rgba(12,10,10,0.35)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    c.fillStyle = g;
    c.beginPath();
    for (let k = 0; k < 14; k++) {
      const a = (k / 14) * Math.PI * 2, r = 14 + ((k * 7) % 5) * 2;
      c.lineTo(24 + Math.cos(a) * r, 24 + Math.sin(a) * r);
    }
    c.fill();
  }));
  jobs.push(() => make(scene, 'plate', 52, 52, (c) => {
    c.fillStyle = 'rgba(255,255,255,0.22)';
    c.beginPath();
    c.arc(26, 26, 23, 0, Math.PI * 2);
    c.fill();
    c.strokeStyle = 'rgba(255,255,255,0.8)';
    c.lineWidth = 3;
    c.stroke();
  }));
  jobs.push(() => make(scene, 'lock', 24, 28, (c) => {
    c.strokeStyle = '#ffb020';
    c.lineWidth = 3;
    c.beginPath();
    c.arc(12, 11, 6, Math.PI, 0);
    c.lineTo(18, 14);
    c.moveTo(6, 14);
    c.lineTo(6, 11);
    c.stroke();
    c.fillStyle = '#ffb020';
    c.fillRect(3, 13, 18, 13);
    c.fillStyle = '#121722';
    c.fillRect(11, 17, 2, 5);
  }));
  jobs.push(() => make(scene, 'pip', 8, 8, (c) => {
    c.fillStyle = '#ffd166';
    c.beginPath();
    c.arc(4, 4, 3, 0, Math.PI * 2);
    c.fill();
  }));
  return jobs;
}

function hazardWedge(c: Ctx, cx: number, cy: number, r0: number, r1: number, a0: number, a1: number): void {
  c.fillStyle = '#f2b705';
  c.beginPath();
  c.arc(cx, cy, r1, a0, a1);
  c.arc(cx, cy, r0, a1, a0, true);
  c.closePath();
  c.fill();
}
