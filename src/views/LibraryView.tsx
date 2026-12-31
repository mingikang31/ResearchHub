import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Category, PaperRecord } from "../types";
import type { LibraryScope } from "../lib/view";
import { readLocal, writeLocal } from "../lib/view";
import { formatAuthors, formatReadingTime, formatRelative, pluralize } from "../lib/format";
import { compareAlphabetical } from "../sorting";
import { EmptyState, Menu, type MenuItem, ProgressRing, Segmented } from "../components/ui";
import {
  IconBookmark,
  IconBookmarkFilled,
  IconCheck,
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

type SortKey = "year-desc" | "year-asc" | "title-asc" | "title-desc" | "author" | "added" | "opened";
type Layout = "grid" | "list";

const SORT_LABELS: Record<SortKey, string> = {
  "year-desc": "Year (newest first)",
  "year-asc": "Year (oldest first)",
  "title-asc": "Title (A–Z)",
  "title-desc": "Title (Z–A)",
  author: "First author (A–Z)",
  added: "Date added (newest first)",
  opened: "Last opened"
};
const SORT_KEYS = Object.keys(SORT_LABELS) as SortKey[];
// v2: the default changed to year; the old key kept "opened" for everyone who ever opened the app.
const SORT_STORAGE_KEY = "rh-library-sort-v2";

export type BulkPaperActions = {
  move: (paperIds: string[], categoryId: string) => Promise<boolean>;
  setReadingList: (paperIds: string[], value: boolean) => Promise<boolean>;
  remove: (paperIds: string[]) => Promise<boolean>;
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
  onDragPaper: (paperIds: string[] | null) => void;
  bulk: BulkPaperActions;
  filterInputRef: React.RefObject<HTMLInputElement | null>;
};

/** Family name for sorting: "Vaswani, Ashish" and "Ashish Vaswani" both give "Vaswani". */
function familyName(name: string | undefined): string {
  const value = name?.trim() ?? "";
  if (!value) return "";
  if (value.includes(",")) return value.split(",")[0].trim();
  const parts = value.split(/\s+/);
  return parts[parts.length - 1];
}

function sortPapers(papers: PaperRecord[], key: SortKey): PaperRecord[] {
  const list = [...papers];
  const byTitle = (a: PaperRecord, b: PaperRecord) => compareAlphabetical(a.title, b.title);
  // Papers without a year (or authors) go last whichever direction is chosen.
  const byYear = (direction: 1 | -1) => (a: PaperRecord, b: PaperRecord) => {
    if (!a.year !== !b.year) return a.year ? -1 : 1;
    return direction * ((a.year ?? 0) - (b.year ?? 0)) || byTitle(a, b);
  };
  switch (key) {
    case "opened":
      return list.sort(
        (a, b) =>
          (b.lastOpenedAt ?? "").localeCompare(a.lastOpenedAt ?? "") ||
          b.importedAt.localeCompare(a.importedAt)
      );
    case "added":
      return list.sort((a, b) => b.importedAt.localeCompare(a.importedAt));
    case "year-asc":
      return list.sort(byYear(1));
    case "title-asc":
      return list.sort(byTitle);
    case "title-desc":
      return list.sort((a, b) => byTitle(b, a));
    case "author":
      return list.sort((a, b) => {
        const left = a.authors[0];
        const right = b.authors[0];
        if (!left !== !right) return left ? -1 : 1;
        return (
          compareAlphabetical(familyName(left), familyName(right)) ||
          compareAlphabetical(left, right) ||
          byYear(-1)(a, b)
        );
      });
    default:
      return list.sort(byYear(-1));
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
  bulk,
  filterInputRef
}: LibraryViewProps) {
  const [layout, setLayout] = useState<Layout>(() => readLocal<Layout>("rh-library-layout", "grid", ["grid", "list"]));
  const [sortKey, setSortKey] = useState<SortKey>(() => readLocal<SortKey>(SORT_STORAGE_KEY, "year-desc", SORT_KEYS));
  const [query, setQuery] = useState("");
  const [author, setAuthor] = useState<string | null>(null);
  const [draggingIds, setDraggingIds] = useState<Set<string>>(new Set());
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [selectMode, setSelectMode] = useState(false);
  const [busy, setBusy] = useState(false);
  const anchorId = useRef<string | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const selecting = selectMode || selected.size > 0;

  useEffect(() => writeLocal("rh-library-layout", layout), [layout]);
  useEffect(() => writeLocal(SORT_STORAGE_KEY, sortKey), [sortKey]);

  const clearSelection = useCallback(() => {
    setSelected(new Set());
    setSelectMode(false);
    anchorId.current = null;
  }, []);

  // Reset local filters and selection when switching collections.
  const scopeKey = scope.kind === "category" ? `category:${scope.id}` : scope.kind;
  useEffect(() => {
    setQuery("");
    setAuthor(null);
    clearSelection();
    scrollRef.current?.scrollTo({ top: 0 });
  }, [scopeKey, clearSelection]);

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

  // Only papers you can see stay selected, so an action never touches hidden papers.
  useEffect(() => {
    setSelected((current) => {
      if (!current.size) return current;
      const visibleIds = new Set(visible.map((paper) => paper.id));
      const next = new Set([...current].filter((id) => visibleIds.has(id)));
      return next.size === current.size ? current : next;
    });
  }, [visible]);

  const toggleSelected = (paperId: string, range: boolean) => {
    // Read the anchor now: the state updater runs later, after it has moved.
    const ids = visible.map((paper) => paper.id);
    const from = anchorId.current ? ids.indexOf(anchorId.current) : -1;
    const to = ids.indexOf(paperId);
    setSelected((current) => {
      const next = new Set(current);
      if (range && from >= 0 && to >= 0) {
        for (const id of ids.slice(Math.min(from, to), Math.max(from, to) + 1)) next.add(id);
      } else if (next.has(paperId)) {
        next.delete(paperId);
      } else {
        next.add(paperId);
      }
      return next;
    });
    anchorId.current = paperId;
  };

  const selectAll = () => setSelected(new Set(visible.map((paper) => paper.id)));

  // ⌘A selects every visible paper; Escape clears the selection.
  useEffect(() => {
    const handle = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target?.closest("input, textarea, select, [contenteditable='true'], .modal")) return;
      if (event.key === "Escape" && selecting) {
        clearSelection();
      } else if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "a" && visible.length) {
        event.preventDefault();
        setSelectMode(true);
        setSelected(new Set(visible.map((paper) => paper.id)));
      }
    };
    window.addEventListener("keydown", handle);
    return () => window.removeEventListener("keydown", handle);
  }, [selecting, visible, clearSelection]);

  // A click opens the paper; ⌘-click, Shift-click, or any click while selecting picks it.
  const handleItemClick = (event: React.MouseEvent, paperId: string) => {
    if (selecting || event.metaKey || event.ctrlKey || event.shiftKey) {
      event.preventDefault();
      setSelectMode(true);
      toggleSelected(paperId, event.shiftKey);
      return;
    }
    actions.open(paperId);
  };

  const runBulk = async (work: (ids: string[]) => Promise<boolean>) => {
    const ids = visible.filter((paper) => selected.has(paper.id)).map((paper) => paper.id);
    if (!ids.length || busy) return;
    setBusy(true);
    try {
      if (await work(ids)) clearSelection();
    } finally {
      setBusy(false);
    }
  };

  const selectedPapers = visible.filter((paper) => selected.has(paper.id));
  const allOnReadingList = selectedPapers.length > 0 && selectedPapers.every((paper) => paper.readingList);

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

  // Dragging a selected paper drags the whole selection.
  const startDrag = (event: React.DragEvent, paperId: string) => {
    const ids = selected.has(paperId) ? visible.filter((paper) => selected.has(paper.id)).map((paper) => paper.id) : [paperId];
    event.dataTransfer.effectAllowed = "move";
    event.dataTransfer.setData("application/x-researchhub-paper", ids.join(","));
    if (ids.length > 1) {
      const badge = document.createElement("div");
      badge.className = "drag-count-badge";
      badge.textContent = `${ids.length} papers`;
      document.body.appendChild(badge);
      event.dataTransfer.setDragImage(badge, 20, 16);
      setTimeout(() => badge.remove(), 0);
    }
    setDraggingIds(new Set(ids));
    onDragPaper(ids);
  };

  const endDrag = () => {
    setDraggingIds(new Set());
    onDragPaper(null);
  };

  const checkbox = (paperId: string) => (
    <button
      type="button"
      className={`select-check ${selected.has(paperId) ? "checked" : ""}`}
      role="checkbox"
      aria-checked={selected.has(paperId)}
      aria-label={selected.has(paperId) ? "Deselect paper" : "Select paper"}
      title={selected.has(paperId) ? "Deselect" : "Select (or ⌘-click the card)"}
      onClick={(event) => {
        event.stopPropagation();
        setSelectMode(true);
        toggleSelected(paperId, event.shiftKey);
      }}
    >
      {selected.has(paperId) && <IconCheck size={12} />}
    </button>
  );

  const sortHeader = (label: string, keys: [SortKey, SortKey?]) => {
    const active = keys.includes(sortKey);
    const next = active && keys[1] ? (sortKey === keys[0] ? keys[1] : keys[0]) : keys[0];
    const arrow = !active ? "" : sortKey.endsWith("-asc") ? " ↑" : " ↓";
    return (
      <button type="button" className={`sort-head ${active ? "active" : ""}`} onClick={() => setSortKey(next)} title={`Sort by ${label.toLowerCase()}`}>
        {label}
        {arrow}
      </button>
    );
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
                items={SORT_KEYS.map((key) => ({
                  label: SORT_LABELS[key],
                  hint: key === sortKey ? "✓" : undefined,
                  onSelect: () => setSortKey(key)
                }))}
                trigger={({ toggle }) => (
                  <button className="btn btn-ghost btn-sm sort-trigger" onClick={toggle} title="Change the order">
                    <span className="subtle">Sort:</span> {SORT_LABELS[sortKey]}
                  </button>
                )}
              />
            )}
            <button
              className={`btn btn-sm ${selecting ? "btn-secondary active-toggle" : "btn-ghost"}`}
              onClick={() => (selecting ? clearSelection() : setSelectMode(true))}
              title={selecting ? "Stop selecting (Esc)" : "Select several papers (or ⌘-click a card)"}
            >
              {selecting ? "Done" : "Select"}
            </button>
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
                  aria-pressed={selecting ? selected.has(paper.id) : undefined}
                  className={`paper-card ${draggingIds.has(paper.id) ? "dragging" : ""} ${selecting ? "selecting" : ""} ${selected.has(paper.id) ? "selected" : ""}`}
                  style={{ ["--cat" as string]: category?.color ?? "#94a3b8" }}
                  draggable
                  onDragStart={(event) => startDrag(event, paper.id)}
                  onDragEnd={endDrag}
                  onClick={(event) => handleItemClick(event, paper.id)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter") actions.open(paper.id);
                    if (event.key === " ") {
                      event.preventDefault();
                      setSelectMode(true);
                      toggleSelected(paper.id, event.shiftKey);
                    }
                  }}
                >
                  {checkbox(paper.id)}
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
              <span className="row-head-title">
                {sortHeader("Title", ["title-asc", "title-desc"])}
                <span className="subtle">·</span>
                {sortHeader("Author", ["author"])}
              </span>
              <span>Category</span>
              {sortHeader("Year", ["year-desc", "year-asc"])}
              {sortHeader("Opened", ["opened"])}
              <span />
            </div>
            {visible.map((paper) => {
              const category = categoryById.get(paper.categoryId);
              return (
                <div
                  key={paper.id}
                  role="button"
                  tabIndex={0}
                  aria-pressed={selecting ? selected.has(paper.id) : undefined}
                  className={`paper-row ${selecting ? "selecting" : ""} ${selected.has(paper.id) ? "selected" : ""} ${draggingIds.has(paper.id) ? "dragging" : ""}`}
                  draggable
                  onDragStart={(event) => startDrag(event, paper.id)}
                  onDragEnd={endDrag}
                  onClick={(event) => handleItemClick(event, paper.id)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter") actions.open(paper.id);
                    if (event.key === " ") {
                      event.preventDefault();
                      setSelectMode(true);
                      toggleSelected(paper.id, event.shiftKey);
                    }
                  }}
                >
                  <div className="row-title">
                    {selecting ? checkbox(paper.id) : <ProgressRing value={paper.readingProgress ?? 0} size={16} />}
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
            {pluralize(papers.length, "paper")} · Drag a card onto a category in the sidebar to file it. ⌘-click or
            Shift-click cards to select several.
          </p>
        )}
      </div>

      {selecting && (
        <div className="bulk-bar" role="toolbar" aria-label="Selected papers">
          <span className="bulk-bar-count">
            {selected.size ? `${selected.size} selected` : "Select papers"}
          </span>
          {selected.size < visible.length ? (
            <button className="btn btn-ghost btn-sm" onClick={selectAll}>
              Select all {visible.length}
            </button>
          ) : (
            <button className="btn btn-ghost btn-sm" onClick={() => setSelected(new Set())}>
              Select none
            </button>
          )}
          <span className="bulk-bar-sep" />
          <Menu
            align="start"
            items={categories.map((category) => ({
              label: category.name,
              icon: <span className="category-dot" style={{ background: category.color, width: 9, height: 9, margin: 0 }} />,
              hint: selectedPapers.length && selectedPapers.every((paper) => paper.categoryId === category.id) ? "✓" : undefined,
              onSelect: () => void runBulk((ids) => bulk.move(ids, category.id))
            }))}
            trigger={({ toggle }) => (
              <button className="btn btn-primary btn-sm" onClick={toggle} disabled={!selected.size || busy}>
                <IconLibrary size={13} /> Move to category…
              </button>
            )}
          />
          <button
            className="btn btn-secondary btn-sm"
            disabled={!selected.size || busy}
            onClick={() => void runBulk((ids) => bulk.setReadingList(ids, !allOnReadingList))}
          >
            {allOnReadingList ? <IconBookmarkFilled size={13} /> : <IconBookmark size={13} />}
            {allOnReadingList ? "Remove from reading list" : "Add to reading list"}
          </button>
          <button
            className="btn btn-danger-ghost btn-sm"
            disabled={!selected.size || busy}
            onClick={() => void runBulk((ids) => bulk.remove(ids))}
          >
            <IconTrash size={13} /> Delete
          </button>
          <button className="icon-btn" onClick={clearSelection} aria-label="Clear selection" title="Clear selection (Esc)">
            <IconX size={14} />
          </button>
        </div>
      )}
    </div>
  );
}
