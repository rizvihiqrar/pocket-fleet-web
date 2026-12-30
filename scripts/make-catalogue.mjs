// Builds data/starter-catalogue.json: about 20 real Hot Wheels model names as SAMPLE entries.
// Toy numbers, series, years and barcodes below are sample values in the right format,
// not checked against real cards. Replace them with what is printed on your own cards.
import { writeFileSync } from 'node:fs';

function upcA(body11) {
  const d = body11.split('').map(Number);
  const odd = d.filter((_, i) => i % 2 === 0).reduce((a, b) => a + b, 0);
  const even = d.filter((_, i) => i % 2 === 1).reduce((a, b) => a + b, 0);
  return body11 + String((10 - ((odd * 3 + even) % 10)) % 10);
}

const rows = [
  ['Twin Mill', 'Sample Series A', 2024, 'HCT05', 'Orange'],
  ['Bone Shaker', 'Sample Series A', 2024, 'HCT12', 'Black'],
  ['Deora II', 'Sample Series A', 2023, 'HCT27', 'Blue'],
  ['Rodger Dodger', 'Sample Series A', 2023, 'HCT34', 'Red'],
  ['Sharkruiser', 'Sample Series A', 2022, 'HCT46', 'Teal'],
  ['Rip Rod', 'Sample Series B', 2022, 'HDC08', 'Yellow'],
  ["'67 Camaro", 'Sample Series B', 2024, 'HDC15', 'Green'],
  ["'55 Chevy Bel Air Gasser", 'Sample Series B', 2023, 'HDC23', 'Turquoise'],
  ['Nissan Skyline GT-R (BNR34)', 'Sample Series B', 2024, 'HDC31', 'Silver'],
  ['Volkswagen Beetle', 'Sample Series B', 2021, 'HDC42', 'White'],
  ["'71 Datsun 510", 'Sample Series C', 2024, 'HKG19', 'Blue'],
  ['Mazda RX-7', 'Sample Series C', 2023, 'HKG26', 'Red'],
  ['Porsche 911 GT3', 'Sample Series C', 2023, 'HKG33', 'Orange'],
  ['Lamborghini Countach', 'Sample Series C', 2022, 'HKG47', 'Yellow'],
  ['Ford Mustang', 'Sample Series C', 2021, 'HKG58', 'Black'],
  ['Honda Civic Si', 'Sample Series D', 2024, 'JBR14', 'Grey'],
  ['Toyota Supra', 'Sample Series D', 2023, 'JBR22', 'Purple'],
  ['Corvette Stingray', 'Sample Series D', 2022, 'JBR36', 'Red'],
  ['Fiat 500', 'Sample Series D', 2021, 'JBR41', 'Mint'],
  ['Dodge Charger', 'Sample Series D', 2020, 'JBR59', 'Black'],
];

const cars = rows.map(([name, series, year, toyNumber, colour], i) => ({
  id: `sample-${String(i + 1).padStart(2, '0')}`,
  name,
  series,
  year,
  toyNumber,
  barcode: upcA(`09999${String(i + 1).padStart(2, '0')}0000`.slice(0, 11)),
  colour,
  treasureHunt: 'none',
  status: 'none',
  quantity: 0,
  notes: 'Sample entry, add your own',
}));

writeFileSync('data/starter-catalogue.json', JSON.stringify({
  note: 'Sample entries, add your own. Real model names; toy numbers, series, years and barcodes are sample values, not checked against real cards. Not affiliated with Mattel.',
  cars,
}, null, 2) + '\n');
console.log(cars.length, 'sample entries written');
