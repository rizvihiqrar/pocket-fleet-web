// Fails if a browser test clicks Delete Car or Delete Collection directly. Use deleteOnPage() from
// tests/e2e/helpers.js, which waits for the app's redirect; a bare click lets that redirect land later
// and overwrite the next page the test opened (a first-run failure on the Linux CI runner).
import { readFileSync, readdirSync } from 'node:fs';

let bad = 0;
// A reload straight after a click that saves (dismiss) cancels the save: the test must wait for the app's own sign it finished.
const saveThenReload = /xpath=following-sibling::button'\)\.click\(\);\s*await page\.reload/;
for (const f of readdirSync('tests/e2e').filter((n) => n.endsWith('.spec.js'))) {
  const text = readFileSync(`tests/e2e/${f}`, 'utf8');
  if (saveThenReload.test(text)) { console.log(`tests/e2e/${f}: reload right after a save click, wait for the page to confirm first`); bad++; }
  text.split('\n').forEach((line, i) => {
    if (/name: 'Delete (Car|Collection)'/.test(line)) { console.log(`tests/e2e/${f}:${i + 1}: use deleteOnPage()`); bad++; }
  });
}
if (bad) process.exit(1);
console.log('test races ok');
