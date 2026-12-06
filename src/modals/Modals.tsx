import { type ReactNode, useEffect, useMemo, useState } from "react";
import type { Category, PaperRecord } from "../types";
import { Modal, Segmented, Spinner } from "../components/ui";
import { PaperFormFields, type PaperFormState, usePaperForm } from "../components/PaperForm";
import { IconCheck, IconLink, IconUpload, IconX } from "../components/icons";
import { KIND_LABEL, libraryKeys, parseIdentifierList, type ParsedEntry } from "../lib/identifiers";
import { CATEGORY_COLOR_PALETTE } from "../lib/view";

/* ── Add item ────────────────────────────────────────────────────── */

export type BatchImportResult = { success: boolean; identifier: string; paper?: PaperRecord; error?: string };

type AddMode = "one" | "list";

const LIST_PLACEHOLDER = [
  "https://arxiv.org/abs/1706.03762",
  "https://doi.org/10.1002/hbm.70313",
  "arXiv:1810.00825",
  "PMID:40782044"
].join("\n");

const STATUS_TEXT: Record<ParsedEntry["status"], string> = {
  ready: "Ready",
  duplicate: "Listed twice — skipped",
  "in-library": "Already in your library",
  unrecognized: "Not a link or ID"
};

export function AddItemModal({
  isOpen,
  onClose,
  busy,
  targetCategory,
  papers,
  onPickFiles,
  onImportOne,
  onImportMany
}: {
  isOpen: boolean;
  onClose: () => void;
  busy: boolean;
  targetCategory?: Category;
  papers: PaperRecord[];
  onPickFiles: () => void;
  onImportOne: (value: string) => Promise<boolean>;
  onImportMany: (values: string[]) => Promise<BatchImportResult[]>;
}) {
  const [mode, setMode] = useState<AddMode>("one");
  const [single, setSingle] = useState("");
  const [list, setList] = useState("");
  const [includeExisting, setIncludeExisting] = useState(false);
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number; current?: string }>({ done: 0, total: 0 });
  const [results, setResults] = useState<Record<string, BatchImportResult>>({});

  const known = useMemo(() => libraryKeys(papers), [papers]);
  // Recognise entries against the library as it was when the list was typed, so rows don't
  // flip to "already in library" while their own import runs.
  const [frozenKnown, setFrozenKnown] = useState<Set<string> | null>(null);
  const entries = useMemo(() => parseIdentifierList(list, frozenKnown ?? known), [list, known, frozenKnown]);
  const toImport = entries.filter((entry) => entry.status === "ready" || (includeExisting && entry.status === "in-library"));
  const counts = {
    existing: entries.filter((entry) => entry.status === "in-library").length,
    skipped: entries.filter((entry) => entry.status === "duplicate").length,
    unrecognized: entries.filter((entry) => entry.status === "unrecognized").length
  };
  const finished = Object.keys(results).length > 0 && !running;
  const failed = Object.values(results).filter((result) => !result.success);
  const succeeded = Object.values(results).filter((result) => result.success);

  useEffect(() => {
    if (!isOpen) return;
    setMode("one");
    setSingle("");
    setList("");
    setResults({});
    setProgress({ done: 0, total: 0 });
    setFrozenKnown(null);
    setIncludeExisting(false);
  }, [isOpen]);

  useEffect(() => {
    if (!running) return;
    return window.researchAPI.onMenuEvent("batch-import-progress", (payload) => {
      const event = payload as { total: number; completed: number; currentIdentifier: string };
      setProgress({ done: event.completed, total: event.total, current: event.currentIdentifier });
    });
  }, [running]);

  const submitOne = async () => {
    const value = single.trim();
    if (!value || busy) return;
    const ok = await onImportOne(value);
    if (ok) onClose();
  };

  const runList = async (values: string[]) => {
    if (!values.length || busy || running) return;
    setFrozenKnown(known);
    setRunning(true);
    setProgress({ done: 0, total: values.length });
    try {
      const batch = await onImportMany(values);
      setResults((current) => {
        const next = { ...current };
        for (const result of batch) next[result.identifier] = result;
        return next;
      });
    } finally {
      setRunning(false);
    }
  };

  const rowState = (entry: ParsedEntry): { icon: ReactNode; text: string; tone: string } => {
    const counted = entry.status === "ready" || (includeExisting && entry.status === "in-library");
    const result = counted ? results[entry.value] : undefined;
    if (result?.success) return { icon: <IconCheck size={13} />, text: result.paper?.title ?? "Imported", tone: "ok" };
    if (result) return { icon: <IconX size={13} />, text: result.error ?? "Failed", tone: "error" };
    if (running && toImport.includes(entry)) {
      return progress.current === entry.value
        ? { icon: <Spinner size={12} />, text: "Importing…", tone: "working" }
        : { icon: <span className="bulk-dot" />, text: "Waiting", tone: "muted" };
    }
    const willImport = entry.status === "ready" || (includeExisting && entry.status === "in-library");
    return {
      icon: <span className={`bulk-dot ${willImport ? "ready" : ""}`} />,
      text:
        includeExisting && entry.status === "in-library" ? "In your library — will add its PDF if missing" : STATUS_TEXT[entry.status],
      tone: willImport ? "ready" : entry.status === "unrecognized" ? "error" : "muted"
    };
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={() => !busy && !running && onClose()}
      title="Add item"
      description={
        targetCategory ? `New items will be filed in “${targetCategory.name}”.` : "New items go to Uncategorized unless you pick a category."
      }
      size={mode === "list" ? "lg" : "md"}
    >
      <div style={{ display: "flex", justifyContent: "center", marginBottom: 14 }}>
        <Segmented<AddMode>
          value={mode}
          onChange={(next) => !running && setMode(next)}
          options={[
            { value: "one", label: "One item" },
            { value: "list", label: "Paste a list", title: "Import many links or IDs at once, one per line" }
          ]}
        />
      </div>

      {mode === "one" ? (
        <>
          <button className="dropzone" onClick={onPickFiles} disabled={busy}>
            <span className="dz-icon">
              <IconUpload size={20} />
            </span>
            <strong>Choose PDF files…</strong>
            <span>Or drag and drop PDFs anywhere in the window.</span>
          </button>
          <div className="or-divider">or import from the web</div>
          <div className="form-stack">
            <div className="input-with-icon">
              <IconLink size={14} />
              <input
                className="input"
                value={single}
                autoFocus
                placeholder="arXiv link or ID, DOI, PubMed ID, or direct PDF URL"
                onChange={(event) => setSingle(event.target.value)}
                onPaste={(event) => {
                  const text = event.clipboardData.getData("text");
                  if (/\S\s*\n\s*\S/.test(text)) {
                    // Several lines pasted: switch to the list view with them.
                    event.preventDefault();
                    setList(text.trim());
                    setMode("list");
                  }
                }}
                onKeyDown={(event) => {
                  if (event.key === "Enter") {
                    event.preventDefault();
                    void submitOne();
                  }
                }}
              />
            </div>
            <p className="subtle" style={{ fontSize: 12 }}>
              Examples: <code>2401.12345</code>, <code>10.1038/nature14539</code>, <code>PMID:36303635</code>. Have many?
              Use <button className="link-btn" onClick={() => setMode("list")}>Paste a list</button>.
            </p>
            <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
              <button className="btn btn-ghost" onClick={onClose} disabled={busy}>
                Cancel
              </button>
              <button className="btn btn-primary" onClick={() => void submitOne()} disabled={busy || !single.trim()}>
                {busy ? <Spinner size={13} /> : null} Import
              </button>
            </div>
          </div>
        </>
      ) : (
        <div className="form-stack bulk-import">
          <textarea
            className="textarea bulk-textarea"
            rows={7}
            value={list}
            autoFocus
            readOnly={running}
            spellCheck={false}
            placeholder={`Paste links or IDs, one per line. For example:\n${LIST_PLACEHOLDER}`}
            onChange={(event) => {
              setList(event.target.value);
              if (!running) {
                setResults({});
                setFrozenKnown(null);
              }
            }}
          />
          <p className="subtle" style={{ fontSize: 12, marginTop: -4 }}>
            Works with arXiv, DOI, PubMed/PMC, bioRxiv/medRxiv and direct PDF links. Bullets, numbering and repeats are
            cleaned up automatically.
          </p>

          {entries.length > 0 && (
            <div className="bulk-list" role="list">
              {entries.map((entry, index) => {
                const state = rowState(entry);
                return (
                  <div key={`${entry.key}-${index}`} className={`bulk-row ${state.tone}`} role="listitem" title={entry.raw}>
                    <span className="bulk-icon">{state.icon}</span>
                    <span className={`bulk-kind ${entry.kind ? "" : "none"}`}>{entry.kind ? KIND_LABEL[entry.kind] : "?"}</span>
                    <span className="bulk-label">{entry.label}</span>
                    <span className="bulk-status">{state.text}</span>
                  </div>
                );
              })}
            </div>
          )}

          {running && (
            <div className="bulk-progress">
              <div className="bulk-progress-bar">
                <span style={{ width: `${progress.total ? (progress.done / progress.total) * 100 : 0}%` }} />
              </div>
              <span>
                Importing {Math.min(progress.done + 1, progress.total)} of {progress.total}…
              </span>
            </div>
          )}

          {finished && (
            <p className={`bulk-summary ${failed.length ? "warn" : "ok"}`}>
              Imported {succeeded.length} of {succeeded.length + failed.length}
              {failed.length ? ` · ${failed.length} failed (hover a row for details)` : " — all done."}
            </p>
          )}

          {!running && !finished && counts.existing > 0 && (
            <label className="check-row">
              <input type="checkbox" checked={includeExisting} onChange={(event) => setIncludeExisting(event.target.checked)} />
              Include the {counts.existing} already in my library (adds a PDF if one is missing)
            </label>
          )}

          <div className="bulk-footer">
            <span className="subtle">
              {entries.length
                ? [
                    `${toImport.length} to import`,
                    counts.existing && !includeExisting ? `${counts.existing} already in library` : "",
                    counts.skipped ? `${counts.skipped} repeated` : "",
                    counts.unrecognized ? `${counts.unrecognized} not recognized` : ""
                  ]
                    .filter(Boolean)
                    .join(" · ")
                : "Nothing pasted yet"}
            </span>
            <div style={{ display: "flex", gap: 8 }}>
              {finished ? (
                <>
                  {failed.length > 0 && (
                    <button className="btn btn-secondary" onClick={() => void runList(failed.map((result) => result.identifier))}>
                      Retry failed
                    </button>
                  )}
                  <button className="btn btn-primary" onClick={onClose}>
                    Done
                  </button>
                </>
              ) : (
                <>
                  <button className="btn btn-ghost" onClick={onClose} disabled={running}>
                    Cancel
                  </button>
                  <button
                    className="btn btn-primary"
                    onClick={() => void runList(toImport.map((entry) => entry.value))}
                    disabled={running || busy || !toImport.length}
                  >
                    {running ? <Spinner size={13} /> : null} {toImport.length ? `Import ${toImport.length}` : "Import"}
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </Modal>
  );
}

/* ── Review metadata after a PDF import ──────────────────────────── */

export function ImportReviewModal({
  paper,
  categories,
  defaultCategoryId,
  remaining,
  busy,
  onSave,
  onSkip
}: {
  paper: PaperRecord | null;
  categories: Category[];
  defaultCategoryId?: string;
  remaining: number;
  busy: boolean;
  onSave: (paper: PaperRecord, form: PaperFormState) => void;
  onSkip: () => void;
}) {
  const { form, update } = usePaperForm(paper, defaultCategoryId);
  if (!paper || !form) return null;

  return (
    <Modal
      isOpen
      onClose={onSkip}
      size="lg"
      title="Review imported paper"
      description="We extracted these details from the PDF. Fix anything that looks off."
      footer={
        <>
          {remaining > 0 && <span className="left subtle">{remaining} more to review</span>}
          <button className="btn btn-ghost" onClick={onSkip} disabled={busy}>
            Skip
          </button>
          <button className="btn btn-primary" onClick={() => onSave(paper, form)} disabled={busy || !form.title.trim()}>
            {busy ? <Spinner size={13} /> : null} Save
          </button>
        </>
      }
    >
      <PaperFormFields form={form} categories={categories} update={update} autoFocusTitle onSubmit={() => onSave(paper, form)} />
    </Modal>
  );
}

/* ── Category ────────────────────────────────────────────────────── */

export function CategoryModal({
  isOpen,
  category,
  suggestedColor,
  onClose,
  onSave
}: {
  isOpen: boolean;
  category: Category | null;
  suggestedColor: string;
  onClose: () => void;
  onSave: (name: string, color: string) => void;
}) {
  const [name, setName] = useState("");
  const [color, setColor] = useState(suggestedColor);

  useEffect(() => {
    if (!isOpen) return;
    setName(category?.name ?? "");
    setColor(category?.color ?? suggestedColor);
  }, [isOpen, category, suggestedColor]);

  const submit = () => name.trim() && onSave(name.trim(), color);

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      size="sm"
      title={category ? "Edit category" : "New category"}
      footer={
        <>
          <button className="btn btn-ghost" onClick={onClose}>
            Cancel
          </button>
          <button className="btn btn-primary" onClick={submit} disabled={!name.trim()}>
            {category ? "Save" : "Create"}
          </button>
        </>
      }
    >
      <div className="form-stack">
        <label className="field stacked">
          <span className="field-label">Name</span>
          <input
            className="input"
            value={name}
            autoFocus
            placeholder="e.g. Machine learning"
            onChange={(event) => setName(event.target.value)}
            onKeyDown={(event) => event.key === "Enter" && submit()}
          />
        </label>
        <div className="field stacked">
          <span className="field-label">Color</span>
          <div className="color-swatches" role="radiogroup" aria-label="Category color">
            {CATEGORY_COLOR_PALETTE.map((swatch) => (
              <button
                key={swatch}
                type="button"
                role="radio"
                aria-checked={color === swatch}
                aria-label={swatch}
                className={`color-swatch ${color.toLowerCase() === swatch ? "active" : ""}`}
                style={{ background: swatch }}
                onClick={() => setColor(swatch)}
              />
            ))}
          </div>
        </div>
      </div>
    </Modal>
  );
}

/* ── Prompt & confirm (replace window.prompt / confirm) ──────────── */

export type PromptRequest = { title: string; label?: string; defaultValue?: string; confirmLabel?: string };
export type ConfirmRequest = { title: string; message: string; confirmLabel?: string; danger?: boolean };

export function PromptModal({
  request,
  onResolve
}: {
  request: PromptRequest | null;
  onResolve: (value: string | null) => void;
}) {
  const [value, setValue] = useState("");

  useEffect(() => {
    if (request) setValue(request.defaultValue ?? "");
  }, [request]);

  if (!request) return null;
  const submit = () => value.trim() && onResolve(value.trim());

  return (
    <Modal
      isOpen
      onClose={() => onResolve(null)}
      size="sm"
      title={request.title}
      footer={
        <>
          <button className="btn btn-ghost" onClick={() => onResolve(null)}>
            Cancel
          </button>
          <button className="btn btn-primary" onClick={submit} disabled={!value.trim()}>
            {request.confirmLabel ?? "OK"}
          </button>
        </>
      }
    >
      <label className="field stacked">
        {request.label && <span className="field-label">{request.label}</span>}
        <input
          className="input"
          value={value}
          autoFocus
          onFocus={(event) => event.currentTarget.select()}
          onChange={(event) => setValue(event.target.value)}
          onKeyDown={(event) => event.key === "Enter" && submit()}
        />
      </label>
    </Modal>
  );
}

export function ConfirmModal({
  request,
  onResolve
}: {
  request: ConfirmRequest | null;
  onResolve: (ok: boolean) => void;
}) {
  if (!request) return null;
  return (
    <Modal
      isOpen
      onClose={() => onResolve(false)}
      size="sm"
      title={request.title}
      footer={
        <>
          <button className="btn btn-ghost" onClick={() => onResolve(false)} autoFocus={request.danger !== false}>
            Cancel
          </button>
          <button
            className={`btn ${request.danger === false ? "btn-primary" : "btn-danger"}`}
            onClick={() => onResolve(true)}
            autoFocus={request.danger === false}
          >
            {request.confirmLabel ?? "Delete"}
          </button>
        </>
      }
    >
      <p className="muted" style={{ fontSize: 13.5, lineHeight: 1.55 }}>{request.message}</p>
    </Modal>
  );
}
