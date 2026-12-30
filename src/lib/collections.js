// Collections: manual (you tick cars in) and automatic (rules; matching cars appear by themselves).
// Pure logic, unit tested. A car can be in many collections.
import { isOwned } from './library.js';

// Every field a rule can test. `kind` decides which operators make sense.
export const RULE_FIELDS = {
  colour: { label: 'Colour', ops: ['is'] },
  make: { label: 'Make', ops: ['is'] },
  model: { label: 'Model', ops: ['contains'] },
  modelYear: { label: 'Model Year', ops: ['is', 'between'] },
  year: { label: 'Release Year', ops: ['is', 'between'] },
  line: { label: 'Line', ops: ['is'] },
  vehicleType: { label: 'Vehicle Type', ops: ['is'] },
  series: { label: 'Series', ops: ['is'] },
  condition: { label: 'Condition', ops: ['is'] },
  tag: { label: 'Tag', ops: ['is'] },
};
export const OP_LABELS = { is: 'Is', contains: 'Contains', between: 'Is Between' };

const norm = (s) => String(s ?? '').trim().toLowerCase();

export function ruleMatches(car, rule) {
  const f = RULE_FIELDS[rule.field];
  if (!f || !f.ops.includes(rule.op)) return false;
  if (rule.field === 'tag') return (car.tags || []).some((t) => norm(t) === norm(rule.value));
  const have = car[rule.field];
  if (rule.op === 'contains') return norm(rule.value) !== '' && norm(have).includes(norm(rule.value));
  if (rule.op === 'between') {
    const n = Number.parseInt(have, 10);
    const lo = Number.parseInt(rule.value, 10);
    const hi = Number.parseInt(rule.value2, 10);
    if (![n, lo, hi].every(Number.isFinite)) return false;
    return n >= Math.min(lo, hi) && n <= Math.max(lo, hi);
  }
  return norm(rule.value) !== '' && norm(have) === norm(rule.value);
}

export function newCollectionId() {
  const bytes = new Uint8Array(4);
  globalThis.crypto.getRandomValues(bytes);
  return 'col' + Array.from(bytes, (b) => b.toString(36).padStart(2, '0')).join('');
}

export function makeCollection(fields = {}) {
  const kind = fields.kind === 'auto' ? 'auto' : 'manual';
  return {
    id: fields.id || newCollectionId(),
    name: String(fields.name ?? '').trim(),
    kind,
    carIds: kind === 'manual' ? [...new Set(fields.carIds || [])] : [],
    rules: kind === 'auto' ? (fields.rules || []).map((r) => ({ field: r.field, op: r.op, value: String(r.value ?? ''), value2: String(r.value2 ?? '') })) : [],
    match: fields.match === 'any' ? 'any' : 'all',
  };
}

// The cars in a collection, from the full library. Automatic collections are always up to date.
export function collectionCars(cars, col) {
  if (col.kind === 'manual') {
    const ids = new Set(col.carIds);
    return cars.filter((c) => ids.has(c.id));
  }
  const rules = col.rules.filter((r) => RULE_FIELDS[r.field]);
  if (!rules.length) return [];
  return cars.filter((c) => (col.match === 'any' ? rules.some((r) => ruleMatches(c, r)) : rules.every((r) => ruleMatches(c, r))));
}

export function collectionsOfCar(cars, collections, carId) {
  const car = cars.find((c) => c.id === carId);
  return collections.filter((col) => (col.kind === 'manual' ? col.carIds.includes(carId) : Boolean(car) && collectionCars([car], col).length === 1));
}

export function addCarsTo(col, ids) {
  return col.kind === 'manual' ? { ...col, carIds: [...new Set([...col.carIds, ...ids])] } : col;
}
export function removeCarsFrom(col, ids) {
  const drop = new Set(ids);
  return col.kind === 'manual' ? { ...col, carIds: col.carIds.filter((i) => !drop.has(i)) } : col;
}

export function describeRule(r) {
  const f = RULE_FIELDS[r.field];
  if (!f) return 'Unknown rule';
  return `${f.label} ${OP_LABELS[r.op].toLowerCase()} ${r.op === 'between' ? `${r.value} and ${r.value2}` : r.value}`;
}

export function progress(cars, col) {
  const list = collectionCars(cars, col);
  return { total: list.length, owned: list.filter(isOwned).length };
}

// ---------------------------------------------------------------- suggestions
const SUGGEST_FIELDS = [['make', 'Make'], ['colour', 'Colour'], ['modelYear', 'Model Year']];
export const SUGGEST_AT = 3;

const titleCase = (s) => s.replace(/\b\w/g, (m) => m.toUpperCase());

// After three or more cars share a make, colour or model year, offer to make a collection.
// Dismissed keys are never offered again; a collection that already has the rule hides the offer.
export function suggestions(cars, collections, dismissed = []) {
  const out = [];
  for (const [field, label] of SUGGEST_FIELDS) {
    const groups = new Map();
    for (const c of cars) {
      const v = String(c[field] ?? '').trim();
      if (!v) continue;
      const key = norm(v);
      if (!groups.has(key)) groups.set(key, { value: v, n: 0 });
      groups.get(key).n += 1;
    }
    for (const [key, g] of groups) {
      const id = `${field}:${key}`;
      if (g.n < SUGGEST_AT || dismissed.includes(id)) continue;
      const covered = collections.some((col) => col.kind === 'auto' && col.rules.length === 1 && col.rules[0].field === field && col.rules[0].op === 'is' && norm(col.rules[0].value) === key);
      if (covered) continue;
      const shown = field === 'colour' ? titleCase(g.value) : g.value;
      out.push({ id, field, fieldLabel: label, value: g.value, count: g.n, label: field === 'colour' ? `Create A ${shown} Collection` : field === 'modelYear' ? `Create A ${shown} Collection` : `Create A ${shown} Collection` });
    }
  }
  return out.sort((a, b) => b.count - a.count || a.id.localeCompare(b.id));
}

export function collectionFromSuggestion(s) {
  const name = s.field === 'modelYear' ? `${s.value} Cars` : s.field === 'colour' ? `${titleCase(s.value)} Cars` : `${s.value} Cars`;
  return makeCollection({ name, kind: 'auto', rules: [{ field: s.field, op: 'is', value: s.value }] });
}

// ---------------------------------------------------------------- group and sort the library
export const GROUP_FIELDS = {
  none: 'No Grouping',
  colour: 'Colour', make: 'Make', model: 'Model', modelYear: 'Model Year', series: 'Series',
  line: 'Line', vehicleType: 'Vehicle Type', condition: 'Condition', dateAdded: 'Date Added',
};

export function groupCars(cars, by) {
  if (by === 'none' || !GROUP_FIELDS[by]) return [{ label: '', cars }];
  const map = new Map();
  for (const c of cars) {
    let v = String(c[by] ?? '').trim();
    if (by === 'dateAdded' && v) v = v.slice(0, 7); // grouped by month
    const key = v || '(Not Set)';
    if (!map.has(key)) map.set(key, []);
    map.get(key).push(c);
  }
  const labels = [...map.keys()].sort((a, b) => {
    if (a === '(Not Set)') return 1;
    if (b === '(Not Set)') return -1;
    return by === 'dateAdded' ? b.localeCompare(a) : a.localeCompare(b, undefined, { numeric: true });
  });
  return labels.map((label) => ({ label: by === 'colour' ? titleCase(label) : label, cars: map.get(label) }));
}

export function sortCars(cars, by = 'name') {
  const key = by === 'none' ? 'name' : by;
  const copy = [...cars];
  copy.sort((a, b) => {
    const av = String(a[key] ?? '');
    const bv = String(b[key] ?? '');
    if (key === 'dateAdded') return bv.localeCompare(av) || a.name.localeCompare(b.name);
    if (!av !== !bv) return av ? -1 : 1; // blanks last
    return av.localeCompare(bv, undefined, { numeric: true }) || a.name.localeCompare(b.name);
  });
  return copy;
}

export function filterCars(cars, filter) {
  switch (filter) {
    case 'owned': return cars.filter(isOwned);
    case 'wishlist': return cars.filter((c) => c.status === 'wishlist');
    case 'dupes': return cars.filter((c) => isOwned(c) && c.quantity > 1);
    case 'th': return cars.filter((c) => c.treasureHunt === 'th');
    case 'sth': return cars.filter((c) => c.treasureHunt === 'sth');
    case 'missing': return cars.filter((c) => !isOwned(c));
    default: return cars;
  }
}
