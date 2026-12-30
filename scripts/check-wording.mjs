// Visible text must not use words that read as fake or planted. Scans src, index.html and the docs.
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

const banned = [/made[- ]up/i, /invented/i, /\bseeded\b/i, /\bplanted\b/i];
const files = [];
const walk = (d) => { for (const f of readdirSync(d)) { const p = join(d, f); if (statSync(p).isDirectory()) walk(p); else files.push(p); } };
walk('src');
files.push('index.html', 'README.md', 'TECHNICAL.md', 'data/starter-catalogue.json');
let bad = 0;
for (const f of files) {
  let text;
  try { text = readFileSync(f, 'utf8'); } catch { continue; }
  text.split('\n').forEach((line, i) => banned.forEach((re) => { if (re.test(line)) { console.log(`${f}:${i + 1}: ${line.trim()}`); bad++; } }));
}
if (bad) { console.error(`${bad} banned wording hits`); process.exit(1); }
console.log('wording ok');
