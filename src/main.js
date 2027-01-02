import './styles.css';
import starter from '../data/starter-catalogue.json';
import * as db from './db.js';
import { makeCar, summary, searchCars, missingBySeries, shopVerdict, lookupTyped, markOwned, isOwned, parseTags, LINES, VEHICLE_TYPES, CONDITIONS } from './lib/library.js';
import { autoSortPreview, applyOverride, sanitizeCars, sanitizeCollections, CHIP_FIELDS } from './lib/autosort.js';
import { RULE_FIELDS, OP_LABELS, GROUP_FIELDS, makeCollection, collectionCars, collectionsOfCar, addCarsTo, removeCarsFrom, describeRule, progress, suggestions, collectionFromSuggestion, groupCars, sortCars, filterCars } from './lib/collections.js';
import { parseLensTitle } from './lib/lens.js';
import { toBackup, fromBackup, applyCsvMemberships } from './lib/backup.js';
import { toCsv, fromCsv, mergeImport } from './lib/csv.js';
import { labelPayload, qrSvg, drawQr, selectLabelCars, labelsFor } from './lib/label.js';
import { recognise } from './lib/recognise.js';
import { decodeCodesFromPixels } from './lib/codes.js';
import { parseCardText } from './lib/ocr-parse.js';
import { prepareForOcr } from './lib/prepare.js';

let cars = [];
let collections = [];
let dismissed = [];
let routeToken = 0; // bumped on every navigation so a slow, older render never overwrites a newer one
const $main = document.getElementById('main');
const BASE = new URL('./', location.href).href;

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
// Stored records that cannot be read are left out of memory. A car is only written when you save it; the
// collections list is written whole, so the next save of collections stores it without the records left out.
const loadCars = async () => sanitizeCars(await db.allCars());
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

function carRow(car, photos, selectable = false) {
  const src = photos.get(car.id);
  return `<li class="car" data-car-id="${esc(car.id)}">${selectable ? `<input type="checkbox" class="pick" aria-label="Select ${esc(car.name)}" value="${esc(car.id)}">` : ''}${src ? `<img src="${src}" alt="">` : '<span class="thumb" aria-hidden="true"></span>'}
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
const FILTERS = [['all', 'All Cars'], ['owned', 'Owned'], ['wishlist', 'Wishlist'], ['dupes', 'Duplicates'], ['th', 'Treasure Hunts'], ['sth', 'Super Treasure Hunts'], ['missing', 'Missing (Not Owned)']];
const SORTS = [['name', 'Name'], ['colour', 'Colour'], ['make', 'Make'], ['model', 'Model'], ['modelYear', 'Model Year'], ['series', 'Series'], ['line', 'Line'], ['vehicleType', 'Vehicle Type'], ['condition', 'Condition'], ['dateAdded', 'Date Added']];
const opt = (list, cur) => list.map(([v, t]) => `<option value="${esc(v)}"${v === cur ? ' selected' : ''}>${esc(t)}</option>`).join('');

function suggestionCards(limit = 2) {
  const list = suggestions(cars, collections, dismissed).slice(0, limit);
  return list.map((s) => `<div class="card suggest" data-sid="${esc(s.id)}"><p><b>${esc(s.label)}</b></p>
    <p class="muted">You have ${s.count} cars with ${esc(s.fieldLabel.toLowerCase())} ${esc(s.value)}. Group them in one automatic collection.</p>
    <div class="row"><button type="button" class="primary" data-act="make-suggestion">${esc(s.label)}</button><button type="button" data-act="dismiss-suggestion">Not Now</button></div></div>`).join('');
}

function wireSuggestions(root) {
  root.querySelectorAll('.suggest').forEach((el) => {
    const s = suggestions(cars, collections, dismissed).find((x) => x.id === el.dataset.sid);
    el.querySelector('[data-act=make-suggestion]').addEventListener('click', async () => {
      const col = collectionFromSuggestion(s);
      collections = [...collections, col];
      await db.putMeta('collections', collections);
      toast(`${col.name} created.`);
      location.hash = `#/collection/${col.id}`;
    });
    el.querySelector('[data-act=dismiss-suggestion]').addEventListener('click', async () => {
      dismissed = [...dismissed, s.id];
      await db.putMeta('dismissed', dismissed);
      el.remove();
    });
  });
}

function viewLibrary(params) {
  const s = summary(cars);
  const filter = params.get('filter') || 'all';
  const group = params.get('group') || 'none';
  const sort = params.get('sort') || 'name';
  const selecting = params.get('sel') === '1';
  const q = params.get('q') || '';
  const list = sortCars(searchCars(filterCars(cars, filter), q), sort);
  const groups = groupCars(list, group);
  const manual = collections.filter((c) => c.kind === 'manual');
  const row = (c) => carRow(c, photoUrls, selecting);
  $main.innerHTML = `<h2>My Library</h2>
  <div class="stats" aria-label="Collection totals">
    <div class="stat"><b>${s.owned}</b>Owned</div><div class="stat"><b>${s.wishlist}</b>Wishlist</div>
    <div class="stat"><b>${s.duplicates}</b>Duplicates</div><div class="stat"><b>${s.th + s.sth}</b>Treasure Hunts</div>
    <div class="stat"><b>${s.total}</b>All Cars</div></div>
  <div id="suggest-slot">${suggestionCards()}</div>
  <div class="row"><a class="btn primary" href="#/car/new">Add Car</a><a class="btn" href="#/scan">Scan A Card</a>
    ${cars.length ? `<a class="btn" href="#/library?${new URLSearchParams({ filter, group, sort, q, sel: selecting ? '' : '1' })}">${selecting ? 'Done Selecting' : 'Select Cars'}</a>` : ''}</div>
  <form id="filters" role="search" class="card">
    <div class="grid2">
      <div><label for="q">Search</label><input id="q" type="search" placeholder="Name, make, series or toy number" value="${esc(q)}"></div>
      <div><label for="filter">Show</label><select id="filter">${opt(FILTERS, filter)}</select></div>
      <div><label for="group">Group By</label><select id="group">${opt(Object.entries(GROUP_FIELDS), group)}</select></div>
      <div><label for="sort">Sort By</label><select id="sort">${opt(SORTS, sort)}</select></div>
    </div>
    <div class="row"><button type="submit">Search</button></div>
  </form>
  ${selecting ? `<div class="card" id="bulk"><p class="muted">Tick cars, then add them to a manual collection.</p>
    ${manual.length ? `<div class="row"><div><label for="bulk-col">Collection</label><select id="bulk-col">${manual.map((c) => `<option value="${esc(c.id)}">${esc(c.name)}</option>`).join('')}</select></div></div>
    <div class="row"><button type="button" class="primary" id="bulk-add">Add Selected To Collection</button><a class="btn" href="#/library">Cancel</a></div>` : '<p>You have no manual collections yet.</p><div class="row"><a class="btn primary" href="#/collection/new">New Collection</a><a class="btn" href="#/library">Cancel</a></div>'}</div>` : ''}
  ${cars.length === 0 ? `<div class="card"><p><b>Your library is empty.</b></p><p class="muted">Add a car by hand, scan one, or load about 20 sample entries (real model names with sample numbers) to try the app. You can delete them later.</p>
    <div class="row"><button type="button" class="primary" id="load-sample">Load Sample Entries</button><a class="btn" href="#/car/new">Add Car</a></div></div>`
    : groups.map((g) => `${g.label ? `<h3>${esc(g.label)} <span class="muted">(${g.cars.length})</span></h3>` : ''}<ul class="cars" aria-label="${esc(g.label || 'Cars')}">${g.cars.map(row).join('')}</ul>`).join('')}`;
  if (cars.length && !list.length) $main.insertAdjacentHTML('beforeend', '<p class="muted">No cars match.</p>');
  patchPhotos(list);
  wireSuggestions($main);
  const state = () => ({ filter: val('filter'), group: val('group'), sort: val('sort'), q: val('q'), sel: selecting ? '1' : '' });
  const apply = () => { location.hash = `#/library?${new URLSearchParams(state())}`; };
  document.getElementById('filters').addEventListener('submit', (e) => { e.preventDefault(); apply(); });
  for (const id of ['filter', 'group', 'sort']) document.getElementById(id).addEventListener('change', apply);
  document.getElementById('load-sample')?.addEventListener('click', async () => {
    const list2 = starter.cars.map((c) => makeCar(c));
    await db.putCars(list2);
    cars = await loadCars();
    toast(`${list2.length} sample entries loaded.`);
    route();
  });
  document.getElementById('bulk-add')?.addEventListener('click', async () => {
    const ids = [...$main.querySelectorAll('.pick:checked')].map((i) => i.value);
    if (!ids.length) { toast('Tick at least one car first.'); return; }
    const colId = val('bulk-col');
    collections = collections.map((c) => (c.id === colId ? addCarsTo(c, ids) : c));
    await db.putMeta('collections', collections);
    toast(`${ids.length} ${ids.length === 1 ? 'car' : 'cars'} added.`);
    location.hash = `#/collection/${colId}`;
  });
}

// ---------------------------------------------------------------- Car page
function moreDetailsHtml(car) {
  const sel = (id, label, list, cur, blank) => `<div><label for="${id}">${label}</label><select id="${id}">${blank ? `<option value="">${blank}</option>` : ''}${list.map((v) => `<option value="${esc(v)}"${cur === v ? ' selected' : ''}>${esc(v.charAt(0).toUpperCase() + v.slice(1))}</option>`).join('')}</select></div>`;
  const txt = (id, label, v, extra = '') => `<div><label for="${id}">${label}</label><input id="${id}" type="text" value="${esc(v)}" ${extra}></div>`;
  return `<div class="grid2">
      ${txt('f-colour', 'Colour', car.colour, 'placeholder="Like Silver"')}
      ${txt('f-make', 'Make', car.make, 'placeholder="Like Toyota"')}
      ${txt('f-model', 'Model', car.model, 'placeholder="Like Corolla"')}
      ${txt('f-modelyear', 'Model Year', car.modelYear, 'inputmode="numeric" placeholder="Year of the real car"')}
      ${txt('f-series', 'Series', car.series)}
      ${txt('f-year', 'Release Year', car.year, 'inputmode="numeric"')}
      ${txt('f-toy', 'Toy Number', car.toyNumber, 'placeholder="Like HCT05"')}
      ${txt('f-barcode', 'Barcode Digits', car.barcode, 'inputmode="numeric"')}
      ${sel('f-line', 'Line', LINES, car.line)}
      ${sel('f-type', 'Vehicle Type', VEHICLE_TYPES, car.vehicleType)}
      ${sel('f-condition', 'Condition', CONDITIONS, car.condition, 'Not Set')}
      <div><label for="f-th">Treasure Hunt</label><select id="f-th">${[['none', 'Regular'], ['th', 'Treasure Hunt (TH)'], ['sth', 'Super Treasure Hunt (STH)']].map(([v, t]) => `<option value="${v}"${car.treasureHunt === v ? ' selected' : ''}>${t}</option>`).join('')}</select></div>
      <div><label for="f-acquired">Date Acquired</label><input id="f-acquired" type="date" value="${esc(car.dateAcquired)}"></div>
      ${txt('f-price', 'Price Paid', car.price, 'inputmode="decimal" placeholder="Optional"')}
    </div>
    ${txt('f-tags', 'Tags', (car.tags || []).join('; '), 'placeholder="Separate with semicolons"')}
    <label for="f-notes">Notes</label><textarea id="f-notes" rows="2">${esc(car.notes)}</textarea>`;
}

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
  const manual = collections.filter((c) => c.kind === 'manual');
  const auto = isNew ? [] : collectionsOfCar(cars, collections, car.id).filter((c) => c.kind === 'auto');
  $main.innerHTML = `<h2>${isNew ? 'Add Car' : esc(car.name)}</h2>
  ${isNew ? '' : `<p>${statusBadge(car)}</p>`}
  ${isNew ? lensPanelHtml(true) : ''}
  <form id="car-form" class="card" novalidate>
    <div class="grid2">
      <div><label for="f-name">Name</label><input id="f-name" type="text" required value="${esc(car.name)}"></div>
      <div><label for="f-status">Status</label><select id="f-status">${[['none', 'Not Owned'], ['owned', 'Owned'], ['wishlist', 'Wishlist']].map(([v, t]) => `<option value="${v}"${car.status === v ? ' selected' : ''}>${t}</option>`).join('')}</select></div>
      <div><label for="f-qty">Quantity Owned</label><input id="f-qty" type="number" min="0" value="${car.quantity}"></div>
    </div>
    <details id="more"${isNew && !Object.keys(prefill).length ? '' : ' open'}><summary>More Details</summary>${moreDetailsHtml(car)}</details>
    ${isNew ? `<section class="card step" aria-labelledby="as-h"><h3 id="as-h">Auto-Sort Preview</h3><p class="muted">Where this car would sort when you save it. Press Change to edit one chip.</p><div id="sort-preview"></div></section>` : ''}
    <p id="form-error" class="hint" role="alert"></p>
    <div class="row"><button type="submit" class="primary">Save Car</button><a class="btn" href="#/library">Cancel</a>${isNew ? '' : '<button type="button" class="danger" id="delete-car">Delete Car</button>'}</div>
  </form>
  ${isNew ? '' : `<section class="card" aria-labelledby="col-h"><h3 id="col-h">Collections</h3>
    ${manual.length ? `<fieldset class="plain"><legend class="sr">Manual collections for this car</legend>${manual.map((c) => `<label class="check"><input type="checkbox" class="in-col" value="${esc(c.id)}"${c.carIds.includes(car.id) ? ' checked' : ''}> ${esc(c.name)}</label>`).join('')}</fieldset>` : '<p class="muted">No manual collections yet.</p>'}
    ${auto.length ? `<p class="muted">Also in (automatic): ${auto.map((c) => `<a href="#/collection/${esc(c.id)}">${esc(c.name)}</a>`).join(', ')}</p>` : ''}
    <div class="row"><a class="btn" href="#/collections">Manage Collections</a></div></section>
  <section class="card" aria-labelledby="photo-h"><h3 id="photo-h">Photo</h3>
    ${photo ? `<img class="preview" src="${photo}" alt="Photo of ${esc(car.name)}">` : '<p class="muted">No photo yet.</p>'}
    <div class="row"><label class="btn" for="photo-file">${photo ? 'Replace Photo' : 'Add Photo'}</label><input id="photo-file" class="sr" type="file" accept="image/*" capture="environment"></div></section>
  <section class="card" aria-labelledby="qr-h"><h3 id="qr-h">Pocket Fleet Label</h3>
    <p class="muted">A QR code for this car. Scan it later to find this exact car in your library.</p>
    <div class="qr" id="qr">${qrSvg(labelPayload(car.id))}</div><p class="hint"><code>${esc(car.id)}</code></p>
    <div class="row"><button type="button" class="primary" id="print-one">Print Label</button><button type="button" id="png-one">Download PNG</button></div></section>`}`;

  const form = document.getElementById('car-form');
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const name = val('f-name').trim();
    if (!name) { document.getElementById('form-error').textContent = 'Name is required.'; document.getElementById('f-name').focus(); return; }
    const status = val('f-status');
    let quantity = Number.parseInt(val('f-qty'), 10) || 0;
    if (status === 'owned' && quantity < 1) quantity = 1;
    if (status === 'wishlist') quantity = 0;
    const next = makeCar({ id: car.id, name, status, quantity, series: val('f-series'), year: val('f-year'), toyNumber: val('f-toy'), barcode: val('f-barcode'), colour: val('f-colour'), treasureHunt: val('f-th'), notes: val('f-notes'),
      make: val('f-make'), model: val('f-model'), modelYear: val('f-modelyear'), line: val('f-line'), vehicleType: val('f-type'), condition: val('f-condition'), dateAcquired: val('f-acquired'), price: val('f-price'), tags: val('f-tags'), dateAdded: isNew ? '' : car.dateAdded });
    await db.putCar(next);
    cars = await loadCars();
    toast('Saved.');
    location.hash = '#/library';
  });
  document.getElementById('delete-car')?.addEventListener('click', async () => {
    if (!confirm(`Delete ${car.name}? This cannot be undone.`)) return;
    await db.deleteCar(car.id);
    collections = collections.map((c) => removeCarsFrom(c, [car.id]));
    await db.putMeta('collections', collections);
    cars = await loadCars();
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
  $main.querySelectorAll('.in-col').forEach((box) => box.addEventListener('change', async () => {
    collections = collections.map((c) => (c.id === box.value ? (box.checked ? addCarsTo(c, [car.id]) : removeCarsFrom(c, [car.id])) : c));
    await db.putMeta('collections', collections);
    toast(box.checked ? 'Added to collection.' : 'Removed from collection.');
  }));
  document.getElementById('print-one')?.addEventListener('click', () => printLabels([car], 'plain'));
  document.getElementById('png-one')?.addEventListener('click', () => downloadLabelPng(car));
  if (isNew) {
    const fieldOf = { series: 'f-series', year: 'f-year', colour: 'f-colour', condition: 'f-condition' };
    const preview = mountSortPreview(document.getElementById('sort-preview'), {
      read: () => ({ id: car.id, name: val('f-name'), series: val('f-series'), year: val('f-year'), toyNumber: val('f-toy'), colour: val('f-colour'), make: val('f-make'), model: val('f-model'),
        modelYear: val('f-modelyear'), line: val('f-line'), vehicleType: val('f-type'), condition: val('f-condition'), tags: parseTags(val('f-tags')), status: val('f-status'), quantity: val('f-qty') }),
      write: (key, value) => { document.getElementById(fieldOf[key]).value = value; },
    });
    const box = document.getElementById('sort-preview');
    for (const ev of ['input', 'change']) form.addEventListener(ev, (e) => { if (!box.contains(e.target)) preview.redraw(true); });
    wireLensPanel(applyLens(preview));
  }
}

// "Use These" on the Add Car form: fill the fields, then the preview works out the collections again.
function applyLens(preview) {
  return (found) => {
    const out = document.getElementById('lens-out');
    document.getElementById('more').open = true;
    const set = (id, v) => { if (v) document.getElementById(id).value = v; };
    set('f-colour', found.colour); set('f-make', found.make); set('f-model', found.model); set('f-modelyear', found.modelYear);
    if (found.line) set('f-line', found.line);
    if (!val('f-name').trim()) document.getElementById('f-name').value = [found.make, found.model].filter(Boolean).join(' ');
    out.innerHTML = '<p role="status">Filled in. Check the form below, then press Save Car.</p>';
    preview.redraw();
    document.getElementById('f-name').focus();
  };
}

// Reads the pasted Lens title and shows the guess. Nothing is saved: "Use These" only fills the form.
function lensRead(onUse) {
  const out = document.getElementById('lens-out');
  const found = parseLensTitle(val('lens-text'));
  const rows = [['Colour', found.colour], ['Make', found.make], ['Model', found.model], ['Model Year', found.modelYear], ['Line', found.line]].filter(([, v]) => v);
  if (!rows.length) { out.innerHTML = '<p role="status">Could not find a colour, make, model or year in that title. Type the details in the form instead.</p>'; return; }
  out.innerHTML = `<div class="card"><p><b>My guess</b></p><ul>${rows.map(([k, v]) => `<li>${k}: <b>${esc(v)}</b></li>`).join('')}</ul>
    ${found.colours.length > 1 ? `<p class="hint">Two colours were named (${esc(found.colours.join(' and '))}). The first is used; change it if needed.</p>` : ''}
    <p class="hint">Check it, then use it. You can still edit every field before saving.</p>
    <div class="row"><button type="button" class="primary" id="lens-use">Use These</button><button type="button" id="lens-clear">Clear</button></div></div>`;
  document.getElementById('lens-clear').addEventListener('click', () => { out.innerHTML = ''; });
  document.getElementById('lens-use').addEventListener('click', () => onUse(found));
}
const val = (id) => document.getElementById(id).value;
// Go to a page; if it is the page already showing, draw it again (a hash change alone would do nothing).
function go(hash) { if (location.hash === hash) route(); else location.hash = hash; }

async function shrinkToBlob(file, max = 900) {
  const bmp = await createImageBitmap(file);
  const k = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas');
  c.width = Math.round(bmp.width * k);
  c.height = Math.round(bmp.height * k);
  c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
  return new Promise((r) => c.toBlob(r, 'image/jpeg', 0.82));
}

// ---------------------------------------------------------------- Collections
function viewCollections() {
  const sug = suggestions(cars, collections, dismissed);
  $main.innerHTML = `<h2>Collections</h2>
  <p class="muted">Group cars your own way. A manual collection holds the cars you tick. An automatic collection follows rules, so matching cars (including new ones) join on their own. A car can be in many collections.</p>
  <div class="row"><a class="btn primary" href="#/collection/new">New Collection</a></div>
  ${sug.length ? `<h3>Suggestions</h3><div id="suggest-slot">${suggestionCards(Infinity)}</div>` : ''}
  <h3>Your Collections</h3>
  ${collections.length ? `<ul class="cars" aria-label="Collections">${collections.map((c) => { const p = progress(cars, c); return `<li class="car"><a class="main" href="#/collection/${esc(c.id)}"><span class="name">${esc(c.name)}</span><br><span class="muted">${p.total} ${p.total === 1 ? 'car' : 'cars'}, ${p.owned} owned</span><br><span class="badge none">${c.kind === 'auto' ? '\u2699 Automatic' : '\u270B Manual'}</span></a></li>`; }).join('')}</ul>` : '<p class="muted">No collections yet.</p>'}`;
  wireSuggestions($main);
}

const BLANK_RULE = () => ({ field: 'make', op: 'is', value: '', value2: '' });

async function viewCollection(id) {
  const isNew = id === 'new';
  const col = isNew ? makeCollection({ name: '', kind: 'manual' }) : collections.find((c) => c.id === id);
  if (!col) { $main.innerHTML = '<h2>Collection Not Found</h2><p><a href="#/collections">Back to collections</a></p>'; return; }
  let kind = col.kind;
  let rules = col.rules.length ? col.rules.map((r) => ({ ...r })) : [BLANK_RULE()];
  let match = col.match;
  const members = isNew ? [] : collectionCars(cars, col);

  $main.innerHTML = `<h2>${isNew ? 'New Collection' : esc(col.name)}</h2>
  ${isNew ? '' : `<p class="muted">${col.kind === 'auto' ? 'Automatic: ' + (col.rules.map(describeRule).join(col.match === 'any' ? ' or ' : ' and ') || 'no rules yet') : 'Manual: you choose the cars.'}</p>`}
  <form id="col-form" class="card" novalidate>
    <label for="c-name">Name</label><input id="c-name" type="text" value="${esc(col.name)}" required>
    ${isNew ? `<fieldset class="plain"><legend>Type</legend>
      <label class="check"><input type="radio" name="kind" value="manual" checked> Manual (you tick the cars)</label>
      <label class="check"><input type="radio" name="kind" value="auto"> Automatic (rules decide)</label></fieldset>` : ''}
    <div id="rules-box"></div>
    <p id="col-error" class="hint" role="alert"></p>
    <div class="row"><button type="submit" class="primary">Save Collection</button><a class="btn" href="#/collections">Cancel</a>${isNew ? '' : '<button type="button" class="danger" id="del-col">Delete Collection</button>'}</div>
  </form>
  ${isNew ? '' : `<section aria-labelledby="in-h"><h3 id="in-h">Cars In This Collection (${members.length})</h3>
    ${members.length ? `<ul class="cars" aria-label="Cars in this collection">${members.map((c) => `<li class="car" data-car-id="${esc(c.id)}"><a class="main" href="#/car/${esc(c.id)}"><span class="name">${esc(c.name)}</span><br><span class="muted">${esc([c.make, c.model, c.modelYear, c.colour].filter(Boolean).join(' \u00b7 '))}</span><br>${statusBadge(c)}</a>${col.kind === 'manual' ? `<button type="button" data-remove="${esc(c.id)}" aria-label="Remove ${esc(c.name)} from collection">Remove</button>` : ''}</li>`).join('')}</ul>` : '<p class="muted">No cars yet.</p>'}</section>
    ${col.kind === 'manual' ? `<section class="card" aria-labelledby="add-h"><h3 id="add-h">Add Cars</h3>
      <label for="add-q">Find Cars</label><input id="add-q" type="search" placeholder="Name, make, colour...">
      <ul class="cars" id="add-list" aria-label="Cars you can add"></ul>
      <div class="row"><button type="button" class="primary" id="add-go">Add Selected Cars</button></div></section>` : ''}`}`;

  const box = document.getElementById('rules-box');
  function drawRules() {
    if (kind !== 'auto') { box.innerHTML = ''; return; }
    box.innerHTML = `<h3>Rules</h3><div><label for="c-match">Cars Match</label><select id="c-match"><option value="all"${match === 'all' ? ' selected' : ''}>All Of The Rules</option><option value="any"${match === 'any' ? ' selected' : ''}>Any Of The Rules</option></select></div>
    ${rules.map((r, i) => `<fieldset class="plain rule" data-i="${i}"><legend>Rule ${i + 1}</legend><div class="grid2">
      <div><label for="r-f-${i}">Field</label><select id="r-f-${i}">${Object.entries(RULE_FIELDS).map(([k, f]) => `<option value="${k}"${r.field === k ? ' selected' : ''}>${f.label}</option>`).join('')}</select></div>
      <div><label for="r-o-${i}">Test</label><select id="r-o-${i}">${RULE_FIELDS[r.field].ops.map((o) => `<option value="${o}"${r.op === o ? ' selected' : ''}>${OP_LABELS[o]}</option>`).join('')}</select></div>
      <div><label for="r-v-${i}">${r.op === 'between' ? 'From' : 'Value'}</label><input id="r-v-${i}" type="text" value="${esc(r.value)}"></div>
      ${r.op === 'between' ? `<div><label for="r-w-${i}">To</label><input id="r-w-${i}" type="text" value="${esc(r.value2)}"></div>` : ''}</div>
      ${rules.length > 1 ? `<button type="button" data-rm="${i}">Remove Rule ${i + 1}</button>` : ''}</fieldset>`).join('')}
    <div class="row"><button type="button" id="add-rule">Add Rule</button></div>`;
    box.querySelector('#c-match').addEventListener('change', (e) => { match = e.target.value; });
    box.querySelectorAll('.rule').forEach((fs) => {
      const i = Number(fs.dataset.i);
      const read = () => { rules[i].value = fs.querySelector(`#r-v-${i}`).value; if (rules[i].op === 'between') rules[i].value2 = fs.querySelector(`#r-w-${i}`).value; };
      fs.querySelector(`#r-v-${i}`).addEventListener('input', read);
      fs.querySelector(`#r-w-${i}`)?.addEventListener('input', read);
      fs.querySelector(`#r-f-${i}`).addEventListener('change', (e) => { read(); rules[i].field = e.target.value; rules[i].op = RULE_FIELDS[e.target.value].ops[0]; drawRules(); box.querySelector(`#r-f-${i}`).focus(); });
      fs.querySelector(`#r-o-${i}`).addEventListener('change', (e) => { read(); rules[i].op = e.target.value; drawRules(); box.querySelector(`#r-o-${i}`).focus(); });
      fs.querySelector('[data-rm]')?.addEventListener('click', () => { rules.splice(i, 1); drawRules(); });
    });
    box.querySelector('#add-rule').addEventListener('click', () => { rules.push(BLANK_RULE()); drawRules(); box.querySelector(`#r-f-${rules.length - 1}`).focus(); });
  }
  drawRules();
  document.querySelectorAll('input[name=kind]').forEach((r) => r.addEventListener('change', () => { kind = r.value; drawRules(); }));

  document.getElementById('col-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const name = val('c-name').trim();
    const err = document.getElementById('col-error');
    if (!name) { err.textContent = 'Name is required.'; document.getElementById('c-name').focus(); return; }
    const usable = rules.filter((r) => String(r.value).trim() && (r.op !== 'between' || String(r.value2).trim()));
    if (kind === 'auto' && !usable.length) { err.textContent = 'Add at least one rule with a value.'; return; }
    const next = makeCollection({ id: col.id, name, kind, carIds: col.carIds, rules: usable, match });
    collections = isNew ? [...collections, next] : collections.map((c) => (c.id === col.id ? next : c));
    await db.putMeta('collections', collections);
    toast('Collection saved.');
    go(`#/collection/${next.id}`);
  });
  document.getElementById('del-col')?.addEventListener('click', async () => {
    if (!confirm(`Delete the collection ${col.name}? The cars stay in your library.`)) return;
    collections = collections.filter((c) => c.id !== col.id);
    await db.putMeta('collections', collections);
    location.hash = '#/collections';
  });
  $main.querySelectorAll('[data-remove]').forEach((b) => b.addEventListener('click', async () => {
    collections = collections.map((c) => (c.id === col.id ? removeCarsFrom(c, [b.dataset.remove]) : c));
    await db.putMeta('collections', collections);
    route();
  }));
  if (!isNew && col.kind === 'manual') {
    const list = document.getElementById('add-list');
    const drawAdd = () => {
      const have = new Set(col.carIds);
      const hits = searchCars(cars, val('add-q')).filter((c) => !have.has(c.id)).sort((a, b) => a.name.localeCompare(b.name)).slice(0, 30);
      list.innerHTML = hits.map((c) => `<li class="car"><label class="check"><input type="checkbox" class="pick" value="${esc(c.id)}"> ${esc(c.name)} <span class="muted">${esc([c.make, c.colour, c.series].filter(Boolean).join(' \u00b7 '))}</span></label></li>`).join('') || '<li class="muted">No cars to add.</li>';
    };
    drawAdd();
    document.getElementById('add-q').addEventListener('input', () => {
      const ticked = new Set([...list.querySelectorAll('.pick:checked')].map((i) => i.value));
      drawAdd();
      list.querySelectorAll('.pick').forEach((i) => { if (ticked.has(i.value)) i.checked = true; });
    });
    document.getElementById('add-go').addEventListener('click', async () => {
      const ids = [...list.querySelectorAll('.pick:checked')].map((i) => i.value);
      if (!ids.length) { toast('Tick at least one car first.'); return; }
      collections = collections.map((c) => (c.id === col.id ? addCarsTo(c, ids) : c));
      await db.putMeta('collections', collections);
      toast(`${ids.length} ${ids.length === 1 ? 'car' : 'cars'} added.`);
      route();
    });
  }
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

function manualNamesByCar() {
  const map = new Map();
  for (const col of collections) if (col.kind === 'manual') for (const id of col.carIds) map.set(id, [...(map.get(id) || []), col.name]);
  return map;
}

function viewData() {
  $main.innerHTML = `<h2>Your Data</h2>
  <section class="card"><h3>Back Up Everything</h3><p class="muted">One file with your cars, your collections and the rules of your automatic collections. This is the complete backup. Photos stay on this device and are not in the file.</p>
    <div class="row"><button type="button" class="primary" id="export-json">Export Backup</button><label class="btn" for="import-json">Import Backup</label><input id="import-json" class="sr" type="file" accept=".json,application/json"></div><p id="json-msg" role="status"></p></section>
  <section class="card"><h3>CSV</h3><p class="muted">A spreadsheet file with every car, its id and its manual collection names. Printed labels still match after a restore. Rules of automatic collections are not in the CSV: use the backup for those. Older CSV files import too.</p>
    <div class="row"><button type="button" class="primary" id="export">Export CSV</button><label class="btn" for="import-file">Import CSV</label><input id="import-file" class="sr" type="file" accept=".csv,text/csv"></div><p id="import-msg" role="status"></p></section>
  <section class="card"><h3>Sample Entries</h3><p class="muted">About 20 real model names with sample numbers, for trying the app.</p>
    <div class="row"><button type="button" id="load-sample2">Load Sample Entries</button></div></section>`;
  const stamp = new Date().toISOString().slice(0, 10);
  document.getElementById('export').addEventListener('click', () => download(new Blob([toCsv(cars, manualNamesByCar())], { type: 'text/csv' }), `pocket-fleet-${stamp}.csv`));
  document.getElementById('export-json').addEventListener('click', () => download(new Blob([toBackup(cars, collections, dismissed)], { type: 'application/json' }), `pocket-fleet-backup-${stamp}.json`));
  document.getElementById('import-file').addEventListener('change', async (e) => {
    const f = e.target.files[0];
    const msg = document.getElementById('import-msg');
    if (!f) return;
    try {
      const { cars: imported, skipped, memberships } = fromCsv(await f.text());
      cars = mergeImport(cars, imported);
      await db.putCars(imported);
      if (memberships.size) { collections = applyCsvMemberships(collections, memberships); await db.putMeta('collections', collections); }
      msg.textContent = `Imported ${imported.length} cars.${skipped.length ? ` Skipped ${skipped.length} rows without a name.` : ''}`;
    } catch (err) {
      msg.textContent = `Could not import: ${err.message}`;
    }
  });
  document.getElementById('import-json').addEventListener('change', async (e) => {
    const f = e.target.files[0];
    const msg = document.getElementById('json-msg');
    if (!f) return;
    try {
      const data = fromBackup(await f.text());
      cars = mergeImport(cars, data.cars);
      await db.putCars(data.cars);
      const byIdMap = new Map(collections.map((c) => [c.id, c]));
      for (const c of data.collections) byIdMap.set(c.id, c);
      collections = [...byIdMap.values()];
      dismissed = [...new Set([...dismissed, ...data.dismissed])];
      await db.putMeta('collections', collections);
      await db.putMeta('dismissed', dismissed);
      msg.textContent = `Restored ${data.cars.length} cars and ${data.collections.length} collections.`;
    } catch (err) {
      msg.textContent = `Could not import: ${err.message}`;
    }
  });
  document.getElementById('load-sample2').addEventListener('click', async () => {
    const list = starter.cars.filter((s) => !byId(s.id)).map((c) => makeCar(c));
    await db.putCars(list);
    cars = await loadCars();
    toast(list.length ? `${list.length} sample entries loaded.` : 'Sample entries are already in your library.');
  });
}

// ---------------------------------------------------------------- Scan and Quick Verdict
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

// The photo from the latest capture, kept in memory only so Copy Photo can hand it to the clipboard.
let lastCanvas = null;

// ---------------------------------------------------------------- Google Lens handoff (manual, never automatic)
// Pocket Fleet cannot send a photo to Lens or read what Lens finds: there is no API and Lens cannot be embedded.
// The person copies the photo, opens Lens, and pastes the title back. Nothing here makes a network call.
function lensPanelHtml(open) {
  return `<details class="card lens" id="lens-panel"${open ? ' open' : ''}><summary>Identify With Google Lens (Manual)</summary>
    <p>Lens is a separate Google service. The photo leaves your device only if you give it to Lens yourself. Pocket Fleet itself uploads nothing, and it cannot send a photo to Lens or read what Lens finds. You do these three steps.</p>
    <ol class="lens-steps">
      <li><b>Copy the photo.</b> <button type="button" id="lens-copy" hidden>Copy Photo</button><span id="lens-copy-na" hidden>This browser cannot copy photos, so choose the photo in Lens yourself.</span>
        <span id="lens-copy-msg" class="hint" role="status"></span></li>
      <li><b>Open Lens.</b> It opens in a new tab. <a class="btn" id="lens-open" href="https://lens.google.com/" target="_blank" rel="noopener noreferrer">Open Google Lens<span class="sr"> (opens in a new tab)</span></a></li>
      <li><b>Paste the title it gives</b>, like <i>silver 1989 Toyota Corolla</i>, and read it.
        <label for="lens-text">Lens Title</label><input id="lens-text" type="text" placeholder="silver 1989 Toyota Corolla">
        <div class="row"><button type="button" class="primary" id="lens-read">Read It</button></div>
        <div id="lens-out" aria-live="polite"></div></li>
    </ol></details>`;
}

function wireLensPanel(onUse) {
  const supported = Boolean(navigator.clipboard?.write) && typeof window.ClipboardItem === 'function';
  document.getElementById('lens-copy').hidden = !supported;
  document.getElementById('lens-copy-na').hidden = supported;
  const msg = document.getElementById('lens-copy-msg');
  document.getElementById('lens-copy')?.addEventListener('click', async () => {
    if (!lastCanvas) { msg.textContent = 'Take or choose a photo first, then copy it.'; return; }
    try {
      const blob = await new Promise((resolve, reject) => lastCanvas.toBlob((b) => (b ? resolve(b) : reject(new Error('no image'))), 'image/png'));
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
      msg.textContent = 'Photo copied. Open Google Lens and paste it there.';
    } catch {
      msg.textContent = 'Could not copy the photo. Open Google Lens and choose the photo there yourself.';
    }
  });
  document.getElementById('lens-read').addEventListener('click', () => lensRead(onUse));
  document.getElementById('lens-text').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); lensRead(onUse); } });
}

// ---------------------------------------------------------------- Auto-Sort Preview
const serial = (list) => (list.length < 3 ? list.join(' and ') : `${list.slice(0, -1).join(', ')}, and ${list[list.length - 1]}`);

// Draws the four chips into `root` and keeps them current. `read()` gives the draft car and `write(key, value)`
// stores one changed field. Change edits only that field, then the collections are worked out again.
function mountSortPreview(root, { read, write }) {
  let editing = null;
  let message = '';
  let status = '';
  let focus = null;
  let shown = '';
  const editor = (c) => {
    const control = c.key === 'condition'
      ? `<select id="as-edit">${[['', 'Not Set'], ...CONDITIONS.map((v) => [v, v.charAt(0).toUpperCase() + v.slice(1)])].map(([v, t]) => `<option value="${v}"${v === c.value ? ' selected' : ''}>${t}</option>`).join('')}</select>`
      : `<input id="as-edit" type="text" value="${esc(c.value)}"${c.key === 'year' ? ' inputmode="numeric" maxlength="4"' : ''}>`;
    return `<li class="chip editing"><label for="as-edit" class="k">${c.label}</label>${control}
      <div class="row"><button type="button" class="primary" data-apply>Apply<span class="sr"> ${c.label}</span></button><button type="button" data-cancel>Cancel<span class="sr"> ${c.label}</span></button></div></li>`;
  };
  const draw = () => {
    const p = autoSortPreview(read(), collections, cars);
    const html = `<ul class="chips" aria-label="Auto-sort chips">${p.chips.map((c) => (editing === c.key ? editor(c)
      : `<li class="chip"><span class="k">${c.label}</span><span class="v${c.isSet ? '' : ' unset'}">${c.isSet ? esc(c.shown) : 'Not set'}</span><button type="button" data-chip="${c.key}">Change<span class="sr"> ${c.label}</span></button></li>`)).join('')}</ul>
      <p class="hint" id="as-msg">${esc(message)}</p>
      ${p.duplicateCount ? `<p>Already in your library: <b>Owned x${p.duplicateCount}</b>.</p>` : ''}
      <p><b>Would join:</b> ${p.collections.length ? esc(serial(p.collections.map((c) => c.name))) : 'No automatic collection matches yet.'}</p>
      ${p.collisions.map((k) => `<p class="hint" data-collision>Note: ${esc(serial(k.names))} are ${k.names.length === 2 ? 'both' : 'all'} automatic collections that match this car. It would appear in each of them.</p>`).join('')}
      <p class="sr" role="status">${esc(status)}</p>`;
    // Nothing changed: leave the page alone, so a click that is already on its way to a button is not lost
    // (a field losing focus fires a change event just before the click lands).
    if (html === shown && !focus) return;
    shown = html;
    root.innerHTML = html;
    if (focus === 'edit') root.querySelector('#as-edit')?.focus();
    else if (focus) root.querySelector(`[data-chip="${focus}"]`)?.focus();
    focus = null;
  };
  const apply = () => {
    const key = editing;
    const r = applyOverride(read(), key, root.querySelector('#as-edit').value);
    if (!r.ok) { message = r.message; focus = 'edit'; draw(); return; }
    write(key, r.draft[key]);
    editing = null; message = '';
    const label = CHIP_FIELDS.find((f) => f.key === key).label;
    const n = autoSortPreview(read(), collections, cars).collections.length;
    status = `${label} changed. It would join ${n} automatic ${n === 1 ? 'collection' : 'collections'}.`;
    focus = key;
    draw();
  };
  root.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.chip) { editing = b.dataset.chip; message = ''; focus = 'edit'; draw(); }
    else if ('apply' in b.dataset) apply();
    else if ('cancel' in b.dataset) { focus = editing; editing = null; message = ''; draw(); }
  });
  root.addEventListener('keydown', (e) => {
    if (!editing || e.target.id !== 'as-edit') return;
    if (e.key === 'Enter') { e.preventDefault(); apply(); }
    else if (e.key === 'Escape') { e.preventDefault(); focus = editing; editing = null; message = ''; draw(); }
  });
  draw();
  return { redraw: (keepEditing = false) => { if (!keepEditing) { editing = null; message = ''; } draw(); } };
}

// Quick Verdict is the in-store mode of Scan: the same scan and the same four words, with a bigger answer and
// shorter buttons. It is remembered on this device. The old Shop Trip address turns it on.
const QUICK_KEY = 'pf-quick-verdict';
const quickOn = () => { try { return localStorage.getItem(QUICK_KEY) === '1'; } catch { return false; } };
const setQuick = (on) => { try { localStorage.setItem(QUICK_KEY, on ? '1' : '0'); } catch { /* storage blocked: the switch still works for this visit */ } };

function viewScan() {
  let shop = quickOn();
  $main.innerHTML = `<h2>Scan A Card</h2>
  <p class="muted">Capture a photo of a car, its card, or a Pocket Fleet label. The app reads the QR label, barcode, and printed text on this device, matches it to your library, and shows where a new car would sort.
  Pocket Fleet uploads nothing, and reading a card needs no signal.</p>
  <div class="quick-row"><label class="check" for="quick-verdict"><input type="checkbox" id="quick-verdict" aria-describedby="quick-hint"${shop ? ' checked' : ''}>Quick Verdict</label>
    <p class="hint" id="quick-hint">For a card on the peg in a shop: a bigger Owned, Duplicate, Wishlist, or New answer, so you can decide whether to buy. It is remembered on this device.</p></div>
  <section class="card step" aria-labelledby="step1"><h3 id="step1"><span class="stepno" aria-hidden="true">1</span>Step 1: Capture</h3>
    <div class="row"><label class="btn primary" for="scan-file" id="scan-file-label">${shop ? 'Check A Card' : 'Take Or Choose Photo'}</label><input id="scan-file" class="sr" type="file" accept="image/*" capture="environment">
    <button type="button" id="cam-start" hidden>Use Live Camera</button></div>
    <div id="cam" hidden><video id="video" class="live" playsinline muted aria-label="Live camera view"></video>
      <div class="row"><button type="button" class="primary" id="cam-snap">${shop ? 'Check This Card' : 'Take Photo'}</button><button type="button" id="cam-stop">Cancel</button></div></div>
    <form id="typed" class="fallback" role="search"><label for="typed-q">No Photo? Type A Barcode, Toy Number, Or Name</label>
      <div class="row"><input id="typed-q" type="text" autocomplete="off" placeholder="Like 074299123456, HCT05, or Twin Mill"><button type="submit">Look Up</button></div></form>
  </section>
  <section class="card step" aria-labelledby="step2"><h3 id="step2"><span class="stepno" aria-hidden="true">2</span>Step 2: Match</h3>
    <div id="scan-out" aria-live="polite"><p class="muted">Your match shows here as Owned, Duplicate, Wishlist, or New.</p>${cars.length ? '' : '<p class="hint" id="empty-hint">Your library is empty, so nothing can match yet. Open <a href="#/library">Library</a> to add a car or load sample entries first.</p>'}</div>
    ${lensPanelHtml(false)}
  </section>
  <section class="card step" aria-labelledby="step3"><h3 id="step3"><span class="stepno" aria-hidden="true">3</span>Step 3: Auto-Sort</h3>
    <div id="sort-out"><p class="muted">Once a car is matched, this shows the series, year, colour, and format it would sort under, and the automatic collections it would join.</p></div>
  </section>`;
  const out = document.getElementById('scan-out');
  const applyQuick = () => {
    $main.classList.toggle('quick-on', shop);
    document.getElementById('scan-file-label').textContent = shop ? 'Check A Card' : 'Take Or Choose Photo';
    document.getElementById('cam-snap').textContent = shop ? 'Check This Card' : 'Take Photo';
  };
  applyQuick();
  document.getElementById('quick-verdict').addEventListener('change', (e) => { shop = e.target.checked; setQuick(shop); applyQuick(); });
  const sortOut = document.getElementById('sort-out');

  // Lens is a manual step: "Use These" takes the suggested fields to the Add Car form for you to check.
  wireLensPanel((found) => {
    const fields = { colour: found.colour, make: found.make, model: found.model, modelYear: found.modelYear, line: found.line, name: [found.make, found.model].filter(Boolean).join(' ') };
    sessionStorage.setItem('hwk-prefill', JSON.stringify(Object.fromEntries(Object.entries(fields).filter(([, v]) => v))));
    location.hash = '#/car/new';
  });

  async function run(source) {
    out.innerHTML = '<div class="card"><p>Reading the card on this device...</p><div class="progress" role="progressbar" aria-label="Reading"><i></i></div></div>';
    try {
      const { image, canvas } = await pixelsFrom(source);
      lastCanvas = canvas;
      const result = await recognise(image, cars, engines);
      showResult(result, canvas.toDataURL('image/jpeg', 0.6));
    } catch (err) {
      out.innerHTML = `<div class="verdict none" role="alert"><p class="big"><span class="icon" aria-hidden="true">?</span>Not Sure</p><p>The scan failed: ${esc(err.message || err)}. Try again or search by hand.</p></div>`;
    }
  }
  document.getElementById('scan-file').addEventListener('change', (e) => { const f = e.target.files[0]; if (f) run(f); e.target.value = ''; });

  // Typed fallback: the same answer as a scan, from a barcode, toy number, or name.
  document.getElementById('typed').addEventListener('submit', (e) => {
    e.preventDefault();
    const q = val('typed-q');
    lastCanvas = null; // a typed lookup has no photo; Copy Photo must not hand over an older one
    const found = lookupTyped(cars, q);
    const digits = q.replace(/\D/g, '');
    showResult({ ...found, codes: digits.length >= 8 ? [{ text: digits }] : [], ocrText: q }, null);
  });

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

  function showResult(result, thumb) {
    const car = result.car;
    const v = shopVerdict(car);
    const via = { label: 'Pocket Fleet label', barcode: 'package barcode', 'toy-number': 'toy number', 'toy-number+name': 'toy number and name', 'name+series': 'name and series', name: 'name', 'typed-barcode': 'the barcode you typed', 'typed-toy-number': 'the toy number you typed', 'typed-name': 'the name you typed' }[result.via] || '';
    const typed = result.typed !== undefined;
    let html = `<div class="verdict ${v.tone}" id="verdict" tabindex="-1" role="status"><p class="big"><span class="icon" aria-hidden="true">${v.icon}</span>${esc(v.label)}${v.count ? ` <span class="count">${esc(v.count)}</span>` : ''}</p>`;
    if (car) {
      html += `<p><b>${esc(car.name)}</b> ${esc([car.series, car.year, car.toyNumber].filter(Boolean).join(' \u00b7 '))}</p><p>${esc(v.text)}</p>
      <p class="hint">Found by ${esc(via)}${typed ? '.' : ` (${esc(result.confidence)} confidence). ${result.confidence === 'exact' || result.confidence === 'high' ? '' : 'Please check it is the right car.'}`}</p>`;
    } else {
      html += `<p>${esc(result.reason)}</p><p class="hint">The app does not guess. Pick from below or search by hand.</p>`;
    }
    html += '</div>';
    if (!car) {
      const sug = result.candidates || [];
      html += `${sug.length ? `<h3>Did You Mean</h3><ul class="cars">${sug.map((c) => `<li class="car"><a class="main" href="#/car/${esc(c.id)}"><span class="name">${esc(c.name)}</span><br><span class="muted">${esc([c.series, c.toyNumber].filter(Boolean).join(' \u00b7 '))}</span><br>${statusBadge(c)}</a></li>`).join('')}</ul>` : ''}
        <form id="manual" class="card" role="search"><label for="m-q">Search By Hand</label><input id="m-q" type="search" placeholder="Name, series or toy number"><div id="m-res"></div></form>
        <div class="row"><button type="button" class="primary" id="act-add">Add As New Car</button></div>`;
    }
    out.innerHTML = html;
    document.getElementById('lens-panel').open = document.getElementById('lens-panel').open || !car;

    let draft = car ? { ...car } : null;
    const readBox = `<details class="card"><summary>What The Scan Read</summary>${thumb ? `<img class="preview" src="${thumb}" alt="The photo that was scanned">` : ''}${typed ? `<p class="hint">You typed: ${esc(result.typed)}</p>` : `<p class="hint">Codes: ${esc((result.codes || []).map((c) => c.text).join(', ') || 'none')}</p><p class="hint">Text: ${esc((result.ocrText || '').replace(/\s+/g, ' ').trim() || 'none')}</p>`}${result.error ? `<p class="hint">Text reader message: ${esc(result.error)}</p>` : ''}</details>`;
    if (car) {
      sortOut.innerHTML = `<p class="muted">Where this car would sort when you save it. Press Change to edit one chip. Your changes are saved with Mark As Owned or Add To Wishlist.</p>
        <div id="sort-preview"></div>
        <div class="row" id="result-actions">
          <button type="button" class="primary" id="act-owned">${isOwned(car) ? 'Add Another Copy' : 'Mark As Owned'}</button>
          ${car.status === 'wishlist' || isOwned(car) ? '' : '<button type="button" id="act-wish">Add To Wishlist</button>'}
          <a class="btn" href="#/car/${esc(car.id)}">Open Car</a>
          <button type="button" id="act-wrong">Not This Car</button></div>${readBox}`;
      mountSortPreview(document.getElementById('sort-preview'), { read: () => draft, write: (k, x) => { draft = { ...draft, [k]: x }; } });
    } else {
      sortOut.innerHTML = `<p class="muted">Nothing is matched yet, so there is nothing to sort. If you add it as a new car, the preview appears on the Add Car form.</p>${readBox}`;
    }
    document.getElementById('verdict').focus();
    const save = async (next, msg) => { await db.putCar(next); cars = await loadCars(); toast(msg); showResult({ ...result, car: byId(next.id) }, thumb); };
    document.getElementById('act-owned')?.addEventListener('click', () => save(markOwned(draft), 'Marked as owned.'));
    document.getElementById('act-wish')?.addEventListener('click', () => save({ ...draft, status: 'wishlist' }, 'Added to wishlist.'));
    document.getElementById('act-wrong')?.addEventListener('click', () => showResult({ ...result, car: null, outcome: 'not-sure', via: null, confidence: 'none', reason: 'Okay, that was not the car.', candidates: result.candidates }, thumb));
    document.getElementById('act-add')?.addEventListener('click', () => {
      const t = parseCardText(result.ocrText || '');
      sessionStorage.setItem('hwk-prefill', JSON.stringify({ toyNumber: t.toyNumbers[0] || '', barcode: ((result.codes || []).find((c) => !String(c.text).startsWith('hwk:')) || {}).text || '' }));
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
const THEME_KEY = 'pf-theme';
function applyTheme(t) {
  if (t) document.documentElement.dataset.theme = t;
  const dark = (document.documentElement.dataset.theme || (matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark')) === 'dark';
  document.getElementById('theme-toggle').setAttribute('aria-pressed', String(!dark));
  document.querySelector('meta[name=theme-color]').content = dark ? '#0e1013' : '#f6f4f0';
}

// ---------------------------------------------------------------- More menu (a disclosure: button plus list of links)
function closeMore(returnFocus = false) {
  const btn = document.getElementById('more-btn');
  const menu = document.getElementById('more-menu');
  if (!menu || menu.hidden) return;
  menu.hidden = true;
  btn.setAttribute('aria-expanded', 'false');
  if (returnFocus) btn.focus();
}

function wireMore() {
  const btn = document.getElementById('more-btn');
  const menu = document.getElementById('more-menu');
  const links = () => [...menu.querySelectorAll('a')];
  btn.addEventListener('click', () => {
    if (menu.hidden) { menu.hidden = false; btn.setAttribute('aria-expanded', 'true'); } else closeMore();
  });
  // Choosing a link closes the menu and puts focus back on the More button, so focus is never lost.
  menu.addEventListener('click', (e) => { if (e.target.closest('a')) closeMore(true); });
  document.addEventListener('keydown', (e) => {
    if (menu.hidden) return;
    if (e.key === 'Escape') { e.preventDefault(); closeMore(true); return; }
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      const list = links();
      const i = list.indexOf(document.activeElement);
      if (i === -1 && document.activeElement !== btn) return;
      e.preventDefault();
      const next = e.key === 'ArrowDown' ? (i + 1) % list.length : (i <= 0 ? list.length - 1 : i - 1);
      list[next].focus();
    }
  });
  document.addEventListener('click', (e) => { if (!menu.hidden && !e.target.closest('.more-wrap')) closeMore(); });
  // Tabbing out of the menu closes it, so it never stays open behind the page.
  menu.addEventListener('focusout', (e) => { if (e.relatedTarget && !e.relatedTarget.closest('.more-wrap')) closeMore(); });
}

async function route() {
  routeToken++;
  stopCamera();
  $main.classList.remove('quick-on');
  const [path, query] = (location.hash.slice(1) || '/scan').split('?');
  const params = new URLSearchParams(query || '');
  let [, name, arg] = path.split('/');
  // Shop Trip is now the Quick Verdict switch on Scan: the old address still works and turns the switch on.
  if (name === 'shop') { setQuick(true); history.replaceState(null, '', '#/scan'); name = 'scan'; }
  // The captured photo is kept only for the Scan and Add Car screens, where Copy Photo can use it.
  if (!(name === 'scan' || (name === 'car' && arg === 'new'))) lastCanvas = null;
  closeMore();
  const current = name === 'collection' ? 'collections' : name === 'car' ? 'library' : name;
  document.querySelectorAll('.tabs a').forEach((a) => {
    if (a.dataset.route === current) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  });
  const inMore = ['collections', 'series', 'labels', 'data'].includes(current);
  const moreBtn = document.getElementById('more-btn');
  if (inMore) moreBtn.setAttribute('aria-current', 'true'); else moreBtn.removeAttribute('aria-current');
  if (name === 'scan') viewScan();
  else if (name === 'car') await viewCar(decodeURIComponent(arg || 'new'));
  else if (name === 'series') viewSeries();
  else if (name === 'collections') viewCollections();
  else if (name === 'collection') viewCollection(decodeURIComponent(arg || 'new'));
  else if (name === 'labels') viewLabels(params);
  else if (name === 'data') viewData();
  else viewLibrary(params);
  document.title = `${$main.querySelector('h2')?.textContent || 'Library'} - Pocket Fleet`;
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
  wireMore();
  cars = await loadCars();
  collections = sanitizeCollections(await db.getMeta('collections', []));
  dismissed = await db.getMeta('dismissed', []);
  if (!Array.isArray(dismissed)) dismissed = [];
  window.addEventListener('hashchange', route);
  await route();
  window.__hwkReady = true;
  if (import.meta.env.PROD && 'serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('./sw.js').catch(() => {});
}
boot();
