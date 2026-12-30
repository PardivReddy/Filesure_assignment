# Company Search

**Live App:** https://filesurelive.vercel.app  
**Repository:** https://github.com/PardivReddy/Filesure_assignment

A client-side company search page for CAs, lawyers, and business owners to search 600 Indian companies from `companies.csv` by current name, former (`old_name`), or company number (CIN), filter by State and Status, and compare similar companies by incorporation date and CIN.

Built with React + Vite (no backend; ready for Vercel).

---

## Architecture

![Architecture](docs/architecture.png)

---

## How to Run

### Prerequisites
- Node.js (tested on v24.22.1) and npm

### Install & Start Dev Server
```bash
npm install
npm run dev
```

### Production Build
```bash
npm run build
npm run preview
```

### Data Audit & Search Tests
```bash
# Audit companies.csv without modifying it
node scripts/check-data.js

# Run real-CSV search test cases
node scripts/test-search.js
```

---

## How a Search Goes From Input to Result

1. **URL & Filter Sync:**
   - The UI (`src/App.jsx`) reads `?q=...&state=...&status=...` from the URL on load and keeps them synced via `window.history.replaceState` so any search/filter state is shareable.
   - Active `state` and `status` filters are applied first (unless the query is too broad).
   - If the query is empty (`""` or whitespace only), all companies matching the active filters are returned sorted A–Z.

2. **Normalization (for matching only; original CSV values are always displayed):**
   - **Names (`name`, `old_name`):** Lowercased, possessive `'s` / `’s` stripped (so `"Quillon's Agro"` and `"Quillon’s Agro"` match `"Quillon Agro..."`), `(India)` normalized, punctuation replaced with spaces, and whitespace collapsed. Stop-tokens (`private`, `pvt`, `limited`, `ltd`, `india`) are removed into `coreTokens`, while `hasIndia` and `nonLegalTokenCount` are kept for ranking.
   - **Company numbers (`company_number`):** All non-alphanumeric characters removed and uppercased (e.g., `"u16488 tg1997 ptc100658"` → `"U16488TG1997PTC100685"`).

3. **Too-Broad Guard:**
   - If a non-empty query produces zero `coreTokens` (e.g., `"pvt ltd"` or symbols/emoji only), the search returns `0` results with `tooBroad: true`, even when State/Status filters are active.

4. **Matching (Every Typed Word Must Match):**
   - **Tier 1 — Company Number:** Exact CIN match; partial substring match (only when query has ≥ 6 characters and at least 1 digit); or Damerau-Levenshtein transposition/typo match (≤ 2 edits) for full-length CIN-like queries.
   - **Tier 2 — Current Name:** Recursive token-sequence matcher requiring every `coreToken` in the query to match a token (or adjacent joined pair, so `"blue peak"` and `"Bluepeak"` match identically) in `name` via exact, prefix (≥ 3 chars), or Damerau-Levenshtein typo tolerance (≤ 1 edit for 4–6 chars, ≤ 2 edits for ≥ 7 chars).
   - **Tier 3 — Old Name:** Same matching rules applied to `old_name`.

5. **Ranking & Presentation:**
   - Sorted strictly by:
     1. Tier (`company_number` → `name` → `old_name`)
     2. Match quality (`exact` → `exact words` → `prefix` → `typo` by edit count)
     3. Explicit `"India"` preference (if the user typed `"India"`, companies with `"India"` in the name rank first)
     4. Fewer extra non-legal words (`India` counts as extra; `Private`/`Limited` do not)
     5. `Active` status before other statuses
     6. Alphabetical (`name`, then `company_number`)
   - Results render 20 at a time with a **Show more** button, aligned CIN + Incorporation Date + State + Paid-up Capital (`₹ Lakh` / `₹ Cr`), and a plain-language match badge.

---

## Decisions & What We Rejected

- **Client-side pure-JS search (`src/search/searchCompanies.js`) vs. SQL `LIKE` / substring matching:**
  - Rejected plain substring matching because it fails completely on typos (`"manthan logistcs"`, `"harborly"`, `"evrline foods"`), spaced CINs (`"u16488 tg1997 ptc100658"`), and compound spacing (`"blue peak"` vs `"Bluepeak"`).
- **Custom token-level Damerau-Levenshtein matcher vs. generic full-text / Fuse.js bitap:**
  - Rejected generic full-text/bitap scoring because it can return partial matches where one of the typed words is missing, makes strict tiering (`CIN → current name → old name`, exact above typo) brittle, and does not treat adjacent CIN digit swaps (`58` ↔ `85`) as a single transposition edit.
- **Returning 0 results on `"pvt ltd"` instead of returning all 600 rows:**
  - Stripping `pvt`/`ltd` would otherwise turn `"pvt ltd"` into an empty query and dump the whole dataset. Returning `tooBroad: true` with 0 results prevents noise even if filters are active.
- **Keeping `companies.csv` untouched:**
  - `companies.csv` is loaded as-is via Vite `?raw` import without merging, deleting, or editing any rows, preserving identical-name companies that have distinct CINs.

---

## Known Limits

- **Mistyped partial company numbers (6–18 characters):** Partial CIN matching uses exact substring (`includes`) when length ≥ 6 with a digit, while Damerau-Levenshtein fuzzy CIN matching only runs for near-full CIN lengths (19–23 characters). A partial CIN with a typo (e.g., `"U16488TG1997PTC106"` or `"PTC100658"`) will return 0 results.
- **Mixing name + state/year/status in the search box:** Every typed word must match within `name` or within `old_name` alone (e.g., `"Manthan Logistics Telangana"` returns 0 results; use the **State** and **Status** dropdowns instead).
- **Single-character & 2-character queries:** Prefix matching requires ≥ 3 characters and typo tolerance requires ≥ 4 characters, so 1–2 letter queries only match exact 1–2 letter tokens.
- **Mixing current name and old name in one query:** A query combining words from both `name` and `old_name` will not match.
