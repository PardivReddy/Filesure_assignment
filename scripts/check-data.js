'use strict';

const fs = require('fs');
const path = require('path');

const CSV_PATH = path.resolve(__dirname, '..', 'companies.csv');
const MAX_EXAMPLES = 5;

/**
 * Parse a CSV string into rows of fields, tracking any quote/format issues.
 */
function parseCSV(text) {
  const rows = [];
  const parseErrors = [];
  let row = [];
  let field = '';
  let inQuotes = false;
  let lineNum = 1;
  let rowStartLine = 1;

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
        if (ch === '\n') lineNum++;
        field += ch;
      }
    } else {
      if (ch === '"') {
        if (field.length > 0) {
          parseErrors.push({ line: rowStartLine, reason: 'Quote appeared mid-unquoted field' });
        }
        inQuotes = true;
      } else if (ch === ',') {
        row.push(field);
        field = '';
      } else if (ch === '\r' && next === '\n') {
        row.push(field);
        rows.push({ line: rowStartLine, fields: row });
        row = [];
        field = '';
        i++;
        lineNum++;
        rowStartLine = lineNum;
      } else if (ch === '\n' || ch === '\r') {
        row.push(field);
        rows.push({ line: rowStartLine, fields: row });
        row = [];
        field = '';
        lineNum++;
        rowStartLine = lineNum;
      } else {
        field += ch;
      }
    }
  }

  if (inQuotes) {
    parseErrors.push({ line: rowStartLine, reason: 'Unclosed quote at end of file' });
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push({ line: rowStartLine, fields: row });
  }

  return { rows, parseErrors };
}

function normalizeNameForDupCheck(name) {
  return name
    .toLowerCase()
    .replace(/\(\s*india\s*\)/g, ' ')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\b(private|pvt|limited|ltd|india)\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function isValidISODate(str) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(str)) return false;
  const [y, m, d] = str.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return (
    dt.getUTCFullYear() === y &&
    dt.getUTCMonth() === m - 1 &&
    dt.getUTCDate() === d
  );
}

// Standard Indian RoC 2-letter state/UT codes used in CIN (positions 6-7)
const STATE_TO_CIN_CODES = {
  'andaman and nicobar islands': ['AN'],
  'andhra pradesh': ['AP'],
  'arunachal pradesh': ['AR'],
  'assam': ['AS'],
  'bihar': ['BR'],
  'chandigarh': ['CH'],
  'chhattisgarh': ['CT', 'CG'],
  'dadra and nagar haveli': ['DN'],
  'daman and diu': ['DD'],
  'delhi': ['DL'],
  'nct of delhi': ['DL'],
  'goa': ['GA'],
  'gujarat': ['GJ'],
  'haryana': ['HR'],
  'himachal pradesh': ['HP'],
  'jammu and kashmir': ['JK'],
  'jharkhand': ['JH'],
  'karnataka': ['KA'],
  'kerala': ['KL'],
  'ladakh': ['LA'],
  'lakshadweep': ['LD'],
  'madhya pradesh': ['MP'],
  'maharashtra': ['MH'],
  'manipur': ['MN'],
  'meghalaya': ['ML'],
  'mizoram': ['MZ'],
  'nagaland': ['NL'],
  'odisha': ['OR', 'OD'],
  'orissa': ['OR'],
  'puducherry': ['PY'],
  'pondicherry': ['PY'],
  'punjab': ['PB'],
  'rajasthan': ['RJ'],
  'sikkim': ['SK'],
  'tamil nadu': ['TN'],
  'telangana': ['TG', 'TS'],
  'tripura': ['TR'],
  'uttar pradesh': ['UP'],
  'uttarakhand': ['UR', 'UT', 'UK'],
  'west bengal': ['WB'],
};

function formatRow(r) {
  return `line ${r._line}: [${r.company_number}] "${r.name}" | old="${r.old_name}" | state="${r.state}" | inc="${r.incorporated}" | status="${r.status}" | cap="${r.paid_up_capital_inr}"`;
}

function printSection(title) {
  console.log('\n' + '='.repeat(70));
  console.log(title);
  console.log('='.repeat(70));
}

function main() {
  const raw = fs.readFileSync(CSV_PATH, 'utf8');
  const { rows: rawRows, parseErrors } = parseCSV(raw);

  if (rawRows.length === 0) {
    console.log('CSV is empty.');
    return;
  }

  const headers = rawRows[0].fields;
  const dataRawRows = rawRows.slice(1);

  // 1. Row count, columns and badly formed rows
  printSection('1. ROW COUNT, COLUMNS & BADLY FORMED ROWS');
  console.log(`Header columns (${headers.length}): ${headers.join(', ')}`);
  console.log(`Total data rows (excluding header): ${dataRawRows.length}`);
  console.log(`CSV quote/syntax parse errors: ${parseErrors.length}`);
  for (const err of parseErrors.slice(0, MAX_EXAMPLES)) {
    console.log(`  - line ${err.line}: ${err.reason}`);
  }

  const badlyFormed = [];
  const records = [];

  for (const r of dataRawRows) {
    if (r.fields.length !== headers.length) {
      badlyFormed.push({ line: r.line, count: r.fields.length, fields: r.fields });
    } else {
      const obj = { _line: r.line };
      for (let i = 0; i < headers.length; i++) {
        obj[headers[i]] = r.fields[i];
      }
      records.push(obj);
    }
  }

  console.log(`Badly formed rows (column count != ${headers.length}): ${badlyFormed.length}`);
  for (const b of badlyFormed.slice(0, MAX_EXAMPLES)) {
    console.log(`  - line ${b.line} (${b.count} cols): ${JSON.stringify(b.fields)}`);
  }

  // 2. Missing values per column
  printSection('2. MISSING VALUES PER COLUMN');
  for (const col of headers) {
    const missing = records.filter((r) => (r[col] ?? '').trim() === '');
    console.log(`  ${col}: ${missing.length} missing/blank`);
    if (missing.length > 0 && col !== 'old_name') {
      for (const m of missing.slice(0, MAX_EXAMPLES)) {
        console.log(`    e.g. ${formatRow(m)}`);
      }
    }
  }

  // 3. Distinct state and status with counts
  printSection('3. DISTINCT STATE & STATUS COUNTS');
  const stateCounts = new Map();
  const statusCounts = new Map();
  for (const r of records) {
    stateCounts.set(r.state, (stateCounts.get(r.state) || 0) + 1);
    statusCounts.set(r.status, (statusCounts.get(r.status) || 0) + 1);
  }

  console.log(`Distinct states (${stateCounts.size}):`);
  for (const [val, cnt] of [...stateCounts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))) {
    console.log(`  ${JSON.stringify(val)}: ${cnt}`);
  }

  console.log(`\nDistinct statuses (${statusCounts.size}):`);
  for (const [val, cnt] of [...statusCounts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))) {
    console.log(`  ${JSON.stringify(val)}: ${cnt}`);
  }

  // 4. Duplicate company numbers
  printSection('4. DUPLICATE COMPANY NUMBERS');
  const byCinExact = new Map();
  const byCinNorm = new Map();
  for (const r of records) {
    const exact = r.company_number;
    const norm = r.company_number.trim().toUpperCase();
    if (!byCinExact.has(exact)) byCinExact.set(exact, []);
    byCinExact.get(exact).push(r);
    if (!byCinNorm.has(norm)) byCinNorm.set(norm, []);
    byCinNorm.get(norm).push(r);
  }
  const dupCinExact = [...byCinExact.entries()].filter(([, list]) => list.length > 1);
  const dupCinNorm = [...byCinNorm.entries()].filter(([, list]) => list.length > 1);
  console.log(`Exact duplicate company_number groups: ${dupCinExact.length}`);
  console.log(`Normalized (trim+upper) duplicate company_number groups: ${dupCinNorm.length}`);
  for (const [cin, list] of dupCinNorm.slice(0, MAX_EXAMPLES)) {
    console.log(`  Group "${cin}" (${list.length} rows):`);
    for (const item of list) console.log(`    ${formatRow(item)}`);
  }

  // 5. Duplicate names: exact & normalized
  printSection('5. DUPLICATE NAMES (EXACT & NORMALIZED)');
  const byNameExact = new Map();
  const byNameNorm = new Map();
  for (const r of records) {
    const exact = r.name;
    const norm = normalizeNameForDupCheck(r.name);
    if (!byNameExact.has(exact)) byNameExact.set(exact, []);
    byNameExact.get(exact).push(r);
    if (!byNameNorm.has(norm)) byNameNorm.set(norm, []);
    byNameNorm.get(norm).push(r);
  }

  const dupNameExact = [...byNameExact.entries()].filter(([k, list]) => k !== '' && list.length > 1);
  const dupNameNorm = [...byNameNorm.entries()].filter(([k, list]) => k !== '' && list.length > 1);

  console.log(`Exact duplicate name groups: ${dupNameExact.length}`);
  for (const [name, list] of dupNameExact.slice(0, MAX_EXAMPLES)) {
    console.log(`  Exact "${name}" (${list.length} rows):`);
    for (const item of list) console.log(`    ${formatRow(item)}`);
  }

  console.log(`\nNormalized duplicate name groups (ignoring case, punctuation, Pvt/Private, Ltd/Limited, (India)/India): ${dupNameNorm.length}`);
  for (const [norm, list] of dupNameNorm.slice(0, MAX_EXAMPLES)) {
    console.log(`  Normalized "${norm}" (${list.length} rows):`);
    for (const item of list) console.log(`    ${formatRow(item)}`);
  }

  // 6. Names that are also another company's old_name
  printSection("6. NAMES THAT ARE ALSO ANOTHER COMPANY'S OLD_NAME");
  const oldNameExactMap = new Map();
  const oldNameNormMap = new Map();
  for (const r of records) {
    const on = r.old_name.trim();
    if (!on) continue;
    const onLower = on.toLowerCase();
    const onNorm = normalizeNameForDupCheck(on);
    if (!oldNameExactMap.has(onLower)) oldNameExactMap.set(onLower, []);
    oldNameExactMap.get(onLower).push(r);
    if (!oldNameNormMap.has(onNorm)) oldNameNormMap.set(onNorm, []);
    oldNameNormMap.get(onNorm).push(r);
  }

  const nameMatchesOldExact = [];
  const nameMatchesOldNorm = [];
  for (const r of records) {
    const nLower = r.name.trim().toLowerCase();
    if (nLower && oldNameExactMap.has(nLower)) {
      const matches = oldNameExactMap.get(nLower).filter((other) => other._line !== r._line);
      if (matches.length > 0) nameMatchesOldExact.push({ current: r, oldHolders: matches });
    }
    const nNorm = normalizeNameForDupCheck(r.name);
    if (nNorm && oldNameNormMap.has(nNorm)) {
      const matches = oldNameNormMap.get(nNorm).filter((other) => other._line !== r._line);
      if (matches.length > 0) nameMatchesOldNorm.push({ current: r, oldHolders: matches });
    }
  }

  console.log(`Current name == another company's old_name (case-insensitive exact): ${nameMatchesOldExact.length}`);
  for (const m of nameMatchesOldExact.slice(0, MAX_EXAMPLES)) {
    console.log(`  Current: ${formatRow(m.current)}`);
    for (const h of m.oldHolders.slice(0, 2)) {
      console.log(`    -> Old name of: ${formatRow(h)}`);
    }
  }

  console.log(`\nCurrent name == another company's old_name (normalized): ${nameMatchesOldNorm.length}`);
  for (const m of nameMatchesOldNorm.slice(0, MAX_EXAMPLES)) {
    console.log(`  Current: ${formatRow(m.current)}`);
    for (const h of m.oldHolders.slice(0, 2)) {
      console.log(`    -> Old name of: ${formatRow(h)}`);
    }
  }

  // 7. Extra spaces or odd characters
  printSection('7. EXTRA SPACES OR ODD CHARACTERS');
  const leadingTrailing = [];
  const multiSpaces = [];
  const oddChars = [];

  for (const r of records) {
    let hasLT = false;
    let hasMulti = false;
    let hasOdd = false;
    for (const col of headers) {
      const val = r[col];
      if (val !== val.trim()) hasLT = true;
      if (/\s{2,}|\t|\r|\n/.test(val)) hasMulti = true;
      if (/[^\x20-\x7E]/.test(val)) hasOdd = true;
    }
    if (hasLT) leadingTrailing.push(r);
    if (hasMulti) multiSpaces.push(r);
    if (hasOdd) oddChars.push(r);
  }

  console.log(`Rows with leading/trailing whitespace in any field: ${leadingTrailing.length}`);
  for (const r of leadingTrailing.slice(0, MAX_EXAMPLES)) console.log(`  ${formatRow(r)}`);

  console.log(`Rows with multiple consecutive spaces / tabs / newlines: ${multiSpaces.length}`);
  for (const r of multiSpaces.slice(0, MAX_EXAMPLES)) console.log(`  ${formatRow(r)}`);

  console.log(`Rows with non-ASCII / odd characters: ${oddChars.length}`);
  for (const r of oddChars.slice(0, MAX_EXAMPLES)) console.log(`  ${formatRow(r)}`);

  // 8. Invalid or future dates, and zero, negative or non-numeric capital
  printSection('8. DATES & PAID-UP CAPITAL CHECKS');
  const todayISO = new Date().toISOString().slice(0, 10);
  const invalidDates = [];
  const futureDates = [];
  const nonNumericCap = [];
  const zeroCap = [];
  const negativeCap = [];

  for (const r of records) {
    const inc = r.incorporated.trim();
    if (!isValidISODate(inc)) {
      invalidDates.push(r);
    } else if (inc > todayISO) {
      futureDates.push(r);
    }

    const capStr = r.paid_up_capital_inr.trim();
    if (!/^-?\d+(\.\d+)?$/.test(capStr)) {
      nonNumericCap.push(r);
    } else {
      const cap = Number(capStr);
      if (cap === 0) zeroCap.push(r);
      else if (cap < 0) negativeCap.push(r);
    }
  }

  console.log(`Invalid incorporation dates: ${invalidDates.length}`);
  for (const r of invalidDates.slice(0, MAX_EXAMPLES)) console.log(`  ${formatRow(r)}`);

  console.log(`Future incorporation dates (> ${todayISO}): ${futureDates.length}`);
  for (const r of futureDates.slice(0, MAX_EXAMPLES)) console.log(`  ${formatRow(r)}`);

  console.log(`Non-numeric paid_up_capital_inr: ${nonNumericCap.length}`);
  for (const r of nonNumericCap.slice(0, MAX_EXAMPLES)) console.log(`  ${formatRow(r)}`);

  console.log(`Zero paid_up_capital_inr: ${zeroCap.length}`);
  for (const r of zeroCap.slice(0, MAX_EXAMPLES)) console.log(`  ${formatRow(r)}`);

  console.log(`Negative paid_up_capital_inr: ${negativeCap.length}`);
  for (const r of negativeCap.slice(0, MAX_EXAMPLES)) console.log(`  ${formatRow(r)}`);

  // 9. Company number (CIN) consistency with state, year, and PTC/PLC name
  printSection('9. COMPANY NUMBER (CIN) CONSISTENCY');
  const invalidCinFormat = [];
  const unmappedStates = [];
  const stateMismatch = [];
  const yearMismatch = [];
  const typeMismatch = [];
  const otherCinType = [];

  for (const r of records) {
    const cin = r.company_number.trim().toUpperCase();
    if (!/^[LU]\d{5}[A-Z]{2}\d{4}[A-Z]{3}\d{6}$/.test(cin)) {
      invalidCinFormat.push(r);
      continue;
    }

    const cinState = cin.slice(6, 8);
    const cinYear = cin.slice(8, 12);
    const cinType = cin.slice(12, 15);

    const stateKey = r.state.trim().toLowerCase();
    const expectedCodes = STATE_TO_CIN_CODES[stateKey];
    if (!expectedCodes) {
      unmappedStates.push(r);
    } else if (!expectedCodes.includes(cinState)) {
      stateMismatch.push({ r, cinState, expectedCodes });
    }

    const incYear = r.incorporated.trim().slice(0, 4);
    if (/^\d{4}$/.test(incYear) && cinYear !== incYear) {
      yearMismatch.push({ r, cinYear, incYear });
    }

    const nameLower = r.name.toLowerCase();
    const isPrivateName = /\b(private|pvt\.?)\b/.test(nameLower);
    const isLimitedName = /\b(limited|ltd\.?)\b/.test(nameLower);

    if (cinType === 'PTC') {
      if (!isPrivateName) {
        typeMismatch.push({ r, reason: 'CIN has PTC but name lacks Private/Pvt' });
      }
    } else if (cinType === 'PLC') {
      if (isPrivateName || !isLimitedName) {
        typeMismatch.push({ r, reason: 'CIN has PLC but name has Private/Pvt or lacks Limited/Ltd' });
      }
    } else {
      otherCinType.push({ r, cinType });
    }
  }

  console.log(`Invalid CIN format (not 21-char [LU]NNNNNAANNNNAAANNNNNN): ${invalidCinFormat.length}`);
  for (const r of invalidCinFormat.slice(0, MAX_EXAMPLES)) console.log(`  ${formatRow(r)}`);

  console.log(`Unmapped state names: ${unmappedStates.length}`);
  for (const r of unmappedStates.slice(0, MAX_EXAMPLES)) console.log(`  ${formatRow(r)}`);

  console.log(`CIN state code vs state column mismatches: ${stateMismatch.length}`);
  for (const m of stateMismatch.slice(0, MAX_EXAMPLES)) {
    console.log(`  CIN=${m.cinState} vs expected=${m.expectedCodes.join('/')} | ${formatRow(m.r)}`);
  }

  console.log(`CIN year vs incorporated year mismatches: ${yearMismatch.length}`);
  for (const m of yearMismatch.slice(0, MAX_EXAMPLES)) {
    console.log(`  CIN=${m.cinYear} vs inc=${m.incYear} | ${formatRow(m.r)}`);
  }

  console.log(`CIN PTC/PLC vs company name mismatches: ${typeMismatch.length}`);
  for (const m of typeMismatch.slice(0, MAX_EXAMPLES)) {
    console.log(`  ${m.reason} | ${formatRow(m.r)}`);
  }

  console.log(`Other CIN company types (neither PTC nor PLC): ${otherCinType.length}`);
  for (const m of otherCinType.slice(0, MAX_EXAMPLES)) {
    console.log(`  type=${m.cinType} | ${formatRow(m.r)}`);
  }
}

main();
