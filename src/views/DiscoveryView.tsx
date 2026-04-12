import { Spinner } from "../Spinner";
import { IconCompass } from "../components/icons";
import type { DiscoveryItem } from "../types";

type DiscoveryViewProps = {
  discoveryTopic: string;
  setDiscoveryTopic: (topic: string) => void;
  discoveryResults: DiscoveryItem[];
  busy: boolean;
  onDiscover: () => void;
  onOpenExternal: (url: string) => void;
};

export function DiscoveryView({
  discoveryTopic,
  setDiscoveryTopic,
  discoveryResults,
  busy,
  onDiscover,
  onOpenExternal,
}: DiscoveryViewProps) {
  return (
    <div className="content-view">
      <div className="view-hero">
        <h2 className="view-title">Discover New Research</h2>
        <p className="view-subtitle">Find trending and highly-cited papers on any topic</p>
      </div>

      <div className="search-bar">
        <div className="search-bar-inner">
          <IconCompass size={16} className="search-bar-icon" />
          <input
            type="text"
            className="search-bar-input"
            value={discoveryTopic}
            onChange={(e) => setDiscoveryTopic(e.target.value)}
            placeholder="Enter a research topic…"
            onKeyDown={(e) => e.key === "Enter" && !busy && void onDiscover()}
            aria-label="Research topic"
          />
        </div>
        <button
          className="btn-primary"
          onClick={() => void onDiscover()}
          disabled={busy || !discoveryTopic.trim()}
        >
          {busy ? <Spinner size="small" /> : "Discover"}
        </button>
      </div>

      {discoveryResults.length > 0 && (
        <p className="results-count">{discoveryResults.length} paper{discoveryResults.length !== 1 ? "s" : ""} found</p>
      )}

      <div className="results-grid">
        {discoveryResults.map((item) => (
          <div key={item.id} className="result-card">
            <div className="result-card-badges">
              <span className="topic-badge">{item.topic}</span>
              {item.citationCount !== undefined && (
                <span className="citation-badge">{item.citationCount} citations</span>
              )}
            </div>
            <h3 className="result-card-title">{item.title}</h3>
            <p className="result-meta">
              {item.authors.slice(0, 3).join(", ")}
              {item.authors.length > 3 ? " et al." : ""}
              {item.year ? ` · ${item.year}` : ""}
            </p>
            {item.abstract && (
              <p className="result-abstract">
                {item.abstract.length > 280
                  ? item.abstract.slice(0, 280) + "…"
                  : item.abstract}
              </p>
            )}
            {item.url && (
              <button
                className="btn-secondary btn-sm result-link-btn"
                onClick={() => void onOpenExternal(item.url!)}
              >
                View Paper ↗
              </button>
            )}
          </div>
        ))}

        {!busy && discoveryResults.length === 0 && (
          <div className="results-empty">
            <p>Enter a topic above to discover recent research.</p>
          </div>
        )}
      </div>
    </div>
  );
}
