import test from 'node:test';
import assert from 'node:assert/strict';
import { makeCar } from '../../src/lib/library.js';
import { makeCollection } from '../../src/lib/collections.js';
import { autoSortPreview, applyOverride, duplicateCount, sanitizeCars, sanitizeCollections, CHIP_FIELDS } from '../../src/lib/autosort.js';

const auto = (name, rules, match = 'all') => makeCollection({ id: `col-${name}`, name, kind: 'auto', rules, match });
const lib = () => [
  makeCar({ id: 'a', name: 'Twin Mill', series: 'Street Beasts', toyNumber: 'HCT05', status: 'owned', quantity: 2 }),
  makeCar({ id: 'b', name: 'Rip Rod', series: 'Street Beasts', toyNumber: 'HDC08', status: 'owned', quantity: 1 }),
  makeCar({ id: 'c', name: 'Bone Shaker', series: 'Street Beasts', toyNumber: 'HDC09', status: 'wishlist' }),
];
const draft = { name: 'Corolla', series: 'Mainline', year: '2024', colour: 'Silver', make: 'Toyota', modelYear: '1989', condition: 'carded' };

test('the four chips are Series, Year, Colour and Format, in that order', () => {
  const p = autoSortPreview(draft, [], []);
  assert.deepEqual(CHIP_FIELDS.map((f) => f.label), ['Series', 'Year', 'Colour', 'Format']);
  assert.deepEqual(p.chips.map((c) => [c.label, c.value, c.isSet]), [['Series', 'Mainline', true], ['Year', '2024', true], ['Colour', 'Silver', true], ['Format', 'carded', true]]);
  assert.equal(p.chips[3].shown, 'Carded');
});

test('automatic collections the car would join, using the existing rules; manual ones never', () => {
  const cols = [
    auto('Silver cars', [{ field: 'colour', op: 'is', value: 'silver' }]),
    auto('Toyotas of the 80s', [{ field: 'make', op: 'is', value: 'Toyota' }, { field: 'modelYear', op: 'between', value: '1980', value2: '1989' }]),
    auto('Reds', [{ field: 'colour', op: 'is', value: 'red' }]),
    makeCollection({ id: 'm', name: 'Garage', kind: 'manual', carIds: ['x'] }),
  ];
  const p = autoSortPreview(draft, cols, []);
  assert.deepEqual(p.collections.map((c) => c.name), ['Silver cars', 'Toyotas of the 80s']);
  const none = autoSortPreview({ name: 'Plain' }, cols, []);
  assert.deepEqual(none.collections, []);
  assert.deepEqual(none.collisions, []);
});

test('match "any" joins on one rule, match "all" needs every rule', () => {
  const any = auto('Any', [{ field: 'colour', op: 'is', value: 'red' }, { field: 'make', op: 'is', value: 'Toyota' }], 'any');
  const all = auto('All', [{ field: 'colour', op: 'is', value: 'red' }, { field: 'make', op: 'is', value: 'Toyota' }], 'all');
  assert.deepEqual(autoSortPreview(draft, [any, all], []).collections.map((c) => c.name), ['Any']);
});

test('two automatic collections claiming the same car is a neutral collision note, never a block', () => {
  const cols = [auto('Silver', [{ field: 'colour', op: 'is', value: 'silver' }]), auto('Toyota', [{ field: 'make', op: 'is', value: 'toyota' }])];
  const p = autoSortPreview(draft, cols, []);
  assert.equal(p.collections.length, 2, 'the car still joins both');
  assert.equal(p.collisions.length, 1);
  assert.deepEqual(p.collisions[0].names, ['Silver', 'Toyota']);
  assert.deepEqual(p.collisions[0].ids, ['col-Silver', 'col-Toyota']);
  assert.equal(autoSortPreview(draft, [cols[0]], []).collisions.length, 0, 'one collection is not a collision');
});

test('duplicate count: Owned x2 is two copies, Owned x1 is one, a new car is none', () => {
  assert.equal(duplicateCount({ id: 'a' }, lib()), 2);
  assert.equal(duplicateCount({ id: 'b' }, lib()), 1);
  assert.equal(duplicateCount({ id: 'c' }, lib()), 0, 'wishlist is not owned');
  assert.equal(duplicateCount({ toyNumber: 'hct05' }, lib()), 2, 'same toy number, any case');
  assert.equal(duplicateCount({ name: 'rip rod', series: 'street beasts' }, lib()), 1, 'same name and series');
  assert.equal(duplicateCount({ name: 'Rip Rod', series: 'Other' }, lib()), 0, 'same name in another series is a different car');
  assert.equal(duplicateCount({ name: 'Corolla' }, lib()), 0);
  assert.equal(duplicateCount({ name: 'Rip Rod' }, lib()), 0, 'a name alone, with no series, is not enough');
  assert.equal(autoSortPreview({ id: 'a' }, [], lib()).duplicateCount, 2);
});

test('a saved car counts only its own record; a toy number reused in another series is a different car', () => {
  const l = [
    makeCar({ id: 'x1', name: 'Twin Mill', series: 'A 2023', toyNumber: 'HCT05', status: 'owned', quantity: 1 }),
    makeCar({ id: 'x2', name: 'Twin Mill', series: 'B 2024', toyNumber: 'HCT05', status: 'owned', quantity: 3 }),
  ];
  assert.equal(duplicateCount(l[0], l), 1, 'the banner says Owned x1, so the preview must too');
  assert.equal(duplicateCount(l[1], l), 3);
  assert.equal(duplicateCount({ name: 'New One', series: 'A 2023', toyNumber: 'HCT05' }, l), 1, 'a new car with the same toy number and series');
  assert.equal(duplicateCount({ name: 'New One', series: 'C 2025', toyNumber: 'HCT05' }, l), 0, 'the same toy number in a different series');
  assert.equal(duplicateCount({ toyNumber: 'HCT05' }, l), 4, 'no series typed yet: every car with that number');
});

test('a package barcode alone never counts as the same car', () => {
  const shared = [makeCar({ id: 'p', name: 'One', barcode: '074299999990', status: 'owned' }), makeCar({ id: 'q', name: 'Two', barcode: '074299999990' })];
  assert.equal(duplicateCount({ name: 'Three', barcode: '074299999990' }, shared), 0);
});

test('missing or malformed draft fields never throw', () => {
  for (const bad of [undefined, null, 5, 'x', [], {}, { series: null, year: {}, colour: ['Red'], condition: 7, tags: 'jdm', toyNumber: {}, quantity: 'lots' }, { year: 2024, colour: 12 }]) {
    const p = autoSortPreview(bad, [auto('Silver', [{ field: 'colour', op: 'is', value: 'silver' }])], lib());
    assert.equal(p.chips.length, 4);
    assert.ok(Array.isArray(p.collections) && Array.isArray(p.collisions));
    assert.equal(typeof p.duplicateCount, 'number');
  }
  const numbers = autoSortPreview({ year: 2024, colour: 12 }, [], []);
  assert.equal(numbers.chips[1].value, '2024', 'a numeric year reads as text');
  assert.equal(autoSortPreview({ condition: 'broken-box' }, [], []).chips[3].isSet, false, 'an unknown format is blank, not kept');
});

test('malformed collections in storage are skipped, the good ones still work', () => {
  const good = auto('Silver', [{ field: 'colour', op: 'is', value: 'silver' }]);
  const broken = [
    null, undefined, 'text', 42, [], {},
    { kind: 'auto' },
    { kind: 'auto', rules: 'colour' },
    { kind: 'auto', rules: [null, 5, 'x'] },
    { kind: 'auto', rules: [{ field: 'nope', op: 'is', value: 'x' }] },
    { kind: 'auto', rules: [{ field: 'colour', op: 'is', value: null }], name: 7 },
    { kind: 'auto', match: 'any', rules: [{ field: 'modelYear', op: 'between', value: 'abc', value2: {} }] },
    { kind: 'manual', carIds: 'nope' },
    { id: 'm2', name: 'Hand picked', kind: 'manual', carIds: ['x'], rules: [{ field: 'colour', op: 'is', value: 'silver' }] },
    { get kind() { throw new Error('boom'); } },
  ];
  const p = autoSortPreview(draft, [...broken, good], lib());
  assert.deepEqual(p.collections.map((c) => c.name), ['Silver']);
  assert.deepEqual(p.collisions, []);
  assert.doesNotThrow(() => autoSortPreview(draft, 'not a list', lib()));
  assert.doesNotThrow(() => autoSortPreview(draft, undefined, undefined));
  assert.doesNotThrow(() => autoSortPreview(draft, [good], [null, 'x', 3, { name: 'no id' }, { id: 'z', quantity: 'many', status: 'owned' }]));
});

test('sanitize drops unreadable stored records and repairs the rest', () => {
  const cols = sanitizeCollections([null, 'x', { id: 'k1', name: 'Good', kind: 'auto', rules: [null, { field: 'colour', op: 'is', value: 'red' }] }, { id: 'k2', kind: 'manual', carIds: 'abc' }, { get id() { throw new Error('boom'); } }]);
  assert.equal(cols.length, 2);
  assert.equal(cols[0].rules.length, 1, 'the null rule is dropped, the real one kept');
  assert.deepEqual(cols[1].carIds, []);
  assert.deepEqual(sanitizeCollections('nope'), []);
  const list = sanitizeCars([null, 3, { name: 'no id' }, { id: 'ok', name: 'Fine' }, { id: 'odd', name: 5, quantity: 'x', tags: 7 }]);
  assert.deepEqual(list.map((c) => c.id), ['ok', 'odd']);
  assert.equal(list[1].quantity, 0);
  assert.ok(Array.isArray(list[1].tags));
  assert.deepEqual(sanitizeCars(undefined), []);
});

test('override of each chip edits only that field and recomputes the collections', () => {
  const cols = [
    auto('Mainline', [{ field: 'series', op: 'is', value: 'Mainline' }]),
    auto('Silver', [{ field: 'colour', op: 'is', value: 'Silver' }]),
    auto('2024 releases', [{ field: 'year', op: 'is', value: '2024' }]),
    auto('Carded', [{ field: 'condition', op: 'is', value: 'carded' }]),
  ];
  const names = (d) => autoSortPreview(d, cols, []).collections.map((c) => c.name);
  assert.deepEqual(names(draft), ['Mainline', 'Silver', '2024 releases', 'Carded']);
  const cases = [['series', 'Premium', 'Mainline'], ['colour', 'Red', 'Silver'], ['year', '2023', '2024 releases'], ['condition', 'loose', 'Carded']];
  for (const [key, value, leaves] of cases) {
    const r = applyOverride(draft, key, value);
    assert.ok(r.ok, key);
    assert.equal(r.draft[key], value);
    for (const other of Object.keys(draft).filter((k) => k !== key)) assert.equal(r.draft[other], draft[other], `${key} override must not touch ${other}`);
    assert.ok(!names(r.draft).includes(leaves), `${key}: leaves ${leaves}`);
    assert.equal(names(r.draft).length, 3, `${key}: the other three collections still claim the car`);
    assert.equal(draft[key] !== value, true);
  }
  // an override can also make a car join a collection it did not match
  assert.ok(names(applyOverride({ name: 'X' }, 'colour', 'silver').draft).includes('Silver'));
  // clearing a chip
  assert.equal(applyOverride(draft, 'colour', '').draft.colour, '');
});

test('override refuses bad values and unknown fields without changing the draft', () => {
  assert.equal(applyOverride(draft, 'year', '19x4').ok, false);
  assert.equal(applyOverride(draft, 'year', '1899').ok, false);
  assert.equal(applyOverride(draft, 'year', '3000').ok, false);
  assert.equal(applyOverride(draft, 'year', '').ok, true);
  assert.equal(applyOverride(draft, 'condition', 'boxed').ok, false);
  assert.equal(applyOverride(draft, 'condition', 'Loose').draft.condition, 'loose');
  assert.equal(applyOverride(draft, 'name', 'Hacked').ok, false);
  assert.equal(applyOverride(draft, 'year', 'zzz').draft, draft);
  assert.equal(applyOverride(null, 'colour', 'Red').draft.colour, 'Red');
  assert.equal(applyOverride(draft, 'colour', null).draft.colour, '');
});
