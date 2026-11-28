import type { LibrarySearchResult, SavedSearch } from "../types";
import { EmptyState, Segmented, Spinner } from "../components/ui";
import { IconBookmark, IconFile, IconNotebook, IconRefresh, IconSearch, IconTrash } from "../components/icons";
import { formatRelative } from "../lib/format";

export type LibrarySearchMode = "library" | "semantic";

type SearchViewProps = {
  mode: LibrarySearchMode;
  setMode: (mode: LibrarySearchMode) => void;
  query: string;
  setQuery: (query: string) => void;
  busy: boolean;
  hasSearched: boolean;
  results: LibrarySearchResult[];
  savedSearches: SavedSearch[];
  inputRef: React.RefObject<HTMLInputElement | null>;
  onRun: () => void;
  onSave: () => void;
  onRunSaved: (savedSearchId: string) => void;
  onDeleteSaved: (savedSearchId: string) => void;
  onOpenPaper: (paperId: string) => void;
  onOpenNote: (folder: string, fileName: string) => void;
};

const MODE_HELP: Record<LibrarySearchMode, string> = {
  library: "Matches words in titles, abstracts, full PDF text, notes and highlights.",
  semantic: "Finds papers and notes about similar ideas, even when the words differ."
};

const MODE_LABEL: Record<SavedSearch["mode"], string> = {
  library: "Full text",
  semantic: "Semantic",
  scholarly: "Scholarly",
  discovery: "Topic"
};

export function SearchView(props: SearchViewProps) {
  const { mode, query, busy, results, savedSearches } = props;

  return (
    <div className="view">
      <div className="view-inner">
        <h1 className="page-title">Search</h1>
        <p className="page-subtitle">Search everything you have read and written.</p>

        <div className="search-columns" style={{ marginTop: 22 }}>
          <div>
            <div className="search-hero" style={{ marginTop: 0 }}>
              <div className="search-field">
                <IconSearch size={17} />
                <input
                  ref={props.inputRef}
                  value={query}
                  autoFocus
                  placeholder={mode === "semantic" ? "Describe an idea…" : "Search your papers and notes…"}
                  onChange={(event) => props.setQuery(event.target.value)}
                  onKeyDown={(event) => event.key === "Enter" && props.onRun()}
                />
                <button className="btn btn-ghost btn-sm" onClick={props.onSave} disabled={!query.trim()} title="Save this search">
                  <IconBookmark size={13} /> Save
                </button>
                <button className="btn btn-primary" onClick={props.onRun} disabled={busy || !query.trim()}>
                  {busy ? <Spinner size={13} /> : "Search"}
                </button>
              </div>
              <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                <Segmented<LibrarySearchMode>
                  size="sm"
                  value={mode}
                  onChange={props.setMode}
                  options={[
                    { value: "library", label: "Full text" },
                    { value: "semantic", label: "Semantic" }
                  ]}
                />
                <span className="subtle" style={{ fontSize: 12 }}>{MODE_HELP[mode]}</span>
              </div>
            </div>

            {results.length > 0 && (
              <div className="section-title">
                Results <span className="count">{results.length}</span>
              </div>
            )}

            <div className="result-list">
              {results.map((result) => {
                const open = () => {
                  if (result.kind === "paper" && result.paperId) props.onOpenPaper(result.paperId);
                  if (result.kind === "note" && result.folder && result.fileName) props.onOpenNote(result.folder, result.fileName);
                };
                return (
                  <article key={result.id} className="result-card" onDoubleClick={open}>
                    <div className="badges">
                      <span className={`badge ${result.kind === "paper" ? "accent" : "solid"}`}>
                        {result.kind === "paper" ? <IconFile size={11} /> : <IconNotebook size={11} />}
                        {result.kind === "paper" ? "Paper" : "Note"}
                      </span>
                      {result.matchedFields.slice(0, 4).map((field) => (
                        <span key={field} className="badge solid">{field}</span>
                      ))}
                    </div>
                    <h3>{result.title}</h3>
                    <p className="meta">{result.subtitle}</p>
                    {result.snippet && <p className="snippet">{result.snippet}</p>}
                    <div className="actions">
                      <button className="btn btn-secondary btn-sm" onClick={open}>
                        {result.kind === "paper" ? "Open paper" : "Open note"}
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>

            {!busy && props.hasSearched && results.length === 0 && (
              <EmptyState icon={<IconSearch size={22} />} title="No matches">
                {mode === "library"
                  ? "Try fewer or different words, or switch to semantic search to match ideas instead of exact terms."
                  : "Try describing the idea differently, or use full-text search for exact terms."}
              </EmptyState>
            )}
          </div>

          <aside className="rail">
            <div className="section-title" style={{ marginTop: 0 }}>Saved searches</div>
            {savedSearches.length === 0 && (
              <p className="subtle" style={{ fontSize: 12.5, padding: "0 8px" }}>
                Save a search to rerun it later and see how many new matches appeared.
              </p>
            )}
            {savedSearches.map((saved) => (
              <div key={saved.id} className="rail-item" role="button" tabIndex={0} onClick={() => props.onRunSaved(saved.id)}>
                <IconRefresh size={14} />
                <div className="grow">
                  <strong>{saved.name}</strong>
                  <span className="sub">
                    {MODE_LABEL[saved.mode]} · {saved.lastRunAt ? `ran ${formatRelative(saved.lastRunAt)}` : "never run"}
                  </span>
                </div>
                {saved.alertCount > 0 && <span className="badge accent">{saved.alertCount} new</span>}
                <button
                  className="icon-btn sm"
                  title="Delete saved search"
                  aria-label={`Delete ${saved.name}`}
                  onClick={(event) => {
                    event.stopPropagation();
                    props.onDeleteSaved(saved.id);
                  }}
                >
                  <IconTrash size={13} />
                </button>
              </div>
            ))}
          </aside>
        </div>
      </div>
    </div>
  );
}
