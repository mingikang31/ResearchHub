import { useMemo, useState } from "react";
import type { CitationGraph, CitationGraphNode, PaperRecord } from "../types";
import { formatPaperSubtitle } from "../lib/format";
import { compareAlphabetical, sortPapersAlphabetically } from "../sorting";
import { EmptyState, Spinner } from "../components/ui";
import { IconExternal, IconGraph, IconRefresh, IconSearch } from "../components/icons";

type ExplorerViewProps = {
  papers: PaperRecord[];
  focusId: string | null;
  graph: CitationGraph | null;
  loading: boolean;
  onFocus: (paperId: string) => void;
  onRefresh: () => void;
  onOpenPaper: (paperId: string) => void;
  onOpenExternal: (url: string) => void;
};

const KIND_ORDER: Record<CitationGraphNode["kind"], number> = { focus: 0, library: 1, related: 2, reference: 3 };
const KIND_COLOR: Record<CitationGraphNode["kind"], string> = {
  focus: "var(--accent)",
  library: "#3e63dd",
  related: "#d18f1f",
  reference: "var(--text-3)"
};
const KIND_LABEL: Record<CitationGraphNode["kind"], string> = {
  focus: "Focus paper",
  library: "Cited, in your library",
  related: "Closely related",
  reference: "External reference"
};

function truncate(value: string, max: number) {
  return value.length > max ? `${value.slice(0, max - 1)}…` : value;
}

function RadialGraph({
  graph,
  onNodeClick
}: {
  graph: CitationGraph;
  onNodeClick: (node: CitationGraphNode) => void;
}) {
  const width = 1080;
  const height = 540;
  const cx = width / 2;
  const cy = height / 2;
  const focus = graph.nodes.find((node) => node.kind === "focus");
  const others = [...graph.nodes]
    .filter((node) => node.kind !== "focus")
    .sort((a, b) => KIND_ORDER[a.kind] - KIND_ORDER[b.kind] || compareAlphabetical(a.label, b.label));
  const relationByTarget = new Map(graph.edges.map((edge) => [edge.target, edge.relation]));

  const positioned = others.map((node, index) => {
    const angle = -Math.PI / 2 + (index / Math.max(others.length, 1)) * Math.PI * 2;
    return { node, x: cx + Math.cos(angle) * 250, y: cy + Math.sin(angle) * 200, angle };
  });

  return (
    <svg className="graph-svg" viewBox={`0 0 ${width} ${height}`} role="img" aria-label="Citation graph">
      {positioned.map(({ node, x, y }) => (
        <line
          key={`edge-${node.id}`}
          x1={cx}
          y1={cy}
          x2={x}
          y2={y}
          stroke={KIND_COLOR[node.kind]}
          strokeOpacity={0.45}
          strokeWidth={1.5}
          strokeDasharray={relationByTarget.get(node.id) === "related" ? "5 5" : undefined}
        />
      ))}
      {positioned.map(({ node, x, y }) => {
        const right = x >= cx;
        return (
          <g key={node.id} className="graph-node" onClick={() => onNodeClick(node)}>
            <title>{`${node.label}${node.year ? ` (${node.year})` : ""}\n${KIND_LABEL[node.kind]}`}</title>
            <circle className="node-dot" cx={x} cy={y} r={7} fill="var(--surface)" stroke={KIND_COLOR[node.kind]} strokeWidth={2.5} />
            <text x={x + (right ? 13 : -13)} y={y + 4} textAnchor={right ? "start" : "end"}>
              {truncate(node.label, 30)}
              {node.year ? ` · ${node.year}` : ""}
            </text>
          </g>
        );
      })}
      {focus && (
        <g className="graph-node" onClick={() => onNodeClick(focus)}>
          <title>{focus.label}</title>
          <circle cx={cx} cy={cy} r={30} fill="var(--accent-soft)" />
          <circle cx={cx} cy={cy} r={13} fill="var(--accent)" />
          <text x={cx} y={cy + 50} textAnchor="middle" style={{ fontWeight: 600, fill: "var(--text)", fontSize: 12 }}>
            {truncate(focus.label, 56)}
          </text>
        </g>
      )}
    </svg>
  );
}

export function ExplorerView({ papers, focusId, graph, loading, onFocus, onRefresh, onOpenPaper, onOpenExternal }: ExplorerViewProps) {
  const [query, setQuery] = useState("");
  const focusPaper = papers.find((paper) => paper.id === focusId) ?? null;

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    const list = needle
      ? papers.filter((paper) => `${paper.title} ${paper.authors.join(" ")} ${paper.year ?? ""}`.toLowerCase().includes(needle))
      : papers;
    return sortPapersAlphabetically(list);
  }, [papers, query]);

  const groups = useMemo(() => {
    const nodes = graph?.nodes ?? [];
    return (["library", "related", "reference"] as const).map((kind) => ({
      kind,
      nodes: nodes.filter((node) => node.kind === kind).sort((a, b) => compareAlphabetical(a.label, b.label))
    }));
  }, [graph]);

  const handleNodeClick = (node: CitationGraphNode) => {
    if (node.paperId && node.paperId !== focusId) onFocus(node.paperId);
    else if (node.paperId) onOpenPaper(node.paperId);
    else if (node.url) onOpenExternal(node.url);
  };

  const hasEdges = Boolean(graph && graph.nodes.length > 1);

  return (
    <div className="split-layout">
      <aside className="picker">
        <div className="picker-head">
          <h3>Focus paper</h3>
          <div className="input-with-icon">
            <IconSearch size={14} />
            <input className="input" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Find a paper" />
          </div>
        </div>
        <div className="picker-list">
          {filtered.map((paper) => (
            <button key={paper.id} className={`picker-item ${paper.id === focusId ? "active" : ""}`} onClick={() => onFocus(paper.id)}>
              <div className="picker-text">
                <strong>{paper.title}</strong>
                <span>{formatPaperSubtitle(paper)}</span>
              </div>
            </button>
          ))}
        </div>
      </aside>

      <section className="content-pane">
        {!focusPaper ? (
          <div className="fill-center">
            <EmptyState icon={<IconGraph size={22} />} title="Explore connections">
              Pick a paper to see which papers in your library it cites, what is closely related, and the references it points to.
            </EmptyState>
          </div>
        ) : (
          <div className="explorer-body">
            <div className="explorer-focus">
              <div style={{ display: "flex", alignItems: "flex-start", gap: 12 }}>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <h2>{focusPaper.title}</h2>
                  <p className="muted">{formatPaperSubtitle(focusPaper)}</p>
                </div>
                <button className="btn btn-secondary btn-sm" onClick={() => onOpenPaper(focusPaper.id)}>
                  Open
                </button>
                <button className="btn btn-ghost btn-sm" onClick={onRefresh} disabled={loading} title="Recompute">
                  {loading ? <Spinner size={12} /> : <IconRefresh size={13} />}
                </button>
              </div>
              {graph && graph.clusters.length > 0 && (
                <div className="chip-row" style={{ marginTop: 12 }}>
                  {[...graph.clusters].sort(compareAlphabetical).map((cluster) => (
                    <span key={cluster} className="badge solid">{cluster}</span>
                  ))}
                </div>
              )}
            </div>

            <div className="graph-card">
              {loading && !graph ? (
                <div className="fill-center" style={{ padding: 80 }}>
                  <Spinner size={22} />
                </div>
              ) : hasEdges && graph ? (
                <RadialGraph graph={graph} onNodeClick={handleNodeClick} />
              ) : (
                <EmptyState icon={<IconGraph size={22} />} title="No connections found">
                  No citations or strongly related papers were detected for this paper. Adding a DOI or BibTeX in its details can help.
                </EmptyState>
              )}
              <div className="graph-legend">
                {(["focus", "library", "related", "reference"] as const).map((kind) => (
                  <span key={kind} className="legend-item">
                    <span className="legend-swatch" style={{ background: KIND_COLOR[kind] }} />
                    {KIND_LABEL[kind]}
                  </span>
                ))}
                <span className="legend-item subtle">Click a library paper to re-center the graph on it.</span>
              </div>
            </div>

            {groups.map(
              (group) =>
                group.nodes.length > 0 && (
                  <div key={group.kind}>
                    <div className="section-title">
                      {KIND_LABEL[group.kind]} <span className="count">{group.nodes.length}</span>
                    </div>
                    <div className="link-list">
                      {group.nodes.map((node) => (
                        <div key={node.id} className="link-row">
                          <span className="legend-swatch" style={{ background: KIND_COLOR[node.kind] }} />
                          <div className="grow">
                            <strong title={node.label}>{node.label}</strong>
                            <span>{node.year ?? "Year unknown"}</span>
                          </div>
                          {node.paperId ? (
                            <>
                              <button className="btn btn-ghost btn-sm" onClick={() => onFocus(node.paperId!)}>
                                <IconGraph size={13} /> Focus
                              </button>
                              <button className="btn btn-secondary btn-sm" onClick={() => onOpenPaper(node.paperId!)}>
                                Open
                              </button>
                            </>
                          ) : (
                            node.url && (
                              <button className="btn btn-secondary btn-sm" onClick={() => onOpenExternal(node.url!)}>
                                <IconExternal size={13} /> Open link
                              </button>
                            )
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                )
            )}
          </div>
        )}
      </section>
    </div>
  );
}
