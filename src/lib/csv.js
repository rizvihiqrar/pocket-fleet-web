// CSV export and import. The id is a column so printed QR labels still match after a restore.
import { makeCar } from './library.js';

// Order matters for people who open the file; the first eleven are the original columns, so older files still import.
export const COLUMNS = ['id', 'name', 'series', 'year', 'toyNumber', 'barcode', 'colour', 'treasureHunt', 'status', 'quantity', 'notes',
  'make', 'model', 'modelYear', 'line', 'vehicleType', 'condition', 'dateAcquired', 'price', 'tags', 'dateAdded', 'collections'];

function escapeCell(v) {
  const s = String(v ?? '');
  return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
}

// collectionsByCar: optional Map(carId -> [manual collection names]) written to the collections column.
export function toCsv(cars, collectionsByCar) {
  const lines = [COLUMNS.join(',')];
  for (const c of cars) lines.push(COLUMNS.map((k) => escapeCell(k === 'tags' ? c.tags.join('; ') : k === 'collections' ? (collectionsByCar?.get(c.id) || []).join('; ') : c[k])).join(','));
  return lines.join('\r\n') + '\r\n';
}

export function parseCsvRows(text) {
  const rows = [];
  let row = [];
  let cell = '';
  let quoted = false;
  const src = text.replace(/^\uFEFF/, '');
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (quoted) {
      if (ch === '"' && src[i + 1] === '"') { cell += '"'; i++; }
      else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ',') { row.push(cell); cell = ''; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && src[i + 1] === '\n') i++;
      row.push(cell); cell = '';
      if (row.some((x) => x !== '')) rows.push(row);
      row = [];
    } else cell += ch;
  }
  row.push(cell);
  if (row.some((x) => x !== '')) rows.push(row);
  return rows;
}

// Returns { cars, skipped } where skipped lists rows without a name.
export function fromCsv(text) {
  const rows = parseCsvRows(text);
  if (!rows.length) return { cars: [], skipped: [], memberships: new Map() };
  const header = rows[0].map((h) => h.trim());
  if (!header.includes('name')) throw new Error('This file has no name column. Is it a Garage Shelf export?');
  const cars = [];
  const skipped = [];
  const memberships = new Map(); // carId -> collection names found in the file
  rows.slice(1).forEach((r, i) => {
    const o = {};
    header.forEach((h, j) => { o[h] = r[j] ?? ''; });
    if (!String(o.name).trim()) { skipped.push(i + 2); return; }
    const car = makeCar(o);
    cars.push(car);
    const names = String(o.collections ?? '').split(/;/).map((n) => n.trim()).filter(Boolean);
    if (names.length) memberships.set(car.id, names);
  });
  return { cars, skipped, memberships };
}

// Merge imported cars into the library by id; imported rows win.
export function mergeImport(existing, imported) {
  const map = new Map(existing.map((c) => [c.id, c]));
  for (const c of imported) map.set(c.id, c);
  return [...map.values()];
}
