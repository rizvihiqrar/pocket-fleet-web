import { test, expect } from '@playwright/test';
import { IMG } from '../e2e/helpers.js';

test('the app, service worker, manifest and offline text scan all work under /pocket-fleet-web/', async ({ page, context }) => {
  const failed = [];
  page.on('response', (r) => { if (r.status() >= 400) failed.push(`${r.status()} ${r.url()}`); });
  await page.goto('#/library');
  await page.waitForFunction(() => window.__hwkReady === true);
  await page.getByRole('button', { name: 'Load Sample Entries' }).click();
  await expect(page.getByRole('list', { name: 'Cars' }).getByRole('listitem')).toHaveCount(20);

  // Service worker scope is the sub-path, not the site root.
  const reg = await page.evaluate(async () => { const r = await navigator.serviceWorker.ready; return r.scope; });
  expect(reg).toMatch(/\/pocket-fleet-web\/$/);

  // Manifest paths resolve inside the sub-path.
  const manifest = await page.evaluate(async () => {
    const href = document.querySelector('link[rel=manifest]').href;
    const m = await (await fetch(href)).json();
    return { href, start: new URL(m.start_url, href).href, scope: new URL(m.scope, href).href, icon: new URL(m.icons[0].src, href).href };
  });
  for (const u of Object.values(manifest)) expect(u).toContain('/pocket-fleet-web/');
  expect(manifest.start).toMatch(/\/pocket-fleet-web\/$/);

  // Wait for the install step to store the OCR files, then go offline.
  await expect.poll(async () => page.evaluate(async () => {
    const keys = await (await caches.open('hwk-v1')).keys();
    return ['eng.traineddata.gz', 'worker.min.js', 'tesseract-core-lstm.wasm.js'].every((n) => keys.some((k) => k.url.includes('/pocket-fleet-web/ocr/') && k.url.endsWith(n)));
  }), { timeout: 60000 }).toBe(true);
  await page.reload();
  await page.waitForFunction(() => window.__hwkReady === true);
  await context.setOffline(true);
  await page.reload();
  await page.waitForFunction(() => window.__hwkReady === true);
  await expect(page.getByRole('list', { name: 'Cars' }).getByRole('listitem')).toHaveCount(20);
  await page.evaluate(() => { location.hash = '#/shop'; });
  await page.locator('#scan-file').setInputFiles(IMG('card-03-blur.jpg')); // needs the text reader, from the cache
  await expect(page.locator('#verdict')).toContainText('Deora II', { timeout: 60000 });
  expect(failed.filter((f) => !f.includes('favicon'))).toEqual([]);
});
