# Pocket Fleet (web): technical guide

[← Back to overview](README.md)

Contents: [Architecture](#architecture) · [Navigation](#navigation-and-quick-verdict) · [Collections](#collections-and-rules) · [Run it on your phone](#run-it-on-your-phone) · [How a scan works](#how-a-scan-works) · [Keeper labels](#keeper-labels) · [Library and CSV](#library-and-csv) · [Offline](#offline) · [Scanner test set](#scanner-test-set) · [Tests](#tests) · [CI](#ci) · [Design rules](#design-rules) · [Limits and decisions](#limits-and-decisions)

## Architecture

Plain JavaScript modules built with Vite. No framework. Everything runs in the browser; there is no server.

```
src/
  main.js          screens, router, scan screen (the only file that touches the page)
  db.js            IndexedDB: cars store, photos store
  lib/
    library.js     makeCar, duplicates, missingBySeries, summary, shopVerdict   (pure)
    collections.js rules, manual and automatic membership, suggestions, group, sort, filter (pure)
    lens.js        pasted Lens title -> colour, make, model, year (pure)
    autosort.js    Auto-Sort Preview: chips, automatic collections, collisions, owned count, overrides (pure)
    backup.js      JSON backup and CSV collection names (pure)
    csv.js         toCsv, fromCsv, mergeImport                                  (pure)
    label.js       QR payload + check, parse, SVG/canvas drawing, label selection
    codes.js       QR / EAN-13 / UPC-A reading with the bundled reader (works on raw pixels)
    prepare.js     contrast stretch for the text reader
    ocr.js         tesseract.js worker set-up (local paths)
    ocr-parse.js   toy numbers, barcodes and words out of OCR text
    matcher.js     what the scan found -> one answer, or Not Sure
    recognise.js   the whole scan; takes its engines as arguments
data/starter-catalogue.json   about 20 sample entries
tests/unit, tests/e2e, tests/scanner-set
scripts/           OCR asset copy, wording check, deliberate-breaks runner
```

Everything in `src/lib` is browser-free and takes plain pixels (`{ data, width, height }`), so the same code runs in the app and in the Node test harness.

Dependencies: `tesseract.js` (Apache-2.0) for text, `@zxing/library` (Apache-2.0) as the bundled barcode and QR reader, `qrcode-generator` (MIT) to draw QR codes, `@fontsource/roboto` (OFL) for the font. Dev only: Vite, Playwright, axe, ESLint, `@napi-rs/canvas` (draws the synthetic images).

## Run it on your phone

```bash
npm install
npm run dev         # prints a Network address like http://192.168.1.20:4377/
```

Open that address on your phone while on the same Wi-Fi. The camera button needs a secure page: browsers allow the camera on `localhost` and on `https`, but not on a plain `http://192.168...` address. On the phone, **Take Or Choose Photo** still works over plain http because it opens the phone's camera app through a file chooser. For the live camera and for installing the app to the home screen, serve it over https (any static host, for example GitHub Pages, once the repository exists).

```bash
npm run build       # copies the OCR files, then builds to dist/
npm run preview     # serves dist/ on port 4377
```

`dist/` is plain static files with relative paths, so it works from any folder.

## How a scan works

`recognise(image, cars, engines)` in `src/lib/recognise.js`:

1. **Codes first.** Read QR and EAN/UPC codes. In a browser with `BarcodeDetector` (`qr_code`, `ean_13`, `upc_a`) it is used; otherwise, or if it finds nothing, the bundled ZXing reader runs. The bundled reader also tries tilts (plus and minus 8 and 16 degrees, and sideways), a contrast-stretched copy and a half-size copy, so poor light and grain do less harm.
2. **Keeper label.** A code starting `hwk:` is checked against its short check characters. Good and in the library: exact match, done (OCR is skipped). Bad check, or a good label for an id this library does not hold: **Not Sure**, never a different car.
3. **Package barcode.** Matched against the library. A carded car's barcode belongs to the package and can be shared by several cars, so one match is accepted, several are narrowed by the toy number, and still several is **Not Sure** with the candidates listed.
4. **Text.** On-device OCR (tesseract.js, English, files from `public/ocr`) in two reading modes (sparse text for tilted words, block for small level print). The text is parsed for toy numbers (look-alike characters repaired by position: O and 0, I and 1, S and 5, B and 8, and a doubled digit removed), then:
   - toy number exactly matches one car: match;
   - toy number one or two characters off and the name agrees: match, medium confidence;
   - name and series both read, one car: match, medium confidence;
   - a clear partial name (at least half the name words, one of five letters or more) and only one car fits: match, medium confidence;
   - anything weaker: **Not Sure**, with suggestions and a manual search.
5. **Confirm.** The screen always shows what it found, how (label, barcode, toy number...), the confidence, and "Not This Car". Medium confidence adds "Please check it is the right car".

Nothing is sent anywhere: no network calls are made at scan time (the offline test proves it, and the scan tests check that no request leaves the app).

Instant result (`shopVerdict`) uses exactly four words: **Owned** (one copy, red, cross, "Owned x1"), **Duplicate** (two or more copies, red, cross, "Owned x2" and so on), **Wishlist** (amber, star), and **New** (not owned, green, tick). No match is **Not Sure** (question mark). The words carry the meaning; colour is a second signal. A typed barcode, toy number, or name (`lookupTyped` in `library.js`) gives the same kind of answer as a photo: one exact match, or Not Sure with candidates, never a guess among several.

## Scan screen: Capture, Match, Auto-Sort

The scan screen has three steps. **Capture** is the camera or photo file picker, plus the typed fallback. **Match** is the result above and the Lens panel. **Auto-Sort** is the preview below.

**Auto-Sort Preview** (`src/lib/autosort.js`, pure, unit tested): `autoSortPreview(draft, collections, cars)` returns `{ chips, collections, collisions, duplicateCount }`. The four chips are Series, Year, Colour, and Format (Format is the car's packaging field, `condition`: carded, opened, loose, or damaged). `collections` lists the automatic collections the car would join, worked out with the same `ruleMatches` rules as the Collections screen (manual collections never take a car by themselves). `collisions` is filled when two or more automatic collections claim the car: a neutral note, never a block. `duplicateCount` is the owned copies of the same car already in the library (a saved car counts only its own record, so the number matches the result banner; a new car counts the same toy number when the series does not clearly differ, or the same name in the same named series; a package barcode alone is not used because cars can share one). `applyOverride(draft, key, value)` is the one-tap Change: it edits only that field, refuses a bad year or format with a plain message, and the preview is then computed again. Missing or malformed fields read as blank; malformed stored collections and cars are left out of memory (`sanitizeCollections`, `sanitizeCars`) and never thrown on. A car is only written when you save it, but the collections list is written whole, so the next save of collections stores it without the records that were left out. The preview is also shown on the Add Car form and follows the form fields.

**Google Lens handoff is manual and never automatic.** Lens has no public API and cannot be embedded, so Pocket Fleet cannot send a photo to Lens or read what Lens finds. The panel gives three steps: **Copy Photo** (`navigator.clipboard.write` with a PNG, shown only where the browser supports it; a failure gives a plain message), **Open Google Lens** (a link to `https://lens.google.com/` with `target="_blank"` and `rel="noopener noreferrer"`), and paste the title Lens gives into the Lens Title box, then **Read It** (`parseLensTitle`). The panel says plainly that Lens is a separate Google service, that the photo leaves the device only if you give it to Lens yourself, and that Pocket Fleet itself uploads nothing. The copied photo stays in memory only and is never stored or sent by the app.

## Navigation and Quick Verdict

The bar has **Scan**, **Library**, and **More**, and a theme button (an icon button with the name Switch Theme, `aria-pressed`, 44 px) at the right of the header. The default route is `#/scan`. **More** is a disclosure (`src/main.js`, `wireMore`): a button with `aria-expanded` and `aria-controls` that opens a list of links to Collections, Series, Labels, and Data. It closes on Escape (focus returns to the button), on a click outside, on Tab out of the list, and after a link is chosen (focus returns to the button). Arrow keys move through the links. The button gets `aria-current="true"` when the current page is one of the four (or a single collection). It does not depend on hover. Up to 600 px the list is a full-width sheet under the bar, and every target is at least 44 px.

**Quick Verdict** replaces the old Shop Trip tab. It is a checkbox on the Scan screen, off at first and kept in `localStorage` (`pf-quick-verdict`). It uses the same scan and the same words (Owned, Duplicate, Wishlist, New, and Not Sure), with a larger answer and shorter buttons. The old `#/shop` address turns it on and is replaced by `#/scan` in the address bar, so old links and bookmarks still work. The notices (not affiliated with Mattel, sample entries, and stored only on this device) stay in the footer on every page.

## Keeper labels

A label's text is `hwk:<car-id>.<check>`, where `<check>` is two base-36 characters from a hash of the id. The check is not security, it only means a damaged or hand-edited code is rejected.

- The QR is drawn on device with `qrcode-generator` (error correction M, quiet zone 4 modules), as SVG for the page and print sheet and on a canvas for the PNG download.
- The id is a column in the CSV, so an export and import keeps every label valid.
- **Print Labels** builds `#sheet` and calls `window.print()`. A print stylesheet hides the rest of the page. Two layouts: plain paper (45 mm cells with a dashed cut line) and a label sheet (3 across, 66.7 x 25.4 mm cells, no border).
- In a scan a QR label only helps for cars already logged; a card on the peg falls back to barcode and text.

## Collections and rules

All in `src/lib/collections.js`, browser-free and unit tested. The data format is in [docs/data-format.md](docs/data-format.md); it is shared with the Expo app so backups swap.

- A collection is `manual` (member ids stored) or `auto` (rules, `match` all or any; members computed on every draw, so new cars join by themselves).
- Rule fields: colour, make, model, model year, release year, line, vehicle type, series, condition, tag. Tests: is, contains (model only), between (years only).
- Suggestions: three or more cars with the same make, colour or model year offer "Create A Toyota Collection". Dismissed offers are stored and never repeat; an existing single-rule collection hides the offer.
- Library: group by colour, make, model, model year, series, line, vehicle type, condition or date added (by month), sort by the same fields (blank last, newest first for dates), combined with the filters Owned, Wishlist, Duplicates, Treasure Hunts, Super Treasure Hunts and Missing.
- **Google Lens handoff** (`lens.js`, manual): no Google Lens call exists; the app links to Lens, the person pastes the title, a deterministic parser (built-in makes with aliases, built-in colours, year 1950 to this year, the rest is the model) shows a guess, and only the form is filled. Nothing is saved without Save Car.
- Fields added beyond the first version are justified in the data format file: make, model, model year, line, vehicle type, condition, date acquired, price, tags, date added.

## Library and CSV

A car: `id, name, series, year, toyNumber, barcode, colour, treasureHunt, status, quantity, notes` plus `make, model, modelYear, line, vehicleType, condition, dateAcquired, price, tags, dateAdded` (full table in docs/data-format.md). Collections and dismissed suggestions are in a second store. Stored in IndexedDB on the device; photos go in a second store as downscaled JPEGs (900 px).

CSV columns are the car fields in that order plus `collections` (manual collection names), quoted per RFC 4180 (commas, quotes and new lines survive). Older CSV files with only the first eleven columns still import. Automatic rules are not in the CSV; the **JSON backup** (`pocket-fleet-backup`, cars, collections with rules, dismissed suggestions) holds everything. Import merges by id (imported rows win) and skips rows without a name. Photos are not in the CSV.

"Missing from each series" is computed over the cars in the library, so add the cars of a series you are collecting (status Not Owned) to see what is missing.

## Offline

`public/sw.js` is registered in production builds. On install it stores the page, the built files (it follows the chunks and fonts they name) and the OCR files (about 15 MB: worker, three engine builds, English data). After the first visit the app, including the text scan, works with no signal.

One real bug was found by the offline test: built module scripts are requested with an `Origin` header and the server replies `Vary: Origin`, so a plain cache lookup missed and the text reader failed offline. The cache lookup now uses `ignoreVary`.

## Scanner test set

`tests/scanner-set/`

| File | What |
| --- | --- |
| `generate.mjs` | Draws the synthetic images (fixed random sequence, same output every run) |
| `images/` | 53 synthetic JPEGs: 40 cards (20 cars, two variants each), 6 QR labels, 2 bad labels, 3 cards for cars not in the library, 2 unreadable |
| `answers.json` | File, expected toy number or `not sure`, note |
| `engines-node.mjs` | Node image loading and OCR paths; the recognition code itself is the app's |
| `run.mjs` | Runs every image, prints a table, requires at least 90 percent per set |
| `real/` | Your own photos (not in the repository by default): `real/answers.json`, `real/images/`, optional `real/catalogue.json` |

Variants: clean, rotate (up to 15 degrees), blur (box blur), glare (radial white wash), low light (darken plus grain), angle with noise. Every image says SYNTHETIC on it and in its note.

Scoring: `not sure` expected and given is right; `not sure` given when a toy number was expected is a miss; a wrong toy number is a miss. In the last run every one of the 53 was right (53 of 53, 100 percent) and 7 of 7 `not sure` cases were right, and no image got a wrong car.

How much that means: the images come from the same project as the code and the matching rules (name, series, partial name) were adjusted while looking at this set, so it is a regression test and a smoke test, not a measurement of real-world accuracy. Real-photo accuracy has not been measured. Add real photos (see the README) and read that table instead.

```bash
npm run scanner:generate   # only if you change generate.mjs
npm run scanner:test       # about 2 to 3 minutes (OCR)
```

## Tests

| Layer | Command | Count |
| --- | --- | --- |
| Unit (node:test) | `npm run test:unit` | 80 |
| Browser (Playwright, Chromium and Firefox) | `npm test` | 72 per browser |
| Sub-path (served at /pocket-fleet-web/) | `npm run test:subpath` | 1 per browser |
| Scanner set | `npm run scanner:test` | 53 images |

Unit tests cover the library logic (own/want/duplicates, missing by series, result words), CSV round trips and id stability, the QR round trip (draw a label, decode the image, same id), tamper and unknown labels, the print sheet selection, OCR text parsing and the matcher.

Unit tests also cover the Auto-Sort Preview (`tests/unit/autosort.test.js`): chips, rules, collisions, the owned count, malformed fields and stored records, and a Change on each chip. The scan browser tests (`tests/e2e/autosort.spec.js`) check the three steps, the Lens panel text and links, Copy Photo hidden or failing, the four result words, the typed fallback, Change on each chip, keyboard use, damaged stored collections, no request leaving the app, axe in both themes, and layout at 1440, 1280, and 390 px.

Navigation tests (`tests/e2e/nav.spec.js`) cover the default route, the footer notices, the theme button, More (open, close, Escape, outside click, arrow keys, focus return, the current-page mark), the `#/shop` redirect, Quick Verdict and its memory, one calm row at 1440, 1280, and 390 px with the list open and closed, and axe with More open in both themes.

Browser tests replace the camera by choosing a file (the synthetic images): red, green and amber verdicts with their words, a text-only read, Not Sure for a car not in the library, tampered and unknown labels, Mark As Owned, Not This Car, add-as-new prefill, library filters and search, CSV export and import through real downloads, per-car PNG download, print sheet counts, the theme button, keyboard reach, 44 pixel targets, axe (WCAG 2 A and AA) on every screen in light and dark with reduced motion, and the offline test.

`npm run scanner:test` and `scripts/deliberate-breaks.mjs`:

```bash
node scripts/deliberate-breaks.mjs
```

puts twenty-seven bugs into the code one at a time (tamper check ignored, id dropped from CSV, owned shown green, print sheet loses a label, unknown label matches a car, duplicates miscounted, missing-by-series miscounted, shared barcode guessed, look-alike repair removed, a year range with no upper bound, "all" rules acting as "any", suggestions at two cars, a dismissed suggestion offered again, blanks sorted first, the Lens parser accepting years before 1950 or forgetting aliases, the CSV dropping the collections column, rules lost from a collection, two copies shown as Owned instead of Duplicate, a wishlist car shown as New, a shared typed barcode guessed, the collision check dropped, a malformed collection that throws, a manual collection joining by itself, the owned count ignoring quantity, a Change that edits the wrong field, any year accepted), requires the unit tests to fail each time, and restores the code. Four more were done by hand against the browser tests: Copy Photo shown when the browser cannot copy (its browser test fails), a Change that does not update the chips (its browser test fails), the offline cache lookup without `ignoreVary` (offline test fails) and the label check removed (tampered-label browser test fails). All were caught, then put back.

## Deploy to GitHub Pages

The CI workflow ends with two jobs that run only on a push to `main`, after the lint/unit/scanner-set job and both browser jobs pass:

- **`pages-gate`** (permissions: `contents: read`, `pages: read`) runs `scripts/pages-gate.mjs`, which asks the Pages API whether Pages is on with Source = GitHub Actions. 404 (not enabled) or a branch source: it prints a notice ("Pages is not enabled: owner must set Settings > Pages > Source to GitHub Actions") and writes `enabled=false`, so the deploy is skipped and CI stays green. Any other answer fails the job, so a real problem is never hidden. Only the repository owner can enable Pages; the workflow never changes settings.
- **`deploy`** (the only job with `pages: write` and `id-token: write`) builds, uploads `dist` with `upload-pages-artifact` and publishes with `deploy-pages`.

The build uses Vite `base: './'`, so the same files work at the site address `https://rizvihiqrar.github.io/pocket-fleet-web/`. The service worker registers as `./sw.js` (scope is the sub-path), the manifest uses `start_url` and `scope` of `./`, and the OCR files are found relative to the page. `tests/subpath` (`npm run test:subpath`) serves `dist` at `/pocket-fleet-web/` with `scripts/serve-subpath.mjs` and checks the service worker scope, manifest URLs, that nothing returns an error, and the offline text scan, on both browsers (run in CI in the browser jobs).

## CI

`.github/workflows/ci.yml` (ready for when the repository exists): lint, wording check, unit tests and the scanner set; browser tests on Chromium and Firefox in a matrix; and on pull requests a burn-in that repeats every browser test three times with `failOnFlakyTests` on. Playwright is configured with no retries.

## Design rules

Roboto (bundled). Title Case headings and buttons. Primary button first, Cancel second. Coral accent (`#d97757` in dark, `#A94D2B` in light), dark canvas `#0e1013`, cards `#15181d`, hairlines `#232832`. Light and dark follow the system and can be switched (remembered). Targets at least 44 px. Never colour alone: every status has an icon and words. Reduced motion respected. Canadian spelling. Visible text avoids words that read as fake; `npm run check:wording` enforces it.

## Limits and decisions

- Scanning approach (decided with the owner): photo plus card text and barcode, all on device. The app makes no Google Lens or other outside call, since none offers a public API a web app can call. Lens is a manual handoff: the person copies the photo, opens Lens in another tab, and pastes the title back. The app never uploads the photo.
- The starter catalogue is real model names with sample numbers; none of it is scraped or copied from a database.
- The live camera needs https (or localhost); the file chooser works anywhere.
- OCR quality on shiny, curved real cards is unmeasured. The app is built to say Not Sure rather than guess.
- No price or rarity lookup (idea A592 is separate and not built here).
