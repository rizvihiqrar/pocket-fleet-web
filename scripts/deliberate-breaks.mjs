// Puts one bug into the code at a time, runs the unit tests, and requires them to FAIL; then
// puts the code back. Proves the tests would catch each bug. Usage: node scripts/deliberate-breaks.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';

const breaks = [
  ['QR check ignored (tampered label trusted)', 'src/lib/label.js', "if (body.slice(dot + 1) !== checkChars(id)) return { ok: false, reason: 'bad-check' };", ''],
  ['CSV export drops the id column', 'src/lib/csv.js', "export const COLUMNS = ['id', 'name',", "export const COLUMNS = ['name',"],
  ['Owned car shown green', 'src/lib/library.js', "tone: 'red', icon: '\\u2716'", "tone: 'green', icon: '\\u2716'"],
  ['Print sheet drops one label', 'src/lib/label.js', 'return cars.map((c) => ({ id: c.id', 'return cars.slice(1).map((c) => ({ id: c.id'],
  ['Unknown label matches the first car', 'src/lib/matcher.js', "labelProblem = 'This is a Keeper label, but no car in this library has that id.';", "return match(cars[0], 'label', 'exact', 'wrong');"],
  ['Duplicates counts single copies', 'src/lib/library.js', 'isOwned(c) && c.quantity > 1', 'isOwned(c) && c.quantity > 0'],
  ['Missing by series forgets the owned count', 'src/lib/library.js', 'if (isOwned(c)) row.owned += 1;\n    else row.missing.push(c);', 'row.missing.push(c);'],
  ['Barcode shared by two cars picks the first', 'src/lib/matcher.js', 'if (pool.length === 1)', 'if (pool.length >= 1)'],
  ['Look-alike repair removed', 'src/lib/ocr-parse.js', 'const head = [...t.slice(0, letters)].map((ch) => (/\\d/.test(ch) ? TO_LETTER[ch] : ch));', 'const head = [...t.slice(0, letters)];'],
];

let missed = 0;
for (const [name, file, from, to] of breaks) {
  const original = readFileSync(file, 'utf8');
  if (!original.includes(from)) { console.log(`SKIP  ${name}: pattern not found`); missed++; continue; }
  writeFileSync(file, original.replace(from, to));
  const r = spawnSync('node', ['--test', '"tests/unit/*.test.js"'], { encoding: 'utf8', shell: true });
  writeFileSync(file, original);
  const caught = r.status !== 0;
  console.log(`${caught ? 'CAUGHT' : 'MISSED'}  ${name}`);
  if (!caught) missed++;
}
const after = spawnSync('npm', ['run', 'test:unit'], { encoding: 'utf8', shell: true });
console.log(after.status === 0 ? 'Code restored: unit tests pass again.' : 'RESTORE PROBLEM');
process.exit(missed || after.status ? 1 : 0);
