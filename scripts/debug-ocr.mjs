import { createWorker } from 'tesseract.js';
import { createCanvas, loadImage, ImageData } from '@napi-rs/canvas';
import { prepareForOcr } from '../src/lib/prepare.js';
const w = await createWorker('eng', 1, { langPath: 'public/ocr', gzip: true, cacheMethod: 'none' });
for (const f of process.argv.slice(2)) {
  const img = await loadImage('tests/scanner-set/images/' + f);
  const c = createCanvas(img.width, img.height); const x = c.getContext('2d'); x.drawImage(img, 0, 0);
  const raw = c.toBuffer('image/png');
  const p = prepareForOcr(x.getImageData(0, 0, img.width, img.height));
  const c2 = createCanvas(p.width, p.height); c2.getContext('2d').putImageData(new ImageData(p.data, p.width, p.height), 0, 0);
  const prep = c2.toBuffer('image/png');
  for (const psm of ['11', '6', '12']) for (const [n, buf] of [['raw', raw], ['prep', prep]]) {
    await w.setParameters({ tessedit_pageseg_mode: psm });
    const { data } = await w.recognize(buf);
    console.log(f, psm, n, JSON.stringify(data.text.replace(/\s+/g, ' ')));
  }
}
await w.terminate();
