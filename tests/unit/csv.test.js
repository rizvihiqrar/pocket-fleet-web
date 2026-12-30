import test from 'node:test';
import assert from 'node:assert/strict';
import { toCsv, fromCsv, mergeImport, parseCsvRows } from '../../src/lib/csv.js';
import { makeCar } from '../../src/lib/library.js';

test('CSV round trip keeps every field, including commas, quotes and new lines', () => {
  const cars = [makeCar({ id: 'x1', name: 'Mazda "RX-7", Turbo', series: 'A, B', year: 2024, toyNumber: 'HKG26', colour: 'Red', status: 'owned', quantity: 3, notes: 'line one\nline two' })];
  const back = fromCsv(toCsv(cars)).cars;
  assert.deepEqual(back, cars);
});

test('the id stays the same after export and import, so printed labels still match', () => {
  const cars = [makeCar({ name: 'A' }), makeCar({ name: 'B' })];
  const back = fromCsv(toCsv(cars)).cars;
  assert.deepEqual(back.map((c) => c.id), cars.map((c) => c.id));
});

test('rows without a name are skipped and reported', () => {
  const r = fromCsv('id,name\r\nx,Twin Mill\r\ny,\r\n');
  assert.equal(r.cars.length, 1);
  assert.deepEqual(r.skipped, [3]);
});

test('a file with no name column is refused', () => {
  assert.throws(() => fromCsv('a,b\n1,2\n'), /no name column/);
});

test('merge updates cars with the same id and adds new ones', () => {
  const a = makeCar({ id: '1', name: 'Old' });
  const merged = mergeImport([a], [makeCar({ id: '1', name: 'New' }), makeCar({ id: '2', name: 'Other' })]);
  assert.equal(merged.length, 2);
  assert.equal(merged.find((c) => c.id === '1').name, 'New');
});

test('parser handles a byte order mark and blank lines', () => {
  assert.deepEqual(parseCsvRows('\uFEFFa,b\n\n1,2\n'), [['a', 'b'], ['1', '2']]);
});
