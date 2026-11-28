import { useEffect, useMemo, useRef, useState } from "react";
import type { Category, PaperRecord } from "../types";
import type { LibraryScope } from "../lib/view";
import { readLocal, writeLocal } from "../lib/view";
import { formatAuthors, formatReadingTime, formatRelative, pluralize } from "../lib/format";
import { compareAlphabetical } from "../sorting";
import { EmptyState, Menu, type MenuItem, ProgressRing, Segmented } from "../components/ui";
import {
  IconBookmark,
  IconBookmarkFilled,
  IconClock,
  IconCopy,
  IconDownload,
  IconEdit,
  IconGraph,
  IconGrid,
  IconLibrary,
  IconLink,
  IconList,
  IconMore,
  IconPlus,
  IconSearch,
  IconSparkle,
  IconTrash,
  IconUpload,
  IconX
} from "../components/icons";

type SortKey = "opened" | "added" | "title" | "year";
type Layout = "grid" | "list";

const SORT_LABELS: Record<SortKey, string> = {
  opened: "Recently opened",
  added: "Recently added",
  title: "Title A–Z",
  year: "Newest first"
};

export type PaperActions = {
  open: (paperId: string) => void;
  editDetails: (paperId: string) => void;
  toggleReadingList: (paper: PaperRecord) => void;
  copyCitation: (paperId: string, format: "bibtex" | "ris") => void;
  saveCitation: (paperId: string, format: "bibtex" | "ris") => void;
  askAI: (paperId: string) => void;
  explore: (paperId: string) => void;
  remove: (paper: PaperRecord) => void;
};

type LibraryViewProps = {
  scope: LibraryScope;
  papers: PaperRecord[];
  categories: Category[];
  actions: PaperActions;
  onAddItem: () => void;
  onEditCategory: (categoryId: string) => void;
  onDragPaper: (paperId: string | null) => void;
  filterInputRef: React.RefObject<HTMLInputElement | null>;
};

function sortPapers(papers: PaperRecord[], key: SortKey): PaperRecord[] {
  const list = [...papers];
  switch (key) {
    case "opened":
      return list.sort(
        (a, b) =>
          (b.lastOpenedAt ?? "").localeCompare(a.lastOpenedAt ?? "") ||
          b.importedAt.localeCompare(a.importedAt)
      );
    case "added":
      return list.sort((a, b) => b.importedAt.localeCompare(a.importedAt));
    case "year":
      return list.sort((a, b) => (b.year ?? 0) - (a.year ?? 0) || compareAlphabetical(a.title, b.title));
    default:
      return list.sort((a, b) => compareAlphabetical(a.title, b.title));
  }
}

export function paperMenuItems(paper: PaperRecord, actions: PaperActions, options: { includeOpen?: boolean } = {}): MenuItem[] {
  return [
    ...(options.includeOpen ? [{ label: "Open", icon: <IconLibrary size={14} />, onSelect: () => actions.open(paper.id) }] : []),
    { label: "Edit details", icon: <IconEdit size={14} />, onSelect: () => actions.editDetails(paper.id) },
    {
      label: paper.readingList ? "Remove from reading list" : "Add to reading list",
      icon: paper.readingList ? <IconBookmarkFilled size={14} /> : <IconBookmark size={14} />,
      onSelect: () => actions.toggleReadingList(paper)
    },
    { kind: "separator" },
    { label: "Ask AI about this paper", icon: <IconSparkle size={14} />, onSelect: () => actions.askAI(paper.id) },
    { label: "Explore citations", icon: <IconGraph size={14} />, onSelect: () => actions.explore(paper.id) },
    { kind: "separator" },
    { label: "Copy BibTeX", icon: <IconCopy size={14} />, onSelect: () => actions.copyCitation(paper.id, "bibtex") },
    { label: "Copy RIS", icon: <IconCopy size={14} />, onSelect: () => actions.copyCitation(paper.id, "ris") },
    { label: "Save citation file…", icon: <IconDownload size={14} />, onSelect: () => actions.saveCitation(paper.id, "bibtex") },
    { kind: "separator" },
    { label: "Delete paper", icon: <IconTrash size={14} />, danger: true, onSelect: () => actions.remove(paper) }
  ];
}

export function LibraryView({
  scope,
  papers,
  categories,
  actions,
  onAddItem,
  onEditCategory,
  onDragPaper,
  filterInputRef
}: LibraryViewProps) {
  const [layout, setLayout] = useState<Layout>(() => readLocal<Layout>("rh-library-layout", "grid", ["grid", "list"]));
  const [sortKey, setSortKey] = useState<SortKey>(() =>
    readLocal<SortKey>("rh-library-sort", "opened", ["opened", "added", "title", "year"])
  );
  const [query, setQuery] = useState("");
  const [author, setAuthor] = useState<string | null>(null);
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => writeLocal("rh-library-layout", layout), [layout]);
  useEffect(() => writeLocal("rh-library-sort", sortKey), [sortKey]);

  // Reset local filters when switching collections.
  const scopeKey = scope.kind === "category" ? `category:${scope.id}` : scope.kind;
  useEffect(() => {
    setQuery("");
    setAuthor(null);
    scrollRef.current?.scrollTo({ top: 0 });
  }, [scopeKey]);

  const categoryById = useMemo(() => new Map(categories.map((category) => [category.id, category])), [categories]);
  const scopedCategory = scope.kind === "category" ? categoryById.get(scope.id) : undefined;

  const scoped = useMemo(() => {
    if (scope.kind === "category") return papers.filter((paper) => paper.categoryId === scope.id);
    if (scope.kind === "reading") return papers.filter((paper) => paper.readingList);
    if (scope.kind === "recent") {
      return papers
        .filter((paper) => paper.lastOpenedAt)
        .sort((a, b) => (b.lastOpenedAt ?? "").localeCompare(a.lastOpenedAt ?? ""))
        .slice(0, 40);
    }
    return papers;
  }, [papers, scope]);

  const topAuthors = useMemo(() => {
    const counts = new Map<string, number>();
    for (const paper of scoped) {
      for (const name of paper.authors) counts.set(name, (counts.get(name) ?? 0) + 1);
    }
    return [...counts.entries()]
      .filter(([, count]) => count > 1)
      .sort((a, b) => b[1] - a[1] || compareAlphabetical(a[0], b[0]))
      .slice(0, 12);
  }, [scoped]);

  const visible = useMemo(() => {
    const needle = query.trim().toLowerCase();
    const filtered = scoped.filter((paper) => {
      if (author && !paper.authors.includes(author)) return false;
      if (!needle) return true;
      const haystack = `${paper.title}\n${paper.authors.join(" ")}\n${paper.year ?? ""}\n${paper.doi ?? ""}\n${paper.publisher ?? ""}`.toLowerCase();
      return haystack.includes(needle);
    });
    return scope.kind === "recent" ? filtered : sortPapers(filtered, sortKey);
  }, [scoped, query, author, sortKey, scope.kind]);

  const totals = useMemo(() => {
    const seconds = scoped.reduce((sum, paper) => sum + (paper.timeSpentSeconds ?? 0), 0);
    const reading = scoped.filter((paper) => paper.readingList).length;
    const finished = scoped.filter((paper) => (paper.readingProgress ?? 0) >= 95).length;
    return { seconds, reading, finished };
  }, [scoped]);

  const title =
    scope.kind === "all"
      ? "All papers"
      : scope.kind === "recent"
        ? "Recent"
        : scope.kind === "reading"
          ? "Reading list"
          : scopedCategory?.name ?? "Collection";

  const subtitle =
    scope.kind === "recent"
      ? "Papers you have opened recently, most recent first."
      : scope.kind === "reading"
        ? "Papers you have saved to read next."
        : scope.kind === "all"
          ? "Everything in your library."
          : undefined;

  const startDrag = (event: React.DragEvent, paperId: string) => {
    event.dataTransfer.effectAllowed = "move";
    event.dataTransfer.setData("application/x-researchhub-paper", paperId);
    setDraggingId(paperId);
    onDragPaper(paperId);
  };

  const endDrag = () => {
    setDraggingId(null);
    onDragPaper(null);
  };

  const cardMenu = (paper: PaperRecord) => (
    <Menu
      items={paperMenuItems(paper, actions)}
      trigger={({ toggle }) => (
        <button
          className="icon-btn"
          aria-label="More actions"
          title="More actions"
          onClick={(event) => {
            event.stopPropagation();
            toggle();
          }}
        >
          <IconMore />
        </button>
      )}
    />
  );

  const renderEmpty = () => {
    if (query || author) {
      return (
        <EmptyState icon={<IconSearch size={22} />} title="No matches">
          No papers in this collection match {query ? `“${query}”` : ""}{query && author ? " by " : ""}{author ?? ""}.
        </EmptyState>
      );
    }
    if (scope.kind === "reading") {
      return (
        <EmptyState icon={<IconBookmark size={22} />} title="Your reading list is empty">
          Use the bookmark on any paper to save it here for later.
        </EmptyState>
      );
    }
    if (scope.kind === "recent") {
      return (
        <EmptyState icon={<IconClock size={22} />} title="Nothing opened yet">
          Papers you open will show up here so you can pick up where you left off.
        </EmptyState>
      );
    }
    return (
      <EmptyState
        icon={<IconUpload size={22} />}
        title={scope.kind === "category" ? `No papers in ${title} yet` : "Start your library"}
        action={
          <button className="btn btn-primary" onClick={onAddItem}>
            <IconPlus size={14} /> Add item
          </button>
        }
      >
        Add a PDF, an arXiv link or a DOI. You can also drop PDF files anywhere in the window.
        {scope.kind === "category" ? " New items are filed in this category." : ""}
      </EmptyState>
    );
  };

  return (
    <div className="view" ref={scrollRef}>
      <div className="view-inner">
        <header className="collection-header">
          <div className="page-title-row">
            {scopedCategory && <span className="category-dot" style={{ background: scopedCategory.color, width: 14, height: 14 }} />}
            <h1 className="page-title">{title}</h1>
            {scopedCategory && scopedCategory.id !== "uncategorized" && (
              <button
                className="round-btn"
                title="Edit category"
                aria-label="Edit category"
                onClick={() => onEditCategory(scopedCategory.id)}
              >
                <IconEdit size={14} />
              </button>
            )}
          </div>
          {subtitle && <p className="page-subtitle">{subtitle}</p>}
          {scoped.length > 0 && (
            <div className="collection-stats">
              <span><strong>{scoped.length}</strong> {scoped.length === 1 ? "paper" : "papers"}</span>
              <span><strong>{totals.reading}</strong> on reading list</span>
              <span><strong>{totals.finished}</strong> finished</span>
              <span><strong>{formatReadingTime(totals.seconds)}</strong> reading time</span>
            </div>
          )}
        </header>

        {topAuthors.length >= 3 && (
          <>
            <div className="section-title">Frequent authors</div>
            <div className="chip-row">
              {topAuthors.map(([name, count]) => (
                <button
                  key={name}
                  className={`chip chip-sm ${author === name ? "active" : ""}`}
                  onClick={() => setAuthor((current) => (current === name ? null : name))}
                >
                  {name}
                  <span className="chip-count">{count}</span>
                </button>
              ))}
            </div>
          </>
        )}

        {scoped.length > 0 && (
          <div className="library-toolbar">
            <div className="toolbar-title">
              Items <span>({visible.length}{visible.length !== scoped.length ? ` of ${scoped.length}` : ""})</span>
            </div>
            <button className="btn btn-secondary btn-sm" onClick={onAddItem}>
              <IconPlus size={13} /> Add
            </button>
            {scope.kind !== "recent" && (
              <Menu
                align="start"
                items={(Object.keys(SORT_LABELS) as SortKey[]).map((key) => ({
                  label: SORT_LABELS[key],
                  hint: key === sortKey ? "✓" : undefined,
                  onSelect: () => setSortKey(key)
                }))}
                trigger={({ toggle }) => (
                  <button className="btn btn-ghost btn-sm" onClick={toggle}>
                    {SORT_LABELS[sortKey]}
                  </button>
                )}
              />
            )}
            {author && (
              <button className="chip chip-sm active" onClick={() => setAuthor(null)}>
                {author} <IconX size={11} />
              </button>
            )}
            <div className="spacer" />
            <div className="input-with-icon filter">
              <IconSearch size={14} />
              <input
                ref={filterInputRef}
                className="input"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Escape") {
                    setQuery("");
                    event.currentTarget.blur();
                  }
                }}
                placeholder="Filter by title, author, year"
              />
              {!query && <span className="kbd">/</span>}
            </div>
            <Segmented<Layout>
              size="sm"
              value={layout}
              onChange={setLayout}
              options={[
                { value: "grid", label: <IconGrid size={14} />, title: "Cards" },
                { value: "list", label: <IconList size={14} />, title: "List" }
              ]}
            />
          </div>
        )}

        {visible.length === 0 ? (
          renderEmpty()
        ) : layout === "grid" ? (
          <div className="paper-grid">
            {visible.map((paper) => {
              const category = categoryById.get(paper.categoryId);
              return (
                <div
                  key={paper.id}
                  role="button"
                  tabIndex={0}
                  className={`paper-card ${draggingId === paper.id ? "dragging" : ""}`}
                  style={{ ["--cat" as string]: category?.color ?? "#94a3b8" }}
                  draggable
                  onDragStart={(event) => startDrag(event, paper.id)}
                  onDragEnd={endDrag}
                  onClick={() => actions.open(paper.id)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter") actions.open(paper.id);
                  }}
                >
                  <div className="paper-card-top">
                    <span className="badge">{paper.year ?? "n.d."}</span>
                    {scope.kind !== "category" && category && (
                      <span className="paper-card-category">{category.name}</span>
                    )}
                  </div>
                  <h3 className="paper-card-title">{paper.title}</h3>
                  <p className="paper-card-authors">{formatAuthors(paper.authors, 6)}</p>
                  <div className="paper-card-footer">
                    {paper.readingList && <IconBookmarkFilled size={13} className="reading-flag" />}
                    <span className="meta" title="Time spent reading">
                      <IconClock size={12} /> {formatReadingTime(paper.timeSpentSeconds)}
                    </span>
                    {!paper.localPath && (
                      <span className="meta" title="Link only, no local PDF">
                        <IconLink size={12} /> Link
                      </span>
                    )}
                    <span className="push" title={`${Math.round(paper.readingProgress ?? 0)}% read`}>
                      <ProgressRing value={paper.readingProgress ?? 0} />
                    </span>
                  </div>
                  <div className="paper-card-actions">
                    <button
                      className={`icon-btn ${paper.readingList ? "active" : ""}`}
                      title={paper.readingList ? "Remove from reading list" : "Add to reading list"}
                      aria-label="Toggle reading list"
                      onClick={(event) => {
                        event.stopPropagation();
                        actions.toggleReadingList(paper);
                      }}
                    >
                      {paper.readingList ? <IconBookmarkFilled size={14} /> : <IconBookmark size={14} />}
                    </button>
                    {cardMenu(paper)}
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="paper-table">
            <div className="paper-row paper-row-head">
              <span>Title</span>
              <span>Category</span>
              <span>Year</span>
              <span>Opened</span>
              <span />
            </div>
            {visible.map((paper) => {
              const category = categoryById.get(paper.categoryId);
              return (
                <div
                  key={paper.id}
                  role="button"
                  tabIndex={0}
                  className="paper-row"
                  draggable
                  onDragStart={(event) => startDrag(event, paper.id)}
                  onDragEnd={endDrag}
                  onClick={() => actions.open(paper.id)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter") actions.open(paper.id);
                  }}
                >
                  <div className="row-title">
                    <ProgressRing value={paper.readingProgress ?? 0} size={16} />
                    <div className="row-title-text">
                      <strong>{paper.title}</strong>
                      <span>{formatAuthors(paper.authors)}</span>
                    </div>
                  </div>
                  <span className="cell">
                    {category && <span className="category-dot" style={{ background: category.color, width: 8, height: 8, margin: 0 }} />}
                    {category?.name ?? "—"}
                  </span>
                  <span className="cell">{paper.year ?? "—"}</span>
                  <span className="cell">{paper.lastOpenedAt ? formatRelative(paper.lastOpenedAt) : "—"}</span>
                  <span onClick={(event) => event.stopPropagation()}>{cardMenu(paper)}</span>
                </div>
              );
            })}
          </div>
        )}
        {visible.length > 0 && scope.kind === "all" && (
          <p className="subtle" style={{ marginTop: 18, fontSize: 12 }}>
            {pluralize(papers.length, "paper")} · Drag a card onto a category in the sidebar to file it.
          </p>
        )}
      </div>
    </div>
  );
}
