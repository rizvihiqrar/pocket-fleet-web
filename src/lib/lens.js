// Reads a title pasted from Google Lens, like "silver 1989 Toyota Corolla", into fields.
// Deterministic: a built-in list of makes and colours, a year from 1950 to this year, and the rest
// becomes the model. It only suggests; the person confirms or edits before anything is saved.
const MAKES = ['Alfa Romeo', 'Aston Martin', 'Audi', 'Austin', 'Bentley', 'BMW', 'Bugatti', 'Buick', 'Cadillac', 'Chevrolet', 'Chrysler', 'Citroen', 'Datsun', 'Dodge', 'Ferrari', 'Fiat', 'Ford', 'Honda', 'Hummer', 'Hyundai', 'Infiniti', 'Jaguar', 'Jeep', 'Kia', 'Lamborghini', 'Land Rover', 'Lexus', 'Lincoln', 'Lotus', 'Maserati', 'Mazda', 'McLaren', 'Mercedes-Benz', 'Mercury', 'Mini', 'Mitsubishi', 'Nissan', 'Oldsmobile', 'Opel', 'Pagani', 'Peugeot', 'Plymouth', 'Pontiac', 'Porsche', 'Ram', 'Renault', 'Rolls-Royce', 'Saab', 'Scion', 'Shelby', 'Subaru', 'Suzuki', 'Tesla', 'Toyota', 'Volkswagen', 'Volvo'];
const MAKE_ALIASES = { vw: 'Volkswagen', chevy: 'Chevrolet', merc: 'Mercedes-Benz', mercedes: 'Mercedes-Benz', benz: 'Mercedes-Benz', landrover: 'Land Rover', rollsroyce: 'Rolls-Royce', alfa: 'Alfa Romeo' };
const COLOURS = ['silver', 'grey', 'gray', 'black', 'white', 'red', 'blue', 'green', 'yellow', 'orange', 'purple', 'pink', 'brown', 'gold', 'bronze', 'teal', 'turquoise', 'tan', 'beige', 'maroon', 'burgundy', 'cyan', 'lime', 'copper', 'navy', 'cream'];
const FILLER = new Set(['diecast', 'die-cast', 'die', 'cast', 'hot', 'wheels', 'hotwheels', 'matchbox', 'scale', 'model', 'toy', 'car', 'mainline', 'by', 'mattel', 'the', 'a', 'an', 'and', 'with', 'in', 'of', '1:64', '164', 'miniature', 'collectible', 'vehicle']);

const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const titleWord = (w) => (/\d/.test(w) || w === w.toUpperCase() ? w.toUpperCase() : w.charAt(0).toUpperCase() + w.slice(1).toLowerCase());

export function parseLensTitle(text, now = new Date()) {
  let rest = ` ${String(text ?? '').replace(/[|,;()\u2013\u2014]/g, ' ').replace(/\s+/g, ' ').trim()} `;
  const found = { colours: [] };
  if (rest.trim() === '') return found;

  // Line, when the title names it.
  const line = /\bhot\s*wheels\b/i.test(rest) ? 'Hot Wheels' : /\bmatchbox\b/i.test(rest) ? 'Matchbox' : '';
  if (line) found.line = line;

  // Year: 1950 up to this year, as a whole number.
  const max = now.getFullYear();
  const years = [...rest.matchAll(/(?<![\w:.-])(19\d\d|20\d\d)(?![\w:.-])/g)].map((m) => Number(m[1])).filter((y) => y >= 1950 && y <= max);
  if (years.length) {
    found.modelYear = String(years[0]);
    rest = rest.replace(new RegExp(`(?<![\\w:.-])${years[0]}(?![\\w:.-])`), ' ');
  }

  // Make: longest known name first, then short aliases.
  const sorted = [...MAKES].sort((a, b) => b.length - a.length);
  for (const mk of sorted) {
    const re = new RegExp(`(?<![\\w-])${escapeRe(mk).replace(/ /g, '[\\s-]?')}(?![\\w-])`, 'i');
    if (re.test(rest)) { found.make = mk; rest = rest.replace(re, ' '); break; }
  }
  if (!found.make) {
    for (const [alias, mk] of Object.entries(MAKE_ALIASES)) {
      const re = new RegExp(`(?<![\\w-])${alias}(?![\\w-])`, 'i');
      if (re.test(rest)) { found.make = mk; rest = rest.replace(re, ' '); break; }
    }
  }

  // Colours: every colour word, in order, first one wins; "grey" and "gray" read as Grey.
  const words = rest.trim().split(/\s+/).filter(Boolean);
  const modelWords = [];
  for (const w of words) {
    const lw = w.toLowerCase();
    if (COLOURS.includes(lw)) {
      const name = lw === 'gray' ? 'Grey' : lw.charAt(0).toUpperCase() + lw.slice(1);
      if (!found.colours.includes(name)) found.colours.push(name);
    } else if (!FILLER.has(lw) && /[a-z0-9]/.test(lw)) modelWords.push(w);
  }
  if (found.colours.length) found.colour = found.colours[0];
  const model = modelWords.map(titleWord).join(' ').trim();
  if (model) found.model = model;
  return found;
}
