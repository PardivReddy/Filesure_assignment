import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { searchCompanies } from '../src/search/searchCompanies.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const CSV_PATH = path.resolve(__dirname, '..', 'companies.csv');

function parseCsv(text) {
  const rows = [];
  let row = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    const next = text[i + 1];
    if (inQuotes) {
      if (ch === '"') {
        if (next === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field);
      field = '';
    } else if (ch === '\r' && next === '\n') {
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
      i++;
    } else if (ch === '\n' || ch === '\r') {
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  const headers = rows[0];
  return rows.slice(1).map((fields) => {
    const obj = {};
    for (let i = 0; i < headers.length; i++) obj[headers[i]] = fields[i] ?? '';
    return obj;
  });
}

const companies = parseCsv(fs.readFileSync(CSV_PATH, 'utf8'));

const TEST_CASES = [
  { label: '1. "manthan logistcs" (all 7)', query: 'manthan logistcs' },
  { label: '2. "harborly"', query: 'harborly' },
  { label: '3. "blue peak"', query: 'blue peak' },
  { label: '4. "udayan textiles" (current names first)', query: 'udayan textiles' },
  { label: '5. "evrline foods" (includes Quillon Agro India by old name)', query: 'evrline foods' },
  { label: '6. "u16488 tg1997 ptc100658"', query: 'u16488 tg1997 ptc100658' },
  { label: '7. "pvt ltd" (with active filters -> still 0 + tooBroad)', query: 'pvt ltd', filters: { state: 'Karnataka', status: 'Active' } },
  { label: '8. "xyzzy"', query: 'xyzzy' },
  { label: '9. "ptc" (no company number matches)', query: 'ptc' },
  { label: '10. "" (empty query with state=Telangana, status=Active)', query: '', filters: { state: 'Telangana', status: 'Active' } },
  { label: '11. "Udayan Textiles India" (India names rank first)', query: 'Udayan Textiles India' },
  { label: '12. "Quillon\'s Agro" (straight apostrophe possessive)', query: "Quillon's Agro" },
  { label: '13. "Quillon’s Agro" (curly apostrophe possessive)', query: 'Quillon’s Agro' },
];

for (const tc of TEST_CASES) {
  console.log('\n' + '='.repeat(76));
  console.log(tc.label);
  const res = searchCompanies(companies, tc.query, tc.filters);
  console.log(`Total: ${res.results.length} | tooBroad: ${res.tooBroad}${res.message ? ` | msg: "${res.message}"` : ''}`);

  const limit = tc.query === '' ? 5 : 15;
  for (const r of res.results.slice(0, limit)) {
    const c = r.company;
    const oldPart = c.old_name ? ` | old: "${c.old_name}"` : '';
    console.log(
      `  [T${r.tier}] ${c.company_number} | ${c.name}${oldPart} | ${c.state} | ${c.status}${r.matchReason ? ` -> ${r.matchReason}` : ''}`
    );
  }
  if (res.results.length > limit) {
    console.log(`  ... (${res.results.length - limit} more)`);
  }
}
