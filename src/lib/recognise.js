// The whole scan, in one place, used by the app and by the test harness.
// engines = { codes(image) -> [{format,text}], ocr(image) -> string }
import { matchScan } from './matcher.js';

export async function recognise(image, cars, engines) {
  const codes = await engines.codes(image);
  const first = matchScan({ codes }, cars);
  const hadLabel = codes.some((c) => String(c.text).startsWith('hwk:'));
  if (first.outcome === 'match' || hadLabel) return { ...first, codes, ocrText: '' };

  let ocrText = '';
  try {
    ocrText = await engines.ocr(image);
  } catch (err) {
    return { ...matchScan({ codes }, cars), codes, ocrText, error: String(err?.message || err) };
  }
  return { ...matchScan({ codes, ocrText }, cars), codes, ocrText };
}

// The answer string the test harness compares: a toy number, or 'not sure'.
export function answerOf(result) {
  return result.outcome === 'match' ? result.car.toyNumber : 'not sure';
}
