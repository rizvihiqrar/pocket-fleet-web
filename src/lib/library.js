// Pure collection logic: no browser, no storage. Everything here is unit tested.
export const STATUSES = ['owned', 'wishlist', 'none'];
export const TH_FLAGS = ['none', 'th', 'sth'];
export const LINES = ['Hot Wheels', 'Matchbox', 'Other'];
export const VEHICLE_TYPES = ['car', 'truck', 'van', 'bike', 'other'];
export const CONDITIONS = ['carded', 'opened', 'loose', 'damaged'];

export const today = () => new Date().toISOString().slice(0, 10);

// Tags are free words. Stored as a list, written to CSV as "a; b; c".
export function parseTags(v) {
  const list = Array.isArray(v) ? v : String(v ?? '').split(/[;,]/);
  return [...new Set(list.map((t) => String(t).trim()).filter(Boolean))];
}

const pick = (v, allowed, fallback) => {
  const s = String(v ?? '').trim();
  const hit = allowed.find((a) => a.toLowerCase() === s.toLowerCase());
  return hit ?? fallback;
};

export function newId() {
  const bytes = new Uint8Array(5);
  globalThis.crypto.getRandomValues(bytes);
  return 'c' + Array.from(bytes, (b) => b.toString(36).padStart(2, '0')).join('');
}

export function makeCar(fields = {}) {
  const status = STATUSES.includes(fields.status) ? fields.status : 'none';
  const qty = Number.parseInt(fields.quantity, 10);
  return {
    id: fields.id || newId(),
    name: String(fields.name ?? '').trim(),
    series: String(fields.series ?? '').trim(),
    year: fields.year === '' || fields.year == null ? '' : String(fields.year).trim(),
    toyNumber: String(fields.toyNumber ?? '').trim().toUpperCase(),
    barcode: String(fields.barcode ?? '').replace(/\D/g, ''),
    colour: String(fields.colour ?? '').trim(),
    treasureHunt: TH_FLAGS.includes(fields.treasureHunt) ? fields.treasureHunt : 'none',
    status,
    quantity: Number.isFinite(qty) && qty >= 0 ? qty : status === 'owned' ? 1 : 0,
    notes: String(fields.notes ?? '').trim(),
    make: String(fields.make ?? '').trim(),
    model: String(fields.model ?? '').trim(),
    modelYear: String(fields.modelYear ?? '').trim(),
    line: pick(fields.line, LINES, 'Hot Wheels'),
    vehicleType: pick(fields.vehicleType, VEHICLE_TYPES, 'car'),
    condition: pick(fields.condition, CONDITIONS, ''),
    dateAcquired: String(fields.dateAcquired ?? '').trim(),
    price: String(fields.price ?? '').trim(),
    tags: parseTags(fields.tags),
    dateAdded: String(fields.dateAdded ?? '').trim() || today(),
  };
}

export function isOwned(car) {
  return car.status === 'owned' && car.quantity > 0;
}

export function duplicates(cars) {
  return cars.filter((c) => isOwned(c) && c.quantity > 1);
}

// Cars of each series that are not owned yet, in series order.
export function missingBySeries(cars) {
  const bySeries = new Map();
  for (const c of cars) {
    const key = c.series || 'No Series';
    if (!bySeries.has(key)) bySeries.set(key, { series: key, total: 0, owned: 0, missing: [] });
    const row = bySeries.get(key);
    row.total += 1;
    if (isOwned(c)) row.owned += 1;
    else row.missing.push(c);
  }
  return [...bySeries.values()].sort((a, b) => a.series.localeCompare(b.series));
}

export function summary(cars) {
  return {
    total: cars.length,
    owned: cars.filter(isOwned).length,
    wishlist: cars.filter((c) => c.status === 'wishlist').length,
    duplicates: duplicates(cars).length,
    th: cars.filter((c) => c.treasureHunt === 'th').length,
    sth: cars.filter((c) => c.treasureHunt === 'sth').length,
  };
}

export function searchCars(cars, query) {
  const q = query.trim().toLowerCase();
  if (!q) return cars;
  return cars.filter((c) => [c.name, c.series, c.toyNumber, c.colour, c.barcode, c.year].join(' ').toLowerCase().includes(q));
}

// The instant answer uses exactly four words: Owned, Duplicate, Wishlist, New. Colour is never the only
// signal: every verdict has an icon and words. Duplicate means two or more copies are owned ("Owned x2").
export const RESULT_WORDS = ['Owned', 'Duplicate', 'Wishlist', 'New'];
export function shopVerdict(car) {
  if (!car) return { tone: 'none', icon: '?', label: 'Not Sure', count: '', text: 'Not sure. Search by hand or try another photo.' };
  if (isOwned(car)) {
    const n = car.quantity;
    if (n >= 2) return { tone: 'red', icon: '\u2716', label: 'Duplicate', count: `Owned x${n}`, text: `You own ${n} of this car. Do not buy another.` };
    return { tone: 'red', icon: '\u2716', label: 'Owned', count: 'Owned x1', text: 'You already own this car. Do not buy a duplicate.' };
  }
  if (car.status === 'wishlist') return { tone: 'amber', icon: '\u2605', label: 'Wishlist', count: '', text: 'On your wishlist. Worth buying.' };
  return { tone: 'green', icon: '\u2714', label: 'New', count: '', text: 'Not owned yet. Safe to buy.' };
}

// The typed fallback (barcode digits, toy number or name) gives the same kind of answer as a photo scan:
// one exact match, or not sure with candidates. It never guesses among several.
export function lookupTyped(cars, input) {
  const q = String(input ?? '').trim();
  const list = Array.isArray(cars) ? cars.filter((c) => c && typeof c === 'object') : [];
  const notSure = (reason, candidates = []) => ({ outcome: 'not-sure', car: null, via: null, confidence: 'none', reason, candidates: candidates.slice(0, 8), typed: q });
  const found = (car, via) => ({ outcome: 'match', car, via, confidence: 'exact', reason: '', candidates: [], typed: q });
  if (!q) return notSure('Type a barcode, a toy number, or part of a name first.');
  const digits = q.replace(/\D/g, '');
  if (digits.length >= 8 && digits.length === q.replace(/\s/g, '').length) {
    const hits = list.filter((c) => c.barcode && String(c.barcode).replace(/\D/g, '').slice(-12) === digits.slice(-12));
    if (hits.length === 1) return found(hits[0], 'typed-barcode');
    if (hits.length > 1) return notSure('More than one car shares that barcode. Pick the right one.', hits);
    return notSure('No car in this library has that barcode.');
  }
  const toy = q.toUpperCase().replace(/\s+/g, '');
  const byToy = list.filter((c) => c.toyNumber && String(c.toyNumber).toUpperCase() === toy);
  if (byToy.length === 1) return found(byToy[0], 'typed-toy-number');
  if (byToy.length > 1) return notSure('More than one car has that toy number. Pick the right one.', byToy);
  const byName = list.filter((c) => String(c.name ?? '').trim().toLowerCase() === q.toLowerCase());
  if (byName.length === 1) return found(byName[0], 'typed-name');
  const near = searchCars(list, q);
  return notSure(near.length ? 'No exact match. These are close.' : 'Nothing in this library matches that.', near);
}

export function markOwned(car, add = 1) {
  const quantity = (isOwned(car) ? car.quantity : 0) + add;
  return { ...car, status: 'owned', quantity };
}
