import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Category, PaperRecord } from "../types";
import { api, errorMessage } from "../lib/api";
import { QUICK_PROMPTS } from "../lib/ai";
import { formatAuthors, formatDateTime, formatReadingTime, formatRelative, toNoteFileName } from "../lib/format";
import { type HighlightHandlers, PdfViewer, type SelectionAction } from "../components/PdfViewer";
import {
  compareHighlights,
  fromSaved,
  HIGHLIGHT_COLORS,
  newHighlightId,
  type PdfHighlight,
  toSaved
} from "../lib/highlights";
import { PaperFormFields, type PaperFormState, usePaperForm } from "../components/PaperForm";
import { ChatPanel, type ChatTurn } from "../components/ChatPanel";
import { Markdown } from "../components/Markdown";
import { EmptyState, Segmented, Spinner } from "../components/ui";
import { IconExternal, IconFile, IconNotebook, IconPen, IconTrash, IconX } from "../components/icons";

export type ReaderPanel = "details" | "highlights" | "notes" | "ai";

export const PAPER_NOTES_FOLDER = "Paper Notes";

type ReaderViewProps = {
  paper: PaperRecord;
  categories: Category[];
  panel: ReaderPanel | null;
  setPanel: (panel: ReaderPanel | null) => void;
  chatTurns: ChatTurn[];
  modelLabel: string;
  onSendChat: (question: string) => void;
  onSaveDetails: (paper: PaperRecord, form: PaperFormState) => Promise<boolean>;
  onDelete: (paper: PaperRecord) => void;
  onPageChange: (page: number, numPages: number) => void;
  onAskAboutSelection: (kind: SelectionAction, text: string) => void;
  onOpenSettings: () => void;
  onOpenExternal: (url: string) => void;
  onOpenPaper: (paperId: string) => void;
  onOpenNote: (folder: string, fileName: string) => void;
  onNotesChanged: () => void;
  onCopy: (text: string) => void;
  onError: (message: string) => void;
  onPaperUpdated: (paper: PaperRecord) => void;
  renderNoteLinks: (markdown: string) => string;
};

/** Loads a paper's highlights and persists edits optimistically. */
function useHighlights(paperId: string, onError: (message: string) => void) {
  const [highlights, setHighlights] = useState<PdfHighlight[]>([]);
  const highlightsRef = useRef(highlights);
  highlightsRef.current = highlights;
  const onErrorRef = useRef(onError);
  onErrorRef.current = onError;

  useEffect(() => {
    let cancelled = false;
    setHighlights([]);
    api("listHighlights", paperId)
      .then((saved) => {
        if (!cancelled) setHighlights(saved.map(fromSaved).filter((entry): entry is PdfHighlight => Boolean(entry)));
      })
      .catch((error) => !cancelled && onErrorRef.current(errorMessage(error, "Failed to load highlights.")));
    return () => {
      cancelled = true;
    };
  }, [paperId]);

  const persist = useCallback(
    (highlight: PdfHighlight) =>
      void api("addHighlight", paperId, toSaved(highlight)).catch((error) =>
        onErrorRef.current(errorMessage(error, "Failed to save highlight."))
      ),
    [paperId]
  );

  const create: HighlightHandlers["onCreate"] = useCallback(
    (input) => {
      const highlight: PdfHighlight = { ...input, id: newHighlightId(), note: "", createdAt: new Date().toISOString() };
      setHighlights((current) => [...current, highlight]);
      persist(highlight);
      return highlight.id;
    },
    [persist]
  );

  const update: HighlightHandlers["onUpdate"] = useCallback(
    (id, patch) => {
      const existing = highlightsRef.current.find((entry) => entry.id === id);
      if (!existing) return;
      const next = { ...existing, ...patch };
      if (next.note === existing.note && next.color === existing.color && next.rects === existing.rects) return;
      setHighlights((current) => current.map((entry) => (entry.id === id ? next : entry)));
      persist(next);
    },
    [persist]
  );

  const remove: HighlightHandlers["onDelete"] = useCallback(
    (id) => {
      setHighlights((current) => current.filter((entry) => entry.id !== id));
      void api("deleteHighlight", paperId, id).catch((error) =>
        onErrorRef.current(errorMessage(error, "Failed to delete highlight."))
      );
    },
    [paperId]
  );

  return { highlights, create, update, remove };
}

export function ReaderView(props: ReaderViewProps) {
  const { paper, panel, setPanel } = props;
  const { highlights, create, update, remove } = useHighlights(paper.id, props.onError);
  const [focusRequest, setFocusRequest] = useState<{ id: string; nonce: number } | null>(null);
  const [pdfSearch, setPdfSearch] = useState<{ state: "idle" | "finding" | "failed"; message?: string }>({ state: "idle" });

  useEffect(() => setPdfSearch({ state: "idle" }), [paper.id]);

  const findPdf = async () => {
    setPdfSearch({ state: "finding" });
    try {
      props.onPaperUpdated(await api("findPdf", paper.id));
      setPdfSearch({ state: "idle" });
    } catch (error) {
      setPdfSearch({ state: "failed", message: errorMessage(error, "No PDF found.") });
    }
  };

  const attachPdf = async () => {
    try {
      const updated = await api("attachPdf", paper.id);
      if (updated) props.onPaperUpdated(updated);
    } catch (error) {
      props.onError(errorMessage(error, "Could not attach that PDF."));
    }
  };

  return (
    <div className="reader">
      {paper.localPath ? (
        <PdfViewer
          paperId={paper.id}
          onError={props.onError}
          onPageChange={props.onPageChange}
          onAskAboutSelection={props.onAskAboutSelection}
          highlightHandlers={{ highlights, onCreate: create, onUpdate: update, onDelete: remove, focusRequest }}
        />
      ) : (
        <div className="reader-main" style={{ overflowY: "auto" }}>
          <article className="metadata-reader">
            <span className="badge solid">{paper.sourceType === "arxiv" ? "arXiv" : "Link"} · no local PDF</span>
            <h1>{paper.title}</h1>
            <p className="muted">{formatAuthors(paper.authors, 8)}{paper.year ? ` · ${paper.year}` : ""}</p>
            {paper.abstract ? <p className="abstract">{paper.abstract}</p> : <p className="subtle" style={{ marginTop: 18 }}>No abstract saved.</p>}
            <div className="empty-state-action" style={{ justifyContent: "flex-start", flexWrap: "wrap" }}>
              <button className="btn btn-primary" onClick={() => void findPdf()} disabled={pdfSearch.state === "finding"}>
                {pdfSearch.state === "finding" ? <Spinner size={13} /> : <IconFile size={14} />}{" "}
                {pdfSearch.state === "finding" ? "Looking for a PDF…" : "Find PDF"}
              </button>
              <button className="btn btn-secondary" onClick={() => void attachPdf()} disabled={pdfSearch.state === "finding"}>
                Attach PDF file…
              </button>
              {paper.link && (
                <button className="btn btn-ghost" onClick={() => props.onOpenExternal(paper.link!)}>
                  <IconExternal size={14} /> Open source
                </button>
              )}
              {paper.externalPdfUrl && (
                <button className="btn btn-ghost" onClick={() => props.onOpenExternal(paper.externalPdfUrl!)}>
                  Open PDF online
                </button>
              )}
            </div>
            {pdfSearch.state === "failed" && <p className="find-pdf-error">{pdfSearch.message}</p>}
          </article>
        </div>
      )}

      {panel && (
        <aside className="side-panel" aria-label="Paper panel">
          <div className="side-panel-header">
            <Segmented<ReaderPanel>
              size="sm"
              value={panel}
              onChange={setPanel}
              options={[
                { value: "details", label: "Details" },
                {
                  value: "highlights",
                  label: (
                    <>
                      Highlights{highlights.length > 0 && <span className="seg-count">{highlights.length}</span>}
                    </>
                  )
                },
                { value: "notes", label: "Notes" },
                { value: "ai", label: "Ask AI" }
              ]}
            />
            <button className="icon-btn" onClick={() => setPanel(null)} aria-label="Close panel" title="Close panel">
              <IconX size={14} />
            </button>
          </div>
          <div className="side-panel-body">
            {panel === "details" && (
              <PaperDetails
                paper={paper}
                categories={props.categories}
                onSave={props.onSaveDetails}
                onDelete={props.onDelete}
              />
            )}
            {panel === "highlights" && (
              <HighlightList
                highlights={highlights}
                hasPdf={Boolean(paper.localPath)}
                onJump={(id) => setFocusRequest({ id, nonce: Date.now() })}
                onDelete={remove}
              />
            )}
            {panel === "notes" && (
              <PaperNotes
                key={paper.id}
                paper={paper}
                onOpenNote={props.onOpenNote}
                onNotesChanged={props.onNotesChanged}
                onOpenPaper={props.onOpenPaper}
                onOpenExternal={props.onOpenExternal}
                onError={props.onError}
                renderNoteLinks={props.renderNoteLinks}
              />
            )}
            {panel === "ai" && (
              <ChatPanel
                turns={props.chatTurns}
                onSend={props.onSendChat}
                onCopy={props.onCopy}
                modelLabel={props.modelLabel}
                onOpenSettings={props.onOpenSettings}
                quickPrompts={QUICK_PROMPTS.filter((prompt) => !prompt.multi)}
                emptyTitle="Ask about this paper"
                emptyText="Answers use the paper's text as context. Select a passage in the PDF to explain or define it."
                placeholder="Ask about this paper…"
                onOpenPaper={props.onOpenPaper}
                onOpenExternal={props.onOpenExternal}
              />
            )}
          </div>
        </aside>
      )}
    </div>
  );
}

/* ── Details ─────────────────────────────────────────────────────── */

function PaperDetails({
  paper,
  categories,
  onSave,
  onDelete
}: {
  paper: PaperRecord;
  categories: Category[];
  onSave: (paper: PaperRecord, form: PaperFormState) => Promise<boolean>;
  onDelete: (paper: PaperRecord) => void;
}) {
  const { form, update, dirty, reset } = usePaperForm(paper);
  const [saving, setSaving] = useState(false);

  if (!form) return null;

  const save = async () => {
    setSaving(true);
    try {
      await onSave(paper, form);
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <div className="details-head">
        <div className="doc-icon">
          <IconFile size={18} />
        </div>
        <div>
          <h3 className="serif" style={{ fontSize: 15 }}>{paper.title}</h3>
          <p>Added {formatDateTime(paper.importedAt)}</p>
        </div>
      </div>
      <div className="details-form">
        <div className="stat-grid" style={{ marginBottom: 18 }}>
          <div className="stat">
            <div className="stat-label">Progress</div>
            <div className="stat-value">{Math.round(paper.readingProgress ?? 0)}%</div>
          </div>
          <div className="stat">
            <div className="stat-label">Time spent</div>
            <div className="stat-value">{formatReadingTime(paper.timeSpentSeconds)}</div>
          </div>
          <div className="stat">
            <div className="stat-label">Opened</div>
            <div className="stat-value">{paper.views}×</div>
          </div>
          <div className="stat">
            <div className="stat-label">Last opened</div>
            <div className="stat-value" style={{ fontSize: 13 }}>{formatRelative(paper.lastOpenedAt)}</div>
          </div>
        </div>
        <PaperFormFields form={form} categories={categories} update={update} onSubmit={() => dirty && void save()} />
      </div>
      <div className="sticky-actions">
        <button className="btn btn-danger-ghost btn-sm left" onClick={() => onDelete(paper)}>
          Delete paper
        </button>
        {dirty && (
          <button className="btn btn-ghost btn-sm" onClick={reset}>
            Discard
          </button>
        )}
        <button className="btn btn-primary btn-sm" disabled={!dirty || saving} onClick={() => void save()}>
          {saving ? <Spinner size={12} /> : null} Save changes
        </button>
      </div>
    </>
  );
}

/* ── Per-paper note (stored as a regular notebook file) ──────────── */

function noteTemplate(paper: PaperRecord): string {
  const meta = [formatAuthors(paper.authors), paper.year ? String(paper.year) : ""].filter(Boolean).join(" · ");
  return `# ${paper.title}\n\n[[paper:${paper.title}]] — ${meta}\n\n## Summary\n\n\n## Key ideas\n\n- \n\n## Questions\n\n- \n`;
}

function PaperNotes({
  paper,
  onOpenNote,
  onNotesChanged,
  onOpenPaper,
  onOpenExternal,
  onError,
  renderNoteLinks
}: {
  paper: PaperRecord;
  renderNoteLinks: (markdown: string) => string;
  onOpenNote: (folder: string, fileName: string) => void;
  onNotesChanged: () => void;
  onOpenPaper: (paperId: string) => void;
  onOpenExternal: (url: string) => void;
  onError: (message: string) => void;
}) {
  const fileName = toNoteFileName(paper.title);
  const [status, setStatus] = useState<"loading" | "missing" | "ready">("loading");
  const [content, setContent] = useState("");
  const [mode, setMode] = useState<"write" | "preview">("write");
  const [saveState, setSaveState] = useState<"saved" | "dirty" | "saving">("saved");
  const pendingRef = useRef<string | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const folders = await api("listNoteFolders");
        if (!folders.includes(PAPER_NOTES_FOLDER)) {
          if (!cancelled) setStatus("missing");
          return;
        }
        const files = await api("listNoteFiles", PAPER_NOTES_FOLDER);
        if (cancelled) return;
        if (!files.includes(fileName)) {
          setStatus("missing");
          return;
        }
        const text = await api("getNoteContent", PAPER_NOTES_FOLDER, fileName);
        if (cancelled) return;
        setContent(text);
        setStatus("ready");
      } catch (error) {
        if (!cancelled) onError(errorMessage(error, "Failed to load the note."));
      }
    })();

    return () => {
      cancelled = true;
      if (timerRef.current) clearTimeout(timerRef.current);
      // Flush any unsaved text when switching away.
      if (pendingRef.current !== null) {
        void api("saveNoteContent", PAPER_NOTES_FOLDER, fileName, pendingRef.current).catch(() => undefined);
        pendingRef.current = null;
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fileName]);

  const save = async (text: string) => {
    setSaveState("saving");
    try {
      await api("saveNoteContent", PAPER_NOTES_FOLDER, fileName, text);
      if (pendingRef.current === text) pendingRef.current = null;
      setSaveState(pendingRef.current === null ? "saved" : "dirty");
    } catch (error) {
      setSaveState("dirty");
      onError(errorMessage(error, "Failed to save the note."));
    }
  };

  const handleChange = (text: string) => {
    setContent(text);
    setSaveState("dirty");
    pendingRef.current = text;
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => void save(text), 800);
  };

  const create = async () => {
    try {
      await api("createNoteFolder", PAPER_NOTES_FOLDER);
      await api("createNoteFile", PAPER_NOTES_FOLDER, fileName);
      const template = noteTemplate(paper);
      await api("saveNoteContent", PAPER_NOTES_FOLDER, fileName, template);
      setContent(template);
      setStatus("ready");
      onNotesChanged();
    } catch (error) {
      onError(errorMessage(error, "Failed to create the note."));
    }
  };

  if (status === "loading") {
    return (
      <div className="fill-center" style={{ padding: 40 }}>
        <Spinner />
      </div>
    );
  }

  if (status === "missing") {
    return (
      <EmptyState
        icon={<IconPen size={20} />}
        title="No notes yet"
        action={
          <button className="btn btn-primary" onClick={() => void create()}>
            Start a note
          </button>
        }
      >
        Notes are saved as Markdown in the “{PAPER_NOTES_FOLDER}” notebook and link back to this paper.
      </EmptyState>
    );
  }

  return (
    <div className="chat">
      <div className="side-panel-header" style={{ borderBottom: "1px solid var(--border)" }}>
        <Segmented<"write" | "preview">
          size="sm"
          value={mode}
          onChange={setMode}
          options={[
            { value: "write", label: "Write" },
            { value: "preview", label: "Preview" }
          ]}
        />
        <span className={`save-state ${saveState === "saved" ? "" : "dirty"}`}>
          <span className="dot" />
          {saveState === "saved" ? "Saved" : saveState === "saving" ? "Saving…" : "Edited"}
        </span>
        <button
          className="icon-btn"
          title="Open in Notebooks"
          aria-label="Open in Notebooks"
          onClick={() => onOpenNote(PAPER_NOTES_FOLDER, fileName)}
        >
          <IconNotebook size={15} />
        </button>
      </div>
      {mode === "write" ? (
        <textarea
          className="md-input"
          style={{ flex: 1, padding: "18px 20px", fontSize: 12.5 }}
          value={content}
          onChange={(event) => handleChange(event.target.value)}
          spellCheck
        />
      ) : (
        <div style={{ flex: 1, overflowY: "auto", padding: "18px 20px" }}>
          <Markdown onOpenPaper={onOpenPaper} onOpenNote={onOpenNote} onOpenExternal={onOpenExternal}>
            {renderNoteLinks(content)}
          </Markdown>
        </div>
      )}
    </div>
  );
}

/* ── Highlights list ─────────────────────────────────────────────── */

function HighlightList({
  highlights,
  hasPdf,
  onJump,
  onDelete
}: {
  highlights: PdfHighlight[];
  hasPdf: boolean;
  onJump: (id: string) => void;
  onDelete: (id: string) => void;
}) {
  const ordered = useMemo(() => [...highlights].sort(compareHighlights), [highlights]);

  if (!ordered.length) {
    return (
      <EmptyState icon={<IconPen size={20} />} title="No highlights yet">
        {hasPdf
          ? "Select text in the PDF and pick a color to highlight it, or choose Note to pin a sticky note beside it."
          : "Highlights are available for papers with a saved PDF."}
      </EmptyState>
    );
  }

  return (
    <div className="highlight-list">
      {ordered.map((highlight) => {
        const palette = HIGHLIGHT_COLORS[highlight.color];
        return (
          <div
            key={highlight.id}
            role="button"
            tabIndex={0}
            className="highlight-item"
            style={{ ["--note-ink" as string]: palette.solid, ["--note-fill" as string]: palette.fill }}
            onClick={() => onJump(highlight.id)}
            onKeyDown={(event) => event.key === "Enter" && onJump(highlight.id)}
          >
            <div className="quote">
              <mark>{highlight.text}</mark>
            </div>
            {highlight.note.trim() && <div className="note">{highlight.note}</div>}
            <div className="meta">
              <span>Page {highlight.pageNumber}</span>
              <span>·</span>
              <span>{formatRelative(highlight.createdAt)}</span>
              <button
                className="icon-btn sm"
                title="Delete highlight"
                aria-label="Delete highlight"
                onClick={(event) => {
                  event.stopPropagation();
                  onDelete(highlight.id);
                }}
              >
                <IconTrash size={12} />
              </button>
            </div>
          </div>
        );
      })}
    </div>
  );
}
