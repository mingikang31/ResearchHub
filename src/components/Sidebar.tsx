import { type ReactNode, useState } from "react";
import type { Category } from "../types";
import type { LibraryScope, ViewName } from "../lib/view";
import { UNCATEGORIZED_ID } from "../lib/view";
import {
  IconBookmark,
  IconClock,
  IconCompass,
  IconEdit,
  IconGraph,
  IconLibrary,
  IconLogo,
  IconMoon,
  IconNotebook,
  IconPanel,
  IconPlus,
  IconSearch,
  IconSettings,
  IconSparkle,
  IconSun,
  IconTrash
} from "./icons";

type SidebarProps = {
  view: ViewName;
  scope: LibraryScope;
  totalCount: number;
  readingCount: number;
  categories: Category[];
  categoryCounts: Record<string, number>;
  isDraggingPaper: boolean;
  isDark: boolean;
  onNavigate: (view: ViewName) => void;
  onSelectScope: (scope: LibraryScope) => void;
  onNewCategory: () => void;
  onEditCategory: (categoryId: string) => void;
  onDeleteCategory: (categoryId: string) => void;
  onDropPaper: (categoryId: string) => void;
  onToggleTheme: () => void;
  onOpenSettings: () => void;
  onHide: () => void;
};

export function Sidebar(props: SidebarProps) {
  const {
    view,
    scope,
    totalCount,
    readingCount,
    categories,
    categoryCounts,
    isDraggingPaper,
    isDark
  } = props;
  const [dropTarget, setDropTarget] = useState<string | null>(null);

  const inLibrary = view === "library" || view === "reader";
  const scopeActive = (kind: LibraryScope["kind"], id?: string) =>
    inLibrary && scope.kind === kind && (kind !== "category" || (scope.kind === "category" && scope.id === id));

  const orderedCategories = [
    ...categories.filter((category) => category.id !== UNCATEGORIZED_ID),
    ...categories.filter((category) => category.id === UNCATEGORIZED_ID)
  ];

  const navButton = (
    key: string,
    label: string,
    icon: ReactNode,
    active: boolean,
    onClick: () => void,
    count?: number
  ) => (
    <button key={key} className={`nav-item ${active ? "active" : ""}`} onClick={onClick}>
      {icon}
      <span className="nav-label">{label}</span>
      {count !== undefined && count > 0 && <span className="nav-count">{count}</span>}
    </button>
  );

  return (
    <aside className="sidebar">
      <div className="sidebar-top drag">
        <button className="icon-btn" onClick={props.onHide} title="Hide sidebar" aria-label="Hide sidebar">
          <IconPanel />
        </button>
      </div>

      <div className="sidebar-scroll">
        <div className="brand">
          <IconLogo size={22} />
          ResearchHub
        </div>

        <nav className="nav-group" aria-label="Library">
          {navButton("all", "All papers", <IconLibrary />, scopeActive("all"), () => props.onSelectScope({ kind: "all" }), totalCount)}
          {navButton("recent", "Recent", <IconClock />, scopeActive("recent"), () => props.onSelectScope({ kind: "recent" }))}
          {navButton("reading", "Reading list", <IconBookmark />, scopeActive("reading"), () => props.onSelectScope({ kind: "reading" }), readingCount)}
          {navButton("discover", "Discover", <IconCompass />, view === "discover", () => props.onNavigate("discover"))}
        </nav>

        <nav className="nav-group" aria-label="Workspace">
          {navButton("search", "Search", <IconSearch />, view === "search", () => props.onNavigate("search"))}
          {navButton("notebooks", "Notebooks", <IconNotebook />, view === "notebooks", () => props.onNavigate("notebooks"))}
          {navButton("assistant", "Assistant", <IconSparkle />, view === "assistant", () => props.onNavigate("assistant"))}
          {navButton("explorer", "Citation explorer", <IconGraph />, view === "explorer", () => props.onNavigate("explorer"))}
        </nav>

        <div className="sidebar-heading">
          <span>My library</span>
          <button className="icon-btn sm" onClick={props.onNewCategory} title="New category" aria-label="New category">
            <IconPlus size={14} />
          </button>
        </div>

        <div className="nav-group">
          {orderedCategories.map((category) => (
            <div
              key={category.id}
              className={`category-row ${dropTarget === category.id ? "drop-target" : ""}`}
              onDragOver={(event) => {
                if (!isDraggingPaper) return;
                event.preventDefault();
                event.dataTransfer.dropEffect = "move";
                setDropTarget(category.id);
              }}
              onDragLeave={() => setDropTarget((current) => (current === category.id ? null : current))}
              onDrop={(event) => {
                if (!isDraggingPaper) return;
                event.preventDefault();
                event.stopPropagation();
                setDropTarget(null);
                props.onDropPaper(category.id);
              }}
            >
              <button
                className={`nav-item ${scopeActive("category", category.id) ? "active" : ""}`}
                onClick={() => props.onSelectScope({ kind: "category", id: category.id })}
              >
                <span className="category-dot" style={{ background: category.color }} />
                <span className="nav-label">{category.name}</span>
                <span className="nav-count">{categoryCounts[category.id] ?? 0}</span>
              </button>
              {category.id !== UNCATEGORIZED_ID && (
                <div className="row-actions">
                  <button
                    className="icon-btn sm"
                    title="Edit category"
                    aria-label={`Edit ${category.name}`}
                    onClick={() => props.onEditCategory(category.id)}
                  >
                    <IconEdit size={13} />
                  </button>
                  <button
                    className="icon-btn sm"
                    title="Delete category"
                    aria-label={`Delete ${category.name}`}
                    onClick={() => props.onDeleteCategory(category.id)}
                  >
                    <IconTrash size={13} />
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
        <button className="new-category-btn" onClick={props.onNewCategory}>
          New category <IconPlus size={12} />
        </button>
      </div>

      <div className="sidebar-footer">
        <button className="nav-item" onClick={props.onOpenSettings}>
          <IconSettings />
          <span className="nav-label">Settings</span>
        </button>
        <button
          className="icon-btn"
          onClick={props.onToggleTheme}
          title={isDark ? "Switch to light mode" : "Switch to dark mode"}
          aria-label="Toggle theme"
        >
          {isDark ? <IconSun /> : <IconMoon />}
        </button>
      </div>
    </aside>
  );
}
