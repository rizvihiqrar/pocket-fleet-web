import './styles.css';
import starter from '../data/starter-catalogue.json';
import * as db from './db.js';
import { makeCar, summary, searchCars, duplicates, missingBySeries, shopVerdict, markOwned, isOwned } from './lib/library.js';
import { toCsv, fromCsv, mergeImport } from './lib/csv.js';
import { labelPayload, qrSvg, drawQr, selectLabelCars, labelsFor } from './lib/label.js';
import { recognise } from './lib/recognise.js';
import { decodeCodesFromPixels } from './lib/codes.js';
import { parseCardText } from './lib/ocr-parse.js';
import { prepareForOcr } from './lib/prepare.js';

let cars = [];
let routeToken = 0; // bumped on every navigation so a slow, older render never overwrites a newer one
const $main = document.getElementById('main');
const BASE = new URL('./', location.href).href;

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const byId = (id) => cars.find((c) => c.id === id);

function toast(msg) {
  const t = document.createElement('div');
  t.className = 'toast';
  t.setAttribute('role', 'status');
  t.textContent = msg;
  document.body.append(t);
  setTimeout(() => t.remove(), 3500);
}

function statusBadge(car) {
  const v = car.status === 'owned' && isOwned(car) ? ['green', '\u2714', `Owned${car.quantity > 1 ? ' x' + car.quantity : ''}`]
    : car.status === 'wishlist' ? ['amber', '\u2605', 'Wishlist'] : ['none', '\u25CB', 'Not Owned'];
  const th = car.treasureHunt === 'sth' ? '<span class="badge amber">\u2605 Super Treasure Hunt</span>' : car.treasureHunt === 'th' ? '<span class="badge amber">\u2606 Treasure Hunt</span>' : '';
  return `<span class="badge ${v[0]}"><span aria-hidden="true">${v[1]}</span> ${v[2]}</span>${th}`;
}

function carRow(car, photos) {
  const src = photos.get(car.id);
  return `<li class="car" data-car-id="${esc(car.id)}">${src ? `<img src="${src}" alt="">` : '<span class="thumb" aria-hidden="true"></span>'}
    <a class="main" href="#/car/${esc(car.id)}"><span class="name">${esc(car.name)}</span><br>
    <span class="muted">${esc([car.series, car.year, car.toyNumber].filter(Boolean).join(' \u00b7 '))}</span><br>${statusBadge(car)}</a></li>`;
}

const photoUrls = new Map();
async function loadPhotos(list) {
  for (const c of list) {
    if (photoUrls.has(c.id)) continue;
    const blob = await db.getPhoto(c.id).catch(() => null);
    if (blob) photoUrls.set(c.id, URL.createObjectURL(blob));
  }
}

// Photos come from IndexedDB a little later than the list: the list shows first, thumbnails fill in.
async function patchPhotos(list) {
  const token = routeToken;
  await loadPhotos(list);
  if (token !== routeToken) return;
  for (const c of list) {
    const src = photoUrls.get(c.id);
    const li = $main.querySelector(`li[data-car-id="${CSS.escape(c.id)}"]`);
    const thumb = li?.querySelector('.thumb');
    if (src && thumb) { const img = document.createElement('img'); img.src = src; img.alt = ''; thumb.replaceWith(img); }
  }
}

// ---------------------------------------------------------------- Library
async function viewLibrary(params) {
  const s = summary(cars);
  const filter = params.get('filter') || 'all';
  let list = cars;
  if (filter === 'owned') list = cars.filter(isOwned);
  if (filter === 'wishlist') list = cars.filter((c) => c.status === 'wishlist');
  if (filter === 'dupes') list = duplicates(cars);
  if (filter === 'th') list = cars.filter((c) => c.treasureHunt !== 'none');
  const q = params.get('q') || '';
  list = searchCars(list, q).sort((a, b) => a.name.localeCompare(b.name));
  $main.innerHTML = `<h2>My Library</h2>
  <div class="stats" aria-label="Collection totals">
    <div class="stat"><b>${s.owned}</b>Owned</div><div class="stat"><b>${s.wishlist}</b>Wishlist</div>
    <div class="stat"><b>${s.duplicates}</b>Duplicates</div><div class="stat"><b>${s.th + s.sth}</b>Treasure Hunts</div>
    <div class="stat"><b>${s.total}</b>All Cars</div></div>
  <div class="row"><a class="btn primary" href="#/car/new">Add Car</a><a class="btn" href="#/scan">Scan A Card</a></div>
  <form id="filters" class="row" role="search">
    <div style="flex:1;min-width:180px"><label for="q" class="sr">Search Cars</label><input id="q" type="search" placeholder="Search name, series or toy number" value="${esc(q)}"></div>
    <button type="submit">Search</button>
    <div><label for="filter" class="sr">Show</label><select id="filter">${[['all', 'All Cars'], ['owned', 'Owned'], ['wishlist', 'Wishlist'], ['dupes', 'Duplicates'], ['th', 'Treasure Hunts']].map(([v, t]) => `<option value="${v}"${v === filter ? ' selected' : ''}>${t}</option>`).join('')}</select></div>
  </form>
  ${cars.length === 0 ? `<div class="card"><p><b>Your library is empty.</b></p><p class="muted">Add a car by hand, scan one, or load about 20 sample entries (real model names with sample numbers) to try the app. You can delete them later.</p>
    <div class="row"><button type="button" class="primary" id="load-sample">Load Sample Entries</button><a class="btn" href="#/car/new">Add Car</a></div></div>`
    : `<ul class="cars" aria-label="Cars">${list.map((c) => carRow(c, photoUrls)).join('') || '<li class="muted">No cars match.</li>'}</ul>`}`;
  patchPhotos(list);
  const apply = () => { location.hash = `#/library?filter=${document.getElementById('filter').value}&q=${encodeURIComponent(document.getElementById('q').value)}`; };
  document.getElementById('filters').addEventListener('submit', (e) => { e.preventDefault(); apply(); });
  document.getElementById('filter').addEventListener('change', apply);
  document.getElementById('load-sample')?.addEventListener('click', async () => {
    const list2 = starter.cars.map((c) => makeCar(c));
    await db.putCars(list2);
    cars = await db.allCars();
    toast(`${list2.length} sample entries loaded.`);
    route();
  });
}

// ---------------------------------------------------------------- Car page
async function viewCar(id) {
  const token = routeToken;
  const isNew = id === 'new';
  const car = isNew ? makeCar({ name: '' }) : byId(id);
  if (!car) { $main.innerHTML = '<h2>Car Not Found</h2><p><a href="#/library">Back to library</a></p>'; return; }
  const prefill = isNew ? JSON.parse(sessionStorage.getItem('hwk-prefill') || '{}') : {};
  Object.assign(car, prefill);
  sessionStorage.removeItem('hwk-prefill');
  await loadPhotos([car]);
  if (token !== routeToken) return;
  const photo = photoUrls.get(car.id);
  $main.innerHTML = `<h2>${isNew ? 'Add Car' : esc(car.name)}</h2>
  ${isNew ? '' : `<p>${statusBadge(car)}</p>`}
  <form id="car-form" class="card" novalidate>
    <div class="grid2">
      <div><label for="f-name">Name</label><input id="f-name" type="text" required value="${esc(car.name)}"></div>
      <div><label for="f-series">Series</label><input id="f-series" type="text" value="${esc(car.series)}"></div>
      <div><label for="f-year">Year</label><input id="f-year" type="text" inputmode="numeric" value="${esc(car.year)}"></div>
      <div><label for="f-toy">Toy Number</label><input id="f-toy" type="text" value="${esc(car.toyNumber)}" placeholder="Like HCT05"></div>
      <div><label for="f-barcode">Barcode Digits</label><input id="f-barcode" type="text" inputmode="numeric" value="${esc(car.barcode)}"></div>
      <div><label for="f-colour">Colour</label><input id="f-colour" type="text" value="${esc(car.colour)}"></div>
      <div><label for="f-status">Status</label><select id="f-status">${[['none', 'Not Owned'], ['owned', 'Owned'], ['wishlist', 'Wishlist']].map(([v, t]) => `<option value="${v}"${car.status === v ? ' selected' : ''}>${t}</option>`).join('')}</select></div>
      <div><label for="f-qty">Quantity Owned</label><input id="f-qty" type="number" min="0" value="${car.quantity}"></div>
      <div><label for="f-th">Treasure Hunt</label><select id="f-th">${[['none', 'Regular'], ['th', 'Treasure Hunt (TH)'], ['sth', 'Super Treasure Hunt (STH)']].map(([v, t]) => `<option value="${v}"${car.treasureHunt === v ? ' selected' : ''}>${t}</option>`).join('')}</select></div>
    </div>
    <label for="f-notes">Notes</label><textarea id="f-notes" rows="2">${esc(car.notes)}</textarea>
    <p id="form-error" class="hint" role="alert"></p>
    <div class="row"><button type="submit" class="primary">Save Car</button><a class="btn" href="#/library">Cancel</a>${isNew ? '' : '<button type="button" class="danger" id="delete-car">Delete Car</button>'}</div>
  </form>
  ${isNew ? '' : `<section class="card" aria-labelledby="photo-h"><h3 id="photo-h">Photo</h3>
    ${photo ? `<img class="preview" src="${photo}" alt="Photo of ${esc(car.name)}">` : '<p class="muted">No photo yet.</p>'}
    <div class="row"><label class="btn" for="photo-file">${photo ? 'Replace Photo' : 'Add Photo'}</label><input id="photo-file" class="sr" type="file" accept="image/*" capture="environment"></div></section>
  <section class="card" aria-labelledby="qr-h"><h3 id="qr-h">Keeper Label</h3>
    <p class="muted">A QR code for this car. Scan it later to find this exact car in your library.</p>
    <div class="qr" id="qr">${qrSvg(labelPayload(car.id))}</div><p class="hint"><code>${esc(car.id)}</code></p>
    <div class="row"><button type="button" class="primary" id="print-one">Print Label</button><button type="button" id="png-one">Download PNG</button></div></section>`}`;

  const form = document.getElementById('car-form');
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const name = document.getElementById('f-name').value.trim();
    if (!name) { document.getElementById('form-error').textContent = 'Name is required.'; document.getElementById('f-name').focus(); return; }
    let status = document.getElementById('f-status').value;
    let quantity = Number.parseInt(document.getElementById('f-qty').value, 10) || 0;
    if (status === 'owned' && quantity < 1) quantity = 1;
    if (status !== 'owned') quantity = status === 'wishlist' ? 0 : quantity;
    const next = makeCar({ id: car.id, name, series: val('f-series'), year: val('f-year'), toyNumber: val('f-toy'), barcode: val('f-barcode'), colour: val('f-colour'), status, quantity, treasureHunt: val('f-th'), notes: val('f-notes') });
    await db.putCar(next);
    cars = await db.allCars();
    toast('Saved.');
    location.hash = '#/library';
  });
  document.getElementById('delete-car')?.addEventListener('click', async () => {
    if (!confirm(`Delete ${car.name}? This cannot be undone.`)) return;
    await db.deleteCar(car.id);
    cars = await db.allCars();
    location.hash = '#/library';
  });
  document.getElementById('photo-file')?.addEventListener('change', async (e) => {
    const f = e.target.files[0];
    if (!f) return;
    await db.putPhoto(car.id, await shrinkToBlob(f));
    photoUrls.delete(car.id);
    toast('Photo saved.');
    route();
  });
  document.getElementById('print-one')?.addEventListener('click', () => printLabels([car], 'plain'));
  document.getElementById('png-one')?.addEventListener('click', () => downloadLabelPng(car));
}
const val = (id) => document.getElementById(id).value;

async function shrinkToBlob(file, max = 900) {
  const bmp = await createImageBitmap(file);
  const k = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas');
  c.width = Math.round(bmp.width * k);
  c.height = Math.round(bmp.height * k);
  c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
  return new Promise((r) => c.toBlob(r, 'image/jpeg', 0.82));
}

// ---------------------------------------------------------------- Labels
function printLabels(list, layout) {
  const sheet = document.getElementById('sheet');
  sheet.className = `sheet ${layout}`;
  sheet.innerHTML = labelsFor(list).map((l) => `<div class="label">${l.svg}<div><b>${esc(l.name)}</b><span>${esc(l.series)}</span><code>${esc(l.id)}</code></div></div>`).join('');
  document.body.classList.add('printing-labels');
  const done = () => { document.body.classList.remove('printing-labels'); window.removeEventListener('afterprint', done); };
  window.addEventListener('afterprint', done);
  window.print();
}

function downloadLabelPng(car) {
  const c = document.createElement('canvas');
  c.width = 420; c.height = 500;
  const x = c.getContext('2d');
  x.fillStyle = '#fff'; x.fillRect(0, 0, 420, 500);
  drawQr(x, labelPayload(car.id), 60, 20, 300);
  x.fillStyle = '#111'; x.textAlign = 'center';
  x.font = 'bold 28px Roboto, Arial'; x.fillText(car.name, 210, 400, 380);
  x.font = '20px Roboto, Arial'; x.fillText(car.series, 210, 432, 380);
  x.font = '16px monospace'; x.fillText(car.id, 210, 462);
  c.toBlob((b) => download(b, `label-${car.id}.png`));
}

function viewLabels(params) {
  const by = params.get('by') || 'all';
  const value = params.get('value') || '';
  const layout = params.get('layout') || 'plain';
  const seriesNames = [...new Set(cars.map((c) => c.series || 'No Series'))].sort();
  const chosen = selectLabelCars(cars, by, by === 'car' ? value || cars[0]?.id : value || seriesNames[0]);
  const valueControl = by === 'all' ? ''
    : by === 'series' ? `<div><label for="l-value">Series</label><select id="l-value">${seriesNames.map((s) => `<option${s === (value || seriesNames[0]) ? ' selected' : ''}>${esc(s)}</option>`).join('')}</select></div>`
      : `<div><label for="l-value">Car</label><select id="l-value">${[...cars].sort((a, b) => a.name.localeCompare(b.name)).map((c) => `<option value="${esc(c.id)}"${c.id === (value || cars[0]?.id) ? ' selected' : ''}>${esc(c.name)}</option>`).join('')}</select></div>`;
  $main.innerHTML = `<h2>Print Labels</h2>
  <p class="muted">Print, cut and stick a label on the car's blister card or storage box. Scan it later to find that exact car. Many loose cars have no barcode of their own, so these labels give each one a code.</p>
  <form id="label-form" class="card">
    <div class="grid2">
      <div><label for="l-by">Labels For</label><select id="l-by">${[['all', 'All Cars'], ['series', 'One Series'], ['car', 'One Car']].map(([v, t]) => `<option value="${v}"${v === by ? ' selected' : ''}>${t}</option>`).join('')}</select></div>
      ${valueControl}
      <div><label for="l-layout">Paper</label><select id="l-layout"><option value="plain"${layout === 'plain' ? ' selected' : ''}>Plain Paper (cut out)</option><option value="avery"${layout === 'avery' ? ' selected' : ''}>Label Sheet (3 across, 66.7 x 25.4 mm)</option></select></div>
    </div>
    <p id="label-count" role="status">${chosen.length} ${chosen.length === 1 ? 'label' : 'labels'} will print.</p>
    <div class="row"><button type="button" class="primary" id="print-sheet"${chosen.length ? '' : ' disabled'}>Print Labels</button><a class="btn" href="#/library">Cancel</a></div>
  </form>
  <h3>Preview</h3><div class="label-preview">${labelsFor(chosen.slice(0, 12)).map((l) => `<div class="label">${l.svg}<div><b>${esc(l.name)}</b><br><span>${esc(l.series)}</span><br><code>${esc(l.id)}</code></div></div>`).join('') || '<p class="muted">Add a car first.</p>'}</div>
  ${chosen.length > 12 ? `<p class="hint">Showing 12 of ${chosen.length}. All of them print.</p>` : ''}`;
  const go = () => { const v = document.getElementById('l-value')?.value ?? ''; location.hash = `#/labels?by=${document.getElementById('l-by').value}&value=${encodeURIComponent(by === document.getElementById('l-by').value ? v : '')}&layout=${document.getElementById('l-layout').value}`; };
  for (const id of ['l-by', 'l-value', 'l-layout']) document.getElementById(id)?.addEventListener('change', go);
  document.getElementById('print-sheet').addEventListener('click', () => printLabels(chosen, layout));
}

// ---------------------------------------------------------------- Series
function viewSeries() {
  const rows = missingBySeries(cars);
  $main.innerHTML = `<h2>Series</h2><p class="muted">Each series shows what you own and what is still missing from the cars you have added to the library.</p>
  ${rows.length ? rows.map((r) => `<section class="card" aria-labelledby="s-${esc(r.series.replace(/\W+/g, '-'))}"><h3 id="s-${esc(r.series.replace(/\W+/g, '-'))}">${esc(r.series)}</h3>
    <p><span class="badge ${r.missing.length ? 'amber' : 'green'}"><span aria-hidden="true">${r.missing.length ? '\u25D0' : '\u2714'}</span> ${r.owned} of ${r.total} owned</span></p>
    ${r.missing.length ? `<p class="muted">Still missing:</p><ul>${r.missing.map((c) => `<li><a href="#/car/${esc(c.id)}">${esc(c.name)}</a> ${c.status === 'wishlist' ? '<span class="badge amber">\u2605 Wishlist</span>' : ''}</li>`).join('')}</ul>` : '<p>Complete.</p>'}</section>`).join('') : '<p class="muted">No cars yet.</p>'}`;
}

// ---------------------------------------------------------------- Data
function download(blob, name) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.append(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
}

function viewData() {
  $main.innerHTML = `<h2>Your Data</h2>
  <section class="card"><h3>Export</h3><p class="muted">A CSV file you can keep. It holds every car and its id, so printed labels still match after a restore. Photos stay on this device and are not in the CSV.</p>
    <div class="row"><button type="button" class="primary" id="export">Export CSV</button></div></section>
  <section class="card"><h3>Import</h3><p class="muted">Choose a CSV exported from this app. Cars with the same id are updated; the rest are added.</p>
    <div class="row"><label class="btn primary" for="import-file">Import CSV</label><input id="import-file" class="sr" type="file" accept=".csv,text/csv"></div><p id="import-msg" role="status"></p></section>
  <section class="card"><h3>Sample Entries</h3><p class="muted">About 20 real model names with sample numbers, for trying the app.</p>
    <div class="row"><button type="button" id="load-sample2">Load Sample Entries</button></div></section>`;
  document.getElementById('export').addEventListener('click', () => download(new Blob([toCsv(cars)], { type: 'text/csv' }), `hot-wheels-keeper-${new Date().toISOString().slice(0, 10)}.csv`));
  document.getElementById('import-file').addEventListener('change', async (e) => {
    const f = e.target.files[0];
    const msg = document.getElementById('import-msg');
    if (!f) return;
    try {
      const { cars: imported, skipped } = fromCsv(await f.text());
      cars = mergeImport(cars, imported);
      await db.putCars(imported);
      msg.textContent = `Imported ${imported.length} cars.${skipped.length ? ` Skipped ${skipped.length} rows without a name.` : ''}`;
    } catch (err) {
      msg.textContent = `Could not import: ${err.message}`;
    }
  });
  document.getElementById('load-sample2').addEventListener('click', async () => {
    const list = starter.cars.filter((s) => !byId(s.id)).map((c) => makeCar(c));
    await db.putCars(list);
    cars = await db.allCars();
    toast(list.length ? `${list.length} sample entries loaded.` : 'Sample entries are already in your library.');
  });
}

// ---------------------------------------------------------------- Scan and Shop Trip
let ocrEngine;
async function getOcr() {
  if (!ocrEngine) {
    const { createOcr } = await import('./lib/ocr.js');
    ocrEngine = await createOcr({ workerPath: BASE + 'ocr/worker.min.js', corePath: BASE + 'ocr', langPath: BASE + 'ocr' });
  }
  return ocrEngine;
}

async function pixelsFrom(source) {
  const bmp = source instanceof ImageBitmap ? source : await createImageBitmap(source);
  const k = Math.min(1, 1400 / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas');
  c.width = Math.round(bmp.width * k);
  c.height = Math.round(bmp.height * k);
  const x = c.getContext('2d', { willReadFrequently: true });
  x.drawImage(bmp, 0, 0, c.width, c.height);
  return { image: x.getImageData(0, 0, c.width, c.height), canvas: c };
}

const engines = {
  async codes(image) {
    if ('BarcodeDetector' in window) {
      try {
        const det = new window.BarcodeDetector({ formats: ['qr_code', 'ean_13', 'upc_a'] });
        const c = document.createElement('canvas');
        c.width = image.width; c.height = image.height;
        c.getContext('2d').putImageData(image, 0, 0);
        const found = await det.detect(c);
        const mapped = found.map((f) => ({ format: f.format.toUpperCase(), text: f.rawValue }));
        if (mapped.length) return mapped.sort((a) => (a.format === 'QR_CODE' ? -1 : 1));
      } catch { /* fall through to the bundled reader */ }
    }
    return decodeCodesFromPixels(image);
  },
  async ocr(image) {
    const ocr = await getOcr();
    const p = prepareForOcr(image);
    const c = document.createElement('canvas');
    c.width = p.width; c.height = p.height;
    c.getContext('2d').putImageData(new ImageData(p.data, p.width, p.height), 0, 0);
    return ocr.read(c);
  },
};

let stream;
function stopCamera() { stream?.getTracks().forEach((t) => t.stop()); stream = null; }

function viewScan(mode) {
  const shop = mode === 'shop';
  $main.innerHTML = `<h2>${shop ? 'Shop Trip' : 'Scan A Card'}</h2>
  <p class="muted">${shop ? 'Check a card on the peg before you buy. Green means not owned, red means already owned, amber means on your wishlist.' : 'Take a photo of a car, its card or a Keeper label. The app reads the QR label, barcode and printed text on this device.'}
  Nothing is uploaded and no signal is needed.</p>
  <div class="card">
    <div class="row"><label class="btn primary" for="scan-file">${shop ? 'Check A Card' : 'Take Or Choose Photo'}</label><input id="scan-file" class="sr" type="file" accept="image/*" capture="environment">
    <button type="button" id="cam-start" hidden>Use Live Camera</button></div>
    <div id="cam" hidden><video id="video" class="live" playsinline muted aria-label="Live camera view"></video>
      <div class="row"><button type="button" class="primary" id="cam-snap">${shop ? 'Check This Card' : 'Take Photo'}</button><button type="button" id="cam-stop">Cancel</button></div></div>
  </div>
  <div id="scan-out" aria-live="polite"></div>`;
  const out = document.getElementById('scan-out');

  async function run(source) {
    out.innerHTML = '<div class="card"><p>Reading the card on this device...</p><div class="progress" role="progressbar" aria-label="Reading"><i></i></div></div>';
    try {
      const { image, canvas } = await pixelsFrom(source);
      const result = await recognise(image, cars, engines);
      showResult(result, canvas.toDataURL('image/jpeg', 0.6), shop);
    } catch (err) {
      out.innerHTML = `<div class="verdict none" role="alert"><p class="big"><span class="icon" aria-hidden="true">?</span>Not Sure</p><p>The scan failed: ${esc(err.message || err)}. Try again or search by hand.</p></div>`;
    }
  }
  document.getElementById('scan-file').addEventListener('change', (e) => { const f = e.target.files[0]; if (f) run(f); e.target.value = ''; });

  if (navigator.mediaDevices?.getUserMedia) {
    const startBtn = document.getElementById('cam-start');
    startBtn.hidden = false;
    startBtn.addEventListener('click', async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false });
        const v = document.getElementById('video');
        v.srcObject = stream; await v.play();
        document.getElementById('cam').hidden = false;
      } catch { toast('The camera is not available. Use Take Or Choose Photo instead.'); }
    });
    document.getElementById('cam-snap').addEventListener('click', async () => {
      const v = document.getElementById('video');
      const bmp = await createImageBitmap(v);
      run(bmp);
    });
    document.getElementById('cam-stop').addEventListener('click', () => { stopCamera(); document.getElementById('cam').hidden = true; });
  }

  function showResult(result, thumb, shopMode) {
    const car = result.car;
    const v = shopVerdict(car);
    const via = { label: 'Keeper label', barcode: 'package barcode', 'toy-number': 'toy number', 'toy-number+name': 'toy number and name', 'name+series': 'name and series', name: 'name' }[result.via] || '';
    let html = `<div class="verdict ${v.tone}" id="verdict" tabindex="-1" role="status"><p class="big"><span class="icon" aria-hidden="true">${v.icon}</span>${esc(v.label)}</p>`;
    if (car) {
      html += `<p><b>${esc(car.name)}</b> ${esc([car.series, car.year, car.toyNumber].filter(Boolean).join(' \u00b7 '))}</p><p>${esc(v.text)}</p>
      <p class="hint">Found by ${esc(via)} (${esc(result.confidence)} confidence). ${result.confidence === 'exact' || result.confidence === 'high' ? '' : 'Please check it is the right car.'}</p>`;
    } else {
      html += `<p>${esc(result.reason)}</p><p class="hint">The app does not guess. Pick from below or search by hand.</p>`;
    }
    html += '</div>';
    if (car) {
      html += `<div class="row" id="result-actions">
        <button type="button" class="primary" id="act-owned">${isOwned(car) ? 'Add Another Copy' : 'Mark As Owned'}</button>
        ${car.status === 'wishlist' || isOwned(car) ? '' : '<button type="button" id="act-wish">Add To Wishlist</button>'}
        <a class="btn" href="#/car/${esc(car.id)}">Open Car</a>
        <button type="button" id="act-wrong">Not This Car</button></div>`;
    } else {
      const sug = result.candidates || [];
      html += `${sug.length ? `<h3>Did You Mean</h3><ul class="cars">${sug.map((c) => `<li class="car"><a class="main" href="#/car/${esc(c.id)}"><span class="name">${esc(c.name)}</span><br><span class="muted">${esc([c.series, c.toyNumber].filter(Boolean).join(' \u00b7 '))}</span><br>${statusBadge(c)}</a></li>`).join('')}</ul>` : ''}
        <form id="manual" class="card" role="search"><label for="m-q">Search By Hand</label><input id="m-q" type="search" placeholder="Name, series or toy number"><div id="m-res"></div></form>
        <div class="row"><button type="button" class="primary" id="act-add">Add As New Car</button></div>`;
    }
    html += `<details class="card"><summary>What The Scan Read</summary><img class="preview" src="${thumb}" alt="The photo that was scanned"><p class="hint">Codes: ${esc(result.codes.map((c) => c.text).join(', ') || 'none')}</p><p class="hint">Text: ${esc((result.ocrText || '').replace(/\s+/g, ' ').trim() || 'none')}</p>${result.error ? `<p class="hint">Text reader message: ${esc(result.error)}</p>` : ''}</details>`;
    out.innerHTML = html;
    document.getElementById('verdict').focus();
    const save = async (next, msg) => { await db.putCar(next); cars = await db.allCars(); toast(msg); showResult({ ...result, car: byId(next.id) }, thumb, shopMode); };
    document.getElementById('act-owned')?.addEventListener('click', () => save(markOwned(car), 'Marked as owned.'));
    document.getElementById('act-wish')?.addEventListener('click', () => save({ ...car, status: 'wishlist' }, 'Added to wishlist.'));
    document.getElementById('act-wrong')?.addEventListener('click', () => showResult({ ...result, car: null, outcome: 'not-sure', via: null, confidence: 'none', reason: 'Okay, that was not the car.', candidates: result.candidates }, thumb, shopMode));
    document.getElementById('act-add')?.addEventListener('click', () => {
      const t = parseCardText(result.ocrText || '');
      sessionStorage.setItem('hwk-prefill', JSON.stringify({ toyNumber: t.toyNumbers[0] || '', barcode: (result.codes.find((c) => !String(c.text).startsWith('hwk:')) || {}).text || '' }));
      location.hash = '#/car/new';
    });
    document.getElementById('manual')?.addEventListener('submit', (e) => e.preventDefault());
    document.getElementById('m-q')?.addEventListener('input', (e) => {
      const hits = searchCars(cars, e.target.value).slice(0, 8);
      document.getElementById('m-res').innerHTML = e.target.value ? `<ul class="cars">${hits.map((c) => `<li class="car"><a class="main" href="#/car/${esc(c.id)}"><span class="name">${esc(c.name)}</span><br>${statusBadge(c)}</a></li>`).join('') || '<li class="muted">No cars match.</li>'}</ul>` : '';
    });
  }
}

// ---------------------------------------------------------------- Router
const THEME_KEY = 'hwk-theme';
function applyTheme(t) {
  if (t) document.documentElement.dataset.theme = t;
  const dark = (document.documentElement.dataset.theme || (matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark')) === 'dark';
  document.getElementById('theme-toggle').setAttribute('aria-pressed', String(!dark));
  document.querySelector('meta[name=theme-color]').content = dark ? '#0e1013' : '#f6f4f0';
}

async function route() {
  routeToken++;
  stopCamera();
  const [path, query] = (location.hash.slice(1) || '/library').split('?');
  const params = new URLSearchParams(query || '');
  const [, name, arg] = path.split('/');
  document.querySelectorAll('.tabs a').forEach((a) => {
    if (a.dataset.route === name || (name === 'car' && a.dataset.route === 'library')) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  });
  if (name === 'scan' || name === 'shop') viewScan(name);
  else if (name === 'car') await viewCar(decodeURIComponent(arg || 'new'));
  else if (name === 'series') viewSeries();
  else if (name === 'labels') viewLabels(params);
  else if (name === 'data') viewData();
  else await viewLibrary(params);
  document.title = `${$main.querySelector('h2')?.textContent || 'Library'} - Hot Wheels Keeper`;
}

async function boot() {
  const saved = localStorage.getItem(THEME_KEY);
  applyTheme(saved);
  document.getElementById('theme-toggle').addEventListener('click', () => {
    const cur = document.documentElement.dataset.theme || (matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark');
    const next = cur === 'dark' ? 'light' : 'dark';
    localStorage.setItem(THEME_KEY, next);
    applyTheme(next);
  });
  cars = await db.allCars();
  window.addEventListener('hashchange', route);
  await route();
  window.__hwkReady = true;
  if (import.meta.env.PROD && 'serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('./sw.js').catch(() => {});
}
boot();
