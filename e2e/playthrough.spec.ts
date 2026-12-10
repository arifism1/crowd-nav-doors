import { expect, test, type Page } from '@playwright/test';

/** QA pass (heavier than the smoke test): every map to the end, attract at 2x, pause/blur, viewports, fps. */
type G = { frame: number; simFrame: number; scene: string; paused: boolean; autoplay?: (s?: string) => void };
const g = (page: Page) => page.evaluate(() => {
  const w = (window as unknown as { __game: G }).__game;
  return { frame: w.frame, simFrame: w.simFrame, scene: w.scene, paused: w.paused };
});
const waitScene = (page: Page, s: string, timeout = 30_000) => page.waitForFunction((k) => (window as unknown as { __game?: G }).__game?.scene === k, s, { timeout });
const watchErrors = (page: Page) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  return errors;
};

for (const map of ['twin-gates', 'gauntlet', 'crossfire']) {
  test(`${map}: scripted run reaches the end screen, then 2x real-time attract keeps running`, async ({ page }) => {
    const errors = watchErrors(page);
    await page.goto(`./?play=${map}&unlock`);
    await waitScene(page, 'Game');
    await page.keyboard.press('t'); // 2x speed while the autoplay finishes the run
    await page.evaluate(() => (window as unknown as { __game: G }).__game.autoplay!('fortify'));
    await waitScene(page, 'End', 20_000);
    await page.goto(`./?attract=1&play=${map}`);
    await waitScene(page, 'Game');
    await page.keyboard.press('t');
    const s0 = (await g(page)).simFrame;
    await page.waitForTimeout(4000);
    expect((await g(page)).simFrame).toBeGreaterThan(s0 + 60);
    expect(errors).toEqual([]);
  });
}

test('blur auto-pauses, resume continues; Escape cancels build before pausing', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto('./?play=twin-gates');
  await waitScene(page, 'Game');
  await page.waitForFunction(() => (window as unknown as { __game: G }).__game.simFrame > 30);
  await page.evaluate(() => window.dispatchEvent(new Event('blur')));
  await page.waitForFunction(() => (window as unknown as { __game: G }).__game.paused === true);
  await page.keyboard.press('p');
  await page.waitForFunction(() => (window as unknown as { __game: G }).__game.paused === false);
  const s0 = (await g(page)).simFrame;
  await page.waitForTimeout(500);
  expect((await g(page)).simFrame).toBeGreaterThan(s0);
  await page.keyboard.press('1');
  await page.keyboard.press('Escape');
  expect((await g(page)).paused).toBe(false);
  expect(errors).toEqual([]);
});

test('640x360 embed: blur + visibilitychange shows the pause overlay, Esc resumes', async ({ page }) => {
  const errors = watchErrors(page);
  await page.setViewportSize({ width: 640, height: 360 });
  await page.goto('./?play=twin-gates');
  await waitScene(page, 'Game');
  await page.waitForFunction(() => (window as unknown as { __game: G }).__game.simFrame > 30);
  await page.evaluate(() => {
    window.dispatchEvent(new Event('blur'));
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await page.waitForFunction(() => (window as unknown as { __game: G }).__game.paused === true);
  const paused = await page.evaluate(() => {
    const game = (window as unknown as { Phaser?: unknown; __phaser?: { scene: { isActive(k: string): boolean; isPaused(k: string): boolean } } }).__phaser;
    return game ? { overlay: game.scene.isActive('Pause'), gamePaused: game.scene.isPaused('Game') } : null;
  });
  expect(paused).toEqual({ overlay: true, gamePaused: true });
  const s0 = (await g(page)).simFrame;
  await page.waitForTimeout(400);
  expect((await g(page)).simFrame).toBe(s0); // frozen while paused
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => (window as unknown as { __game: G }).__game.paused === false);
  await page.waitForTimeout(400);
  expect((await g(page)).simFrame).toBeGreaterThan(s0);
  expect(errors).toEqual([]);
});

test('attract mode at peak: frame rate log', async ({ page }) => {
  await page.goto('./?attract=1&play=crossfire');
  await waitScene(page, 'Game');
  await page.waitForFunction(() => (window as unknown as { __game: { sim: { enemies: unknown[] } } }).__game.sim.enemies.length >= 40, null, { timeout: 60_000 });
  const r = await page.evaluate(
    () =>
      new Promise<{ fps: number; p95ms: number; enemies: number; workP95: number; workMax: number }>((resolve) => {
        const ts: number[] = [];
        const tick = (t: number) => {
          ts.push(t);
          if (ts.length < 300) requestAnimationFrame(tick);
          else {
            const d = ts.slice(1).map((v, i) => v - ts[i]).sort((a, b) => a - b);
            const gw = (window as unknown as { __game: { sim: { enemies: unknown[] }; work: number[] } }).__game;
            const wk = [...gw.work].sort((a, b) => a - b);
            resolve({ fps: 1000 / (d.reduce((s, v) => s + v, 0) / d.length), p95ms: d[Math.floor(d.length * 0.95)], enemies: gw.sim.enemies.length, workP95: wk[Math.floor(wk.length * 0.95)], workMax: wk[wk.length - 1] });
          }
        };
        requestAnimationFrame(tick);
      }),
  );
  console.log(`attract fps ${r.fps.toFixed(1)}  frame p95 ${r.p95ms.toFixed(1)} ms  JS work p95 ${r.workP95.toFixed(1)} ms max ${r.workMax.toFixed(1)} ms  enemies ${r.enemies}`);
  expect(r.fps).toBeGreaterThan(50);
});

for (const [name, w, h] of [['16x9', 1280, 720], ['ultrawide', 2560, 1080], ['iframe', 640, 360], ['phone-landscape', 844, 390]] as const) {
  test(`viewport ${name}: canvas fits`, async ({ page }) => {
    await page.setViewportSize({ width: w, height: h });
    await page.goto('./');
    await waitScene(page, 'Title');
    const box = await page.locator('canvas').boundingBox();
    expect(box).not.toBeNull();
    expect(box!.width).toBeLessThanOrEqual(w + 1);
    expect(box!.height).toBeLessThanOrEqual(h + 1);
    expect(Math.max(box!.width / w, box!.height / h)).toBeGreaterThan(0.98); // fills one dimension
    await expect(page.locator('#rotate')).toBeHidden();
  });
}

test('phone portrait shows the rotate overlay', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('./');
  await expect(page.locator('#rotate')).toBeVisible();
});
