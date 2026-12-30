import test from 'node:test';
import assert from 'node:assert/strict';
import { toBackup, fromBackup, applyCsvMemberships } from '../../src/lib/backup.js';
import { makeCar } from '../../src/lib/library.js';
import { makeCollection, collectionCars } from '../../src/lib/collections.js';

test('a backup keeps cars, manual members, rules, match mode and dismissed suggestions', () => {
  const cars = [makeCar({ id: 'a', name: 'Corolla', make: 'Toyota' }), makeCar({ id: 'b', name: 'Mustang', make: 'Ford' })];
  const cols = [makeCollection({ id: 'm1', name: 'Garage', kind: 'manual', carIds: ['b'] }), makeCollection({ id: 'r1', name: 'Toyotas', kind: 'auto', match: 'any', rules: [{ field: 'make', op: 'is', value: 'Toyota' }, { field: 'modelYear', op: 'between', value: '1980', value2: '1989' }] })];
  const back = fromBackup(toBackup(cars, cols, ['colour:silver']));
  assert.deepEqual(back.cars, cars);
  assert.deepEqual(back.collections, cols);
  assert.deepEqual(back.dismissed, ['colour:silver']);
  assert.deepEqual(collectionCars(back.cars, back.collections[1]).map((c) => c.id), ['a']);
});

test('a file that is not a backup is refused', () => {
  assert.throws(() => fromBackup('{"hello":1}'), /not a Pocket Fleet backup/);
  assert.throws(() => fromBackup('nope'), /not a Pocket Fleet backup/);
});

test('CSV collection names rebuild manual collections and reuse existing ones', () => {
  const existing = [makeCollection({ id: 'm1', name: 'Garage', kind: 'manual', carIds: ['a'] })];
  const out = applyCsvMemberships(existing, new Map([['b', ['garage', 'New One']], ['a', ['Garage']]]));
  assert.equal(out.length, 2);
  assert.deepEqual(out.find((c) => c.id === 'm1').carIds, ['a', 'b']);
  assert.deepEqual(out.find((c) => c.name === 'New One').carIds, ['b']);
});

test('the old working-name format id is not accepted', () => {
  assert.throws(() => fromBackup('{"format":"garage-shelf-backup","version":1,"cars":[],"collections":[]}'), /not a Pocket Fleet backup/);
  assert.equal(JSON.parse(toBackup([], [])).format, 'pocket-fleet-backup');
});
