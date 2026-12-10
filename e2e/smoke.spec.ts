import { expect, test, type Page } from '@playwright/test';

type G = { frame: number; simFrame: number; scene: string; paused: boolean };
const game = (page: Page) => page.evaluate(() => (window as unknown as { __game: G }).__game && { ...(window as unknown as { __game: G }).__game, sim: undefined });
const waitScene = (page: Page, s: string) => page.waitForFunction((k) => (window as unknown as { __game?: G }).__game?.scene === k, s, { timeout: 20_000 });

test('boots to the title, plays a round of input through menus and the game, no page errors', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  await page.goto('./');
  await expect(page.locator('canvas')).toHaveCount(1);
  await waitScene(page, 'Title');
  const f1 = (await game(page)).frame;
  await page.waitForTimeout(500);
  expect((await game(page)).frame).toBeGreaterThan(f1);

  await page.keyboard.press('Enter');
  await waitScene(page, 'MapSelect');
  await page.keyboard.press('Enter');
  await waitScene(page, 'Game');
  await page.waitForFunction(() => (window as unknown as { __game: G }).__game.simFrame > 30);

  // Build a turret, slam a door, drop a barricade, toggle the overlay, pause and resume.
  await page.keyboard.press('1');
  await page.mouse.click(44 * 16 + 8, 40 + 7 * 16 + 8);
  await page.keyboard.press('q');
  await page.keyboard.press('2');
  await page.mouse.click(30 * 16 + 8, 40 + 20 * 16 + 8);
  await page.keyboard.press('Escape');
  await page.keyboard.press('F1');
  await page.keyboard.press('Space');
  await page.waitForTimeout(600);
  // Pause toggles (the game may already have auto-paused if the headless page lost focus).
  const was = (await game(page)).paused;
  await page.keyboard.press('p');
  await page.waitForFunction((w) => (window as unknown as { __game: G }).__game.paused === !w, was);
  if (!was) {
    await page.keyboard.press('p');
    await page.waitForFunction(() => (window as unknown as { __game: G }).__game.paused === false);
  }
  const s1 = (await game(page)).simFrame;
  await page.waitForTimeout(400);
  expect((await game(page)).simFrame).toBeGreaterThan(s1);
  expect(errors).toEqual([]);
});
