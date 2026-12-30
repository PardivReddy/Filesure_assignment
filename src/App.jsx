import { useEffect, useMemo, useState } from 'react';
import { companies, loadError } from './data/companies';
import { searchCompanies } from './search/searchCompanies';

const PAGE_SIZE = 20;

const EXAMPLE_SEARCHES = [
  'Manthan Logistics',
  'manthan logistcs',
  'blue peak',
  'evrline foods',
  'udayan textiles',
  'u16488 tg1997 ptc100658',
];

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function formatDate(isoDate) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) return isoDate;
  const [y, m, d] = isoDate.split('-');
  const month = MONTHS[Number(m) - 1];
  return month ? `${d} ${month} ${y}` : isoDate;
}

function formatCapital(valueStr) {
  const num = Number(valueStr);
  if (!Number.isFinite(num)) return valueStr;
  if (num >= 1_00_00_000) {
    return `₹${(num / 1_00_00_000).toFixed(2)} Cr`;
  }
  if (num >= 1_00_000) {
    return `₹${(num / 1_00_000).toFixed(2)} Lakh`;
  }
  return `₹${num.toLocaleString('en-IN')}`;
}

function formatMatchReason(result) {
  const { tier, subrank, matchReason } = result;
  if (!tier || !matchReason) return null;

  if (tier === 1) {
    if (subrank === 0) return 'Matched company number';
    if (subrank === 1) return 'Matched part of company number';
    return 'Matched company number (close match)';
  }
  if (tier === 2) {
    return subrank === 3 ? 'Matched current name (similar spelling)' : 'Matched current name';
  }
  if (tier === 3) {
    return subrank === 3 ? 'Matched old name (similar spelling)' : 'Matched old name';
  }
  return matchReason;
}

function getStatusClass(status) {
  return `status-badge status-${status.toLowerCase().replace(/\s+/g, '-')}`;
}

function readParamsFromUrl() {
  const params = new URLSearchParams(window.location.search);
  return {
    q: params.get('q') ?? '',
    state: params.get('state') ?? '',
    status: params.get('status') ?? '',
  };
}

export default function App() {
  const initial = useMemo(() => readParamsFromUrl(), []);
  const [query, setQuery] = useState(initial.q);
  const [stateFilter, setStateFilter] = useState(initial.state);
  const [statusFilter, setStatusFilter] = useState(initial.status);
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const [copiedCin, setCopiedCin] = useState('');

  const states = useMemo(
    () => [...new Set(companies.map((c) => c.state))].sort((a, b) => a.localeCompare(b)),
    []
  );
  const statuses = useMemo(
    () => [...new Set(companies.map((c) => c.status))].sort((a, b) => a.localeCompare(b)),
    []
  );

  // Sync URL query parameters so links can be shared
  useEffect(() => {
    const params = new URLSearchParams();
    if (query) params.set('q', query);
    if (stateFilter) params.set('state', stateFilter);
    if (statusFilter) params.set('status', statusFilter);
    const qs = params.toString();
    const nextUrl = qs ? `${window.location.pathname}?${qs}` : window.location.pathname;
    window.history.replaceState(null, '', nextUrl);
  }, [query, stateFilter, statusFilter]);

  useEffect(() => {
    const onPopState = () => {
      const next = readParamsFromUrl();
      setQuery(next.q);
      setStateFilter(next.state);
      setStatusFilter(next.status);
      setVisibleCount(PAGE_SIZE);
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const searchOutput = useMemo(
    () => searchCompanies(companies, query, { state: stateFilter, status: statusFilter }),
    [query, stateFilter, statusFilter]
  );

  const totalResults = searchOutput.results.length;
  const visibleResults = searchOutput.results.slice(0, visibleCount);
  const remainingCount = Math.max(0, totalResults - visibleResults.length);
  const hasActiveFilters = Boolean(query.trim() || stateFilter || statusFilter);
  const hasDropdownFilters = Boolean(stateFilter || statusFilter);
  const hasAlphanumeric = /[a-zA-Z0-9]/.test(query);

  const unfilteredMatchCount = useMemo(() => {
    if (totalResults > 0 || !hasDropdownFilters || !query.trim() || searchOutput.tooBroad) {
      return 0;
    }
    return searchCompanies(companies, query, {}).results.length;
  }, [totalResults, hasDropdownFilters, query, searchOutput.tooBroad]);

  function handleQueryChange(nextQuery) {
    setQuery(nextQuery);
    setVisibleCount(PAGE_SIZE);
  }

  function handleStateChange(nextState) {
    setStateFilter(nextState);
    setVisibleCount(PAGE_SIZE);
  }

  function handleStatusChange(nextStatus) {
    setStatusFilter(nextStatus);
    setVisibleCount(PAGE_SIZE);
  }

  function handleClearFilters() {
    setStateFilter('');
    setStatusFilter('');
    setVisibleCount(PAGE_SIZE);
  }

  function handleReset() {
    setQuery('');
    setStateFilter('');
    setStatusFilter('');
    setVisibleCount(PAGE_SIZE);
  }

  async function handleCopyCin(cin) {
    try {
      await navigator.clipboard.writeText(cin);
      setCopiedCin(cin);
      setTimeout(() => {
        setCopiedCin((prev) => (prev === cin ? '' : prev));
      }, 1500);
    } catch {
      // Clipboard API unavailable; ignore silently
    }
  }

  return (
    <div className="page">
      <header className="topbar">
        <div className="topbar-inner">
          <h1 className="brand-title">
            Company <span className="brand-accent">Search</span>
          </h1>
          <span className="brand-subtitle">
            Search {companies.length} Indian companies by name, former name, or CIN
          </span>
        </div>
      </header>

      <main className="container">
        <section className="search-panel" aria-label="Search and filters">
          <div className="search-input-wrap">
            <span className="search-icon" aria-hidden="true">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <circle cx="11" cy="11" r="8" />
                <line x1="21" y1="21" x2="16.65" y2="16.65" />
              </svg>
            </span>
            <input
              type="text"
              className="search-input"
              value={query}
              onChange={(e) => handleQueryChange(e.target.value)}
              placeholder="Search by company name, former name, or CIN (e.g. U16488TG1997PTC100685)"
              aria-label="Search companies by name, old name, or company number"
            />
            {query && (
              <button
                type="button"
                className="clear-input-btn"
                onClick={() => handleQueryChange('')}
                aria-label="Clear search"
              >
                ×
              </button>
            )}
          </div>

          <div className="examples-row">
            <span className="examples-label">Try:</span>
            {EXAMPLE_SEARCHES.map((example) => (
              <button
                key={example}
                type="button"
                className={`example-chip${query === example ? ' is-active' : ''}`}
                onClick={() => handleQueryChange(example)}
              >
                {example}
              </button>
            ))}
          </div>

          <div className="filters-row">
            <div className="filter-group">
              <label htmlFor="state-filter" className="filter-label">
                State
              </label>
              <select
                id="state-filter"
                className="filter-select"
                value={stateFilter}
                onChange={(e) => handleStateChange(e.target.value)}
              >
                <option value="">All states</option>
                {states.map((st) => (
                  <option key={st} value={st}>
                    {st}
                  </option>
                ))}
              </select>
            </div>

            <div className="filter-group">
              <label htmlFor="status-filter" className="filter-label">
                Status
              </label>
              <select
                id="status-filter"
                className="filter-select"
                value={statusFilter}
                onChange={(e) => handleStatusChange(e.target.value)}
              >
                <option value="">All statuses</option>
                {statuses.map((st) => (
                  <option key={st} value={st}>
                    {st}
                  </option>
                ))}
              </select>
            </div>

            {hasActiveFilters && (
              <button type="button" className="reset-btn" onClick={handleReset}>
                Clear all
              </button>
            )}
          </div>
        </section>

        <div className="results-bar" aria-live="polite" aria-atomic="true">
          <div className="results-count">
            {loadError ? (
              <span>Unable to load company data</span>
            ) : searchOutput.tooBroad ? (
              <span>
                <strong>0</strong> results shown
              </span>
            ) : (
              <span>
                Showing <strong>{visibleResults.length}</strong> of <strong>{totalResults}</strong>{' '}
                {totalResults === 1 ? 'company' : 'companies'}
              </span>
            )}
          </div>
        </div>

        {loadError ? (
          <div className="notice-box" role="alert">
            <p className="notice-title">Failed to load companies.csv</p>
            <p className="notice-text">{loadError}</p>
          </div>
        ) : searchOutput.tooBroad ? (
          <div className="notice-box is-broad" role="status">
            {hasAlphanumeric ? (
              <>
                <p className="notice-title">Search term is too broad</p>
                <p className="notice-text">
                  Enter a specific company name or company number (CIN). Terms like &ldquo;Pvt Ltd&rdquo; alone are too broad.
                </p>
              </>
            ) : (
              <>
                <p className="notice-title">Enter letters or digits to search</p>
                <p className="notice-text">
                  Symbols or emoji alone cannot match a company name or company number (CIN).
                </p>
              </>
            )}
          </div>
        ) : totalResults === 0 && unfilteredMatchCount > 0 ? (
          <div className="notice-box is-broad" role="status">
            <p className="notice-title">No matches with the selected filters</p>
            <p className="notice-text">
              {unfilteredMatchCount} {unfilteredMatchCount === 1 ? 'company matches' : 'companies match'} your search outside the active state/status filters.
            </p>
            <div className="notice-action">
              <button type="button" className="reset-btn" onClick={handleClearFilters}>
                Clear filters
              </button>
            </div>
          </div>
        ) : totalResults === 0 ? (
          <div className="notice-box" role="status">
            <p className="notice-title">No matching companies found</p>
            <p className="notice-text">
              {query.trim().length === 1
                ? 'Single-character searches only match exact words. Type at least 3 letters, or 6+ characters with a digit for a CIN.'
                : query.trim().length > 150
                  ? 'That search is very long. Try fewer words, or paste just the company name or 21-character CIN.'
                  : 'Try fewer words, check the spelling, search by the old name or company number (CIN), or use the State and Status filters.'}
            </p>
            {hasActiveFilters && (
              <div className="notice-action">
                <button type="button" className="reset-btn" onClick={handleReset}>
                  Clear search and filters
                </button>
              </div>
            )}
          </div>
        ) : (
          <>
            <section className="results-list" aria-label="Search results">
              {visibleResults.map((result) => {
                const { company } = result;
                const reasonText = formatMatchReason(result);
                const isCopied = copiedCin === company.company_number;

                return (
                  <article key={company.company_number} className="company-card">
                    <div className="card-header">
                      <div className="card-title-block">
                        <h2 className="company-name">{company.name}</h2>
                        {company.old_name && (
                          <p className="company-old-name">Formerly {company.old_name}</p>
                        )}
                      </div>
                      <div className="card-badges">
                        {reasonText && <span className="match-badge">{reasonText}</span>}
                        <span className={getStatusClass(company.status)}>{company.status}</span>
                      </div>
                    </div>

                    <dl className="card-meta">
                      <div className="meta-item meta-item-cin">
                        <dt className="meta-label">Company Number (CIN)</dt>
                        <dd className="meta-value cin-row" style={{ margin: 0 }}>
                          <span className="cin-code">{company.company_number}</span>
                          <button
                            type="button"
                            className={`copy-btn${isCopied ? ' is-copied' : ''}`}
                            onClick={() => handleCopyCin(company.company_number)}
                            aria-label={`Copy company number ${company.company_number}`}
                          >
                            {isCopied ? 'Copied' : 'Copy'}
                          </button>
                        </dd>
                      </div>

                      <div className="meta-item">
                        <dt className="meta-label">Incorporated</dt>
                        <dd className="meta-value" style={{ margin: 0 }}>
                          {formatDate(company.incorporated)}
                        </dd>
                      </div>

                      <div className="meta-item">
                        <dt className="meta-label">State</dt>
                        <dd className="meta-value" style={{ margin: 0 }}>
                          {company.state}
                        </dd>
                      </div>

                      <div className="meta-item">
                        <dt className="meta-label">Paid-up Capital</dt>
                        <dd className="meta-value" style={{ margin: 0 }}>
                          {formatCapital(company.paid_up_capital_inr)}
                        </dd>
                      </div>
                    </dl>
                  </article>
                );
              })}
            </section>

            {remainingCount > 0 && (
              <div className="show-more-wrap">
                <button
                  type="button"
                  className="show-more-btn"
                  onClick={() => setVisibleCount((c) => c + PAGE_SIZE)}
                >
                  Show more ({remainingCount} remaining)
                </button>
              </div>
            )}
          </>
        )}
      </main>
    </div>
  );
}
