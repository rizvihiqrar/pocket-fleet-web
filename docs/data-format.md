# Pocket Fleet data format

> The web app and the Expo app use the same backup `format` id, `pocket-fleet-backup`, and the same fields, so a backup from one opens in the other.

The web app (`pocket-fleet-web`) and the Expo app share this format, so a backup from one opens in the other.

## Car fields

| Field | Meaning | Values |
| --- | --- | --- |
| `id` | Stable library id. The QR label holds it. Never changes. | text |
| `name` | What you call it. The only required field. | text |
| `series` | Series printed on the card | text |
| `year` | Release year of the toy (the series year) | text |
| `toyNumber` | Code on the card, like HCT05 | upper case text |
| `barcode` | Package barcode digits | digits |
| `colour` | Colour of the toy | text, like Silver |
| `treasureHunt` | `none`, `th`, `sth` | |
| `status` | `none` (not owned), `owned`, `wishlist` | |
| `quantity` | Copies owned | whole number |
| `notes` | Free text | |
| `make` | Make of the real car | text, like Toyota |
| `model` | Model of the real car | text, like Corolla |
| `modelYear` | Year of the real car | text, like 1989 |
| `line` | `Hot Wheels`, `Matchbox`, `Other` (default Hot Wheels) | |
| `vehicleType` | `car`, `truck`, `van`, `bike`, `other` (default car) | |
| `condition` | `carded`, `opened`, `loose`, `damaged`, or blank | |
| `dateAcquired` | When you got it | `YYYY-MM-DD` or blank |
| `price` | Price paid, optional | text, like 3.50 |
| `tags` | Free words | list; in CSV joined with `; ` |
| `dateAdded` | When it was added to the library (sets "Date Added" sorting) | `YYYY-MM-DD` |

Why the extra fields: `make`, `model`, `modelYear` and `colour` are what you actually say about a car ("silver 1989 Toyota Corolla") and what collections sort by. `line`, `vehicleType` and `condition` separate Matchbox from Hot Wheels, trucks from cars and carded from loose. `dateAcquired`, `price` and `tags` are optional and cost nothing when left blank. `dateAdded` is automatic, no typing. Nothing else was added.

## CSV

Columns, in this order (the first eleven are the original format, so older files import; missing columns get defaults):

`id,name,series,year,toyNumber,barcode,colour,treasureHunt,status,quantity,notes,make,model,modelYear,line,vehicleType,condition,dateAcquired,price,tags,dateAdded,collections`

Quoting follows RFC 4180. `collections` holds the names of the manual collections the car is in, joined with `; `. Importing creates or reuses manual collections by name (case does not matter). Automatic-collection rules are not in the CSV.

## JSON backup (the complete one)

The `format` value is `pocket-fleet-backup`. The old working-name id is not accepted.

```json
{
  "format": "pocket-fleet-backup",
  "version": 1,
  "exportedAt": "2026-12-30T12:00:00.000Z",
  "cars": [ { "id": "...", "name": "...", "tags": ["jdm"] } ],
  "collections": [
    { "id": "col1", "name": "Garage", "kind": "manual", "carIds": ["c1"], "rules": [], "match": "all" },
    { "id": "col2", "name": "Silver Toyotas", "kind": "auto", "carIds": [], "match": "all",
      "rules": [ { "field": "make", "op": "is", "value": "Toyota", "value2": "" },
                 { "field": "colour", "op": "is", "value": "Silver", "value2": "" } ] }
  ],
  "dismissedSuggestions": ["make:toyota"]
}
```

Import merges by id (imported wins) and never deletes.

## Collections

- **Manual:** `carIds` holds the members. A car can be in many collections.
- **Automatic:** `rules` and `match` (`all` or `any`). Members are computed, never stored, so new cars join by themselves.
- Rule `field`: `colour`, `make`, `model`, `modelYear`, `year`, `line`, `vehicleType`, `series`, `condition`, `tag`.
- Rule `op`: `is` (any field; case does not matter; `tag` tests the tag list), `contains` (`model` only), `between` (`modelYear` and `year` only; `value` and `value2`, either order, inclusive).
- An empty value matches nothing; a car with a blank year is never "between"; an automatic collection with no rules has no cars.

## Suggestions

When three or more cars share a `make`, `colour` or `modelYear` (compared without case) the app offers "Create A Toyota Collection". The key is `field:lowercasevalue` (for example `make:toyota`). Dismissed keys are stored in `dismissedSuggestions` and never offered again. A single-rule automatic collection `field is value` also hides the offer.

## Pasting a Lens answer

Parser rules (deterministic, no network): year is a whole number 1950 to the current year; make is the longest match from a built-in list (with aliases such as VW, Chevy, Merc); colours are built-in words (grey and gray read as Grey; the first becomes `colour`); `Hot Wheels` or `Matchbox` in the title sets `line`; filler words (diecast, 1:64, model, toy, car...) are dropped; whatever remains is `model`, keeping digits and capitals (RX-7). The app shows its guess and nothing is saved until the person confirms.
