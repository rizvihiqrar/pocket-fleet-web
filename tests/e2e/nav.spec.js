import { test, expect } from '@playwright/test';
import { open, expectNoAxeViolations } from './helpers.js';

const nav = (page) => page.getByRole('navigation', { name: 'Main' });
const moreBtn = (page) => nav(page).getByRole('button', { name: 'More' });
const menu = (page) => page.locator('#more-menu');

test.describe('navigation: Scan, Library, More', () => {
  test('the app opens on Scan, with Scan marked as the current page', async ({ page }) => {
    await page.goto('/');
    await page.waitForFunction(() => window.__hwkReady === true);
    await expect(page.getByRole('heading', { name: 'Scan A Card' })).toBeVisible();
    await expect(nav(page).getByRole('link', { name: 'Scan' })).toHaveAttribute('aria-current', 'page');
    await expect(nav(page).getByRole('link', { name: 'Library' })).not.toHaveAttribute('aria-current', 'page');
  });

  test('Scan says so when the library is empty, and not once it has cars', async ({ page }) => {
    await open(page, '#/scan');
    await expect(page.locator('#empty-hint')).toContainText('Your library is empty');
    await open(page, '#/library');
    await page.getByRole('button', { name: 'Load Sample Entries' }).click();
    await expect(page.getByRole('list', { name: 'Cars' }).getByRole('listitem')).toHaveCount(20);
    await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Scan' }).click();
    await expect(page.getByRole('heading', { name: 'Scan A Card' })).toBeVisible();
    await expect(page.locator('#empty-hint')).toHaveCount(0);
  });

  test('the notices stay on the page: unofficial, sample entries, and this device only', async ({ page }) => {
    await open(page, '#/scan');
    const foot = page.locator('footer');
    await expect(foot).toContainText('Not affiliated with Mattel');
    await expect(foot).toContainText('Sample entries are for trying the app');
    await expect(foot).toContainText('stores everything on this device, uploads nothing');
  });

  test('the theme button is an icon with a name, a pressed state, and a 44 pixel target', async ({ page }) => {
    await open(page, '#/scan');
    const t = page.getByRole('button', { name: 'Switch Theme' });
    const before = await t.getAttribute('aria-pressed');
    const size = await t.boundingBox();
    expect(size.width).toBeGreaterThanOrEqual(43.5);
    expect(size.height).toBeGreaterThanOrEqual(43.5);
    await t.click();
    expect(await t.getAttribute('aria-pressed')).not.toBe(before);
  });

  test('More opens a list of Collections, Series, Labels, and Data, and is closed at first', async ({ page }) => {
    await open(page, '#/scan');
    await expect(moreBtn(page)).toHaveAttribute('aria-expanded', 'false');
    await expect(moreBtn(page)).toHaveAttribute('aria-controls', 'more-menu');
    await expect(menu(page)).toBeHidden();
    await moreBtn(page).click();
    await expect(moreBtn(page)).toHaveAttribute('aria-expanded', 'true');
    await expect(menu(page).getByRole('link')).toHaveText(['Collections', 'Series', 'Labels', 'Data']);
    await moreBtn(page).click();
    await expect(moreBtn(page)).toHaveAttribute('aria-expanded', 'false');
    await expect(menu(page)).toBeHidden();
  });

  test('Escape closes More and puts focus back on the button', async ({ page }) => {
    await open(page, '#/scan');
    await moreBtn(page).focus();
    await page.keyboard.press('Enter');
    await expect(menu(page)).toBeVisible();
    await page.keyboard.press('Tab');
    await expect(menu(page).getByRole('link', { name: 'Collections' })).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(menu(page)).toBeHidden();
    await expect(moreBtn(page)).toBeFocused();
    await expect(moreBtn(page)).toHaveAttribute('aria-expanded', 'false');
  });

  test('a click outside closes More', async ({ page }) => {
    await open(page, '#/scan');
    await moreBtn(page).click();
    await expect(menu(page)).toBeVisible();
    await page.locator('h2').click();
    await expect(menu(page)).toBeHidden();
    await expect(moreBtn(page)).toHaveAttribute('aria-expanded', 'false');
  });

  test('arrow keys move through the list, and Tab past the end closes it', async ({ page }) => {
    await open(page, '#/scan');
    await moreBtn(page).focus();
    await page.keyboard.press('Enter');
    await page.keyboard.press('ArrowDown');
    await expect(menu(page).getByRole('link', { name: 'Collections' })).toBeFocused();
    await page.keyboard.press('ArrowDown');
    await expect(menu(page).getByRole('link', { name: 'Series' })).toBeFocused();
    await page.keyboard.press('ArrowUp');
    await page.keyboard.press('ArrowUp');
    await expect(menu(page).getByRole('link', { name: 'Data' })).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(menu(page)).toBeHidden();
  });

  test('choosing a link goes there, closes the list, and keeps focus on the button', async ({ page }) => {
    await open(page, '#/scan');
    await moreBtn(page).click();
    await menu(page).getByRole('link', { name: 'Series' }).click();
    await expect(page.getByRole('heading', { name: 'Series', exact: true })).toBeVisible();
    await expect(menu(page)).toBeHidden();
    await expect(moreBtn(page)).toBeFocused();
  });

  test('More is marked as current on a page inside it, and only there', async ({ page }) => {
    await open(page, '#/series');
    await expect(moreBtn(page)).toHaveAttribute('aria-current', 'true');
    await moreBtn(page).click();
    await expect(menu(page).getByRole('link', { name: 'Series' })).toHaveAttribute('aria-current', 'page');
    await expect(menu(page).getByRole('link', { name: 'Data' })).not.toHaveAttribute('aria-current', 'page');
    for (const hash of ['#/scan', '#/library', '#/car/new']) {
      await open(page, hash);
      await expect(moreBtn(page)).not.toHaveAttribute('aria-current', 'true');
    }
    await open(page, '#/collection/new');
    await expect(moreBtn(page)).toHaveAttribute('aria-current', 'true');
  });

  test('the old Shop Trip address goes to Scan with Quick Verdict on', async ({ page }) => {
    await open(page, '#/shop');
    await expect(page).toHaveURL(/#\/scan$/);
    await expect(page.getByRole('heading', { name: 'Scan A Card' })).toBeVisible();
    await expect(page.getByLabel('Quick Verdict')).toBeChecked();
    await expect(page.getByText('Check A Card')).toBeVisible();
  });

  test('Quick Verdict is off at first, says what it does, and is remembered', async ({ page }) => {
    await open(page, '#/scan');
    const sw = page.getByLabel('Quick Verdict');
    await expect(sw).not.toBeChecked();
    await expect(page.locator('#quick-hint')).toContainText('For a card on the peg in a shop');
    await expect(page.getByText('Take Or Choose Photo')).toBeVisible();
    await sw.check();
    await expect(page.getByText('Check A Card')).toBeVisible();
    await page.reload();
    await page.waitForFunction(() => window.__hwkReady === true);
    await expect(page.getByLabel('Quick Verdict')).toBeChecked();
    await page.getByLabel('Quick Verdict').uncheck();
    await page.reload();
    await page.waitForFunction(() => window.__hwkReady === true);
    await expect(page.getByLabel('Quick Verdict')).not.toBeChecked();
    await expect(page.getByText('Take Or Choose Photo')).toBeVisible();
  });

  test('the bigger Quick Verdict style stays on the Scan screen only', async ({ page }) => {
    await open(page, '#/shop');
    await expect(page.locator('main')).toHaveClass(/quick-on/);
    await open(page, '#/library');
    await expect(page.locator('main')).not.toHaveClass(/quick-on/);
  });

  for (const width of [1440, 1280, 390]) {
    test(`the bar stays on one calm row at ${width} px, closed and open`, async ({ page }) => {
      await page.setViewportSize({ width, height: 800 });
      await open(page, '#/scan');
      const measure = () => page.evaluate(() => {
        const items = [...document.querySelectorAll('.tabs > a, .tabs .more-btn')];
        const navEl = document.querySelector('.tabs');
        const vw = document.documentElement.clientWidth;
        const m = document.getElementById('more-menu');
        const r = m.hidden ? null : m.getBoundingClientRect();
        return {
          tops: new Set(items.map((e) => Math.round(e.getBoundingClientRect().top))).size,
          navScrolls: navEl.scrollWidth > navEl.clientWidth,
          pageScrolls: document.documentElement.scrollWidth > vw,
          menuInside: r ? r.left >= 0 && r.right <= vw && r.bottom <= window.innerHeight : true,
          small: [...items, ...(m.hidden ? [] : [...m.querySelectorAll('a')])].filter((e) => e.getBoundingClientRect().height < 43.5).map((e) => e.textContent),
          themeInside: document.getElementById('theme-toggle').getBoundingClientRect().right <= vw,
        };
      });
      const closed = await measure();
      expect(closed).toEqual({ tops: 1, navScrolls: false, pageScrolls: false, menuInside: true, small: [], themeInside: true });
      await moreBtn(page).click();
      const open_ = await measure();
      expect(open_).toEqual({ tops: 1, navScrolls: false, pageScrolls: false, menuInside: true, small: [], themeInside: true });
    });
  }

  for (const scheme of ['dark', 'light']) {
    test(`axe finds no violations with More open (${scheme})`, async ({ page }) => {
      await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' });
      for (const hash of ['#/scan', '#/series']) {
        await open(page, hash);
        await moreBtn(page).click();
        await expect(menu(page)).toBeVisible();
        await expectNoAxeViolations(page);
        await page.keyboard.press('Escape');
      }
    });
  }
});
