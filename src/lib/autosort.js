// Auto-Sort Preview: what would happen to a car if it were saved now. Pure logic, no browser.
// It reads a draft car, the collections and the library, and returns the four sort chips (Series, Year,
// Colour, Format), the automatic collections the car would join, any collisions between them, and how
// many copies are already owned. It never throws on bad input: missing fields are blank, malformed
// stored collections and cars are skipped.
import { RULE_FIELDS, ruleMatches, makeCollection } from './collections.js';
import { makeCar, isOwned, CONDITIONS } from './library.js';

// Format is the car's packaging: the `condition` field (carded, opened, loose, damaged).
export const CHIP_FIELDS = [
  { key: 'series', label: 'Series' },
  { key: 'year', label: 'Year' },
  { key: 'colour', label: 'Colour' },
  { key: 'condition', label: 'Format' },
];

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const txt = (v) => (typeof v === 'string' || typeof v === 'number' ? String(v).trim() : '');
const low = (v) => txt(v).toLowerCase();
const cap = (s) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);

// A draft with every field a rule can test, as clean text. Anything odd becomes blank.
export function cleanDraft(draft) {
  const d = isObj(draft) ? draft : {};
  const condition = CONDITIONS.find((c) => c === low(d.condition)) || '';
  const qty = Number.parseInt(d.quantity, 10);
  return {
    id: txt(d.id), name: txt(d.name), series: txt(d.series), year: txt(d.year), toyNumber: txt(d.toyNumber).toUpperCase(),
    colour: txt(d.colour), make: txt(d.make), model: txt(d.model), modelYear: txt(d.modelYear),
    line: txt(d.line), vehicleType: txt(d.vehicleType), condition,
    tags: Array.isArray(d.tags) ? d.tags.map(txt).filter(Boolean) : [],
    status: txt(d.status), quantity: Number.isFinite(qty) && qty > 0 ? qty : 0,
  };
}

// Stored cars that are not plain objects with an id are dropped; the rest go through makeCar, which
// blanks or defaults any missing field. Nothing is written back.
export function sanitizeCars(list) {
  if (!Array.isArray(list)) return [];
  const out = [];
  for (const c of list) {
    if (!isObj(c) || !txt(c.id)) continue;
    try { out.push(makeCar({ ...c, id: txt(c.id) })); } catch { /* skip a record that cannot be read */ }
  }
  return out;
}

// Stored collections that are malformed are dropped or repaired (bad rules are skipped).
export function sanitizeCollections(list) {
  if (!Array.isArray(list)) return [];
  const out = [];
  for (const c of list) {
    if (!isObj(c)) continue;
    try {
      out.push(makeCollection({
        ...c,
        carIds: Array.isArray(c.carIds) ? c.carIds.map(txt).filter(Boolean) : [],
        rules: Array.isArray(c.rules) ? c.rules.filter(isObj) : [],
      }));
    } catch { /* skip a record that cannot be read */ }
  }
  return out;
}

// Owned copies of this same car already in the library. A draft that is a saved car (its id is in the library)
// counts only its own record, so the number always matches the result banner. A new draft counts a car with the
// same toy number (when the series does not clearly differ), or the same name in the same named series.
// A barcode alone is not used: a package barcode can be shared by several cars.
export function duplicateCount(draft, cars) {
  const d = cleanDraft(draft);
  const list = sanitizeCars(cars);
  if (d.id && list.some((c) => c.id === d.id)) return list.filter((c) => c.id === d.id && isOwned(c)).reduce((n, c) => n + c.quantity, 0);
  let n = 0;
  for (const c of list) {
    const seriesAgrees = !d.series || !c.series || low(c.series) === low(d.series);
    const same = (d.toyNumber && c.toyNumber === d.toyNumber && seriesAgrees)
      || (d.name && d.series && low(c.name) === low(d.name) && low(c.series) === low(d.series));
    if (same && isOwned(c)) n += c.quantity;
  }
  return n;
}

// The automatic collections this car would join. Manual collections never take a car by themselves.
function joined(d, collections) {
  const out = [];
  if (!Array.isArray(collections)) return out;
  for (const col of collections) {
    try {
      if (!isObj(col) || col.kind !== 'auto' || !Array.isArray(col.rules)) continue;
      const rules = col.rules.filter((r) => isObj(r) && RULE_FIELDS[r.field]);
      if (!rules.length) continue;
      const hit = col.match === 'any' ? rules.some((r) => ruleMatches(d, r)) : rules.every((r) => ruleMatches(d, r));
      if (hit) out.push({ id: txt(col.id), name: txt(col.name) || 'Untitled Collection' });
    } catch { /* one bad collection must not hide the others */ }
  }
  return out;
}

export function autoSortPreview(draft, collections, cars) {
  const d = cleanDraft(draft);
  const chips = CHIP_FIELDS.map(({ key, label }) => ({ key, label, value: d[key], shown: key === 'condition' ? cap(d[key]) : d[key], isSet: d[key] !== '' }));
  const list = joined(d, collections);
  // Two or more automatic collections claiming one car is allowed; it is only pointed out.
  const collisions = list.length >= 2 ? [{ ids: list.map((c) => c.id), names: list.map((c) => c.name) }] : [];
  return { chips, collections: list, collisions, duplicateCount: duplicateCount(d, cars) };
}

// One-tap Change: edits only the named field. Returns { ok, draft, message }; a bad value changes nothing.
export function applyOverride(draft, key, value) {
  const d = isObj(draft) ? draft : {};
  const field = CHIP_FIELDS.find((f) => f.key === key);
  if (!field) return { ok: false, draft: d, message: 'That field cannot be changed here.' };
  let v = txt(value);
  if (key === 'year' && v !== '') {
    const max = new Date().getFullYear();
    if (!/^\d{4}$/.test(v) || Number(v) < 1950 || Number(v) > max) return { ok: false, draft: d, message: `Year must be four digits, from 1950 to ${max}.` };
  }
  if (key === 'condition') {
    v = low(v);
    if (v !== '' && !CONDITIONS.includes(v)) return { ok: false, draft: d, message: 'Pick one of the formats in the list.' };
  }
  return { ok: true, draft: { ...d, [key]: v }, message: '' };
}
