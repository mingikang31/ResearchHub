import { useMemo, useState } from "react";
import type { PaperRecord } from "../types";
import { QUICK_PROMPTS } from "../lib/ai";
import { formatPaperSubtitle } from "../lib/format";
import { sortPapersAlphabetically } from "../sorting";
import { ChatPanel, type ChatTurn } from "../components/ChatPanel";
import { IconCheck, IconSearch, IconX } from "../components/icons";

type AssistantViewProps = {
  papers: PaperRecord[];
  selectedIds: string[];
  setSelectedIds: (updater: (current: string[]) => string[]) => void;
  turns: ChatTurn[];
  modelLabel: string;
  onSend: (question: string) => void;
  onClear: () => void;
  onCopy: (text: string) => void;
  onOpenSettings: () => void;
  onOpenPaper: (paperId: string) => void;
  onOpenExternal: (url: string) => void;
};

export function AssistantView(props: AssistantViewProps) {
  const { papers, selectedIds, setSelectedIds, turns } = props;
  const [query, setQuery] = useState("");

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    const list = needle
      ? papers.filter((paper) => `${paper.title} ${paper.authors.join(" ")} ${paper.year ?? ""}`.toLowerCase().includes(needle))
      : papers;
    // Selected papers first, then alphabetical.
    return sortPapersAlphabetically(list).sort(
      (a, b) => Number(selectedIds.includes(b.id)) - Number(selectedIds.includes(a.id))
    );
  }, [papers, query, selectedIds]);

  const selectedPapers = papers.filter((paper) => selectedIds.includes(paper.id));
  const toggle = (paperId: string) =>
    setSelectedIds((current) => (current.includes(paperId) ? current.filter((id) => id !== paperId) : [...current, paperId]));

  const multi = selectedIds.length > 1;

  return (
    <div className="split-layout">
      <aside className="picker">
        <div className="picker-head">
          <h3>
            Context papers
            {selectedIds.length > 0 && (
              <button className="btn btn-ghost btn-sm" onClick={() => setSelectedIds(() => [])}>
                Clear {selectedIds.length}
              </button>
            )}
          </h3>
          <div className="input-with-icon">
            <IconSearch size={14} />
            <input className="input" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Find papers" />
          </div>
        </div>
        <div className="picker-list">
          {filtered.map((paper) => {
            const active = selectedIds.includes(paper.id);
            return (
              <button key={paper.id} className={`picker-item ${active ? "active" : ""}`} onClick={() => toggle(paper.id)}>
                <span className="check">{active && <IconCheck size={11} strokeWidth={2.2} />}</span>
                <div className="picker-text">
                  <strong>{paper.title}</strong>
                  <span>{formatPaperSubtitle(paper)}</span>
                </div>
              </button>
            );
          })}
        </div>
      </aside>

      <section className="content-pane">
        <ChatPanel
          turns={turns}
          onSend={props.onSend}
          onCopy={props.onCopy}
          modelLabel={props.modelLabel}
          onOpenSettings={props.onOpenSettings}
          quickPrompts={QUICK_PROMPTS.filter((prompt) => (multi ? true : !prompt.multi))}
          emptyTitle={multi ? `Synthesize ${selectedIds.length} papers` : "Research assistant"}
          emptyText={
            multi
              ? "Compare methods, find agreements and disagreements, or draft a literature review across your selection."
              : "Ask questions grounded in your papers. Select one paper for focused Q&A, or several to compare them."
          }
          disabled={selectedIds.length === 0}
          disabledHint="Select at least one paper on the left to use as context."
          placeholder={multi ? "Ask across the selected papers…" : "Ask about the selected paper…"}
          onOpenPaper={props.onOpenPaper}
          onOpenExternal={props.onOpenExternal}
          contextSlot={
            selectedPapers.length > 0 ? (
              <div className="context-chips">
                {selectedPapers.slice(0, 6).map((paper) => (
                  <span key={paper.id} className="context-chip" title={paper.title}>
                    <span>{paper.title}</span>
                    <button className="icon-btn sm" onClick={() => toggle(paper.id)} aria-label={`Remove ${paper.title}`}>
                      <IconX size={10} />
                    </button>
                  </span>
                ))}
                {selectedPapers.length > 6 && <span className="badge solid">+{selectedPapers.length - 6} more</span>}
                {turns.length > 0 && (
                  <button className="btn btn-ghost btn-sm" onClick={props.onClear} style={{ marginLeft: "auto" }}>
                    New conversation
                  </button>
                )}
              </div>
            ) : undefined
          }
        />
      </section>
    </div>
  );
}
