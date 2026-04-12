import { useMemo, useState } from "react";
import type { CitationGraph, PaperRecord } from "../types";
import {
  compareAlphabetical,
  sortPapersAlphabetically
} from "../sorting";

type ExplorerViewProps = {
  papers: PaperRecord[];
  selectedPaperId: string | null;
  setSelectedPaperId: (paperId: string) => void;
  graph: CitationGraph | null;
  onRefresh: () => void;
  onOpenExternal: (url: string) => void;
  onOpenPaper: (paperId: string) => void;
};

function truncateLabel(value: string): string {
  return value.length > 90 ? `${value.slice(0, 87)}...` : value;
}

function formatPaperSubtitle(paper: PaperRecord): string {
  const byline = paper.authors.length ? paper.authors.slice(0, 3).join(", ") : "Unknown authors";
  return paper.year ? `${byline} · ${paper.year}` : byline;
}

export function ExplorerView({
  papers,
  selectedPaperId,
  setSelectedPaperId,
  graph,
  onRefresh,
  onOpenExternal,
  onOpenPaper
}: ExplorerViewProps) {
  const [paperQuery, setPaperQuery] = useState("");
  const nodeLabelMap = new Map((graph?.nodes ?? []).map((node) => [node.id, node.label]));
  const selectedPaper = papers.find((paper) => paper.id === selectedPaperId) ?? null;
  const filteredPapers = useMemo(() => {
    const trimmed = paperQuery.trim().toLowerCase();
    if (!trimmed) {
      return sortPapersAlphabetically(papers);
    }

    return sortPapersAlphabetically(
      papers.filter((paper) => {
        const haystack = `${paper.title}\n${paper.authors.join(" ")}\n${paper.year ?? ""}`.toLowerCase();
        return haystack.includes(trimmed);
      })
    );
  }, [paperQuery, papers]);
  const sortedClusters = useMemo(
    () => [...(graph?.clusters ?? [])].sort((left, right) => compareAlphabetical(left, right)),
    [graph]
  );
  const sortedNodes = useMemo(
    () =>
      [...(graph?.nodes ?? [])].sort((left, right) => compareAlphabetical(left.label, right.label)),
    [graph]
  );
  const sortedEdges = useMemo(
    () =>
      [...(graph?.edges ?? [])].sort((left, right) => {
        const leftSource = nodeLabelMap.get(left.source) ?? left.source;
        const rightSource = nodeLabelMap.get(right.source) ?? right.source;
        const sourceCompare = compareAlphabetical(leftSource, rightSource);
        if (sourceCompare !== 0) {
          return sourceCompare;
        }

        const leftTarget = nodeLabelMap.get(left.target) ?? left.target;
        const rightTarget = nodeLabelMap.get(right.target) ?? right.target;
        return compareAlphabetical(leftTarget, rightTarget);
      }),
    [graph, nodeLabelMap]
  );

  return (
    <div className="search-view">
      <div className="view-header">
        <h2>Citation & Related Work Explorer</h2>
        <p className="view-subtitle">
          Inspect the strongest local citation links, closely related papers, topic clusters, and extracted reference nodes.
        </p>
      </div>

      <div className="ai-layout">
        <div className="ai-paper-picker">
          <h3>Focus Paper</h3>
          <input
            className="ai-paper-search"
            type="text"
            value={paperQuery}
            onChange={(event) => setPaperQuery(event.target.value)}
            placeholder="Search papers by title, author, or year"
          />
          <div className="ai-paper-list">
            {filteredPapers.map((paper) => (
              <button
                key={paper.id}
                className={`ai-paper-item ${selectedPaperId === paper.id ? "active" : ""}`}
                onClick={() => setSelectedPaperId(paper.id)}
              >
                <strong>{paper.title}</strong>
                <span>{formatPaperSubtitle(paper)}</span>
              </button>
            ))}
            {filteredPapers.length === 0 && (
              <div className="results-empty">
                <p>No papers matched that search.</p>
              </div>
            )}
          </div>
        </div>

        <div className="ai-content">
          <div className="paper-context">
            {selectedPaper ? (
              <>
                <h3>{selectedPaper.title}</h3>
                <p>{formatPaperSubtitle(selectedPaper)}</p>
              </>
            ) : (
              <>
                <h3>Select a focus paper</h3>
                <p>Choose a library paper to inspect its strongest local citations and nearest related work.</p>
              </>
            )}
            <div className="workspace-actions">
              <button className="btn-primary" onClick={() => onRefresh()} disabled={!selectedPaperId}>
                Refresh Graph
              </button>
              {selectedPaper && (
                <button className="btn-secondary" onClick={() => onOpenPaper(selectedPaper.id)}>
                  Open Reader
                </button>
              )}
            </div>
          </div>

          {!graph || graph.nodes.length === 0 ? (
            <div className="results-empty">
              <p>Select a paper to load its local citation graph.</p>
            </div>
          ) : (
            <>
              {sortedClusters.length > 0 && (
                <div className="result-card-badges explorer-clusters">
                  <span className="source-badge">Current themes</span>
                  {sortedClusters.map((cluster) => (
                    <span key={cluster} className="topic-badge">{cluster}</span>
                  ))}
                </div>
              )}

              <div className="results-grid">
                {sortedNodes.map((node) => (
                  <div key={node.id} className="result-card">
                    <div className="result-card-badges">
                      <span className="source-badge">{node.kind}</span>
                      {node.year && <span className="topic-badge">{node.year}</span>}
                    </div>
                    <h3>{truncateLabel(node.label)}</h3>
                    <p className="result-meta">{node.paperId ? "Library paper" : "External reference"}</p>
                    {node.paperId && (
                      <button className="btn-secondary" onClick={() => onOpenPaper(node.paperId!)}>
                        Open Paper
                      </button>
                    )}
                    {!node.paperId && node.url && (
                      <button className="btn-secondary" onClick={() => onOpenExternal(node.url!)}>
                        Open Link
                      </button>
                    )}
                  </div>
                ))}
              </div>

              <div className="view-header explorer-connections-header">
                <h3>Connections</h3>
                <p className="view-subtitle">Edges show the strongest citation and related-work links for the selected paper.</p>
              </div>

              <div className="results-grid">
                {sortedEdges.map((edge) => {
                  const sourceLabel = truncateLabel(nodeLabelMap.get(edge.source) ?? edge.source);
                  const targetLabel = truncateLabel(nodeLabelMap.get(edge.target) ?? edge.target);
                  return (
                    <div key={edge.id} className="result-card">
                      <div className="result-card-badges">
                        <span className="source-badge">{edge.relation === "related" ? "Related" : "Cites"}</span>
                      </div>
                      <h3>{sourceLabel}</h3>
                      <p className="result-meta">{edge.relation === "related" ? "is closely related to" : "cites"}</p>
                      <p className="result-abstract">{targetLabel}</p>
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
