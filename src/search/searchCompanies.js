const LEGAL_TOKENS = new Set(['private', 'pvt', 'limited', 'ltd']);
const STOP_TOKENS = new Set([...LEGAL_TOKENS, 'india']);

/**
 * Damerau-Levenshtein distance (optimal string alignment variant).
 * Treats adjacent character transpositions (e.g. "58" <-> "85") as 1 edit.
 */
export function damerauLevenshtein(a, b) {
  const m = a.length;
  const n = b.length;
  if (m === 0) return n;
  if (n === 0) return m;

  const dp = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(0));
  for (let i = 0; i <= m; i++) dp[i][0] = i;
  for (let j = 0; j <= n; j++) dp[0][j] = j;

  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let val = Math.min(
        dp[i - 1][j] + 1,
        dp[i][j - 1] + 1,
        dp[i - 1][j - 1] + cost
      );
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        val = Math.min(val, dp[i - 2][j - 2] + cost);
      }
      dp[i][j] = val;
    }
  }
  return dp[m][n];
}

/**
 * Normalize text for matching only (never for display):
 * - lowercase, strip punctuation, collapse spaces
 * - produce full tokens and core tokens (with Pvt/Private/Ltd/Limited/India removed)
 */
export function normalizeText(text) {
  const full = String(text || '')
    .toLowerCase()
    .replace(/([a-z0-9])['’]s\b/g, '$1')
    .replace(/\(\s*india\s*\)/g, ' india ')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  const fullTokens = full ? full.split(' ') : [];
  const coreTokens = fullTokens.filter((t) => !STOP_TOKENS.has(t));
  const nonLegalTokenCount = fullTokens.filter((t) => !LEGAL_TOKENS.has(t)).length;
  const hasIndia = fullTokens.includes('india');

  return {
    full,
    fullTokens,
    coreTokens,
    coreJoined: coreTokens.join(''),
    nonLegalTokenCount,
    hasIndia,
  };
}

export function normalizeCin(text) {
  return String(text || '')
    .replace(/[^a-zA-Z0-9]/g, '')
    .toUpperCase();
}

function maxTypoEdits(len) {
  if (len >= 7) return 2;
  if (len >= 4) return 1;
  return 0;
}

function matchSingleWord(qWord, tWord) {
  if (qWord === tWord) {
    return { kind: 'exact', edits: 0 };
  }
  if (qWord.length >= 3 && tWord.startsWith(qWord)) {
    return { kind: 'prefix', edits: 0 };
  }
  const limit = maxTypoEdits(Math.max(qWord.length, tWord.length));
  if (limit > 0 && Math.abs(qWord.length - tWord.length) <= limit) {
    const d = damerauLevenshtein(qWord, tWord);
    if (d <= limit) {
      return { kind: 'typo', edits: d, from: qWord, to: tWord };
    }
  }
  return null;
}

function betterMatch(a, b) {
  if (!a) return b;
  if (!b) return a;
  if (a.subrank !== b.subrank) return a.subrank < b.subrank ? a : b;
  if (a.edits !== b.edits) return a.edits < b.edits ? a : b;
  return a;
}

/**
 * Match every query coreToken against target coreTokens.
 * Supports 1-to-1, 2-query-words-to-1-target (e.g. "blue peak" -> "bluepeak"),
 * and 1-query-word-to-2-target (e.g. "bluepeak" -> "blue" + "peak").
 */
function matchTokenSequence(qTokens, tTokens) {
  if (qTokens.length === 0 || tTokens.length === 0) return null;

  // Build candidate target spans: single tokens and adjacent pairs
  const targetSpans = [];
  for (let j = 0; j < tTokens.length; j++) {
    targetSpans.push({ word: tTokens[j], indices: [j] });
    if (j + 1 < tTokens.length) {
      targetSpans.push({ word: tTokens[j] + tTokens[j + 1], indices: [j, j + 1] });
    }
  }

  let best = null;

  function dfs(qi, usedMask, totalEdits, hasPrefix, typos) {
    if (qi === qTokens.length) {
      const subrank = typos.length > 0 ? 3 : hasPrefix ? 2 : 1;
      best = betterMatch(best, { subrank, edits: totalEdits, typos });
      return;
    }

    // Option A: consume 1 query token
    const q1 = qTokens[qi];
    for (const span of targetSpans) {
      const spanMask = span.indices.reduce((acc, idx) => acc | (1 << idx), 0);
      if (usedMask & spanMask) continue;
      const m = matchSingleWord(q1, span.word);
      if (!m) continue;
      const nextTypos = m.kind === 'typo' ? [...typos, m] : typos;
      dfs(qi + 1, usedMask | spanMask, totalEdits + m.edits, hasPrefix || m.kind === 'prefix', nextTypos);
    }

    // Option B: consume 2 adjacent query tokens as a compound word (e.g. "blue peak" -> "bluepeak")
    if (qi + 1 < qTokens.length) {
      const q2 = qTokens[qi] + qTokens[qi + 1];
      for (const span of targetSpans) {
        const spanMask = span.indices.reduce((acc, idx) => acc | (1 << idx), 0);
        if (usedMask & spanMask) continue;
        const m = matchSingleWord(q2, span.word);
        if (!m) continue;
        const nextTypos = m.kind === 'typo' ? [...typos, m] : typos;
        dfs(qi + 2, usedMask | spanMask, totalEdits + m.edits, hasPrefix || m.kind === 'prefix', nextTypos);
      }
    }
  }

  dfs(0, 0, 0, false, []);
  return best;
}

function matchNameField(qNorm, rawTarget, fieldLabel) {
  if (!rawTarget) return null;
  const tNorm = normalizeText(rawTarget);
  if (tNorm.coreTokens.length === 0) return null;

  const seqMatch = matchTokenSequence(qNorm.coreTokens, tNorm.coreTokens);
  if (!seqMatch) return null;

  // Subrank 0 if unstripped full normalized string matches exactly
  let subrank = seqMatch.subrank;
  if (subrank === 1 && qNorm.full === tNorm.full) {
    subrank = 0;
  }

  let matchReason;
  if (subrank === 0) {
    matchReason = `${fieldLabel} (exact)`;
  } else if (subrank === 1) {
    matchReason = `${fieldLabel} (exact words)`;
  } else if (subrank === 2) {
    matchReason = `${fieldLabel} (prefix)`;
  } else {
    const desc = seqMatch.typos.map((t) => `"${t.from}" → "${t.to}"`).join(', ');
    matchReason = `${fieldLabel} (typo: ${desc})`;
  }

  return {
    subrank,
    edits: seqMatch.edits,
    indiaMismatch: qNorm.hasIndia && !tNorm.hasIndia ? 1 : 0,
    extraWords: tNorm.nonLegalTokenCount,
    matchReason,
  };
}

function matchCinField(cinQuery, rawCin) {
  if (!cinQuery || !rawCin) return null;
  const targetCin = normalizeCin(rawCin);
  if (!targetCin) return null;

  if (targetCin === cinQuery) {
    return { subrank: 0, edits: 0, indiaMismatch: 0, extraWords: 0, matchReason: 'Company number (exact)' };
  }

  // Partial or fuzzy CIN matching requires at least 1 digit and length >= 6
  const hasDigit = /\d/.test(cinQuery);
  if (!hasDigit || cinQuery.length < 6) {
    return null;
  }

  if (targetCin.includes(cinQuery)) {
    return { subrank: 1, edits: 0, indiaMismatch: 0, extraWords: 0, matchReason: 'Company number (partial)' };
  }

  // Fuzzy CIN matching (e.g. swapped adjacent digits) for CIN-like queries
  if (cinQuery.length >= 10 && Math.abs(targetCin.length - cinQuery.length) <= 2) {
    const d = damerauLevenshtein(cinQuery, targetCin);
    if (d <= 2) {
      return {
        subrank: 2,
        edits: d,
        indiaMismatch: 0,
        extraWords: 0,
        matchReason: `Company number (${d} ${d === 1 ? 'typo/swap' : 'typos/swaps'})`,
      };
    }
  }

  return null;
}

/**
 * Search and filter companies.
 * @param {Array<Object>} companies - Raw company records from companies.csv
 * @param {string} query - User search input
 * @param {{ state?: string, status?: string }} [filters] - Optional exact state/status filters
 * @returns {{ results: Array<{ company: Object, tier: number, subrank: number, edits: number, matchReason: string | null }>, tooBroad: boolean, message: string | null }}
 */
export function searchCompanies(companies, query = '', filters = {}) {
  const rawQuery = String(query ?? '');
  const trimmed = rawQuery.trim();
  const stateFilter = filters.state ? String(filters.state).trim() : '';
  const statusFilter = filters.status ? String(filters.status).trim() : '';

  const filtered = companies.filter((c) => {
    if (stateFilter && c.state !== stateFilter) return false;
    if (statusFilter && c.status !== statusFilter) return false;
    return true;
  });

  // Empty query returns all companies with active filters applied
  if (trimmed === '') {
    const sorted = [...filtered].sort(
      (a, b) => a.name.localeCompare(b.name) || a.company_number.localeCompare(b.company_number)
    );
    return {
      results: sorted.map((company) => ({
        company,
        tier: 0,
        subrank: 0,
        edits: 0,
        matchReason: null,
      })),
      tooBroad: false,
      message: null,
    };
  }

  const qNorm = normalizeText(rawQuery);
  const cinQuery = normalizeCin(rawQuery);

  // Stop-word-only query (e.g. "pvt ltd") -> too broad, return 0 results even with filters
  if (qNorm.coreTokens.length === 0) {
    return {
      results: [],
      tooBroad: true,
      message: 'Search term is too broad — enter a company name or CIN.',
    };
  }

  const matches = [];

  for (const company of filtered) {
    const cinHit = matchCinField(cinQuery, company.company_number);
    if (cinHit) {
      matches.push({ company, tier: 1, ...cinHit });
      continue;
    }

    const nameHit = matchNameField(qNorm, company.name, 'Current name');
    if (nameHit) {
      matches.push({ company, tier: 2, ...nameHit });
      continue;
    }

    const oldNameHit = matchNameField(qNorm, company.old_name, 'Old name');
    if (oldNameHit) {
      matches.push({ company, tier: 3, ...oldNameHit });
    }
  }

  matches.sort((a, b) => {
    if (a.tier !== b.tier) return a.tier - b.tier;
    if (a.subrank !== b.subrank) return a.subrank - b.subrank;
    if (a.edits !== b.edits) return a.edits - b.edits;
    if (a.indiaMismatch !== b.indiaMismatch) return a.indiaMismatch - b.indiaMismatch;
    if (a.extraWords !== b.extraWords) return a.extraWords - b.extraWords;
    const aActive = a.company.status === 'Active' ? 0 : 1;
    const bActive = b.company.status === 'Active' ? 0 : 1;
    if (aActive !== bActive) return aActive - bActive;
    return (
      a.company.name.localeCompare(b.company.name) ||
      a.company.company_number.localeCompare(b.company.company_number)
    );
  });

  return {
    results: matches,
    tooBroad: false,
    message: null,
  };
}
