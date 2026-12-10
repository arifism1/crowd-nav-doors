import { expect, test } from '@playwright/test';

test('built demo loads, renders a canvas, advances frames, no page errors', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  await page.goto('./?approach=C&avoid=1&field=1');
  await expect(page.locator('canvas')).toHaveCount(1);
  await page.waitForFunction(() => ((window as unknown as { __game?: { frame: number } }).__game?.frame ?? 0) > 5);
  const f1 = await page.evaluate(() => (window as unknown as { __game: { frame: number } }).__game.frame);
  await page.waitForTimeout(1500);
  const f2 = await page.evaluate(() => (window as unknown as { __game: { frame: number; simFrame: number } }).__game);
  expect(f2.frame).toBeGreaterThan(f1);
  expect(f2.simFrame).toBeGreaterThan(0);
  // Exercise the controls: switch approaches, toggle overlays, drop a barricade.
  for (const k of ['1', '2', '3', '4', 'v', 'f', 'p']) await page.keyboard.press(k);
  await page.mouse.click(300, 300);
  await page.waitForTimeout(500);
  if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT });
  expect(errors).toEqual([]);
});
