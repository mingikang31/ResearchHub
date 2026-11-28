import { useEffect, useMemo, useState } from "react";
import type { Category, PaperPatch, PaperRecord } from "../types";
import { parseAuthorsInput, parseYearInput } from "../lib/format";

export type PaperFormState = {
  categoryId: string;
  title: string;
  year: string;
  authors: string;
  abstract: string;
  link: string;
  doi: string;
  isbn: string;
  publisher: string;
  catalogue: string;
  issue: string;
  pages: string;
  series: string;
  citationBibtex: string;
};

export function formFromPaper(paper: PaperRecord, categoryOverride?: string): PaperFormState {
  return {
    categoryId: categoryOverride ?? (paper.categoryId || "uncategorized"),
    title: paper.title,
    year: paper.year ? String(paper.year) : "",
    authors: paper.authors.join("\n"),
    abstract: paper.abstract ?? paper.summary ?? "",
    link: paper.link ?? "",
    doi: paper.doi ?? "",
    isbn: paper.isbn ?? "",
    publisher: paper.publisher ?? "",
    catalogue: paper.catalogue ?? "",
    issue: paper.issue ?? "",
    pages: paper.pages ?? "",
    series: paper.series ?? "",
    citationBibtex: paper.citationBibtex ?? ""
  };
}

/** Validates the form and returns a patch, or an error message. */
export function patchFromForm(form: PaperFormState): { patch: PaperPatch } | { error: string } {
  const title = form.title.trim();
  if (!title) return { error: "Title cannot be empty." };
  const year = parseYearInput(form.year);
  if (Number.isNaN(year)) return { error: "Enter a four-digit year between 1900 and next year." };
  const abstract = form.abstract.trim();
  const text = (value: string) => value.trim() || undefined;

  return {
    patch: {
      title,
      year,
      authors: parseAuthorsInput(form.authors),
      abstract: abstract || undefined,
      summary: abstract || undefined,
      link: text(form.link),
      doi: text(form.doi),
      isbn: text(form.isbn),
      publisher: text(form.publisher),
      catalogue: text(form.catalogue),
      issue: text(form.issue),
      pages: text(form.pages),
      series: text(form.series),
      citationBibtex: text(form.citationBibtex)
    }
  };
}

export function usePaperForm(paper: PaperRecord | null, categoryOverride?: string) {
  // Key on the editable fields only: the paper object is replaced every time reading stats
  // change (every 30s while reading), and that must not wipe in-progress edits.
  const initialKey = paper ? JSON.stringify(formFromPaper(paper, categoryOverride)) : "";
  const initial = useMemo(() => (initialKey ? (JSON.parse(initialKey) as PaperFormState) : null), [initialKey]);
  const [form, setForm] = useState<PaperFormState | null>(initial);

  // Re-sync whenever a different paper (or a fresher copy of it) arrives.
  useEffect(() => {
    setForm(initial);
  }, [initial]);

  const dirty = useMemo(
    () => Boolean(form && initial && (Object.keys(form) as Array<keyof PaperFormState>).some((key) => form[key] !== initial[key])),
    [form, initial]
  );

  const update = (key: keyof PaperFormState, value: string) =>
    setForm((current) => (current ? { ...current, [key]: value } : current));

  return { form, setForm, update, dirty, reset: () => setForm(initial) };
}

type PaperFormFieldsProps = {
  form: PaperFormState;
  categories: Category[];
  update: (key: keyof PaperFormState, value: string) => void;
  autoFocusTitle?: boolean;
  onSubmit?: () => void;
};

const SHORT_FIELDS: Array<{ key: keyof PaperFormState; label: string; placeholder: string }> = [
  { key: "link", label: "Link", placeholder: "https://…" },
  { key: "doi", label: "DOI", placeholder: "10.xxxx/…" },
  { key: "isbn", label: "ISBN", placeholder: "" },
  { key: "publisher", label: "Publisher", placeholder: "" },
  { key: "catalogue", label: "Catalogue", placeholder: "" },
  { key: "issue", label: "Issue", placeholder: "" },
  { key: "pages", label: "Pages", placeholder: "e.g. 37–41" },
  { key: "series", label: "Series", placeholder: "" }
];

export function PaperFormFields({ form, categories, update, autoFocusTitle, onSubmit }: PaperFormFieldsProps) {
  const [showCitation, setShowCitation] = useState(Boolean(form.citationBibtex));
  const submitOnEnter = (event: React.KeyboardEvent) => {
    if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) onSubmit?.();
  };

  return (
    <div className="form-stack" onKeyDown={submitOnEnter}>
      <div className="field">
        <span className="field-label">Category</span>
        <div className="category-picker">
          {categories.map((category) => (
            <button
              key={category.id}
              type="button"
              className={`category-pill ${form.categoryId === category.id ? "active" : ""}`}
              onClick={() => update("categoryId", category.id)}
            >
              <span className="category-dot" style={{ background: category.color }} />
              {category.name}
            </button>
          ))}
        </div>
      </div>
      <label className="field">
        <span className="field-label">Title</span>
        <textarea
          className="textarea"
          rows={2}
          style={{ minHeight: 0 }}
          value={form.title}
          autoFocus={autoFocusTitle}
          onChange={(event) => update("title", event.target.value)}
        />
      </label>
      <label className="field">
        <span className="field-label">Year</span>
        <input className="input" value={form.year} placeholder="e.g. 2024" onChange={(event) => update("year", event.target.value)} />
      </label>
      <label className="field">
        <span className="field-label">Authors</span>
        <div>
          <textarea
            className="textarea"
            rows={3}
            value={form.authors}
            placeholder="One author per line"
            onChange={(event) => update("authors", event.target.value)}
          />
          <div className="field-hint">One per line, or separated by commas or semicolons.</div>
        </div>
      </label>
      <label className="field">
        <span className="field-label">Abstract</span>
        <textarea
          className="textarea"
          rows={6}
          value={form.abstract}
          onChange={(event) => update("abstract", event.target.value)}
        />
      </label>
      <div className="form-divider" />
      {SHORT_FIELDS.map((field) => (
        <label key={field.key} className="field">
          <span className="field-label">{field.label}</span>
          <input
            className="input"
            value={form[field.key]}
            placeholder={field.placeholder}
            onChange={(event) => update(field.key, event.target.value)}
          />
        </label>
      ))}
      <div className="field">
        <span className="field-label">Citation</span>
        {showCitation ? (
          <textarea
            className="textarea mono"
            rows={7}
            value={form.citationBibtex}
            placeholder="@article{…}"
            onChange={(event) => update("citationBibtex", event.target.value)}
          />
        ) : (
          <div>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setShowCitation(true)}>
              Add custom BibTeX
            </button>
            <div className="field-hint">Leave empty to generate it from the fields above.</div>
          </div>
        )}
      </div>
    </div>
  );
}
