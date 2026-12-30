// Reads QR and EAN/UPC codes from pixels. Works on {data, width, height} RGBA pixels, so the
// same code runs in the browser and in the Node test harness. Tries rotations because cards on a
// peg are rarely level.
import { BinaryBitmap, HybridBinarizer, RGBLuminanceSource, MultiFormatReader, DecodeHintType, BarcodeFormat } from '@zxing/library';

const reader = new MultiFormatReader();
const hints = new Map();
hints.set(DecodeHintType.POSSIBLE_FORMATS, [BarcodeFormat.QR_CODE, BarcodeFormat.EAN_13, BarcodeFormat.UPC_A]);
hints.set(DecodeHintType.TRY_HARDER, true);
reader.setHints(hints);

export function toGray({ data, width, height }) {
  const g = new Uint8ClampedArray(width * height);
  for (let i = 0, j = 0; i < g.length; i++, j += 4) g[i] = (data[j] * 77 + data[j + 1] * 151 + data[j + 2] * 28) >> 8;
  return { gray: g, width, height };
}

export function rotateGray({ gray, width, height }, deg) {
  const rad = (deg * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const nw = Math.ceil(Math.abs(width * cos) + Math.abs(height * sin));
  const nh = Math.ceil(Math.abs(width * sin) + Math.abs(height * cos));
  const out = new Uint8ClampedArray(nw * nh).fill(255);
  for (let y = 0; y < nh; y++) {
    for (let x = 0; x < nw; x++) {
      const dx = x - nw / 2;
      const dy = y - nh / 2;
      const sx = Math.round(dx * cos + dy * sin + width / 2);
      const sy = Math.round(-dx * sin + dy * cos + height / 2);
      if (sx >= 0 && sx < width && sy >= 0 && sy < height) out[y * nw + x] = gray[sy * width + sx];
    }
  }
  return { gray: out, width: nw, height: nh };
}

function tryDecode({ gray, width, height }) {
  const saved = { warn: console.warn, error: console.error };
  console.warn = console.error = () => {}; // zxing logs every miss; a miss is normal here
  try {
    const bitmap = new BinaryBitmap(new HybridBinarizer(new RGBLuminanceSource(gray, width, height)));
    const r = reader.decode(bitmap);
    return { format: BarcodeFormat[r.getBarcodeFormat()], text: r.getText() };
  } catch {
    return null;
  } finally {
    Object.assign(console, saved);
  }
}

// Stretches dark photos so a barcode in poor light still has contrast.
export function stretchGray({ gray, width, height }) {
  const hist = new Uint32Array(256);
  gray.forEach((v) => { hist[v]++; });
  const cut = gray.length * 0.01;
  let lo = 0;
  let hi = 255;
  for (let a = 0, v = 0; v < 256; v++) { a += hist[v]; if (a >= cut) { lo = v; break; } }
  for (let a = 0, v = 255; v >= 0; v--) { a += hist[v]; if (a >= cut) { hi = v; break; } }
  const span = Math.max(40, hi - lo);
  const out = new Uint8ClampedArray(gray.length);
  for (let i = 0; i < gray.length; i++) out[i] = Math.max(0, Math.min(255, ((gray[i] - lo) * 255) / span));
  return { gray: out, width, height };
}

// Returns an array of {format, text}; QR first when both are present.
// Averages 2x2 blocks: smooths grain and blur so thin bars and small modules survive.
export function halveGray({ gray, width, height }) {
  const w = width >> 1;
  const h = height >> 1;
  const out = new Uint8ClampedArray(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * 2 * width + x * 2;
    out[y * w + x] = (gray[i] + gray[i + 1] + gray[i + width] + gray[i + width + 1]) >> 2;
  }
  return { gray: out, width: w, height: h };
}

export function decodeCodesFromPixels(image, angles = [0, -8, 8, -16, 16, 90, -90]) {
  const base = toGray(image);
  const found = [];
  const stretched = stretchGray(base);
  for (const src of [base, stretched, halveGray(stretched)]) {
    for (const a of angles) {
      const hit = tryDecode(a === 0 ? src : rotateGray(src, a));
      if (hit && !found.some((f) => f.text === hit.text)) found.push(hit);
      if (found.length) break;
    }
    if (found.length) break;
  }
  return found.sort((a, b) => (a.format === 'QR_CODE' ? -1 : 0) - (b.format === 'QR_CODE' ? -1 : 0));
}
