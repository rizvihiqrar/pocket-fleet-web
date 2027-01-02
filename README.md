<p align="center"><a href="docs/assets/banner.svg"><img src="docs/assets/banner.svg" alt="Pocket Fleet: an unofficial Hot Wheels collection keeper with an offline photo scan" width="100%"></a></p>

# Pocket Fleet: A Hot Wheels Collection Keeper (Unofficial)

Pocket Fleet keeps a Hot Wheels collection on your phone: what you own, what you want, what you have twice, what is missing from each series, and your own collections ("Silver Toyotas", "Old Chevys"). It works with Hot Wheels, Matchbox and other 1:64 brands. Capture a card (or scan a QR label you printed), and it matches it to your library and says **Owned**, **Duplicate**, **Wishlist**, or **New** in red, amber, or green, then shows where a new car would sort. It runs in the browser, works with no signal, and the app itself uploads nothing.

**[Technical guide →](TECHNICAL.md)**  ·  **[Live demo →](https://rizvihiqrar.github.io/pocket-fleet-web/)**

> Personal project, built in the open. Unofficial fan project. This is the web version (`pocket-fleet-web`). Not affiliated with Mattel. Hot Wheels and Matchbox are trademarks of their owners.

<p align="center"><a href="docs/assets/scan-duplicate-red.png"><img src="docs/assets/scan-duplicate-red.png" alt="The Scan screen: a red Duplicate banner with Owned x2 for a scanned car, and the Auto-Sort Preview chips for Series, Year, Colour, and Format" width="320"></a></p>

*The Scan screen on a phone: red for a car you own twice, with the Auto-Sort Preview below. The words and the icon say the same thing, so colour is never the only signal.*

## Put It On Your iPhone Home Screen

1. Open [https://rizvihiqrar.github.io/pocket-fleet-web/](https://rizvihiqrar.github.io/pocket-fleet-web/) in **Safari** on the iPhone (it must be Safari for this).
2. Wait for the page to finish loading once, with signal, so the app can store itself for offline use.
3. Tap the **Share** button, then **Add to Home Screen**, then **Add**.
4. Open it from the new icon. It now works with no signal, and the live camera works because the page is on https.

On Android, open the same address in Chrome, then use the menu and **Install app**. Everything you add is stored only on that phone.

Sibling project: the same app built with Expo (React Native) is at [rizvihiqrar/pocket-fleet](https://github.com/rizvihiqrar/pocket-fleet); both use the same backup format.

## Install

```bash
npm install
npm run dev
```

Open the address it prints on your phone (same Wi-Fi). See the phone steps in [TECHNICAL.md](TECHNICAL.md#run-it-on-your-phone).

## Quick start

1. The app opens on **Scan**. Open **Library** and press **Load Sample Entries** to try it, or **Add Car** (only the name is needed; the rest sits under **More Details**). The bar has three places: **Scan**, **Library**, and **More** (Collections, Series, Labels, and Data).
2. Back on **Scan**, step 1 **Capture**: press **Take Or Choose Photo**, or type a barcode, toy number, or name under it.
3. Step 2 **Match**: **New** is green, **Wishlist** is amber, and **Owned** or **Duplicate** (two or more copies, shown as **Owned x2**) is red. If it is unsure it says **Not Sure** and asks you.
4. Step 3 **Auto-Sort**: check the Series, Year, Colour, and Format chips and the automatic collections the car would join. Press **Change** on a chip to edit it, then save.

## At a glance

- **Library:** own, want (wishlist), duplicates, treasure hunt (TH) and super treasure hunt (STH) flags, a photo for every car, and the details you say out loud: colour, make, model, model year ("silver 1989 Toyota Corolla").
- **Collections:** make your own (tick cars in), or make automatic ones from rules (make is Toyota, year between 1980 and 1989...) that fill themselves. Suggestions appear after three cars share a make, colour or year.
- **Group and sort:** by colour, make, model, year, series, line, vehicle type, condition or date added, on top of the Owned, Wishlist, Duplicates, TH, STH and Missing filters.
- **Google Lens handoff (manual):** Pocket Fleet cannot send a photo to Lens or read what Lens finds (Lens has no public API and cannot be embedded). Copy the photo, open Lens in a new tab, paste the title it gives, and the app suggests the fields for you to confirm. Lens is a separate Google service: the photo leaves your device only if you give it to Lens yourself.
- **Auto-Sort Preview:** before you save, chips show the Series, Year, Colour, and Format a car would sort under, and the automatic collections it would join. **Change** edits one chip at once. If two automatic collections claim the same car, a short note says so; nothing is blocked.
- **Series:** what you own and what is still missing from each series.
- **Quick Verdict:** a switch on the Scan screen for a card on the peg in a shop. It makes the Owned, Duplicate, Wishlist, or New answer bigger and the buttons shorter. It is off at first and is remembered on this device. (It replaces the old Shop Trip tab, and the old `#/shop` address still opens Scan with the switch on.)
- **Keeper labels:** print a QR label for any car, so loose cars (which have no barcode) can be scanned too.
- **Three ways to recognise a car:** the QR label first, then the package barcode, then the toy number, name and series printed on the card.
- **Never guesses silently:** a weak read says **Not Sure** and offers suggestions and a manual search. You always confirm.
- **Works offline:** installable web app; the text reader and barcode reader are bundled, no CDN.
- **Private:** no accounts, and the app uploads nothing and calls no outside service. The optional Google Lens step is yours to do in a separate tab.
- **CSV in and out:** keep your library as a file; car ids are in the file, so printed labels still match after a restore.
- **Calm navigation:** three places in the bar (Scan, Library, More) and a theme button, on one row from a phone to a wide screen. The More list works with a keyboard and a screen reader.
- **Accessible:** light and dark, keyboard friendly, 44 pixel targets, reduced motion respected, axe clean.
- **Tested:** unit tests, browser tests on Chromium and Firefox, and a scanner test set with a 90 percent bar.

## Collections

<p align="center"><a href="docs/assets/collections.png"><img src="docs/assets/collections.png" alt="The Collections screen with two suggestions, Create A Black Collection and Create A Red Collection" width="260"></a></p>

*Collections, with suggestions after three cars share a colour or make.*

1. Open **Collections** and press **New Collection**.
2. **Manual:** name it, save, then tick cars in from its page, from a car page, or from the library with **Select Cars**.
3. **Automatic:** choose rules (field, test, value) and whether all or any must match. Matching cars, including ones you add later, appear on their own.
4. A car can be in many collections. Deleting a collection never deletes cars.

Backups: **Data** has a complete JSON backup (cars, collections, rules) and a CSV (cars plus manual collection names). The format is in [docs/data-format.md](docs/data-format.md).

## Print Labels

Many loose cars have no barcode, and the barcode on a carded car is the package's, not the car's. So once a car is in the library Pocket Fleet makes its own code: a QR code holding the car's library id.

Print, cut and stick a label on the car's blister card or storage box. Scan it later and the app opens that exact car and shows if you own it.

1. Open **Labels**.
2. Choose all cars, one series or one car, and plain paper or a label sheet (3 across, 66.7 x 25.4 mm).
3. Press **Print Labels**. On a car's own page you can also **Download PNG** for one label.

A label holds the id plus a short check, so a damaged or altered code says **Not Sure** instead of matching the wrong car.

## How Accurate Is The Scan?

| Set | Images | Right | What it means |
| --- | --- | --- | --- |
| Synthetic (in this repo) | 53 | 53 (100 percent), 7 of 7 "not sure" cases right | Rendered cards and labels with blur, rotation, glare, low light and noise. Proves the code runs end to end. **Not a prediction for real photos.** |
| Your real photos | 0 so far | not measured | Add yours below; the same code runs over them and the bar is 90 percent. |

Be careful with the 100 percent: the synthetic images were drawn by the same project, and the matching rules were adjusted while looking at this set. Real cards (curved plastic, shiny foil, odd fonts, busy artwork) will do worse. Until real photos are added, the real-photo accuracy is simply unknown.

## How To Add Your Real Photos

You photograph about 30 of your own cars and cards (poor light, an angle, glare). The harness runs the app's recognition code over them and prints a table.

1. Make the folder `tests/scanner-set/real/images/`.
2. Put your photos there. Name them so you can tell what they are, like `twin-mill-glare.jpg`, `rip-rod-angle.jpg`, `loose-car-label.jpg`.
3. Create `tests/scanner-set/real/answers.json`:

   ```json
   {
     "items": [
       { "file": "images/twin-mill-glare.jpg", "expected": "HCT05", "kind": "real", "note": "card, glare" },
       { "file": "images/unknown-car.jpg", "expected": "not sure", "kind": "real", "note": "not in my library" }
     ]
   }
   ```

   `expected` is the toy number printed on the card, exactly as in your library, or `not sure` when the photo is too poor or the car is not in your library.
4. Optional: put your own cars in `tests/scanner-set/real/catalogue.json` (same shape as `data/starter-catalogue.json`, from your CSV export). Without it the starter sample entries are used, which will not contain your cars. Do this, or your real photos will all be misses.
5. Run it:

   ```bash
   npm run scanner:test
   ```

6. Read the table. A `MISS` means the app was wrong or said not sure when it should not have. Scoring: `not sure` is right when the answer is `not sure` and a miss otherwise. The run fails below 90 percent.

Real photos stay on your computer unless you commit them: add `tests/scanner-set/real/` to `.gitignore` if you do not want them in the repository.

## Honest Limits

- The 20 starter entries are real model names with **sample** toy numbers, series, years and barcodes. They are not checked against real cards. Add your own cars with what is printed on yours.
- OCR on a curved, shiny card is the weakest link. When the text is poor the app says **Not Sure**.
- It does not look anything up online and has no prices. Everything is what you put in.

## Turn On Pages (owner only)

The deploy job only runs once GitHub Pages is on: **Settings, Pages, Source = GitHub Actions**. Until then it says so in a notice and skips, and CI stays green. Nothing else is needed; the next push to `main` deploys.

## Links

- [Technical guide](TECHNICAL.md)
- [Data format](docs/data-format.md): how it works, structure, tests, CI.
- [CI workflow](.github/workflows/ci.yml)

*Not affiliated with Mattel.*
