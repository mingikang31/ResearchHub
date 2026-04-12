import { Modal } from "../Modal";
import type { Category } from "../types";

const CATEGORY_COLOR_PALETTE = [
  "#ef4444", "#f97316", "#f59e0b", "#eab308",
  "#84cc16", "#22c55e", "#14b8a6", "#06b6d4",
  "#3b82f6", "#8b5cf6",
] as const;

type PaperModalMode = "edit" | "import";

type PaperModalProps = {
  isOpen: boolean;
  mode: PaperModalMode;
  categories: Category[];
  busy: boolean;
  /* form fields */
  formCategoryId: string;
  formTitle: string;
  formYear: string;
  formAuthors: string;
  formAbstract: string;
  formLink: string;
  formDoi: string;
  formIsbn: string;
  formPublisher: string;
  formCatalogue: string;
  formIssue: string;
  formPages: string;
  formSeries: string;
  formCitationBibtex: string;
  /* setters */
  setFormCategoryId: (v: string) => void;
  setFormTitle: (v: string) => void;
  setFormYear: (v: string) => void;
  setFormAuthors: (v: string) => void;
  setFormAbstract: (v: string) => void;
  setFormLink: (v: string) => void;
  setFormDoi: (v: string) => void;
  setFormIsbn: (v: string) => void;
  setFormPublisher: (v: string) => void;
  setFormCatalogue: (v: string) => void;
  setFormIssue: (v: string) => void;
  setFormPages: (v: string) => void;
  setFormSeries: (v: string) => void;
  setFormCitationBibtex: (v: string) => void;
  /* actions */
  onSave: () => void;
  onClose: () => void;
};

export function PaperModal({
  isOpen, mode, categories, busy,
  formCategoryId, formTitle, formYear, formAuthors, formAbstract,
  formLink, formDoi, formIsbn, formPublisher, formCatalogue,
  formIssue, formPages, formSeries, formCitationBibtex,
  setFormCategoryId, setFormTitle, setFormYear, setFormAuthors,
  setFormAbstract, setFormLink, setFormDoi, setFormIsbn,
  setFormPublisher, setFormCatalogue, setFormIssue, setFormPages,
  setFormSeries, setFormCitationBibtex,
  onSave, onClose,
}: PaperModalProps) {
  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={mode === "import" ? "Review Imported Paper" : "Edit Paper"}
    >
      <div className="modal-form">
        {/* Category */}
        <label className="modal-field">
          <span className="field-label">Category</span>
          <select value={formCategoryId} onChange={e => setFormCategoryId(e.target.value)}>
            {categories.map(cat => (
              <option key={cat.id} value={cat.id}>{cat.name}</option>
            ))}
          </select>
        </label>

        {/* Title */}
        <label className="modal-field">
          <span className="field-label">Title <span className="field-required">*</span></span>
          <input
            type="text"
            value={formTitle}
            onChange={e => setFormTitle(e.target.value)}
            placeholder="Paper title"
            autoFocus
            onKeyDown={e => e.key === "Enter" && formTitle.trim() && void onSave()}
          />
        </label>

        {/* Year + Authors – 2-column row */}
        <div className="modal-row">
          <label className="modal-field">
            <span className="field-label">Year</span>
            <input
              type="text"
              value={formYear}
              onChange={e => setFormYear(e.target.value)}
              placeholder="e.g. 2025"
              maxLength={4}
            />
          </label>
          <label className="modal-field" style={{ flex: 2 }}>
            <span className="field-label">Authors</span>
            <input
              type="text"
              value={formAuthors}
              onChange={e => setFormAuthors(e.target.value)}
              placeholder="Comma or newline separated"
            />
          </label>
        </div>

        {/* Abstract */}
        <label className="modal-field">
          <span className="field-label">Abstract</span>
          <textarea
            value={formAbstract}
            onChange={e => setFormAbstract(e.target.value)}
            rows={4}
            placeholder="Paper abstract"
          />
        </label>

        {/* Link + DOI */}
        <div className="modal-row">
          <label className="modal-field">
            <span className="field-label">Link</span>
            <input type="text" value={formLink} onChange={e => setFormLink(e.target.value)} placeholder="https://…" />
          </label>
          <label className="modal-field">
            <span className="field-label">DOI</span>
            <input type="text" value={formDoi} onChange={e => setFormDoi(e.target.value)} placeholder="10.xxxx/…" />
          </label>
        </div>

        {/* Publisher + ISBN */}
        <div className="modal-row">
          <label className="modal-field">
            <span className="field-label">Publisher</span>
            <input type="text" value={formPublisher} onChange={e => setFormPublisher(e.target.value)} placeholder="Publisher" />
          </label>
          <label className="modal-field">
            <span className="field-label">ISBN</span>
            <input type="text" value={formIsbn} onChange={e => setFormIsbn(e.target.value)} placeholder="ISBN" />
          </label>
        </div>

        {/* Issue + Pages + Series */}
        <div className="modal-row">
          <label className="modal-field">
            <span className="field-label">Issue</span>
            <input type="text" value={formIssue} onChange={e => setFormIssue(e.target.value)} placeholder="Issue" />
          </label>
          <label className="modal-field">
            <span className="field-label">Pages</span>
            <input type="text" value={formPages} onChange={e => setFormPages(e.target.value)} placeholder="e.g. 1–12" />
          </label>
          <label className="modal-field">
            <span className="field-label">Series</span>
            <input type="text" value={formSeries} onChange={e => setFormSeries(e.target.value)} placeholder="Series" />
          </label>
        </div>

        {/* Catalogue */}
        <label className="modal-field">
          <span className="field-label">Catalogue</span>
          <input type="text" value={formCatalogue} onChange={e => setFormCatalogue(e.target.value)} placeholder="Catalogue" />
        </label>

        {/* BibTeX */}
        <label className="modal-field">
          <span className="field-label">Citation (BibTeX)</span>
          <textarea
            className="bibtex-textarea"
            value={formCitationBibtex}
            onChange={e => setFormCitationBibtex(e.target.value)}
            rows={6}
            placeholder="@article{…}"
          />
        </label>

        <div className="modal-actions">
          <button className="btn-secondary" onClick={() => onClose()}>
            {mode === "import" ? "Skip" : "Cancel"}
          </button>
          <button
            className="btn-primary"
            onClick={() => void onSave()}
            disabled={!formTitle.trim() || busy}
          >
            {mode === "import" ? "Save & Continue" : "Save"}
          </button>
        </div>
      </div>
    </Modal>
  );
}
