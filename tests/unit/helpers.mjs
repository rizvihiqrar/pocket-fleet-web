import { readFileSync } from 'node:fs';
import { makeCar } from '../../src/lib/library.js';

export const starter = JSON.parse(readFileSync(new URL('../../data/starter-catalogue.json', import.meta.url), 'utf8')).cars.map((c) => makeCar(c));
export const sampleLibrary = () => starter.map((c) => ({ ...c }));
