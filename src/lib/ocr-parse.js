// Reads the text OCR found on a card: toy numbers (like HCT05 or J9573), printed barcode digits,
// and words. OCR often swaps look-alike characters, so letters and digits get repaired by position.
const TO_LETTER = { 0: 'O', 1: 'I', 5: 'S', 8: 'B', 2: 'Z', 6: 'G' };
const TO_DIGIT = { O: '0', Q: '0', D: '0', I: '1', L: '1', S: '5', B: '8', Z: '2', G: '6' };

export function repairToken(tok) {
  // Split into a leading letter block (1 to 3) and a digit block (2 to 5).
  const t = tok.toUpperCase().replace(/[^A-Z0-9]/g, '');
  for (let letters = 1; letters <= 3; letters++) {
    const digits = t.length - letters;
    if (digits < 2 || digits > 5) continue;
    const head = [...t.slice(0, letters)].map((ch) => (/\d/.test(ch) ? TO_LETTER[ch] : ch));
    const tail = [...t.slice(letters)].map((ch) => (/\d/.test(ch) ? ch : TO_DIGIT[ch]));
    if (head.every(Boolean) && tail.every(Boolean)) return head.join('') + tail.join('');
  }
  return null;
}

// OCR sometimes doubles a digit (HCT005 for HCT05): offer the version with one repeat removed.
function dropRepeat(t) {
  const m = t.match(/^([A-Z]+\d*?)(\d)\2(\d*)$/);
  return m && m[1].length + m[3].length + 1 >= 4 ? m[1] + m[2] + m[3] : null;
}

export function parseCardText(text) {
  const raw = String(text ?? '');
  const toyNumbers = [];
  for (const tok of raw.split(/[^A-Za-z0-9]+/)) {
    if (tok.length < 4 || tok.length > 8) continue;
    if (!/\d/.test(tok) || !/[A-Za-z]/.test(tok.slice(0, 1)) && !/[A-Za-z]/.test(tok)) continue;
    const fixed = repairToken(tok);
    for (const v of fixed ? [fixed, dropRepeat(fixed)] : []) if (v && !toyNumbers.includes(v)) toyNumbers.push(v);
  }
  const barcodes = [];
  for (const m of raw.replace(/[ -]/g, '').matchAll(/\d{12,13}/g)) barcodes.push(m[0]);
  const words = raw.toLowerCase().replace(/[^a-z0-9' ]+/g, ' ').split(/\s+/).filter(Boolean);
  return { toyNumbers, barcodes, words, normalised: ' ' + words.join(' ') + ' ' };
}

export function editDistance(a, b) {
  const dp = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) dp[0][j] = j;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
  }
  return dp[a.length][b.length];
}
