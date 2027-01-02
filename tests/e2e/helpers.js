import { expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

export const IMG = (name) => new URL(`../scanner-set/images/${name}`, import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');

export async function open(page, hash = '#/library') {
  await page.goto('/' + hash);
  await page.waitForFunction(() => window.__hwkReady === true);
}

export async function loadSamples(page) {
  await open(page);
  await page.getByRole('button', { name: 'Load Sample Entries' }).click();
  await expect(page.getByRole('list', { name: 'Cars' }).getByRole('listitem')).toHaveCount(20);
}

// Sets a car's status through its page, the way a person would.
export async function setStatus(page, id, status, qty) {
  await open(page, `#/car/${id}`);
  await page.getByLabel('Status').selectOption(status);
  if (qty !== undefined) await page.getByLabel('Quantity Owned').fill(String(qty));
  await page.getByRole('button', { name: 'Save Car' }).click();
  await expect(page.getByRole('heading', { name: 'My Library' })).toBeVisible();
}

export async function expectNoAxeViolations(page) {
  const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze();
  expect(results.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(' | ')}`)).toEqual([]);
}

export async function scanFile(page, file) {
  await page.locator('#scan-file').setInputFiles(IMG(file));
  await expect(page.locator('#verdict')).toBeVisible({ timeout: 60000 });
}

// Deletes the car or collection on the page you are on, and WAITS until the app has finished and moved on.
// Without the wait, the app's own redirect after the delete lands later and overwrites the next page the
// test opened (first seen on the Linux runner as a timeout waiting for #import-file).
export async function deleteOnPage(page, what) {
  const after = what === 'Car' ? /#\/library$/ : /#\/collections$/;
  page.once('dialog', (d) => d.accept());
  await page.getByRole('button', { name: `Delete ${what}` }).click();
  await page.waitForFunction((re) => new RegExp(re).test(location.hash), after.source);
}

// Writes a value straight into the app's own storage (the "meta" store), the way a restored or damaged
// profile would look. The page is reloaded so the app reads it.
export async function seedMeta(page, key, value) {
  await page.evaluate(({ k, v }) => new Promise((resolve, reject) => {
    const req = indexedDB.open('pocket-fleet', 1);
    req.onsuccess = () => {
      const t = req.result.transaction('meta', 'readwrite');
      t.objectStore('meta').put(v, k);
      t.oncomplete = () => { req.result.close(); resolve(); };
      t.onerror = () => reject(t.error);
    };
    req.onerror = () => reject(req.error);
  }), { k: key, v: value });
  await page.reload();
  await page.waitForFunction(() => window.__hwkReady === true);
}

export const autoCol = (id, name, rules, match = 'all') => ({ id, name, kind: 'auto', carIds: [], match, rules: rules.map(([field, value, op = 'is']) => ({ field, op, value, value2: '' })) });
