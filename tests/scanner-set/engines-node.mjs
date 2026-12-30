// The same recognition code as the app, with Node-side image loading and OCR paths.
import { createCanvas, loadImage, ImageData } from '@napi-rs/canvas';
import { resolve } from 'node:path';
import { decodeCodesFromPixels } from '../../src/lib/codes.js';
import { createOcr } from '../../src/lib/ocr.js';
import { prepareForOcr } from '../../src/lib/prepare.js';

export async function loadPixels(file) {
  const img = await loadImage(file);
  const c = createCanvas(img.width, img.height);
  const x = c.getContext('2d');
  x.drawImage(img, 0, 0);
  return x.getImageData(0, 0, img.width, img.height);
}

export async function makeNodeEngines() {
  const root = resolve(import.meta.dirname, '../..');
  const ocr = await createOcr({
    langPath: resolve(root, 'public/ocr'),
  });
  return {
    codes: async (image) => decodeCodesFromPixels(image),
    ocr: async (image) => {
      const p = prepareForOcr(image);
      const c = createCanvas(p.width, p.height);
      c.getContext('2d').putImageData(new ImageData(p.data, p.width, p.height), 0, 0);
      return ocr.read(c.toBuffer('image/png'));
    },
    close: () => ocr.terminate(),
  };
}
