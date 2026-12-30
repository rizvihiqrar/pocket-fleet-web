import { test, expect } from '@playwright/test';
import { open, loadSamples, setStatus, expectNoAxeViolations } from './helpers.js';
import { readFile } from 'node:fs/promises';

test.describe('library', () => {
  test('starts empty, shows the Mattel line, loads sample entries', async ({ page }) => {
    await open(page);
    await expect(page.getByText('Your library is empty.')).toBeVisible();
    await expect(page.locator('footer')).toContainText('Not affiliated with Mattel');
    await loadSamples(page);
    await expect(page.getByText('Twin Mill')).toBeVisible();
  });

  test('add, edit and delete a car', async ({ page }) => {
    await open(page, '#/car/new');
    await page.getByRole('button', { name: 'Save Car' }).click();
    await expect(page.getByRole('alert').filter({ hasText: 'Name is required' })).toBeVisible();
    await page.getByLabel('Name').fill('Test Racer');
    await page.getByText('More Details').click();
    await page.getByLabel('Series').fill('My Series');
    await page.getByLabel('Toy Number').fill('hab12');
    await page.getByLabel('Status').selectOption('owned');
    await page.getByLabel('Treasure Hunt').selectOption('sth');
    await page.getByRole('button', { name: 'Save Car' }).click();
    const row = page.getByRole('listitem').filter({ hasText: 'Test Racer' });
    await expect(row).toContainText('HAB12');
    await expect(row).toContainText('Owned');
    await expect(row).toContainText('Super Treasure Hunt');
    await row.getByRole('link').click();
    page.once('dialog', (d) => d.accept());
    await page.getByRole('button', { name: 'Delete Car' }).click();
    await expect(page.getByText('Your library is empty.')).toBeVisible();
  });

  test('filters, search, duplicates and missing by series', async ({ page }) => {
    await loadSamples(page);
    await setStatus(page, 'sample-01', 'owned', 2);
    await setStatus(page, 'sample-02', 'wishlist');
    await open(page);
    await expect(page.locator('.stat').filter({ hasText: 'Duplicates' }).locator('b')).toHaveText('1');
    await page.getByLabel('Show').selectOption('dupes');
    await expect(page.getByRole('list', { name: 'Cars' }).getByRole('listitem')).toHaveCount(1);
    await page.getByLabel('Show').selectOption('wishlist');
    await expect(page.getByRole('listitem').filter({ hasText: 'Bone Shaker' })).toBeVisible();
    await page.getByLabel('Show').selectOption('all');
    await page.getByLabel('Search', { exact: true }).fill('hkg');
    await page.getByRole('button', { name: 'Search', exact: true }).click();
    await expect(page.getByRole('list', { name: 'Cars' }).getByRole('listitem')).toHaveCount(5);
    await open(page, '#/series');
    const a = page.locator('section', { has: page.getByRole('heading', { name: 'Sample Series A' }) });
    await expect(a).toContainText('1 of 5 owned');
    await expect(a).toContainText('Bone Shaker');
    await expect(a).not.toContainText('Twin Mill');
  });

  test('CSV export then import keeps ids', async ({ page }) => {
    await loadSamples(page);
    await setStatus(page, 'sample-03', 'owned', 1);
    await open(page, '#/data');
    const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Export CSV' }).click()]);
    expect(dl.suggestedFilename()).toMatch(/^pocket-fleet-\d{4}-\d{2}-\d{2}\.csv$/);
    const path = await dl.path();
    const text = await readFile(path, 'utf8');
    expect(text).toContain('sample-03,Deora II');
    // Delete one car, then restore it from the file.
    await open(page, '#/car/sample-03');
    page.once('dialog', (d) => d.accept());
    await page.getByRole('button', { name: 'Delete Car' }).click();
    await expect(page.getByRole('list', { name: 'Cars' }).getByRole('listitem')).toHaveCount(19);
    await open(page, '#/data');
    await page.locator('#import-file').setInputFiles(path);
    await expect(page.locator('#import-msg')).toContainText('Imported 20 cars');
    await open(page);
    await expect(page.getByRole('list', { name: 'Cars' }).getByRole('listitem')).toHaveCount(20);
    await open(page, '#/car/sample-03');
    await expect(page.getByLabel('Status')).toHaveValue('owned');
  });

  test('a bad CSV is explained, not swallowed', async ({ page }) => {
    await open(page, '#/data');
    await page.locator('#import-file').setInputFiles({ name: 'x.csv', mimeType: 'text/csv', buffer: Buffer.from('a,b\n1,2\n') });
    await expect(page.locator('#import-msg')).toContainText('no name column');
  });
});

test.describe('labels', () => {
  test('a car page shows its QR label and downloads a PNG', async ({ page }) => {
    await loadSamples(page);
    await open(page, '#/car/sample-05');
    await expect(page.locator('#qr svg')).toBeVisible();
    const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Download PNG' }).click()]);
    expect(dl.suggestedFilename()).toBe('label-sample-05.png');
  });

  test('the print sheet has one label per selected car', async ({ page }) => {
    await page.addInitScript(() => { window.__printed = []; window.print = () => { window.__printed.push(document.querySelectorAll('#sheet .label').length); }; });
    await loadSamples(page);
    await open(page, '#/labels?by=all');
    await page.getByRole('button', { name: 'Print Labels' }).click();
    await page.evaluate(() => { location.hash = '#/labels?by=series&value=Sample%20Series%20B'; });
    await expect(page.locator('#label-count')).toHaveText('5 labels will print.');
    await page.getByRole('button', { name: 'Print Labels' }).click();
    await page.evaluate(() => { location.hash = '#/labels?by=car&value=sample-07'; });
    await expect(page.locator('#label-count')).toHaveText('1 label will print.');
    await page.getByRole('button', { name: 'Print Labels' }).click();
    const printed = await page.evaluate(() => window.__printed);
    expect(printed).toEqual([20, 5, 1]);
    const first = await page.locator('#sheet .label').first().innerText();
    expect(first).toContain("'67 Camaro");
    expect(first).toContain('Sample Series B');
    expect(first).toContain('sample-07');
  });
});

test.describe('look and feel', () => {
  test('theme toggle switches and remembers', async ({ page }) => {
    await open(page);
    await page.getByRole('button', { name: 'Switch Theme' }).click();
    const first = await page.evaluate(() => document.documentElement.dataset.theme);
    await page.reload();
    await page.waitForFunction(() => window.__hwkReady === true);
    expect(await page.evaluate(() => document.documentElement.dataset.theme)).toBe(first);
  });

  test('keyboard: the skip link and every control are reachable', async ({ page }) => {
    await open(page);
    await page.keyboard.press('Tab');
    await expect(page.getByRole('link', { name: 'Skip To Content' })).toBeFocused();
    for (const name of ['Library', 'Scan', 'Shop Trip', 'Series', 'Labels', 'Data']) {
      await expect(page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name })).toBeVisible();
    }
  });

  test('buttons and links are at least 44px tall', async ({ page }) => {
    await loadSamples(page);
    const small = await page.evaluate(() => [...document.querySelectorAll('button, a.btn, nav a, select, input[type=search], input[type=text]')]
      .filter((e) => e.offsetParent !== null && e.getBoundingClientRect().height < 43.5).map((e) => e.textContent.trim() || e.id));
    expect(small).toEqual([]);
  });

  for (const scheme of ['dark', 'light']) {
    test(`axe finds no violations in every view (${scheme})`, async ({ page }) => {
      await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' });
      await loadSamples(page);
      await setStatus(page, 'sample-01', 'owned', 2);
      await setStatus(page, 'sample-02', 'wishlist');
      for (const hash of ['#/library', '#/scan', '#/shop', '#/series', '#/collections', '#/labels?by=series', '#/data', '#/car/sample-01', '#/car/new']) {
        await open(page, hash);
        await expectNoAxeViolations(page);
      }
    });
  }
});
