import { useEffect, useState } from "react";
import type { Category, PaperRecord } from "../types";
import { Modal, Spinner } from "../components/ui";
import { PaperFormFields, type PaperFormState, usePaperForm } from "../components/PaperForm";
import { IconLink, IconUpload } from "../components/icons";
import { CATEGORY_COLOR_PALETTE } from "../lib/view";

/* ── Add item ────────────────────────────────────────────────────── */

export function AddItemModal({
  isOpen,
  onClose,
  busy,
  targetCategory,
  onPickFiles,
  onImportIdentifier
}: {
  isOpen: boolean;
  onClose: () => void;
  busy: boolean;
  targetCategory?: Category;
  onPickFiles: () => void;
  onImportIdentifier: (values: string[]) => Promise<boolean>;
}) {
  const [value, setValue] = useState("");
  const entries = value
    .split(/\n+/)
    .map((line) => line.trim())
    .filter(Boolean);

  useEffect(() => {
    if (isOpen) setValue("");
  }, [isOpen]);

  const submit = async () => {
    if (!entries.length || busy) return;
    const ok = await onImportIdentifier(entries);
    if (ok) onClose();
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={() => !busy && onClose()}
      title="Add item"
      description={
        targetCategory ? `New items will be filed in “${targetCategory.name}”.` : "New items go to Uncategorized unless you pick a category."
      }
      size="md"
    >
      <button className="dropzone" onClick={onPickFiles} disabled={busy}>
        <span className="dz-icon">
          <IconUpload size={20} />
        </span>
        <strong>Choose PDF files…</strong>
        <span>Or drag and drop PDFs anywhere in the window.</span>
      </button>
      <div className="or-divider">or import from the web</div>
      <div className="form-stack">
        <div className="input-with-icon multiline">
          <IconLink size={14} />
          <textarea
            className="textarea"
            style={{ paddingLeft: 32, minHeight: 38, resize: "none" }}
            rows={Math.min(6, Math.max(1, value.split("\n").length))}
            value={value}
            autoFocus
            placeholder="arXiv link or ID, DOI, PubMed ID, or direct PDF URL"
            onChange={(event) => setValue(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter" && !event.shiftKey) {
                event.preventDefault();
                void submit();
              }
            }}
          />
        </div>
        <p className="subtle" style={{ fontSize: 12 }}>
          Paste several, one per line (⇧↵), to import them in one go. Examples: <code>2401.12345</code>,{" "}
          <code>10.1038/nature14539</code>, <code>PMID:36303635</code>
        </p>
        <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
          <button className="btn btn-ghost" onClick={onClose} disabled={busy}>
            Cancel
          </button>
          <button className="btn btn-primary" onClick={() => void submit()} disabled={busy || !entries.length}>
            {busy ? <Spinner size={13} /> : null} {entries.length > 1 ? `Import ${entries.length}` : "Import"}
          </button>
        </div>
      </div>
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
