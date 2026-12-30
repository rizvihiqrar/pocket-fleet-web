// Storage on the device: IndexedDB. Cars, collections and photos never leave the browser.
const NAME = 'garage-shelf';
let dbPromise;

function open() {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(NAME, 1);
      req.onupgradeneeded = () => {
        req.result.createObjectStore('cars', { keyPath: 'id' });
        req.result.createObjectStore('photos');
        req.result.createObjectStore('meta'); // collections and dismissed suggestions
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }
  return dbPromise;
}

async function tx(store, mode, fn) {
  const db = await open();
  return new Promise((resolve, reject) => {
    const t = db.transaction(store, mode);
    const out = fn(t.objectStore(store));
    t.oncomplete = () => resolve(out?.result);
    t.onerror = () => reject(t.error);
  });
}

export const allCars = () => tx('cars', 'readonly', (s) => s.getAll());
export const putCar = (car) => tx('cars', 'readwrite', (s) => s.put(car));
export const putCars = async (cars) => { for (const c of cars) await putCar(c); };
export const deleteCar = async (id) => { await tx('cars', 'readwrite', (s) => s.delete(id)); await tx('photos', 'readwrite', (s) => s.delete(id)); };
export const getPhoto = (id) => tx('photos', 'readonly', (s) => s.get(id));
export const putPhoto = (id, blob) => tx('photos', 'readwrite', (s) => s.put(blob, id));
export const getMeta = async (key, fallback) => (await tx('meta', 'readonly', (s) => s.get(key))) ?? fallback;
export const putMeta = (key, value) => tx('meta', 'readwrite', (s) => s.put(value, key));
