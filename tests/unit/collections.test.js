import test from 'node:test';
import assert from 'node:assert/strict';
import { makeCar } from '../../src/lib/library.js';
import { ruleMatches, makeCollection, collectionCars, collectionsOfCar, addCarsTo, removeCarsFrom, suggestions, collectionFromSuggestion, groupCars, sortCars, filterCars, describeRule } from '../../src/lib/collections.js';

const cars = [
  makeCar({ id: 'a', name: 'Corolla', make: 'Toyota', model: 'Corolla', modelYear: '1989', colour: 'Silver', line: 'Hot Wheels', status: 'owned', quantity: 2, tags: ['jdm', 'favourite'], dateAdded: '2026-03-02' }),
  makeCar({ id: 'b', name: 'Supra', make: 'Toyota', model: 'Supra', modelYear: '1994', colour: 'Red', line: 'Matchbox', status: 'wishlist', dateAdded: '2026-04-10' }),
  makeCar({ id: 'c', name: 'Celica', make: 'toyota', model: 'Celica GT', modelYear: '1973', colour: 'Silver', condition: 'carded', dateAdded: '2026-04-11' }),
  makeCar({ id: 'd', name: 'Mustang', make: 'Ford', model: 'Mustang', modelYear: '1969', colour: 'Black', vehicleType: 'car', treasureHunt: 'sth', status: 'owned', dateAdded: '2026-01-01' }),
  makeCar({ id: 'e', name: 'F-150', make: 'Ford', model: 'F-150', modelYear: '', vehicleType: 'truck', treasureHunt: 'th', dateAdded: '2026-01-02' }),
];

test('rules: is, contains, between and tag', () => {
  assert.ok(ruleMatches(cars[0], { field: 'make', op: 'is', value: 'toyota' }));
  assert.ok(ruleMatches(cars[2], { field: 'make', op: 'is', value: 'Toyota' }), 'case does not matter');
  assert.ok(ruleMatches(cars[2], { field: 'model', op: 'contains', value: 'celi' }));
  assert.ok(!ruleMatches(cars[0], { field: 'model', op: 'contains', value: '' }), 'an empty value matches nothing');
  assert.ok(ruleMatches(cars[1], { field: 'modelYear', op: 'between', value: '1990', value2: '1999' }));
  assert.ok(ruleMatches(cars[1], { field: 'modelYear', op: 'between', value: '1999', value2: '1990' }), 'bounds in either order');
  assert.ok(!ruleMatches(cars[4], { field: 'modelYear', op: 'between', value: '1900', value2: '2100' }), 'a blank year is never between');
  assert.ok(ruleMatches(cars[0], { field: 'tag', op: 'is', value: 'JDM' }));
  assert.ok(ruleMatches(cars[2], { field: 'condition', op: 'is', value: 'carded' }));
  assert.ok(ruleMatches(cars[1], { field: 'line', op: 'is', value: 'Matchbox' }));
  assert.ok(ruleMatches(cars[4], { field: 'vehicleType', op: 'is', value: 'truck' }));
  assert.ok(!ruleMatches(cars[0], { field: 'make', op: 'between', value: 'a', value2: 'b' }), 'an operator the field does not allow never matches');
  assert.ok(!ruleMatches(cars[0], { field: 'nope', op: 'is', value: 'x' }));
});

test('automatic collection: all rules or any rule, and new cars join by themselves', () => {
  const col = makeCollection({ name: 'Silver Toyotas', kind: 'auto', rules: [{ field: 'make', op: 'is', value: 'Toyota' }, { field: 'colour', op: 'is', value: 'Silver' }] });
  assert.deepEqual(collectionCars(cars, col).map((c) => c.id), ['a', 'c']);
  assert.deepEqual(collectionCars(cars, { ...col, match: 'any' }).map((c) => c.id), ['a', 'b', 'c']);
  const withNew = [...cars, makeCar({ id: 'f', name: 'Camry', make: 'Toyota', colour: 'Silver' })];
  assert.deepEqual(collectionCars(withNew, col).map((c) => c.id), ['a', 'c', 'f']);
  assert.deepEqual(collectionCars(cars, makeCollection({ name: 'x', kind: 'auto', rules: [] })), [], 'no rules, no cars');
});

test('manual collections: add, remove, a car can be in many', () => {
  let one = makeCollection({ name: 'Garage', kind: 'manual' });
  let two = makeCollection({ name: 'Favourites', kind: 'manual' });
  one = addCarsTo(one, ['a', 'b', 'a']);
  two = addCarsTo(two, ['a']);
  assert.deepEqual(one.carIds, ['a', 'b']);
  assert.deepEqual(collectionsOfCar(cars, [one, two], 'a').map((c) => c.name), ['Garage', 'Favourites']);
  assert.deepEqual(collectionCars(cars, removeCarsFrom(one, ['a'])).map((c) => c.id), ['b']);
  const auto = makeCollection({ name: 'Fords', kind: 'auto', rules: [{ field: 'make', op: 'is', value: 'Ford' }] });
  assert.deepEqual(collectionsOfCar(cars, [auto], 'd').map((c) => c.name), ['Fords']);
  assert.equal(addCarsTo(auto, ['a']).carIds.length, 0, 'ticking cars into an automatic collection does nothing');
});

test('suggestions appear at three cars, once, and never after dismissal', () => {
  const s = suggestions(cars, [], []);
  assert.deepEqual(s.map((x) => x.id), ['make:toyota'], 'three Toyotas (any case); two Fords and two Silvers are not enough');
  assert.equal(s[0].label, 'Create A Toyota Collection');
  assert.equal(s[0].count, 3);
  assert.deepEqual(suggestions(cars, [], ['make:toyota']), []);
  const made = collectionFromSuggestion(s[0]);
  assert.deepEqual(suggestions(cars, [made], []), [], 'already has that collection');
  assert.deepEqual(collectionsOfCar(cars, [made], 'c').map((c) => c.id), [made.id]);
  const more = [...cars, makeCar({ name: 'S', colour: 'silver' })];
  assert.ok(suggestions(more, [], []).some((x) => x.id === 'colour:silver' && x.label === 'Create A Silver Collection'));
  assert.deepEqual(suggestions(cars.slice(0, 2), [], []), []);
});

test('group and sort by every field', () => {
  const byMake = groupCars(cars, 'make');
  assert.deepEqual(byMake.map((g) => g.label), ['Ford', 'toyota', 'Toyota'].sort((a, b) => a.localeCompare(b)));
  assert.equal(groupCars(cars, 'none').length, 1);
  const byYear = groupCars(cars, 'modelYear');
  assert.equal(byYear.at(-1).label, '(Not Set)', 'cars without a value go last');
  assert.equal(groupCars(cars, 'colour')[0].label, 'Black');
  assert.deepEqual(groupCars(cars, 'dateAdded')[0].label.length, 7, 'date added groups by month');
  assert.deepEqual(sortCars(cars, 'modelYear').map((c) => c.id), ['d', 'c', 'a', 'b', 'e'], 'oldest first, blank year last');
  assert.deepEqual(sortCars(cars, 'name').map((c) => c.name)[0], 'Celica');
  assert.deepEqual(sortCars(cars, 'dateAdded').slice(0, 2).map((c) => c.id), ['c', 'b'], 'newest first');
});

test('filters combine with grouping', () => {
  assert.deepEqual(filterCars(cars, 'owned').map((c) => c.id), ['a', 'd']);
  assert.deepEqual(filterCars(cars, 'dupes').map((c) => c.id), ['a']);
  assert.deepEqual(filterCars(cars, 'th').map((c) => c.id), ['e']);
  assert.deepEqual(filterCars(cars, 'sth').map((c) => c.id), ['d']);
  assert.deepEqual(filterCars(cars, 'missing').map((c) => c.id), ['b', 'c', 'e']);
  assert.deepEqual(groupCars(filterCars(cars, 'owned'), 'make').map((g) => g.label), ['Ford', 'Toyota']);
});

test('a rule reads back in plain words', () => {
  assert.equal(describeRule({ field: 'modelYear', op: 'between', value: '1980', value2: '1989' }), 'Model Year is between 1980 and 1989');
});

test('between is inclusive and stops at the upper bound', () => {
  const r = { field: 'modelYear', op: 'between', value: '1960', value2: '1980' };
  assert.deepEqual(cars.filter((c) => ruleMatches(c, r)).map((c) => c.id), ['c', 'd']);
  assert.ok(ruleMatches(makeCar({ modelYear: '1980' }), r));
  assert.ok(!ruleMatches(makeCar({ modelYear: '1981' }), r));
  assert.ok(!ruleMatches(makeCar({ modelYear: '1959' }), r));
});
