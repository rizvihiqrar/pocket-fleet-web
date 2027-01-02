// Puts one bug into the code at a time, runs the unit tests, and requires them to FAIL; then
// puts the code back. Proves the tests would catch each bug. Usage: node scripts/deliberate-breaks.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';

const breaks = [
  ['QR check ignored (tampered label trusted)', 'src/lib/label.js', "if (body.slice(dot + 1) !== checkChars(id)) return { ok: false, reason: 'bad-check' };", ''],
  ['CSV export drops the id column', 'src/lib/csv.js', "export const COLUMNS = ['id', 'name',", "export const COLUMNS = ['name',"],
  ['Owned car shown green', 'src/lib/library.js', "tone: 'red', icon: '\\u2716'", "tone: 'green', icon: '\\u2716'"],
  ['Print sheet drops one label', 'src/lib/label.js', 'return cars.map((c) => ({ id: c.id', 'return cars.slice(1).map((c) => ({ id: c.id'],
  ['Unknown label matches the first car', 'src/lib/matcher.js', "labelProblem = 'This is a Pocket Fleet label, but no car in this library has that id.';", "return match(cars[0], 'label', 'exact', 'wrong');"],
  ['Duplicates counts single copies', 'src/lib/library.js', 'isOwned(c) && c.quantity > 1', 'isOwned(c) && c.quantity > 0'],
  ['Missing by series forgets the owned count', 'src/lib/library.js', 'if (isOwned(c)) row.owned += 1;\n    else row.missing.push(c);', 'row.missing.push(c);'],
  ['Barcode shared by two cars picks the first', 'src/lib/matcher.js', 'if (pool.length === 1)', 'if (pool.length >= 1)'],
  ['Look-alike repair removed', 'src/lib/ocr-parse.js', 'const head = [...t.slice(0, letters)].map((ch) => (/\\d/.test(ch) ? TO_LETTER[ch] : ch));', 'const head = [...t.slice(0, letters)];'],
  ['Rule "between" ignores the upper bound', 'src/lib/collections.js', 'return n >= Math.min(lo, hi) && n <= Math.max(lo, hi);', 'return n >= Math.min(lo, hi);'],
  ['Automatic collection needs only one rule when "all"', 'src/lib/collections.js', 'rules.every((r) => ruleMatches(c, r))', 'rules.some((r) => ruleMatches(c, r))'],
  ['Suggestion at two cars instead of three', 'src/lib/collections.js', 'export const SUGGEST_AT = 3;', 'export const SUGGEST_AT = 2;'],
  ['Dismissed suggestion offered again', 'src/lib/collections.js', 'if (g.n < SUGGEST_AT || dismissed.includes(id)) continue;', 'if (g.n < SUGGEST_AT) continue;'],
  ['Blank values go first when sorting', 'src/lib/collections.js', 'if (!av !== !bv) return av ? -1 : 1; // blanks last', ''],
  ['Lens parser accepts years before 1950', 'src/lib/lens.js', 'y >= 1950 && y <= max', 'y >= 1900 && y <= max'],
  ['Lens parser forgets the make aliases', 'src/lib/lens.js', 'for (const [alias, mk] of Object.entries(MAKE_ALIASES)) {', 'for (const [alias, mk] of Object.entries({})) {'],
  ['CSV drops the collections column', 'src/lib/csv.js', "'tags', 'dateAdded', 'collections'];", "'tags', 'dateAdded'];"],
  ['Backup forgets the rules', 'src/lib/collections.js', "rules: kind === 'auto' ? (fields.rules || [])", "rules: kind === 'auto' ? ([] || [])"],
  ['Two copies shown as Owned, not Duplicate', 'src/lib/library.js', 'if (n >= 2) return', 'if (n >= 3) return'],
  ['Wishlist car shown as New', 'src/lib/library.js', "if (car.status === 'wishlist') return { tone: 'amber'", "if (car.status === 'never') return { tone: 'amber'"],
  ['Typed shared barcode guessed', 'src/lib/library.js', 'if (hits.length === 1) return found(hits[0], \'typed-barcode\');', 'if (hits.length >= 1) return found(hits[0], \'typed-barcode\');'],
  ['Auto-Sort collision check dropped', 'src/lib/autosort.js', 'list.length >= 2 ? [{', 'list.length >= 99 ? [{'],
  ['Auto-Sort: a malformed collection throws', 'src/lib/autosort.js', '    } catch { /* one bad collection must not hide the others */ }', '    } finally { /* one bad collection hides the others */ }'],
  ['Auto-Sort: manual collection joined by itself', 'src/lib/autosort.js', "col.kind !== 'auto' ||", "col.kind === 'nope' ||"],
  ['Auto-Sort: owned count ignores quantity', 'src/lib/autosort.js', 'n += c.quantity;', 'n += 1;'],
  ['Auto-Sort: override edits the wrong field', 'src/lib/autosort.js', 'draft: { ...d, [key]: v }', "draft: { ...d, series: v }"],
  ['Auto-Sort: any year accepted', 'src/lib/autosort.js', '!/^\\d{4}$/.test(v) ||', 'false ||'],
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
