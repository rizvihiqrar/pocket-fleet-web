// Offline cache. On install it stores the page, its built files and the OCR engine, so the app
// (including the photo scan) works with no signal after the first visit.
const CACHE = 'hwk-v1';
const OCR = ['ocr/worker.min.js', 'ocr/eng.traineddata.gz', 'ocr/tesseract-core-lstm.wasm.js', 'ocr/tesseract-core-simd-lstm.wasm.js', 'ocr/tesseract-core-relaxedsimd-lstm.wasm.js'];

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    const base = self.registration.scope;
    const html = await (await fetch(base, { cache: 'reload' })).text();
    const assets = [...html.matchAll(/(?:src|href)="(\.\/[^"]+)"/g)].map((m) => m[1]);
    const urls = ['./', ...assets, ...OCR.map((p) => './' + p)];
    await Promise.all(urls.map((u) => cache.add(new URL(u, base)).catch(() => {})));
    // Built scripts and styles name more files (chunks, fonts). Store those too, resolved from the file naming them.
    const seen = new Set();
    const queue = assets.filter((a) => /\.(js|css)$/.test(a)).map((a) => new URL(a, base).href);
    while (queue.length) {
      const href = queue.pop();
      if (seen.has(href)) continue;
      seen.add(href);
      const text = await (await fetch(href)).text();
      const found = href.endsWith('.css')
        ? [...text.matchAll(/url\(["']?([^)"']+)["']?\)/g)].map((m) => m[1])
        : [...text.matchAll(/["'`]\.\/([\w.\-]+\.(?:js|css|woff2?))["'`]/g)].map((m) => m[1]);
      for (const f of found) {
        const u = new URL(f, href).href;
        await cache.add(u).catch(() => {});
        if (/\.(js|css)$/.test(u)) queue.push(u);
      }
    }
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    for (const k of await caches.keys()) if (k !== CACHE) await caches.delete(k);
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;
  event.respondWith((async () => {
    const cached = await caches.match(req, { ignoreSearch: true, ignoreVary: true });
    if (cached) return cached;
    try {
      const res = await fetch(req);
      if (res.ok) (await caches.open(CACHE)).put(req, res.clone());
      return res;
    } catch (err) {
      if (req.mode === 'navigate') return (await caches.match('./')) || Response.error();
      throw err;
    }
  })());
});
