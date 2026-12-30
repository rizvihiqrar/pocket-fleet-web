import test from 'node:test';
import assert from 'node:assert/strict';
import { createCanvas } from '@napi-rs/canvas';
import { labelPayload, parseLabel, drawQr, selectLabelCars, labelsFor, qrSvg } from '../../src/lib/label.js';
import { decodeCodesFromPixels } from '../../src/lib/codes.js';
import { makeCar } from '../../src/lib/library.js';
import { fromCsv, toCsv } from '../../src/lib/csv.js';

const cars = [
  makeCar({ id: 'c1', name: 'Twin Mill', series: 'S1' }),
  makeCar({ id: 'c2', name: 'Bone Shaker', series: 'S1' }),
  makeCar({ id: 'c3', name: 'Rip Rod', series: 'S2' }),
];

test('a label payload parses back to the same id', () => {
  assert.deepEqual(parseLabel(labelPayload('c1')), { ok: true, id: 'c1' });
});

test('QR round trip: draw the label, decode the image, get the same id', () => {
  for (const car of cars) {
    const c = createCanvas(360, 360);
    const x = c.getContext('2d');
    drawQr(x, labelPayload(car.id), 0, 0, 360);
    const found = decodeCodesFromPixels(x.getImageData(0, 0, 360, 360));
    assert.equal(found[0].format, 'QR_CODE');
    assert.deepEqual(parseLabel(found[0].text), { ok: true, id: car.id });
  }
});

test('a tampered or foreign code is not trusted', () => {
  assert.equal(parseLabel(labelPayload('c1').replace('c1', 'c2')).ok, false);
  assert.equal(parseLabel('hwk:c1').ok, false);
  assert.equal(parseLabel('hello').reason, 'not-a-label');
  assert.equal(parseLabel('').ok, false);
});

test('the print sheet holds one label per selected car', () => {
  assert.equal(labelsFor(selectLabelCars(cars, 'car', 'c2')).length, 1);
  assert.equal(labelsFor(selectLabelCars(cars, 'series', 'S1')).length, 2);
  assert.equal(labelsFor(selectLabelCars(cars, 'all')).length, 3);
  const l = labelsFor(selectLabelCars(cars, 'car', 'c3'))[0];
  assert.equal(l.name, 'Rip Rod');
  assert.equal(l.series, 'S2');
  assert.equal(l.id, 'c3');
  assert.match(l.svg, /^<svg/);
});

test('label ids stay stable after a CSV export and import', () => {
  const back = fromCsv(toCsv(cars)).cars;
  assert.deepEqual(back.map((c) => labelPayload(c.id)), cars.map((c) => labelPayload(c.id)));
});

test('the SVG label is a QR with a quiet zone', () => {
  assert.match(qrSvg(labelPayload('c1')), /viewBox="0 0 \d+ \d+"/);
});
