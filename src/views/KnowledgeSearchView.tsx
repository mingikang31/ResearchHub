import { useState } from "react";
import {
  IconImport,
  IconSettings
} from "../components/icons";
import type {
  DiscoveryItem,
  DuplicateGroup,
  LibrarySearchResult,
  SavedSearch,
  ScholarlyResult,
  WatchFolderRecord
} from "../types";

type SearchMode = "library" | "semantic" | "scholarly" | "discovery";

type KnowledgeSearchViewProps = {
  mode: SearchMode;
  setMode: (mode: SearchMode) => void;
  query: string;
  setQuery: (query: string) => void;
  busy: boolean;
  libraryResults: LibrarySearchResult[];
  scholarlyResults: ScholarlyResult[];
  discoveryResults: DiscoveryItem[];
  savedSearches: SavedSearch[];
  duplicates: DuplicateGroup[];
  watchFolders: WatchFolderRecord[];
  onRunSearch: () => void;
  onSaveCurrentSearch: () => void;
  onRefreshSavedSearch: (savedSearchId: string) => void;
  onDeleteSavedSearch: (savedSearchId: string) => void;
  onOpenPaper: (paperId: string) => void;
  onOpenNote: (folder: string, fileName: string) => void;
  onOpenExternal: (url: string) => void;
  onMergeDuplicate: (canonicalPaperId: string, duplicatePaperIds: string[]) => void;
  onAddWatchFolder: () => void;
  onRemoveWatchFolder: (watchFolderId: string) => void;
  onImportIdentifier: (value: string) => void;
  onCreateBackup: (passphrase?: string) => void;
  onRestoreBackup: (passphrase?: string) => void;
};

const MODE_LABELS: Array<{ id: SearchMode; label: string; subtitle: string }> = [
  { id: "library", label: "Library Search", subtitle: "Search titles, abstracts, PDF text, notes, and highlights" },
  { id: "semantic", label: "Semantic Search", subtitle: "Find related ideas in papers and notes" },
  { id: "scholarly", label: "Scholarly Search", subtitle: "Search OpenAlex and Crossref" },
  { id: "discovery", label: "Topic Discovery", subtitle: "Follow a topic and surface recent research" }
];

export function KnowledgeSearchView({
  mode,
  setMode,
  query,
  setQuery,
  busy,
  libraryResults,
  scholarlyResults,
  discoveryResults,
  savedSearches,
  duplicates,
  watchFolders,
  onRunSearch,
  onSaveCurrentSearch,
  onRefreshSavedSearch,
  onDeleteSavedSearch,
  onOpenPaper,
  onOpenNote,
  onOpenExternal,
  onMergeDuplicate,
  onAddWatchFolder,
  onRemoveWatchFolder,
  onImportIdentifier,
  onCreateBackup,
  onRestoreBackup
}: KnowledgeSearchViewProps) {
  const [identifierInput, setIdentifierInput] = useState("");
  const [backupPassphrase, setBackupPassphrase] = useState("");

  const resultsCount =
    mode === "library" || mode === "semantic"
      ? libraryResults.length
      : mode === "scholarly"
        ? scholarlyResults.length
        : discoveryResults.length;

  const activeMeta = MODE_LABELS.find((entry) => entry.id === mode) ?? MODE_LABELS[0];

  return (
    <div className="search-view">
      <div className="view-header">
        <h2>{activeMeta.label}</h2>
        <p className="view-subtitle">{activeMeta.subtitle}</p>
      </div>

      <div className="search-mode-tabs">
        {MODE_LABELS.map((entry) => (
          <button
            key={entry.id}
            className={`search-mode-tab ${mode === entry.id ? "active" : ""}`}
            onClick={() => setMode(entry.id)}
          >
            {entry.label}
          </button>
        ))}
      </div>

      <div className="search-box">
        <input
          type="text"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder={
            mode === "discovery"
              ? "Enter a topic, author, or keyword..."
              : "Search your research workspace..."
          }
          onKeyDown={(event) => event.key === "Enter" && void onRunSearch()}
        />
        <button className="btn-secondary" onClick={() => void onSaveCurrentSearch()} disabled={!query.trim()}>
          Save Search
        </button>
        <button className="btn-primary" onClick={() => void onRunSearch()} disabled={busy || !query.trim()}>
          {busy ? "Running..." : mode === "discovery" ? "Discover" : "Search"}
        </button>
      </div>

      <div className="search-layout">
        <div className="search-results-panel">
          {resultsCount > 0 && (
            <p className="results-count">
              {resultsCount} result{resultsCount === 1 ? "" : "s"}
            </p>
          )}

          {(mode === "library" || mode === "semantic") && (
            <div className="results-grid">
              {libraryResults.map((result) => (
                <div key={result.id} className="result-card">
                  <div className="result-card-badges">
                    <span className="source-badge">{result.kind === "paper" ? "Library Paper" : "Note"}</span>
                    {result.matchedFields.length > 0 && (
                      <span className="topic-badge">{result.matchedFields.join(" · ")}</span>
                    )}
                  </div>
                  <h3>{result.title}</h3>
                  <p className="result-meta">{result.subtitle}</p>
                  <p className="result-abstract">{result.snippet}</p>
                  {result.kind === "paper" && result.paperId && (
                    <button className="btn-secondary" onClick={() => onOpenPaper(result.paperId!)}>
                      Open Paper
                    </button>
                  )}
                  {result.kind === "note" && result.folder && result.fileName && (
                    <button className="btn-secondary" onClick={() => onOpenNote(result.folder!, result.fileName!)}>
                      Open Note
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}

          {mode === "scholarly" && (
            <div className="results-grid">
              {scholarlyResults.map((result) => (
                <div key={result.id} className="result-card">
                  <div className="result-card-badges">
                    <span className="source-badge">{result.source}</span>
                  </div>
                  <h3>{result.title}</h3>
                  <p className="result-meta">
                    {result.authors.join(", ")}
                    {result.year ? ` · ${result.year}` : ""}
                  </p>
                  {result.abstract && <p className="result-abstract">{result.abstract.slice(0, 280)}...</p>}
                  {result.url && (
                    <button className="btn-secondary" onClick={() => onOpenExternal(result.url!)}>
                      View Paper
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}

          {mode === "discovery" && (
            <div className="results-grid">
              {discoveryResults.map((item) => (
                <div key={item.id} className="result-card">
                  <div className="result-card-badges">
                    <span className="topic-badge">{item.topic}</span>
                  </div>
                  <h3>{item.title}</h3>
                  <p className="result-meta">
                    {item.authors.join(", ")}
                    {item.year ? ` · ${item.year}` : ""}
                  </p>
                  {item.abstract && <p className="result-abstract">{item.abstract.slice(0, 280)}...</p>}
                  {item.url && (
                    <button className="btn-secondary" onClick={() => onOpenExternal(item.url!)}>
                      View Paper
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}

          {!busy && resultsCount === 0 && query.trim() && (
            <div className="results-empty">
              <p>No results yet. Run the search to populate this view.</p>
            </div>
          )}
        </div>

        <aside className="search-sidebar">
          <div className="result-card">
            <div className="result-card-badges">
              <span className="source-badge">Saved Searches</span>
            </div>
            {savedSearches.length === 0 && (
              <p className="result-abstract">Save a search to reuse it and track new matches.</p>
            )}
            {savedSearches.map((savedSearch) => (
              <div key={savedSearch.id} className="sidebar-item">
                <div>
                  <strong>{savedSearch.name}</strong>
                  <p className="result-meta">{savedSearch.query}</p>
                </div>
                <div className="sidebar-item-actions">
                  {savedSearch.alertCount > 0 && (
                    <span className="topic-badge">{savedSearch.alertCount} new</span>
                  )}
                  <button type="button" className="btn-secondary btn-sm" onClick={() => onRefreshSavedSearch(savedSearch.id)}>
                    Refresh
                  </button>
                  <button type="button" className="sidebar-action-button sidebar-action-button-danger" onClick={() => onDeleteSavedSearch(savedSearch.id)}>
                    Delete
                  </button>
                </div>
              </div>
            ))}
          </div>

          <div className="result-card">
            <div className="result-card-badges">
              <span className="source-badge">Quick Import</span>
            </div>
            <p className="result-abstract">Import from DOI, arXiv, or direct PDF URL.</p>
            <div className="sidebar-inline-form">
              <div className="search-box-icon-wrap">
                <IconImport size={15} className="search-box-leading-icon" />
                <input
                  type="text"
                  value={identifierInput}
                  onChange={(event) => setIdentifierInput(event.target.value)}
                  placeholder="10.xxxx/..., 2401.12345, https://..."
                  onKeyDown={(event) => {
                    if (event.key === "Enter" && identifierInput.trim()) {
                      onImportIdentifier(identifierInput.trim());
                      setIdentifierInput("");
                    }
                  }}
                />
              </div>
              <button
                className="btn-primary"
                onClick={() => {
                  if (!identifierInput.trim()) return;
                  onImportIdentifier(identifierInput.trim());
                  setIdentifierInput("");
                }}
              >
                Import
              </button>
            </div>
          </div>

          <div className="result-card">
            <div className="result-card-badges">
              <span className="source-badge">Watch Folders</span>
            </div>
            <button className="btn-secondary btn-sm" onClick={() => onAddWatchFolder()}>
              Add Folder
            </button>
            {watchFolders.length === 0 && (
              <p className="result-abstract">No watch folders configured yet.</p>
            )}
            {watchFolders.map((watchFolder) => (
              <div key={watchFolder.id} className="sidebar-item">
                <div>
                  <strong>{watchFolder.folderPath}</strong>
                  <p className="result-meta">
                    {watchFolder.importedCount} imported
                    {watchFolder.lastImportedAt ? ` · last ${new Date(watchFolder.lastImportedAt).toLocaleDateString("en-US")}` : ""}
                  </p>
                </div>
                <button type="button" className="sidebar-action-button sidebar-action-button-danger" onClick={() => onRemoveWatchFolder(watchFolder.id)}>
                  Remove
                </button>
              </div>
            ))}
          </div>

          <div className="result-card">
            <div className="result-card-badges">
              <span className="source-badge">Duplicate Review</span>
            </div>
            {duplicates.length === 0 && (
              <p className="result-abstract">No duplicate candidates detected right now.</p>
            )}
            {duplicates.map((group) => (
              <div key={group.id} className="sidebar-item sidebar-item--stack">
                <div>
                  <strong>{group.suggestion.title}</strong>
                  <p className="result-meta">
                    {group.reason === "doi" ? "DOI match" : "Title match"} · {group.paperIds.length} papers · {group.confidence}
                  </p>
                  {group.differingFields.length > 0 && (
                    <p className="result-abstract">Differing fields: {group.differingFields.join(", ")}</p>
                  )}
                </div>
                <button
                  className="btn-secondary btn-sm"
                  onClick={() => onMergeDuplicate(
                    group.canonicalPaperId,
                    group.paperIds.filter((paperId) => paperId !== group.canonicalPaperId)
                  )}
                >
                  Merge Suggested
                </button>
              </div>
            ))}
          </div>

          <div className="result-card">
            <div className="result-card-badges">
              <span className="source-badge">Backup</span>
            </div>
            <p className="result-abstract">Create or restore an optional encrypted backup.</p>
            <div className="search-box-icon-wrap">
              <IconSettings size={15} className="search-box-leading-icon" />
              <input
                type="password"
                value={backupPassphrase}
                onChange={(event) => setBackupPassphrase(event.target.value)}
                placeholder="Optional passphrase"
              />
            </div>
            <div className="sidebar-item-actions">
              <button className="btn-secondary btn-sm" onClick={() => onCreateBackup(backupPassphrase || undefined)}>
                Create Backup
              </button>
              <button className="btn-secondary btn-sm" onClick={() => onRestoreBackup(backupPassphrase || undefined)}>
                Restore Backup
              </button>
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}
