import test from 'node:test';
import assert from 'node:assert/strict';
import { parseLensTitle } from '../../src/lib/lens.js';

const NOW = new Date('2026-12-30');

test('the plain case: colour, year, make and model', () => {
  const r = parseLensTitle('silver 1989 Toyota Corolla', NOW);
  assert.equal(r.colour, 'Silver');
  assert.equal(r.modelYear, '1989');
  assert.equal(r.make, 'Toyota');
  assert.equal(r.model, 'Corolla');
});

test('lowercase and extra words are fine', () => {
  const r = parseLensTitle('hot wheels diecast 1:64 blue ford mustang', NOW);
  assert.deepEqual([r.line, r.colour, r.make, r.model, r.modelYear], ['Hot Wheels', 'Blue', 'Ford', 'Mustang', undefined]);
});

test('no year: the year is simply left out', () => {
  const r = parseLensTitle('Red Honda Civic', NOW);
  assert.equal(r.modelYear, undefined);
  assert.equal(r.model, 'Civic');
});

test('two colours: the first is used and both are reported', () => {
  const r = parseLensTitle('red and white 1970 Chevy Camaro', NOW);
  assert.equal(r.colour, 'Red');
  assert.deepEqual(r.colours, ['Red', 'White']);
  assert.equal(r.make, 'Chevrolet');
  assert.equal(r.model, 'Camaro');
});

test('model names with digits and capitals keep their shape', () => {
  const r = parseLensTitle('Mazda RX-7', NOW);
  assert.deepEqual([r.make, r.model], ['Mazda', 'RX-7']);
  assert.equal(parseLensTitle('Datsun 510 1971 green', NOW).model, '510');
});

test('multi-word makes and aliases', () => {
  assert.deepEqual([parseLensTitle('Volkswagen Beetle', NOW).make, parseLensTitle('Volkswagen Beetle', NOW).model], ['Volkswagen', 'Beetle']);
  assert.equal(parseLensTitle('vw beetle', NOW).make, 'Volkswagen');
  assert.equal(parseLensTitle('1965 land rover defender', NOW).make, 'Land Rover');
  assert.equal(parseLensTitle('Mercedes-Benz 300 SL', NOW).make, 'Mercedes-Benz');
});

test('years outside 1950 to this year are not read as years', () => {
  assert.equal(parseLensTitle('Toyota Supra 2040', NOW).modelYear, undefined);
  assert.equal(parseLensTitle('Toyota Supra 1949', NOW).modelYear, undefined);
  assert.equal(parseLensTitle('Toyota Supra 2026', NOW).modelYear, '2026');
  assert.equal(parseLensTitle('Toyota Supra 2027', NOW).modelYear, undefined);
});

test('nothing recognisable gives an empty answer, not a guess', () => {
  assert.deepEqual(parseLensTitle('', NOW), { colours: [] });
  const r = parseLensTitle('???', NOW);
  assert.equal(r.make, undefined);
});

test('grey and gray both read as Grey', () => {
  assert.equal(parseLensTitle('gray Audi A4', NOW).colour, 'Grey');
});

test('punctuation-only words are not a model', () => {
  assert.equal(parseLensTitle('???', NOW).model, undefined);
  assert.equal(parseLensTitle('Ford - Mustang', NOW).model, 'Mustang');
});
