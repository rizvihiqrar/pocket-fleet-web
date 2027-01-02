import { test, expect } from '@playwright/test';
import { open, loadSamples, setStatus, scanFile } from './helpers.js';

// The camera is replaced by choosing a file: the synthetic images in tests/scanner-set/images.
test.describe('scan and quick verdict', () => {
  test.beforeEach(async ({ page }) => {
    await loadSamples(page);
    await setStatus(page, 'sample-03', 'owned', 1); // Deora II: owned
    await setStatus(page, 'sample-04', 'wishlist'); // Rodger Dodger: wishlist
  });

  test('a Pocket Fleet label of an owned car is red, with words and an icon', async ({ page }) => {
    await open(page, '#/scan');
    await scanFile(page, 'label-03.jpg');
    const v = page.locator('#verdict');
    await expect(v).toHaveClass(/red/);
    await expect(v).toContainText('Owned');
    await expect(v).toContainText('Owned x1');
    await expect(v).not.toContainText('Duplicate');
    await expect(v).toContainText('Do not buy a duplicate');
    await expect(v).toContainText('Deora II');
    await expect(v).toContainText('Pocket Fleet label');
  });

  test('a card by its barcode: a car not owned is green', async ({ page }) => {
    await open(page, '#/scan');
    await scanFile(page, 'card-01-clean.jpg');
    await expect(page.locator('#verdict')).toHaveClass(/green/);
    await expect(page.locator('#verdict')).toContainText('New');
    await expect(page.locator('#verdict')).toContainText('Twin Mill');
  });

  test('a wishlist car is amber', async ({ page }) => {
    await open(page, '#/scan');
    await scanFile(page, 'card-04-clean.jpg');
    await expect(page.locator('#verdict')).toHaveClass(/amber/);
    await expect(page.locator('#verdict')).toContainText('Wishlist');
  });

  test('a blurry card is read from its printed text and asks to be checked', async ({ page }) => {
    await open(page, '#/scan');
    await scanFile(page, 'card-03-blur.jpg');
    await expect(page.locator('#verdict')).toContainText('Deora II');
    await expect(page.locator('#verdict')).toContainText('Please check it is the right car');
  });

  test('a card for a car that is not in the library says Not Sure and does not guess', async ({ page }) => {
    await open(page, '#/scan');
    await scanFile(page, 'card-unlisted-1.jpg');
    const v = page.locator('#verdict');
    await expect(v).toContainText('Not Sure');
    await expect(v).not.toHaveClass(/green|red|amber/);
    await expect(page.getByRole('button', { name: 'Add As New Car' })).toBeVisible();
    await expect(page.getByLabel('Search By Hand')).toBeVisible();
  });

  test('a tampered label and an unknown label both say Not Sure', async ({ page }) => {
    await open(page, '#/scan');
    await scanFile(page, 'label-tampered.jpg');
    await expect(page.locator('#verdict')).toContainText('Not Sure');
    await expect(page.locator('#verdict')).toContainText('damaged or altered');
    await scanFile(page, 'label-unknown.jpg');
    await expect(page.locator('#verdict')).toContainText('no car in this library has that id');
  });

  test('Mark As Owned from a scan changes the verdict and the library', async ({ page }) => {
    await open(page, '#/scan');
    await scanFile(page, 'card-01-clean.jpg');
    await page.getByRole('button', { name: 'Mark As Owned' }).click();
    await expect(page.locator('#verdict')).toHaveClass(/red/);
    await open(page, '#/car/sample-01');
    await expect(page.getByLabel('Status')).toHaveValue('owned');
  });

  test('Not This Car drops the match and offers manual search', async ({ page }) => {
    await open(page, '#/scan');
    await scanFile(page, 'card-01-clean.jpg');
    await page.getByRole('button', { name: 'Not This Car' }).click();
    await expect(page.locator('#verdict')).toContainText('Not Sure');
    await page.getByLabel('Search By Hand').fill('twin');
    await expect(page.locator('#m-res')).toContainText('Twin Mill');
  });

  test('add as new car pre-fills what was read', async ({ page }) => {
    await open(page, '#/scan');
    await scanFile(page, 'card-unlisted-1.jpg');
    await page.getByRole('button', { name: 'Add As New Car' }).click();
    await expect(page.getByRole('heading', { name: 'Add Car' })).toBeVisible();
    await expect(page.getByLabel('Toy Number')).toHaveValue(/^H\w{3,4}7\d?$/);
    await expect(page.getByLabel('Barcode Digits')).toHaveValue('099991230008');
  });
});
