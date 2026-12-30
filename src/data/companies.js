import companiesCsvRaw from '../../companies.csv?raw';

const REQUIRED_HEADERS = ['company_number', 'name'];

/**
 * Parse an RFC 4180 CSV string into an array of row objects using the first row as headers.
 * Preserves all values as-is without trimming or altering any field.
 */
export function parseCsv(text) {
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

  if (rows.length === 0) return { headers: [], records: [] };

  const headers = rows[0];
  const records = rows.slice(1).map((fields) => {
    const record = {};
    for (let i = 0; i < headers.length; i++) {
      record[headers[i]] = fields[i] ?? '';
    }
    return record;
  });

  return { headers, records };
}

function loadCompanies() {
  try {
    if (typeof companiesCsvRaw !== 'string' || companiesCsvRaw.trim().length === 0) {
      return { companies: [], loadError: 'The company dataset (companies.csv) is empty or missing.' };
    }
    const { headers, records } = parseCsv(companiesCsvRaw);
    const hasRequired = REQUIRED_HEADERS.every((h) => headers.includes(h));
    if (!hasRequired || records.length === 0) {
      return { companies: [], loadError: 'The company dataset could not be parsed.' };
    }
    return { companies: records, loadError: null };
  } catch {
    return { companies: [], loadError: 'Failed to load company data from companies.csv.' };
  }
}

const loaded = loadCompanies();
export const companies = loaded.companies;
export const loadError = loaded.loadError;
