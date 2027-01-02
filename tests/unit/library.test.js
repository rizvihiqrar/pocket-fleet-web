import test from 'node:test';
import assert from 'node:assert/strict';
import { makeCar, duplicates, missingBySeries, summary, shopVerdict, lookupTyped, RESULT_WORDS, searchCars, markOwned, isOwned } from '../../src/lib/library.js';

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

test('instant result uses exactly Owned, Duplicate, Wishlist and New, with an icon and words', () => {
  const [a, b, c, d] = lib();
  // a owns 2 copies, d owns 1, b is on the wishlist, c is not owned
  assert.deepEqual([a, d, b, c].map((x) => shopVerdict(x).label), ['Duplicate', 'Owned', 'Wishlist', 'New']);
  assert.deepEqual([a, d, b, c].map((x) => shopVerdict(x).tone), ['red', 'red', 'amber', 'green']);
  assert.deepEqual(RESULT_WORDS, ['Owned', 'Duplicate', 'Wishlist', 'New']);
  assert.equal(shopVerdict(null).tone, 'none');
  assert.equal(shopVerdict(null).label, 'Not Sure');
  for (const car of [a, b, c, d, null]) assert.ok(shopVerdict(car).icon && shopVerdict(car).label, 'every verdict has an icon and a word, not just a colour');
});

test('Owned x1 is Owned; two or more copies is Duplicate and shows the count', () => {
  const one = makeCar({ name: 'X', status: 'owned', quantity: 1 });
  const two = makeCar({ name: 'X', status: 'owned', quantity: 2 });
  const five = makeCar({ name: 'X', status: 'owned', quantity: 5 });
  assert.equal(shopVerdict(one).label, 'Owned');
  assert.equal(shopVerdict(one).count, 'Owned x1');
  assert.equal(shopVerdict(two).label, 'Duplicate');
  assert.equal(shopVerdict(two).count, 'Owned x2');
  assert.equal(shopVerdict(five).count, 'Owned x5');
  assert.equal(shopVerdict(markOwned(one)).label, 'Duplicate', 'adding a copy turns Owned into Duplicate');
  // A car marked owned with quantity 0 is not owned.
  assert.equal(shopVerdict({ ...one, quantity: 0 }).label, 'New');
});

test('typed fallback: barcode, toy number and name give the same kind of answer as a scan', () => {
  const l = [
    makeCar({ id: 'a', name: 'Twin Mill', toyNumber: 'HCT05', barcode: '074299123456' }),
    makeCar({ id: 'b', name: 'Rip Rod', toyNumber: 'HDC08', barcode: '074299999990' }),
    makeCar({ id: 'c', name: 'Bone Shaker', toyNumber: 'HDC09', barcode: '074299999990' }),
  ];
  const bc = lookupTyped(l, ' 0 74299 123456 ');
  assert.equal(bc.outcome, 'match');
  assert.equal(bc.car.id, 'a');
  assert.equal(bc.via, 'typed-barcode');
  assert.equal(lookupTyped(l, '4299123456 ').outcome, 'not-sure', 'a barcode that is not in the library is Not Sure');
  const shared = lookupTyped(l, '074299999990');
  assert.equal(shared.outcome, 'not-sure', 'a shared barcode is never guessed');
  assert.deepEqual(shared.candidates.map((c) => c.id).sort(), ['b', 'c']);
  assert.equal(lookupTyped(l, 'hdc08').car.id, 'b');
  assert.equal(lookupTyped(l, 'hdc08').via, 'typed-toy-number');
  assert.equal(lookupTyped(l, 'bone shaker').via, 'typed-name');
  const partial = lookupTyped(l, 'twin');
  assert.equal(partial.outcome, 'not-sure');
  assert.deepEqual(partial.candidates.map((c) => c.id), ['a']);
  assert.equal(lookupTyped(l, '999999999999').outcome, 'not-sure');
  assert.equal(lookupTyped(l, '').outcome, 'not-sure');
  assert.equal(lookupTyped(null, 'x').outcome, 'not-sure', 'no library at all does not throw');
  assert.equal(lookupTyped([null, 'x', { name: 'Fine' }], 'fine').car.name, 'Fine', 'junk records are skipped');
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
