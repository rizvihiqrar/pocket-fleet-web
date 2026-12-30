// Copies the OCR engine, worker and English language data into public/ocr so the
// app loads them from its own bundle (no CDN, no network at scan time).
import { copyFileSync, mkdirSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const out = 'public/ocr';
mkdirSync(out, { recursive: true });
copyFileSync('node_modules/tesseract.js/dist/worker.min.js', join(out, 'worker.min.js'));
for (const f of readdirSync('node_modules/tesseract.js-core')) {
  if (/^tesseract-core-.*lstm\.wasm\.js$/.test(f)) copyFileSync(join('node_modules/tesseract.js-core', f), join(out, f));
}
copyFileSync('node_modules/@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz', join(out, 'eng.traineddata.gz'));
console.log('OCR assets copied to', out);
