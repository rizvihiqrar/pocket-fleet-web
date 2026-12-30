// Runs the app's recognition code over every image in answers.json (synthetic) and, if present,
// real/answers.json (your own photos). Needs at least 90 percent right per set.
// 'not sure' is right when the answer is 'not sure', and a miss otherwise.
import { readFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { makeNodeEngines, loadPixels } from './engines-node.mjs';
import { recognise, answerOf } from '../../src/lib/recognise.js';

const here = import.meta.dirname;
const catalogue = JSON.parse(readFileSync(resolve(here, '../../data/starter-catalogue.json'), 'utf8')).cars;
const THRESHOLD = 0.9;

const sets = [{ name: 'synthetic', dir: here, file: resolve(here, 'answers.json') }];
const realFile = resolve(here, 'real/answers.json');
if (existsSync(realFile)) sets.push({ name: 'real', dir: resolve(here, 'real'), file: realFile });

// Real photos use the catalogue in real/catalogue.json when you add one, else the starter one.
function carsFor(set) {
  const own = resolve(set.dir, 'catalogue.json');
  return existsSync(own) ? JSON.parse(readFileSync(own, 'utf8')).cars : catalogue;
}

const engines = await makeNodeEngines();
let failed = false;
const summary = [];
try {
  for (const set of sets) {
    const { items } = JSON.parse(readFileSync(set.file, 'utf8'));
    const cars = carsFor(set);
    const rows = [];
    for (const item of items) {
      const image = await loadPixels(resolve(set.dir, item.file));
      const result = await recognise(image, cars, engines);
      const got = answerOf(result);
      const ok = got.toLowerCase() === String(item.expected).toLowerCase();
      rows.push({ file: item.file.replace('images/', ''), expected: item.expected, got, via: result.via || '-', ok: ok ? 'yes' : 'MISS' });
    }
    console.log(`\n${set.name.toUpperCase()} set`);
    console.table(rows);
    const right = rows.filter((r) => r.ok === 'yes').length;
    const rate = right / rows.length;
    const notSureRows = rows.filter((r) => r.expected === 'not sure');
    const nsRight = notSureRows.filter((r) => r.ok === 'yes').length;
    console.log(`${set.name}: ${right}/${rows.length} right (${(rate * 100).toFixed(1)} percent). 'not sure' cases: ${nsRight}/${notSureRows.length}. Needed: ${THRESHOLD * 100} percent.`);
    summary.push({ set: set.name, right, total: rows.length, percent: +(rate * 100).toFixed(1) });
    if (rate < THRESHOLD) failed = true;
  }
} finally {
  await engines.close();
}
if (!existsSync(realFile)) console.log('\nNo real photos yet: add them under tests/scanner-set/real/ (see the README).');
console.log(JSON.stringify(summary));
process.exit(failed ? 1 : 0);
