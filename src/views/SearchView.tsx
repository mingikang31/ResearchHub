import { Spinner } from "../Spinner";
import { IconSearch } from "../components/icons";
import type { ScholarlyResult } from "../types";

type SearchViewProps = {
  searchQuery: string;
  setSearchQuery: (q: string) => void;
  searchResults: ScholarlyResult[];
  busy: boolean;
  onSearch: () => void;
  onOpenExternal: (url: string) => void;
};

export function SearchView({
  searchQuery,
  setSearchQuery,
  searchResults,
  busy,
  onSearch,
  onOpenExternal,
}: SearchViewProps) {
  return (
    <div className="content-view">
      <div className="view-hero">
        <h2 className="view-title">Search Scholarly Papers</h2>
        <p className="view-subtitle">Search across OpenAlex and Crossref databases</p>
      </div>

      <div className="search-bar">
        <div className="search-bar-inner">
          <IconSearch size={16} className="search-bar-icon" />
          <input
            type="text"
            className="search-bar-input"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search by title, author, keywords…"
            onKeyDown={(e) => e.key === "Enter" && !busy && void onSearch()}
            aria-label="Search query"
          />
        </div>
        <button
          className="btn-primary"
          onClick={() => void onSearch()}
          disabled={busy || !searchQuery.trim()}
        >
          {busy ? <Spinner size="small" /> : "Search"}
        </button>
      </div>

      {searchResults.length > 0 && (
        <p className="results-count">{searchResults.length} result{searchResults.length !== 1 ? "s" : ""} found</p>
      )}

      <div className="results-grid">
        {searchResults.map((result) => (
          <div key={result.id} className="result-card">
            <div className="result-card-badges">
              <span className="source-badge">{result.source}</span>
              {result.citationCount !== undefined && (
                <span className="citation-badge">{result.citationCount} citations</span>
              )}
            </div>
            <h3 className="result-card-title">{result.title}</h3>
            <p className="result-meta">
              {result.authors.slice(0, 3).join(", ")}
              {result.authors.length > 3 ? " et al." : ""}
              {result.year ? ` · ${result.year}` : ""}
            </p>
            {result.abstract && (
              <p className="result-abstract">
                {result.abstract.length > 280
                  ? result.abstract.slice(0, 280) + "…"
                  : result.abstract}
              </p>
            )}
            {result.url && (
              <button
                className="btn-secondary btn-sm result-link-btn"
                onClick={() => void onOpenExternal(result.url!)}
              >
                View Paper ↗
              </button>
            )}
          </div>
        ))}

        {!busy && searchResults.length === 0 && searchQuery && (
          <div className="results-empty">
            <p>Press Enter or click Search to find papers.</p>
          </div>
        )}

        {!busy && searchResults.length === 0 && !searchQuery && (
          <div className="results-empty">
            <p>Enter a search query above to discover papers.</p>
          </div>
        )}
      </div>
    </div>
  );
}
