// Turns what the scan found (QR label text, barcode digits, OCR text) into one answer.
// Rule: it never guesses silently. A weak signal gives "not-sure" with suggestions, and the
// person always confirms or corrects in the app.
import { parseLabel } from './label.js';
import { parseCardText, editDistance } from './ocr-parse.js';

const last12 = (s) => String(s).replace(/\D/g, '').slice(-12);

const wordsOf = (s) => s.toLowerCase().replace(/[^a-z0-9' ]+/g, ' ').split(/\s+/).filter(Boolean);

// Every meaningful word of `phrase` appears in the card words (one slip allowed in longer words).
function phraseHit(phrase, cardWords) {
  const words = wordsOf(phrase);
  const needed = words.filter((w) => w.length > 2);
  const use = needed.length ? needed : words;
  if (!use.length) return false;
  return use.every((w) => cardWords.some((t) => t === w || (w.length >= 5 && t.length >= 4 && editDistance(t, w) <= 1)));
}
// How much of the name was read: the share of its words found (one or two slips allowed in
// longer words), and whether a word of five or more letters was among them.
function nameScore(car, parsed) {
  const words = wordsOf(car.name).filter((w) => w.length > 2);
  if (!words.length) return { frac: 0, strong: false };
  let hits = 0;
  let strong = false;
  for (const w of words) {
    const slack = w.length >= 7 ? 2 : w.length >= 5 ? 1 : 0;
    if (parsed.words.some((t) => t === w || (slack && t.length >= 4 && editDistance(t, w) <= slack))) {
      hits++;
      if (w.replace(/[^a-z]/g, '').length >= 5) strong = true;
    }
  }
  return { frac: hits / words.length, strong };
}
const nameHit = (car, parsed) => phraseHit(car.name, parsed.words);
const seriesHit = (car, parsed) => Boolean(car.series) && phraseHit(car.series, parsed.words);

const notSure = (reason, candidates = []) => ({ outcome: 'not-sure', car: null, via: null, confidence: 'none', reason, candidates: candidates.slice(0, 5) });
const match = (car, via, confidence, reason) => ({ outcome: 'match', car, via, confidence, reason, candidates: [] });

export function matchScan({ codes = [], ocrText = '' }, cars) {
  let labelProblem = null;

  // 1. Our own QR labels: exact id match.
  for (const code of codes) {
    if (!String(code.text).startsWith('hwk:')) continue;
    const p = parseLabel(code.text);
    if (!p.ok) { labelProblem = 'This label looks damaged or altered, so it is not trusted.'; continue; }
    const car = cars.find((c) => c.id === p.id);
    if (car) return match(car, 'label', 'exact', 'Matched by its Pocket Fleet QR label.');
    labelProblem = 'This is a Pocket Fleet label, but no car in this library has that id.';
  }
  if (labelProblem) return notSure(labelProblem);

  const parsed = parseCardText(ocrText);

  // 2. Package barcode: not unique per car, so several cars can share it.
  const digits = [...codes.filter((c) => !String(c.text).startsWith('hwk:')).map((c) => c.text), ...parsed.barcodes].map(last12).filter((d) => d.length === 12);
  let pool = [];
  for (const d of digits) pool = pool.concat(cars.filter((c) => c.barcode && last12(c.barcode) === d));
  pool = [...new Set(pool)];
  if (pool.length === 1) return match(pool[0], 'barcode', 'high', 'Matched by the package barcode.');

  // 3. Toy number printed on the card.
  const exact = [];
  const near = [];
  for (const tn of parsed.toyNumbers) {
    for (const c of cars) {
      if (!c.toyNumber) continue;
      const d = editDistance(tn, c.toyNumber);
      if (d === 0) exact.push(c);
      else if (d <= 2) near.push(c);
    }
  }
  const exactSet = [...new Set(exact)];
  const scope = pool.length ? exactSet.filter((c) => pool.includes(c)) : exactSet;
  if (scope.length === 1) return match(scope[0], 'toy-number', 'high', 'Matched by the toy number printed on the card.');
  if (scope.length > 1) return notSure('Several cars share that toy number.', scope);

  const nearSet = [...new Set(near)];
  const supported = nearSet.filter((c) => nameHit(c, parsed));
  if (supported.length === 1) return match(supported[0], 'toy-number+name', 'medium', 'The toy number is a character or two off, but the name on the card agrees.');

  // The name and the series printed together are strong enough, once, to name one car.
  const both = cars.filter((c) => nameHit(c, parsed) && seriesHit(c, parsed));
  if (both.length === 1) return match(both[0], 'name+series', 'medium', 'Matched by the name and series printed on the card.');

  // One clear name on its own (long enough not to be a coincidence) is a medium-confidence match;
  // the app still asks the person to confirm.
  const partial = cars.map((c) => ({ c, s: nameScore(c, parsed) })).filter((x) => x.s.frac >= 0.5 && x.s.strong);
  if (partial.length === 1) return match(partial[0].c, 'name', 'medium', 'Matched by the name on the card only. Please check it.');

  // 4. Name alone is only a suggestion.
  const byName = partial.map((x) => x.c);
  const suggestions = [...new Set([...pool, ...nearSet, ...byName])];
  if (suggestions.length) return notSure('Only a partial read. Check these suggestions.', suggestions);
  return notSure(ocrText.trim() || digits.length || codes.length ? 'Nothing here matches a car in your library.' : 'Could not read a code or text. Try better light or a flatter angle.');
}
