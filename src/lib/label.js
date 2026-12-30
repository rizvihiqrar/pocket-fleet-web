// Per-car QR labels. The code holds a stable library id plus a short check, so a damaged or
// altered code is rejected instead of matching the wrong car.
import qrcode from 'qrcode-generator';

const PREFIX = 'hwk:';

export function checkChars(id) {
  let h = 5381;
  for (const ch of id) h = (h * 33 + ch.charCodeAt(0)) >>> 0;
  return h.toString(36).slice(-2).padStart(2, '0');
}

export function labelPayload(id) {
  return `${PREFIX}${id}.${checkChars(id)}`;
}

// -> { ok: true, id } or { ok: false, reason: 'not-a-label' | 'bad-check' }
export function parseLabel(text) {
  const t = String(text ?? '').trim();
  if (!t.startsWith(PREFIX)) return { ok: false, reason: 'not-a-label' };
  const body = t.slice(PREFIX.length);
  const dot = body.lastIndexOf('.');
  if (dot < 1) return { ok: false, reason: 'bad-check' };
  const id = body.slice(0, dot);
  if (body.slice(dot + 1) !== checkChars(id)) return { ok: false, reason: 'bad-check' };
  return { ok: true, id };
}

export function qrMatrix(payload) {
  const qr = qrcode(0, 'M');
  qr.addData(payload);
  qr.make();
  const n = qr.getModuleCount();
  const rows = [];
  for (let r = 0; r < n; r++) {
    const row = [];
    for (let c = 0; c < n; c++) row.push(qr.isDark(r, c));
    rows.push(row);
  }
  return rows;
}

export function qrSvg(payload, { quiet = 4, dark = '#000', light = '#fff' } = {}) {
  const m = qrMatrix(payload);
  const size = m.length + quiet * 2;
  let d = '';
  m.forEach((row, r) => row.forEach((on, c) => { if (on) d += `M${c + quiet} ${r + quiet}h1v1h-1z`; }));
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" shape-rendering="crispEdges" role="img" aria-label="QR label"><rect width="${size}" height="${size}" fill="${light}"/><path d="${d}" fill="${dark}"/></svg>`;
}

// Draws the QR onto a 2D canvas (browser or node canvas) with the quiet zone included.
export function drawQr(ctx, payload, x, y, size, quiet = 4) {
  const m = qrMatrix(payload);
  const cell = size / (m.length + quiet * 2);
  ctx.fillStyle = '#fff';
  ctx.fillRect(x, y, size, size);
  ctx.fillStyle = '#000';
  m.forEach((row, r) => row.forEach((on, c) => {
    if (on) ctx.fillRect(x + (c + quiet) * cell, y + (r + quiet) * cell, Math.ceil(cell), Math.ceil(cell));
  }));
}

// Which cars go on the printed sheet. by: 'car' | 'series' | 'all'
export function selectLabelCars(cars, by, value) {
  if (by === 'car') return cars.filter((c) => c.id === value);
  if (by === 'series') return cars.filter((c) => (c.series || 'No Series') === value);
  return [...cars];
}

export function labelsFor(cars) {
  return cars.map((c) => ({ id: c.id, name: c.name, series: c.series, payload: labelPayload(c.id), svg: qrSvg(labelPayload(c.id)) }));
}
