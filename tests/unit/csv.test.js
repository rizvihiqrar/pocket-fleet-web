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

test('every new field survives a CSV round trip, including tags and collection names', async () => {
  const { COLUMNS } = await import('../../src/lib/csv.js');
  const car = makeCar({ id: 'n1', name: 'Corolla', make: 'Toyota', model: 'Corolla', modelYear: '1989', colour: 'Silver', line: 'Matchbox', vehicleType: 'van', condition: 'carded', dateAcquired: '2026-05-01', price: '3.50', tags: ['jdm', 'blue; odd'], dateAdded: '2026-05-02' });
  const csv = toCsv([car], new Map([['n1', ['Garage', 'Silver Cars']]]));
  assert.ok(COLUMNS.includes('collections'));
  const back = fromCsv(csv);
  assert.deepEqual(back.cars[0], { ...car, tags: ['jdm', 'blue', 'odd'] }, 'a semicolon inside a tag splits it: tags are plain words');
  assert.deepEqual(back.memberships.get('n1'), ['Garage', 'Silver Cars']);
});

test('an old CSV with only the first eleven columns still imports, with sensible defaults', () => {
  const old = 'id,name,series,year,toyNumber,barcode,colour,treasureHunt,status,quantity,notes\r\nx1,Twin Mill,Series A,2024,HCT05,099990100005,Orange,none,owned,1,old file\r\n';
  const { cars } = fromCsv(old);
  assert.equal(cars[0].id, 'x1');
  assert.equal(cars[0].line, 'Hot Wheels');
  assert.equal(cars[0].vehicleType, 'car');
  assert.equal(cars[0].make, '');
  assert.deepEqual(cars[0].tags, []);
});
