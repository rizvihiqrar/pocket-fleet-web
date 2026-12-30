// The full backup: cars, collections (manual members and automatic rules) and dismissed suggestions.
// CSV keeps cars and each car's manual collection names; rules only travel in this JSON file.
import { makeCar } from './library.js';
import { makeCollection } from './collections.js';

export const BACKUP_FORMAT = 'garage-shelf-backup';

export function toBackup(cars, collections, dismissed = [], now = new Date()) {
  return JSON.stringify({ format: BACKUP_FORMAT, version: 1, exportedAt: now.toISOString(), cars, collections, dismissedSuggestions: dismissed }, null, 2);
}

export function fromBackup(text) {
  let data;
  try { data = JSON.parse(text); } catch { throw new Error('This file is not a Garage Shelf backup.'); }
  if (data?.format !== BACKUP_FORMAT) throw new Error('This file is not a Garage Shelf backup.');
  return {
    cars: (data.cars || []).filter((c) => c && String(c.name ?? '').trim()).map(makeCar),
    collections: (data.collections || []).map(makeCollection).filter((c) => c.name),
    dismissed: Array.isArray(data.dismissedSuggestions) ? data.dismissedSuggestions.map(String) : [],
  };
}

// Turns "collections" column names from a CSV into manual collections, reusing ones with the same name.
export function applyCsvMemberships(collections, memberships) {
  const out = collections.map((c) => ({ ...c, carIds: [...c.carIds] }));
  for (const [carId, names] of memberships) {
    for (const name of names) {
      let col = out.find((c) => c.kind === 'manual' && c.name.toLowerCase() === name.toLowerCase());
      if (!col) { col = makeCollection({ name, kind: 'manual' }); out.push(col); }
      if (!col.carIds.includes(carId)) col.carIds.push(carId);
    }
  }
  return out;
}
