import test from 'node:test';
import assert from 'node:assert/strict';
import { makeCar, duplicates, missingBySeries, summary, shopVerdict, searchCars, markOwned, isOwned } from '../../src/lib/library.js';

const lib = () => [
  makeCar({ id: 'a', name: 'Twin Mill', series: 'S1', status: 'owned', quantity: 2 }),
  makeCar({ id: 'b', name: 'Bone Shaker', series: 'S1', status: 'wishlist' }),
  makeCar({ id: 'c', name: 'Rip Rod', series: 'S1' }),
  makeCar({ id: 'd', name: 'Deora II', series: 'S2', status: 'owned', treasureHunt: 'sth' }),
  makeCar({ id: 'e', name: 'Fiat 500', series: '', treasureHunt: 'th' }),
];

test('makeCar fills safe defaults and cleans the fields', () => {
  const c = makeCar({ name: '  Twin Mill ', toyNumber: 'hct05', barcode: '0 74299-12345', status: 'bogus', treasureHunt: 'x' });
  assert.equal(c.name, 'Twin Mill');
  assert.equal(c.toyNumber, 'HCT05');
  assert.equal(c.barcode, '07429912345');
  assert.equal(c.status, 'none');
  assert.equal(c.treasureHunt, 'none');
  assert.match(c.id, /^c[0-9a-z]{10}$/);
});

test('an owned car defaults to quantity 1', () => {
  assert.equal(makeCar({ name: 'X', status: 'owned' }).quantity, 1);
});

test('duplicates are owned cars with more than one copy', () => {
  assert.deepEqual(duplicates(lib()).map((c) => c.id), ['a']);
});

test('missing by series lists what is not owned, per series', () => {
  const rows = missingBySeries(lib());
  const s1 = rows.find((r) => r.series === 'S1');
  assert.equal(s1.total, 3);
  assert.equal(s1.owned, 1);
  assert.deepEqual(s1.missing.map((c) => c.id), ['b', 'c']);
  assert.equal(rows.find((r) => r.series === 'S2').missing.length, 0);
  assert.ok(rows.find((r) => r.series === 'No Series'));
});

test('summary counts owned, wishlist, duplicates and treasure hunts', () => {
  assert.deepEqual(summary(lib()), { total: 5, owned: 2, wishlist: 1, duplicates: 1, th: 1, sth: 1 });
});

test('shop verdicts: green not owned, red owned, amber wishlist, none when unsure', () => {
  const [a, b, c] = lib();
  assert.equal(shopVerdict(a).tone, 'red');
  assert.equal(shopVerdict(b).tone, 'amber');
  assert.equal(shopVerdict(c).tone, 'green');
  assert.equal(shopVerdict(null).tone, 'none');
  for (const car of [a, b, c, null]) assert.ok(shopVerdict(car).icon && shopVerdict(car).label, 'every verdict has an icon and a word, not just a colour');
});

test('search looks across name, series and toy number', () => {
  const l = [makeCar({ name: 'Twin Mill', toyNumber: 'HCT05' }), makeCar({ name: 'Rip Rod', toyNumber: 'HDC08' })];
  assert.equal(searchCars(l, 'hdc').length, 1);
  assert.equal(searchCars(l, '').length, 2);
});

test('markOwned adds a copy', () => {
  const c = markOwned(makeCar({ name: 'X' }));
  assert.ok(isOwned(c));
  assert.equal(markOwned(c).quantity, 2);
});
