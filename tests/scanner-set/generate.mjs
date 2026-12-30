// Draws the SYNTHETIC scanner test set: rendered card and label images, not photos of real cars.
// Deterministic (fixed random sequence), so running it twice gives the same files. Real photos go in
// tests/scanner-set/real/ (see the README), never in this folder.
import { createCanvas } from '@napi-rs/canvas';
import { readFileSync, writeFileSync, mkdirSync, rmSync } from 'node:fs';
import { drawQr } from '../../src/lib/label.js';
import { labelPayload } from '../../src/lib/label.js';

const here = new URL('.', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');
const outDir = here + 'images/';
rmSync(outDir, { recursive: true, force: true });
mkdirSync(outDir, { recursive: true });
const catalogue = JSON.parse(readFileSync(here + '../../data/starter-catalogue.json', 'utf8')).cars;

let seed = 20261230;
const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 2 ** 32; };

function upcA(body11) {
  const d = body11.split('').map(Number);
  const odd = d.filter((_, i) => i % 2 === 0).reduce((a, b) => a + b, 0);
  const even = d.filter((_, i) => i % 2 === 1).reduce((a, b) => a + b, 0);
  return body11 + String((10 - ((odd * 3 + even) % 10)) % 10);
}

// ---- EAN-13 (UPC-A with a leading 0) ----
const L = ['0001101', '0011001', '0010011', '0111101', '0100011', '0110001', '0101111', '0111011', '0110111', '0001011'];
const G = ['0100111', '0110011', '0011011', '0100001', '0011101', '0111001', '0000101', '0010001', '0001001', '0010111'];
const R = ['1110010', '1100110', '1101100', '1000010', '1011100', '1001110', '1010000', '1000100', '1001000', '1110100'];
const PARITY = ['LLLLLL', 'LLGLGG', 'LLGGLG', 'LLGGGL', 'LGLLGG', 'LGGLLG', 'LGGGLL', 'LGLGLG', 'LGLGGL', 'LGGLGL'];
function ean13Bits(d13) {
  const d = d13.split('').map(Number);
  let bits = '101';
  for (let i = 0; i < 6; i++) bits += (PARITY[d[0]][i] === 'L' ? L : G)[d[i + 1]];
  bits += '01010';
  for (let i = 0; i < 6; i++) bits += R[d[i + 7]];
  return bits + '101';
}

// ---- pixel effects ----
function boxBlur(img, radius) {
  const { data, width: w, height: h } = img;
  const tmp = new Uint8ClampedArray(data.length);
  for (const [src, dst, horiz] of [[data, tmp, true], [tmp, data, false]]) {
    const len = horiz ? w : h;
    const lines = horiz ? h : w;
    for (let l = 0; l < lines; l++) {
      for (let i = 0; i < len; i++) {
        for (let c = 0; c < 3; c++) {
          let sum = 0;
          let n = 0;
          for (let k = -radius; k <= radius; k++) {
            const j = i + k;
            if (j < 0 || j >= len) continue;
            const idx = horiz ? (l * w + j) * 4 + c : (j * w + l) * 4 + c;
            sum += src[idx]; n++;
          }
          dst[horiz ? (l * w + i) * 4 + c : (i * w + l) * 4 + c] = sum / n;
        }
        dst[horiz ? (l * w + i) * 4 + 3 : (i * w + l) * 4 + 3] = 255;
      }
    }
  }
}
function lowLight(img, factor) {
  for (let i = 0; i < img.data.length; i += 4) for (let c = 0; c < 3; c++) img.data[i + c] *= factor;
}
function noise(img, amount) {
  for (let i = 0; i < img.data.length; i += 4) {
    const n = (rnd() - 0.5) * amount;
    for (let c = 0; c < 3; c++) img.data[i + c] = Math.max(0, Math.min(255, img.data[i + c] + n));
  }
}
function glare(ctx, w, h, strength) {
  const x = w * (0.3 + rnd() * 0.4);
  const y = h * (0.25 + rnd() * 0.4);
  const g = ctx.createRadialGradient(x, y, 10, x, y, w * 0.45);
  g.addColorStop(0, `rgba(255,255,255,${strength})`);
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
}

// ---- drawing ----
const COLOURS = { 'Sample Series A': ['#c8321e', '#f08a24'], 'Sample Series B': ['#1d5fb4', '#46a6e6'], 'Sample Series C': ['#1f7a4d', '#7ac74f'], 'Sample Series D': ['#6b2fa0', '#c05ad8'] };

function drawCard(car, { toyNumber = car.toyNumber, barcode = car.barcode } = {}) {
  const w = 600;
  const h = 860;
  const c = createCanvas(w, h);
  const x = c.getContext('2d');
  const [c1, c2] = COLOURS[car.series] || ['#444', '#888'];
  const g = x.createLinearGradient(0, 0, w, h);
  g.addColorStop(0, c1); g.addColorStop(1, c2);
  x.fillStyle = g; x.fillRect(0, 0, w, h);
  x.fillStyle = '#ffffff'; x.fillRect(30, 40, w - 60, 130);
  x.fillStyle = '#111'; x.textAlign = 'center';
  x.font = 'bold 50px Arial';
  x.fillText(car.name.length > 20 ? car.name.slice(0, 19) : car.name, w / 2, 112, w - 90);
  x.font = '26px Arial'; x.fillStyle = '#333';
  x.fillText(car.series + '  ' + car.year, w / 2, 152);
  // "Car" window
  x.fillStyle = '#10141a'; x.fillRect(60, 210, w - 120, 270);
  x.fillStyle = '#e8e8e8'; x.font = 'bold 28px Arial';
  x.fillText('SYNTHETIC TEST IMAGE', w / 2, 350);
  x.fillStyle = '#ffffff'; x.fillRect(60, 520, 250, 70);
  x.fillStyle = '#111'; x.textAlign = 'left'; x.font = 'bold 44px Arial';
  x.fillText(toyNumber, 75, 573);
  x.font = '18px Arial'; x.fillText('TOY NO.', 75, 540);
  // barcode block
  x.fillStyle = '#ffffff'; x.fillRect(150, 620, 300, 190);
  const bits = ean13Bits('0' + barcode);
  const bw = 2.6;
  x.fillStyle = '#000';
  [...bits].forEach((b, i) => { if (b === '1') x.fillRect(165 + i * bw, 635, bw, 120); });
  x.textAlign = 'center'; x.font = '22px monospace';
  x.fillText(barcode, 300, 790);
  return c;
}

function drawLabel(car, payload = labelPayload(car.id)) {
  const c = createCanvas(420, 500);
  const x = c.getContext('2d');
  x.fillStyle = '#fff'; x.fillRect(0, 0, 420, 500);
  drawQr(x, payload, 60, 20, 300);
  x.fillStyle = '#111'; x.textAlign = 'center';
  x.font = 'bold 28px Arial'; x.fillText(car.name, 210, 400, 380);
  x.font = '20px Arial'; x.fillText(car.series, 210, 432, 380);
  x.font = '16px monospace'; x.fillText(car.id + '  SYNTHETIC', 210, 462);
  return c;
}

// Place a drawn item on a "table" with a rotation and apply effects.
function photo(item, { angle = 0, blur = 0, dark = 1, glareAmt = 0, grain = 0, scale = 1 }) {
  const W = 900;
  const H = 1100;
  const c = createCanvas(W, H);
  const x = c.getContext('2d');
  x.fillStyle = '#5a4a3a'; x.fillRect(0, 0, W, H);
  x.save();
  x.translate(W / 2, H / 2);
  x.rotate((angle * Math.PI) / 180);
  x.scale(scale, scale);
  x.drawImage(item, -item.width / 2, -item.height / 2);
  x.restore();
  if (glareAmt) glare(x, W, H, glareAmt);
  const img = x.getImageData(0, 0, W, H);
  if (blur) boxBlur(img, blur);
  if (dark !== 1) lowLight(img, dark);
  if (grain) noise(img, grain);
  x.putImageData(img, 0, 0);
  return c;
}

const answers = [];
function save(name, canvas, expected, note) {
  writeFileSync(outDir + name, canvas.toBuffer('image/jpeg', 82));
  answers.push({ file: 'images/' + name, expected, kind: 'synthetic', note });
}

const VARIANTS = [
  ['clean', {}],
  ['rotate', { angle: 7 }],
  ['blur', { blur: 2, angle: -4 }],
  ['glare', { glareAmt: 0.55, angle: 3 }],
  ['lowlight', { dark: 0.38, grain: 40 }],
  ['angle-noise', { angle: -10, grain: 36, scale: 0.9 }],
];

catalogue.forEach((car, i) => {
  const [v1, o1] = VARIANTS[i % VARIANTS.length];
  const [v2, o2] = VARIANTS[(i + 3) % VARIANTS.length];
  const slug = car.id.replace('sample-', '');
  save(`card-${slug}-${v1}.jpg`, photo(drawCard(car), o1), car.toyNumber, `card, ${v1}`);
  save(`card-${slug}-${v2}.jpg`, photo(drawCard(car), o2), car.toyNumber, `card, ${v2}`);
});

// QR labels: the car is in the library, so the label identifies it.
[[2, {}], [5, { angle: 9 }], [9, { dark: 0.45, grain: 30 }], [13, { blur: 1, angle: -6 }], [16, { glareAmt: 0.4 }], [19, { angle: 15, scale: 0.8 }]].forEach(([n, o]) => {
  const car = catalogue[n];
  save(`label-${car.id.replace('sample-', '')}.jpg`, photo(drawLabel(car), o), car.toyNumber, 'QR label');
});

// Tampered and unknown labels must give 'not sure'.
const tampered = labelPayload(catalogue[3].id).replace('sample-04', 'sample-05');
save('label-tampered.jpg', photo(drawLabel(catalogue[3], tampered), {}), 'not sure', 'QR label with an altered id (check fails)');
save('label-unknown.jpg', photo(drawLabel({ ...catalogue[3], name: 'Unknown Label', id: 'zz-not-in-library' }), {}), 'not sure', 'valid QR label for a car that is not in this library');

// Cars not in the library, printed with a toy number and barcode the library does not hold.
[['Mystery Roadster', 'HZZ77', upcA('09999123000'), 'Sample Series A'], ['Imaginary Hauler', 'HYY63', upcA('09999123000'.slice(0,10)+'2'), 'Sample Series C'], ['Unlisted Coupe', 'JXX21', upcA('09999123000'.slice(0,10)+'3'), 'Sample Series D']].forEach(([name, tn, bc, series], i) => {
  const fake = { name, toyNumber: tn, barcode: bc, series, year: 2025 };
  save(`card-unlisted-${i + 1}.jpg`, photo(drawCard(fake), i === 1 ? { angle: 6 } : {}), 'not sure', 'card for a car that is not in the library');
});

// Unreadable: heavy blur and darkness. A person would say 'not sure' too.
save('card-unreadable-1.jpg', photo(drawCard(catalogue[0]), { blur: 14, dark: 0.3 }), 'not sure', 'heavy blur in the dark (not readable)');
save('card-unreadable-2.jpg', photo(drawCard(catalogue[7]), { blur: 12, glareAmt: 0.95 }), 'not sure', 'heavy blur with strong glare (not readable)');

writeFileSync(here + 'answers.json', JSON.stringify({
  note: 'SYNTHETIC images drawn by generate.mjs. expected is the toy number the image should give, or "not sure".',
  items: answers,
}, null, 2) + '\n');
console.log(answers.length, 'synthetic images written');
