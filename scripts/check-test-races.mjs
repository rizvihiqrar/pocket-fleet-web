// Fails if a browser test clicks Delete Car or Delete Collection directly. Use deleteOnPage() from
// tests/e2e/helpers.js, which waits for the app's redirect; a bare click lets that redirect land later
// and overwrite the next page the test opened (a first-run failure on the Linux CI runner).
import { readFileSync, readdirSync } from 'node:fs';

let bad = 0;
for (const f of readdirSync('tests/e2e').filter((n) => n.endsWith('.spec.js'))) {
  readFileSync(`tests/e2e/${f}`, 'utf8').split('\n').forEach((line, i) => {
    if (/name: 'Delete (Car|Collection)'/.test(line)) { console.log(`tests/e2e/${f}:${i + 1}: use deleteOnPage()`); bad++; }
  });
}
if (bad) process.exit(1);
console.log('test races ok');
