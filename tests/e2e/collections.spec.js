import { test, expect } from '@playwright/test';
import { open, loadSamples, setStatus, expectNoAxeViolations } from './helpers.js';
import { readFile } from 'node:fs/promises';

const carsList = (page, name = 'Cars') => page.getByRole('list', { name }).getByRole('listitem');

async function makeManual(page, name) {
  await open(page, '#/collection/new');
  await page.getByLabel('Name').fill(name);
  await page.getByRole('button', { name: 'Save Collection' }).click();
  await expect(page.getByRole('heading', { name, level: 2 })).toBeVisible();
}

test.describe('collections', () => {
  test('a manual collection: create, add cars from its page, remove, rename and delete', async ({ page }) => {
    await loadSamples(page);
    await makeManual(page, 'Weekend Box');
    await page.getByLabel('Find Cars').fill('twin');
    await page.getByLabel(/Twin Mill/).check();
    await page.getByRole('button', { name: 'Add Selected Cars' }).click();
    await expect(page.getByRole('heading', { name: 'Cars In This Collection (1)' })).toBeVisible();
    await page.getByRole('button', { name: 'Remove Twin Mill from collection' }).click();
    await expect(page.getByRole('heading', { name: 'Cars In This Collection (0)' })).toBeVisible();
    await page.getByLabel('Name').fill('Weekend Shelf');
    await page.getByRole('button', { name: 'Save Collection' }).click();
    await expect(page.getByRole('heading', { name: 'Weekend Shelf', level: 2 })).toBeVisible();
    page.once('dialog', (d) => d.accept());
    await page.getByRole('button', { name: 'Delete Collection' }).click();
    await expect(page.getByText('No collections yet.')).toBeVisible();
  });

  test('a car can be ticked into several collections from its page and from the library', async ({ page }) => {
    await loadSamples(page);
    await makeManual(page, 'Garage');
    await makeManual(page, 'Favourites');
    await open(page, '#/car/sample-02');
    await page.getByRole('checkbox', { name: 'Garage' }).check();
    await page.getByRole('checkbox', { name: 'Favourites' }).check();
    await open(page, '#/library?sel=1');
    await page.getByLabel('Select Rip Rod').check();
    await page.getByLabel('Collection', { exact: true }).selectOption({ label: 'Garage' });
    await page.getByRole('button', { name: 'Add Selected To Collection' }).click();
    await expect(page.getByRole('heading', { name: 'Cars In This Collection (2)' })).toBeVisible();
    await open(page, '#/collections');
    await expect(page.getByRole('listitem').filter({ hasText: 'Favourites' })).toContainText('1 car');
  });

  test('an automatic collection follows its rules, and a new car joins by itself', async ({ page }) => {
    await loadSamples(page);
    await open(page, '#/collection/new');
    await page.getByLabel('Name').fill('Fords');
    await page.getByLabel('Automatic (rules decide)').check();
    await page.getByLabel('Value').fill('Ford');
    await page.getByRole('button', { name: 'Save Collection' }).click();
    await expect(page.getByRole('heading', { name: 'Cars In This Collection (1)' })).toBeVisible();
    await expect(carsList(page, 'Cars in this collection')).toContainText('Ford Mustang');
    // Add another Ford: it appears with no further clicks.
    await open(page, '#/car/new');
    await page.getByLabel('Name').fill('Ford GT');
    await page.getByText('More Details').click();
    await page.getByLabel('Make').fill('Ford');
    await page.getByRole('button', { name: 'Save Car' }).click();
    await expect(page.getByRole('heading', { name: 'My Library' })).toBeVisible();
    await page.evaluate(() => { location.hash = '#/collections'; });
    await page.getByRole('link', { name: /Fords/ }).click();
    await expect(page.getByRole('heading', { name: 'Cars In This Collection (2)' })).toBeVisible();
  });

  test('rules can be edited: a year range with match any', async ({ page }) => {
    await loadSamples(page);
    await open(page, '#/collection/new');
    await page.getByLabel('Name').fill('Old Chevys');
    await page.getByLabel('Automatic (rules decide)').check();
    await page.getByLabel('Field').selectOption('modelYear');
    await page.getByLabel('Test').selectOption('between');
    await page.getByLabel('From').fill('1950');
    await page.getByLabel('To', { exact: true }).fill('1960');
    await page.getByRole('button', { name: 'Save Collection' }).click();
    await expect(page.getByRole('heading', { name: 'Cars In This Collection (1)' })).toBeVisible();
    await expect(page.getByText('Model Year is between 1950 and 1960')).toBeVisible();
  });

  test('an automatic collection needs at least one rule with a value', async ({ page }) => {
    await open(page, '#/collection/new');
    await page.getByLabel('Name').fill('Empty');
    await page.getByLabel('Automatic (rules decide)').check();
    await page.getByRole('button', { name: 'Save Collection' }).click();
    await expect(page.getByRole('alert').filter({ hasText: 'at least one rule' })).toBeVisible();
  });

  test('the Chevrolet suggestion appears at three cars, can be made, and a dismissed one never returns', async ({ page }) => {
    await loadSamples(page);
    await open(page, '#/collections');
    await expect(page.getByRole('button', { name: 'Create A Chevrolet Collection' })).toBeVisible();
    await page.getByRole('button', { name: 'Create A Chevrolet Collection' }).locator('xpath=following-sibling::button').click();
    await page.reload();
    await page.waitForFunction(() => window.__hwkReady === true);
    await expect(page.getByRole('button', { name: 'Create A Chevrolet Collection' })).toHaveCount(0);
    await open(page, '#/library');
    await expect(page.getByRole('button', { name: 'Create A Chevrolet Collection' })).toHaveCount(0);
  });

  test('making a suggestion creates the collection with the three cars', async ({ page }) => {
    await loadSamples(page);
    await open(page, '#/collections');
    await page.getByRole('button', { name: 'Create A Chevrolet Collection' }).click();
    await expect(page.getByRole('heading', { name: 'Chevrolet Cars' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Cars In This Collection (3)' })).toBeVisible();
  });

  test('group and sort the library, with a filter on top', async ({ page }) => {
    await loadSamples(page);
    await setStatus(page, 'sample-07', 'owned', 1);
    await open(page, '#/library');
    await page.getByLabel('Show').selectOption('owned');
    await page.getByLabel('Group By').selectOption('make');
    await expect(page.getByRole('heading', { name: 'Chevrolet (1)' })).toBeVisible();
    await page.getByLabel('Show').selectOption('all');
    await expect(page.getByRole('heading', { name: 'Chevrolet (3)' })).toBeVisible();
    await expect(page.getByRole('heading', { name: '(Not Set) (6)' })).toBeVisible();
    await page.getByLabel('Group By').selectOption('none');
    await page.getByLabel('Sort By').selectOption('series');
    await expect(carsList(page).first()).toContainText('Sample Series A');
  });
});

test.describe('add car with more details and a pasted Lens answer', () => {
  test('only the name is needed; the details sit under More Details', async ({ page }) => {
    await open(page, '#/car/new');
    await expect(page.getByLabel('Make')).toBeHidden();
    await page.getByLabel('Name').fill('Quick Car');
    await page.getByRole('button', { name: 'Save Car' }).click();
    await expect(page.getByRole('listitem').filter({ hasText: 'Quick Car' })).toBeVisible();
  });

  test('a Lens title fills the form after you confirm, and saves nothing by itself', async ({ page }) => {
    await open(page, '#/car/new');
    await expect(page.getByRole('link', { name: 'Open Google Lens' })).toHaveAttribute('href', 'https://lens.google.com/');
    await page.getByLabel('Lens Title').fill('silver 1989 Toyota Corolla');
    await page.getByRole('button', { name: 'Read It' }).click();
    await expect(page.getByText('Colour:')).toBeVisible();
    // Reading alone must not save a car.
    await page.evaluate(() => { location.hash = '#/library'; });
    await expect(page.getByText('Your library is empty.')).toBeVisible();
    await open(page, '#/car/new');
    await page.getByLabel('Lens Title').fill('silver 1989 Toyota Corolla');
    await page.getByRole('button', { name: 'Read It' }).click();
    await page.getByRole('button', { name: 'Use These' }).click();
    await expect(page.getByLabel('Make')).toHaveValue('Toyota');
    await expect(page.getByLabel('Model', { exact: true })).toHaveValue('Corolla');
    await expect(page.getByLabel('Model Year')).toHaveValue('1989');
    await expect(page.getByLabel('Colour')).toHaveValue('Silver');
    await expect(page.getByLabel('Name', { exact: true })).toHaveValue('Toyota Corolla');
    await page.getByLabel('Model', { exact: true }).fill('Corolla GT');
    await page.getByRole('button', { name: 'Save Car' }).click();
    await expect(page.getByRole('listitem').filter({ hasText: 'Toyota Corolla' })).toBeVisible();
    await page.getByLabel('Group By').selectOption('colour');
    await expect(page.getByRole('heading', { name: 'Silver (1)' })).toBeVisible();
  });

  test('a title with nothing recognisable says so instead of guessing', async ({ page }) => {
    await open(page, '#/car/new');
    await page.getByLabel('Lens Title').fill('???');
    await page.getByRole('button', { name: 'Read It' }).click();
    await expect(page.getByText('Could not find a colour, make, model or year')).toBeVisible();
  });
});

test.describe('backups keep collections', () => {
  test('JSON backup restores cars, members and rules; CSV restores manual members', async ({ page }) => {
    await loadSamples(page);
    await makeManual(page, 'Garage');
    await open(page, '#/car/sample-03');
    await page.getByRole('checkbox', { name: 'Garage' }).check();
    await open(page, '#/collection/new');
    await page.getByLabel('Name').fill('Fords');
    await page.getByLabel('Automatic (rules decide)').check();
    await page.getByLabel('Value').fill('Ford');
    await page.getByRole('button', { name: 'Save Collection' }).click();
    await expect(page.getByRole('heading', { name: 'Fords', level: 2 })).toBeVisible();

    await open(page, '#/data');
    const [jsonDl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Export Backup' }).click()]);
    const jsonPath = await jsonDl.path();
    const backup = JSON.parse(await readFile(jsonPath, 'utf8'));
    expect(backup.format).toBe('garage-shelf-backup');
    expect(backup.collections.map((c) => c.name).sort()).toEqual(['Fords', 'Garage']);
    expect(backup.collections.find((c) => c.name === 'Fords').rules[0]).toMatchObject({ field: 'make', op: 'is', value: 'Ford' });
    const [csvDl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Export CSV' }).click()]);
    const csv = await readFile(await csvDl.path(), 'utf8');
    expect(csv.split('\r\n')[0]).toContain('make,model,modelYear,line,vehicleType,condition,dateAcquired,price,tags,dateAdded,collections');
    expect(csv).toContain('sample-03,Deora II');
    expect(csv).toMatch(/sample-03,Deora II[^\r]*,Garage\r\n/);

    // Wipe the collections, then restore from the backup.
    for (const name of ['Garage', 'Fords']) {
      await open(page, '#/collections');
      await page.getByRole('link', { name: new RegExp(name) }).click();
      page.once('dialog', (d) => d.accept());
      await page.getByRole('button', { name: 'Delete Collection' }).click();
    }
    await expect(page.getByText('No collections yet.')).toBeVisible();
    await open(page, '#/data');
    await page.locator('#import-json').setInputFiles(jsonPath);
    await expect(page.locator('#json-msg')).toContainText('2 collections');
    await open(page, '#/collections');
    await page.getByRole('link', { name: /Fords/ }).click();
    await expect(page.getByText('Make is Ford')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Cars In This Collection (1)' })).toBeVisible();

    // CSV import rebuilds the manual one by name.
    for (const name of ['Garage', 'Fords']) {
      await open(page, '#/collections');
      await page.getByRole('link', { name: new RegExp(name) }).click();
      page.once('dialog', (d) => d.accept());
      await page.getByRole('button', { name: 'Delete Collection' }).click();
    }
    await open(page, '#/data');
    await page.locator('#import-file').setInputFiles(await csvDl.path());
    await expect(page.locator('#import-msg')).toContainText('Imported 20 cars');
    await open(page, '#/collections');
    await page.getByRole('link', { name: /Garage/ }).click();
    await expect(page.getByRole('heading', { name: 'Cars In This Collection (1)' })).toBeVisible();
    await expect(page.getByRole('link', { name: /Deora II/ })).toBeVisible();
  });

  test('a wrong file gives a plain message', async ({ page }) => {
    await open(page, '#/data');
    await page.locator('#import-json').setInputFiles({ name: 'x.json', mimeType: 'application/json', buffer: Buffer.from('{"hi":1}') });
    await expect(page.locator('#json-msg')).toContainText('not a Garage Shelf backup');
  });
});

test.describe('collection screens are accessible', () => {
  for (const scheme of ['dark', 'light']) {
    test(`axe is clean (${scheme})`, async ({ page }) => {
      await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' });
      await loadSamples(page);
      await makeManual(page, 'Garage');
      await open(page, '#/collection/new');
      await page.getByLabel('Automatic (rules decide)').check();
      await expectNoAxeViolations(page);
      for (const hash of ['#/collections', '#/library?group=make&sort=modelYear', '#/library?sel=1', '#/car/new', '#/car/sample-08']) {
        await open(page, hash);
        await expectNoAxeViolations(page);
      }
      await open(page, '#/car/new');
      await page.getByText('More Details').click();
      await page.getByLabel('Lens Title').fill('red 1970 Ford Mustang');
      await page.getByRole('button', { name: 'Read It' }).click();
      await expectNoAxeViolations(page);
    });
  }
});
