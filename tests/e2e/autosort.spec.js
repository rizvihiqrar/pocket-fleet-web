import { test, expect } from '@playwright/test';
import { open, loadSamples, setStatus, scanFile, seedMeta, autoCol, expectNoAxeViolations } from './helpers.js';

// The camera is replaced by choosing a file. Sample cars: Twin Mill (sample-01) is Orange, Sample Series A, 2024, not owned.
const COLS = [
  autoCol('col-orange', 'Orange Cars', [['colour', 'Orange']]),
  autoCol('col-seriesa', 'Series A Cars', [['series', 'Sample Series A']]),
  autoCol('col-2024', '2024 Releases', [['year', '2024', 'is']]),
  autoCol('col-red', 'Red Cars', [['colour', 'Red']]),
];

async function prepare(page, cols = COLS) {
  await loadSamples(page);
  await setStatus(page, 'sample-03', 'owned', 2); // Deora II: Duplicate
  await setStatus(page, 'sample-02', 'owned', 1); // Bone Shaker: Owned
  await setStatus(page, 'sample-04', 'wishlist'); // Rodger Dodger: Wishlist
  if (cols) await seedMeta(page, 'collections', cols);
}

const typeLookup = async (page, text) => {
  await page.getByLabel('No Photo? Type A Barcode, Toy Number, Or Name').fill(text);
  await page.getByRole('button', { name: 'Look Up' }).click();
  await expect(page.locator('#verdict')).toBeVisible();
};
const chip = (page, label) => page.locator('.chip').filter({ has: page.locator('.k', { hasText: new RegExp(`^${label}$`) }) });

test.describe('scan: capture, match, auto-sort', () => {
  test('the screen has three steps in order, a typed fallback, and no network call outside the app', async ({ page }) => {
    const external = [];
    page.on('request', (r) => { if (!r.url().startsWith('http://127.0.0.1:4377/') && !r.url().startsWith('data:') && !r.url().startsWith('blob:')) external.push(r.url()); });
    await prepare(page);
    await open(page, '#/scan');
    const headings = await page.getByRole('heading', { level: 3 }).allTextContents();
    expect(headings.filter((h) => /^\d?Step/.test(h)).map((h) => h.replace(/^\d/, ''))).toEqual(['Step 1: Capture', 'Step 2: Match', 'Step 3: Auto-Sort']);
    await expect(page.getByText('Take Or Choose Photo')).toBeVisible();
    await expect(page.getByLabel('No Photo? Type A Barcode, Toy Number, Or Name')).toBeVisible();
    await typeLookup(page, 'HCT05');
    await scanFile(page, 'card-01-clean.jpg');
    expect(external).toEqual([]);
  });

  test('the Lens panel gives three manual steps and says plainly what leaves the device', async ({ page }) => {
    await open(page, '#/scan');
    await page.getByText('Identify With Google Lens (Manual)').click();
    const panel = page.locator('#lens-panel');
    await expect(panel).toContainText('Lens is a separate Google service');
    await expect(panel).toContainText('The photo leaves your device only if you give it to Lens yourself');
    await expect(panel).toContainText('Pocket Fleet itself uploads nothing');
    await expect(panel).toContainText('cannot send a photo to Lens or read what Lens finds');
    const steps = panel.locator('ol.lens-steps > li');
    await expect(steps).toHaveCount(3);
    await expect(steps.nth(0)).toContainText('Copy the photo');
    await expect(steps.nth(1)).toContainText('Open Lens');
    await expect(steps.nth(2)).toContainText('Paste the title it gives');
    const link = page.getByRole('link', { name: 'Open Google Lens' });
    await expect(link).toHaveAttribute('href', 'https://lens.google.com/');
    await expect(link).toHaveAttribute('target', '_blank');
    await expect(link).toHaveAttribute('rel', 'noopener noreferrer');
    // the unofficial and storage notices stay visible on the same page
    await expect(page.locator('footer')).toContainText('uploads nothing');
    await expect(page.locator('footer')).toContainText('Unofficial fan project. Not affiliated with Mattel');
  });

  test('Copy Photo is hidden when the browser cannot copy images', async ({ page }) => {
    await page.addInitScript(() => { Object.defineProperty(window, 'ClipboardItem', { value: undefined, configurable: true }); });
    await open(page, '#/scan');
    await page.getByText('Identify With Google Lens (Manual)').click();
    await expect(page.getByRole('button', { name: 'Copy Photo' })).toBeHidden();
    await expect(page.locator('#lens-copy-na')).toContainText('This browser cannot copy photos');
  });

  test('Copy Photo puts a PNG on the clipboard, and failure gives a plain message', async ({ page }) => {
    await page.addInitScript(() => {
      window.ClipboardItem = class { constructor(items) { this.items = items; } };
      window.__fail = false;
      window.__copied = [];
      Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { write: async (list) => {
        if (window.__fail) throw new Error('denied');
        window.__copied = list.map((i) => Object.keys(i.items));
      } } });
    });
    await prepare(page);
    await open(page, '#/scan');
    await page.getByText('Identify With Google Lens (Manual)').click();
    const copy = page.getByRole('button', { name: 'Copy Photo' });
    await expect(copy).toBeVisible();
    await copy.click();
    await expect(page.locator('#lens-copy-msg')).toContainText('Take or choose a photo first');
    await scanFile(page, 'card-01-clean.jpg');
    await copy.click();
    await expect(page.locator('#lens-copy-msg')).toContainText('Photo copied. Open Google Lens and paste it there.');
    expect(await page.evaluate(() => window.__copied)).toEqual([['image/png']]);
    await page.evaluate(() => { window.__fail = true; });
    await copy.click();
    await expect(page.locator('#lens-copy-msg')).toContainText('Could not copy the photo');
  });

  test('a Lens title on the scan screen goes to the Add Car form for you to check, and saves nothing', async ({ page }) => {
    await prepare(page, null);
    await open(page, '#/scan');
    await page.getByText('Identify With Google Lens (Manual)').click();
    await page.getByLabel('Lens Title').fill('silver 1989 Toyota Corolla');
    await page.getByRole('button', { name: 'Read It' }).click();
    await page.getByRole('button', { name: 'Use These' }).click();
    await expect(page.getByRole('heading', { name: 'Add Car' })).toBeVisible();
    await expect(page.getByLabel('Make')).toHaveValue('Toyota');
    await expect(page.getByLabel('Colour')).toHaveValue('Silver');
    await expect(chip(page, 'Colour')).toContainText('Silver');
    await page.evaluate(() => { location.hash = '#/library'; });
    await expect(page.getByRole('list', { name: 'Cars' }).getByRole('listitem')).toHaveCount(20);
  });

  test('the four words: Owned, Duplicate, Wishlist and New, each with an icon and a count where it applies', async ({ page }) => {
    await prepare(page);
    await open(page, '#/scan');
    const v = page.locator('#verdict');
    await typeLookup(page, 'HCT27'); // Deora II, two copies
    await expect(v).toHaveClass(/red/);
    await expect(v.locator('.big')).toContainText('Duplicate');
    await expect(v.locator('.count')).toHaveText('Owned x2');
    await expect(v.locator('.icon')).toHaveText('\u2716');
    await typeLookup(page, 'HCT12'); // Bone Shaker, one copy
    await expect(v).toHaveClass(/red/);
    await expect(v.locator('.big')).toContainText('Owned');
    await expect(v.locator('.big')).not.toContainText('Duplicate');
    await expect(v.locator('.count')).toHaveText('Owned x1');
    await typeLookup(page, 'HCT34'); // Rodger Dodger, wishlist
    await expect(v).toHaveClass(/amber/);
    await expect(v.locator('.big')).toContainText('Wishlist');
    await typeLookup(page, 'HCT05'); // Twin Mill, not owned
    await expect(v).toHaveClass(/green/);
    await expect(v.locator('.big')).toContainText('New');
    await expect(v.locator('.count')).toHaveCount(0);
  });

  test('typed fallback: barcode, name and a miss, and a miss never guesses', async ({ page }) => {
    await prepare(page);
    await open(page, '#/scan');
    await typeLookup(page, '099990100005');
    await expect(page.locator('#verdict')).toContainText('Twin Mill');
    await expect(page.locator('#verdict')).toContainText('the barcode you typed');
    await typeLookup(page, 'deora ii');
    await expect(page.locator('#verdict')).toContainText('Duplicate');
    await typeLookup(page, 'zzzz');
    await expect(page.locator('#verdict')).toContainText('Not Sure');
    await expect(page.locator('#verdict')).not.toHaveClass(/green|red|amber/);
    await expect(page.getByRole('button', { name: 'Add As New Car' })).toBeVisible();
    await typeLookup(page, '099995550000');
    await expect(page.locator('#verdict')).toContainText('No car in this library has that barcode');
    await page.getByRole('button', { name: 'Add As New Car' }).click();
    await expect(page.getByLabel('Barcode Digits')).toHaveValue('099995550000');
  });

  test('Auto-Sort Preview: four chips, automatic collections, a collision note, and Change recomputes at once', async ({ page }) => {
    await prepare(page);
    await open(page, '#/scan');
    await typeLookup(page, 'HCT05');
    await expect(chip(page, 'Series')).toContainText('Sample Series A');
    await expect(chip(page, 'Year')).toContainText('2024');
    await expect(chip(page, 'Colour')).toContainText('Orange');
    await expect(chip(page, 'Format')).toContainText('Not set');
    const joins = page.locator('#sort-preview p', { hasText: 'Would join:' });
    await expect(joins).toContainText('Orange Cars, Series A Cars, and 2024 Releases');
    const note = page.locator('[data-collision]');
    await expect(note).toContainText('Orange Cars, Series A Cars, and 2024 Releases are all automatic collections that match this car');
    // Change Colour to Red: leaves Orange Cars and joins Red Cars; still three, still a collision
    await page.getByRole('button', { name: 'Change Colour' }).click();
    await page.getByLabel('Colour', { exact: true }).fill('Red');
    await page.getByRole('button', { name: 'Apply Colour' }).click();
    await expect(chip(page, 'Colour')).toContainText('Red');
    await expect(joins).toContainText('Series A Cars, 2024 Releases, and Red Cars');
    await expect(joins).not.toContainText('Orange Cars');
    // only that field changed
    await expect(chip(page, 'Series')).toContainText('Sample Series A');
    await expect(chip(page, 'Year')).toContainText('2024');
    // Change Series: two left, the note names two
    await page.getByRole('button', { name: 'Change Series' }).click();
    await page.getByLabel('Series', { exact: true }).fill('Other Series');
    await page.getByRole('button', { name: 'Apply Series' }).click();
    await expect(note).toContainText('2024 Releases and Red Cars are both automatic collections');
    // Change Year: one left, no collision note at all
    await page.getByRole('button', { name: 'Change Year' }).click();
    await page.getByLabel('Year', { exact: true }).fill('2019');
    await page.getByRole('button', { name: 'Apply Year' }).click();
    await expect(joins).toContainText('Red Cars');
    await expect(note).toHaveCount(0);
    // Change Format with the list
    await page.getByRole('button', { name: 'Change Format' }).click();
    await page.getByLabel('Format', { exact: true }).selectOption('carded');
    await page.getByRole('button', { name: 'Apply Format' }).click();
    await expect(chip(page, 'Format')).toContainText('Carded');
    // the overrides are saved with Mark As Owned
    await page.getByRole('button', { name: 'Mark As Owned' }).click();
    await expect(page.locator('#verdict .big')).toContainText('Owned');
    await open(page, '#/car/sample-01');
    await expect(page.getByLabel('Series', { exact: true })).toHaveValue('Other Series');
    await expect(page.getByLabel('Colour')).toHaveValue('Red');
    await expect(page.getByLabel('Release Year')).toHaveValue('2019');
    await expect(page.getByLabel('Condition')).toHaveValue('carded');
  });

  test('a bad year gives a plain message and changes nothing; Escape cancels', async ({ page }) => {
    await prepare(page);
    await open(page, '#/scan');
    await typeLookup(page, 'HCT05');
    await page.getByRole('button', { name: 'Change Year' }).click();
    await page.getByLabel('Year', { exact: true }).fill('abcd');
    await page.getByRole('button', { name: 'Apply Year' }).click();
    await expect(page.locator('#as-msg')).toContainText('Year must be four digits');
    await page.getByLabel('Year', { exact: true }).press('Escape');
    await expect(chip(page, 'Year')).toContainText('2024');
    await expect(page.getByRole('button', { name: 'Change Year' })).toBeFocused();
  });

  test('keyboard: Tab goes Capture, Match, Auto-Sort, and Change works from the keyboard', async ({ page }) => {
    await prepare(page);
    await open(page, '#/scan');
    await typeLookup(page, 'HCT05');
    const order = await page.evaluate(() => {
      const els = [...document.querySelectorAll('main a, main button, main input, main select, main summary, main label.btn')].filter((e) => e.offsetParent !== null);
      const pos = (sel) => els.findIndex((e) => e.matches(sel));
      return [pos('#typed-q'), pos('#lens-panel > summary'), pos('[data-chip=series]'), pos('#act-owned')];
    });
    expect(order.every((n) => n >= 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    const change = page.getByRole('button', { name: 'Change Year' });
    await change.focus();
    await page.keyboard.press('Enter');
    await expect(page.getByLabel('Year', { exact: true })).toBeFocused();
    await page.keyboard.press('ControlOrMeta+A');
    await page.keyboard.type('2020');
    await page.keyboard.press('Enter');
    await expect(chip(page, 'Year')).toContainText('2020');
    await expect(page.getByRole('button', { name: 'Change Year' })).toBeFocused();
    // the focus ring is visible on a chip button
    await page.getByRole('button', { name: 'Change Series' }).focus();
    const outline = await page.getByRole('button', { name: 'Change Series' }).evaluate((e) => [getComputedStyle(e).outlineStyle, parseFloat(getComputedStyle(e).outlineWidth)]);
    expect(outline[0]).toBe('solid');
    expect(outline[1]).toBeGreaterThanOrEqual(2.5);
  });

  test('damaged collection records in storage are skipped and the screen still works', async ({ page }) => {
    await prepare(page, [null, 'text', { kind: 'auto' }, { kind: 'auto', rules: [null, 3] }, { kind: 'manual', carIds: 'abc' }, autoCol('col-orange', 'Orange Cars', [['colour', 'Orange']])]);
    await open(page, '#/scan');
    await typeLookup(page, 'HCT05');
    await expect(page.locator('#sort-preview')).toContainText('Would join: Orange Cars');
    await open(page, '#/car/new');
    await page.getByLabel('Name').fill('Quick');
    await page.getByRole('button', { name: 'Save Car' }).click();
    await expect(page.getByRole('heading', { name: 'My Library' })).toBeVisible();
  });

  test('Add Car form: the preview follows the form, Change edits the form field, and Lens fills it', async ({ page }) => {
    await prepare(page, [autoCol('col-ford', 'Fords', [['make', 'Ford']]), autoCol('col-red', 'Red Cars', [['colour', 'Red']])]);
    await open(page, '#/car/new');
    await expect(page.getByRole('heading', { name: 'Auto-Sort Preview' })).toBeVisible();
    await expect(page.locator('#sort-preview')).toContainText('No automatic collection matches yet');
    await page.getByLabel('Lens Title').fill('red 1970 Ford Mustang');
    await page.getByRole('button', { name: 'Read It' }).click();
    await page.getByRole('button', { name: 'Use These' }).click();
    await expect(chip(page, 'Colour')).toContainText('Red');
    await expect(page.locator('#sort-preview')).toContainText('Would join: Fords and Red Cars');
    await expect(page.locator('[data-collision]')).toContainText('Fords and Red Cars are both automatic collections');
    await page.getByRole('button', { name: 'Change Colour' }).click();
    await page.locator('#as-edit').fill('Blue');
    await page.getByRole('button', { name: 'Apply Colour' }).click();
    await expect(page.locator('#f-colour')).toHaveValue('Blue');
    await expect(page.locator('#sort-preview')).toContainText('Would join: Fords');
    await expect(page.locator('[data-collision]')).toHaveCount(0);
    await page.getByRole('button', { name: 'Change Format' }).click();
    await page.locator('#as-edit').selectOption('loose');
    await page.getByRole('button', { name: 'Apply Format' }).click();
    await expect(page.locator('#f-condition')).toHaveValue('loose');
    // typing in the form updates the preview
    await page.locator('#f-series').fill('Mainline');
    await expect(chip(page, 'Series')).toContainText('Mainline');
    // Enter inside a chip editor does not submit the form
    await page.getByRole('button', { name: 'Change Year' }).click();
    await page.locator('#as-edit').fill('1999');
    await page.keyboard.press('Enter');
    await expect(page.getByRole('heading', { name: 'Add Car' })).toBeVisible();
    await expect(page.locator('#f-year')).toHaveValue('1999');
    await page.getByRole('button', { name: 'Save Car' }).click();
    await expect(page.getByRole('heading', { name: 'My Library' })).toBeVisible();
    await expect(page.getByRole('listitem').filter({ hasText: 'Mainline \u00b7 1999' })).toBeVisible();
  });

  test('a car you already own shows Owned x2 on the Add Car form too', async ({ page }) => {
    await prepare(page, null);
    await open(page, '#/car/new');
    await page.getByLabel('Name').fill('Deora II');
    await page.getByText('More Details').click();
    await page.getByLabel('Series', { exact: true }).fill('Sample Series A');
    await expect(page.locator('#sort-preview')).toContainText('Already in your library: Owned x2');
  });

  for (const scheme of ['dark', 'light']) {
    test(`axe is clean on the Scan screen with a result, an open editor, and the Lens panel (${scheme})`, async ({ page }) => {
      await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' });
      await prepare(page);
      await open(page, '#/scan');
      await expectNoAxeViolations(page);
      await page.getByText('Identify With Google Lens (Manual)').click();
      await page.getByLabel('Lens Title').fill('red 1970 Ford Mustang');
      await page.getByRole('button', { name: 'Read It' }).click();
      await expectNoAxeViolations(page);
      for (const q of ['HCT27', 'HCT12', 'HCT34', 'HCT05', 'zzzz']) {
        await typeLookup(page, q);
        await expectNoAxeViolations(page);
      }
      await typeLookup(page, 'HCT05');
      await page.getByRole('button', { name: 'Change Colour' }).click();
      await expectNoAxeViolations(page);
      await page.getByLabel('Colour', { exact: true }).fill('Red');
      await page.getByRole('button', { name: 'Apply Colour' }).click();
      await expectNoAxeViolations(page);
      await open(page, '#/car/new');
      await page.getByRole('button', { name: 'Change Format' }).click();
      await expectNoAxeViolations(page);
    });
  }

  for (const width of [1440, 1280, 390]) {
    test(`no sideways scroll or clipped chips at ${width} px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await prepare(page);
      await open(page, '#/scan');
      await typeLookup(page, 'HCT05');
      await page.getByText('Identify With Google Lens (Manual)').click();
      await page.getByRole('button', { name: 'Change Colour' }).click();
      const box = await page.evaluate(() => ({
        scroll: document.documentElement.scrollWidth, width: document.documentElement.clientWidth,
        clipped: [...document.querySelectorAll('.chip, .chip *, #typed *, .verdict')].filter((e) => e.offsetParent !== null && (e.getBoundingClientRect().right > document.documentElement.clientWidth + 0.5 || e.getBoundingClientRect().left < -0.5)).map((e) => e.className || e.tagName),
        cols: new Set([...document.querySelectorAll('.chips > .chip')].map((e) => Math.round(e.getBoundingClientRect().top))).size,
      }));
      expect(box.scroll).toBeLessThanOrEqual(box.width);
      expect(box.clipped).toEqual([]);
      // four chips: one row of four on wide screens, two rows of two on a phone (never a single chip alone on a row)
      expect(box.cols).toBe(width >= 880 ? 1 : 2);
    });
  }
});
