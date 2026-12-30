import { test, expect } from '@playwright/test';
import { open, loadSamples, scanFile } from './helpers.js';

// The service worker is on for this file only: it proves the app and the OCR engine work with no network.
test.use({ serviceWorkers: 'allow' });

test('works offline after the first visit, including the text scan', async ({ page, context }) => {
  await loadSamples(page);
  await page.evaluate(() => navigator.serviceWorker.ready);
  // Wait until the install step has stored the OCR files.
  await expect.poll(async () => page.evaluate(async () => {
    const keys = await (await caches.open('hwk-v1')).keys();
    return keys.some((k) => k.url.endsWith('eng.traineddata.gz')) && keys.some((k) => k.url.endsWith('worker.min.js'));
  }), { timeout: 60000 }).toBe(true);
  await page.reload();
  await page.waitForFunction(() => window.__hwkReady === true);
  await context.setOffline(true);
  await page.reload();
  await page.waitForFunction(() => window.__hwkReady === true);
  await expect(page.getByRole('list', { name: 'Cars' }).getByRole('listitem')).toHaveCount(20);
  await open(page, '#/shop');
  await scanFile(page, 'card-03-blur.jpg'); // needs OCR, so the engine must come from the cache
  await expect(page.locator('#verdict')).toContainText('Deora II');
  await scanFile(page, 'label-06.jpg');
  await expect(page.locator('#verdict')).toContainText('Garage Shelf label');
});
