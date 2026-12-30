import test from 'node:test';
import assert from 'node:assert/strict';
import { matchScan } from '../../src/lib/matcher.js';
import { recognise, answerOf } from '../../src/lib/recognise.js';
import { labelPayload } from '../../src/lib/label.js';
import { sampleLibrary } from './helpers.mjs';

const cars = sampleLibrary();
const twin = cars[0];

test('a Pocket Fleet label matches the exact car', () => {
  const r = matchScan({ codes: [{ format: 'QR_CODE', text: labelPayload(twin.id) }] }, cars);
  assert.equal(r.outcome, 'match');
  assert.equal(r.car.id, twin.id);
  assert.equal(r.via, 'label');
});

test('a tampered label gives Not Sure, never a wrong car', () => {
  const r = matchScan({ codes: [{ format: 'QR_CODE', text: labelPayload(twin.id).replace('01', '02') }] }, cars);
  assert.equal(r.outcome, 'not-sure');
  assert.equal(r.car, null);
});

test('a valid label for a car this library does not hold gives Not Sure', () => {
  const r = matchScan({ codes: [{ format: 'QR_CODE', text: labelPayload('elsewhere') }] }, cars);
  assert.equal(r.outcome, 'not-sure');
});

test('a unique package barcode matches', () => {
  const r = matchScan({ codes: [{ format: 'UPC_A', text: twin.barcode }] }, cars);
  assert.equal(r.car.id, twin.id);
  assert.equal(r.via, 'barcode');
});

test('a barcode shared by two cars is settled by the toy number, else Not Sure', () => {
  const a = { ...cars[0], barcode: '011111111114' };
  const b = { ...cars[1], barcode: '011111111114' };
  const shared = [a, b, ...cars.slice(2)];
  const asked = matchScan({ codes: [{ format: 'UPC_A', text: '011111111114' }] }, shared);
  assert.equal(asked.outcome, 'not-sure');
  assert.equal(asked.candidates.length, 2);
  const settled = matchScan({ codes: [{ format: 'UPC_A', text: '011111111114' }], ocrText: `TOY NO. ${b.toyNumber}` }, shared);
  assert.equal(settled.car.id, b.id);
});

test('the toy number on the card matches, even with a look-alike slip', () => {
  assert.equal(matchScan({ ocrText: 'TOY NO.\nHCTO5' }, cars).car.id, twin.id);
});

test('a toy number a character or two off needs the name to agree', () => {
  assert.equal(matchScan({ ocrText: 'Twin Mill\nHCT95' }, cars).car.id, twin.id);
  const r = matchScan({ ocrText: 'HCT95' }, cars);
  assert.equal(r.outcome, 'not-sure');
});

test('name and series together can match', () => {
  const r = matchScan({ ocrText: 'Rodger Dodger Sample Series A' }, cars);
  assert.equal(r.car.name, 'Rodger Dodger');
});

test('text that matches nothing says Not Sure', () => {
  const r = matchScan({ ocrText: 'Mystery Roadster HZZ77' }, cars);
  assert.equal(r.outcome, 'not-sure');
  assert.equal(r.car, null);
});

test('an empty scan says Not Sure with a hint about light', () => {
  assert.match(matchScan({}, cars).reason, /better light/);
});

test('recognise skips OCR when a label already answers', async () => {
  let ocrCalls = 0;
  const engines = { codes: async () => [{ format: 'QR_CODE', text: labelPayload(twin.id) }], ocr: async () => { ocrCalls++; return ''; } };
  const r = await recognise({}, cars, engines);
  assert.equal(answerOf(r), twin.toyNumber);
  assert.equal(ocrCalls, 0);
});

test('recognise keeps going without OCR if the OCR engine fails', async () => {
  const engines = { codes: async () => [], ocr: async () => { throw new Error('no worker'); } };
  const r = await recognise({}, cars, engines);
  assert.equal(answerOf(r), 'not sure');
  assert.match(r.error, /no worker/);
});
