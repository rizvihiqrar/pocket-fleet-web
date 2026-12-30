import test from 'node:test';
import assert from 'node:assert/strict';
import { parseCardText, repairToken, editDistance } from '../../src/lib/ocr-parse.js';

test('toy numbers are found in card text', () => {
  const t = parseCardText('Twin Mill\nTOY NO. HCT05\nSample Series A 2024');
  assert.ok(t.toyNumbers.includes('HCT05'));
});

test('look-alike characters are repaired by position', () => {
  assert.equal(repairToken('HCTO5'), 'HCT05');
  assert.equal(repairToken('HCT0S'), 'HCT05');
  assert.equal(repairToken('J9S73'), 'J9573');
  assert.equal(repairToken('1CT05'), 'ICT05');
});

test('plain words are not mistaken for toy numbers', () => {
  assert.deepEqual(parseCardText('Series Sample Twin').toyNumbers, []);
});

test('12 and 13 digit runs are read as barcodes, spaces allowed', () => {
  assert.deepEqual(parseCardText('0 99990 10000 5').barcodes, ['099990100005']);
});

test('edit distance', () => {
  assert.equal(editDistance('HCT05', 'HCT05'), 0);
  assert.equal(editDistance('HCT05', 'HCT06'), 1);
  assert.equal(editDistance('', 'ab'), 2);
});

test('a doubled digit from OCR also offers the corrected toy number', () => {
  assert.ok(parseCardText('TOY NO. HCTO05').toyNumbers.includes('HCT05'));
});
