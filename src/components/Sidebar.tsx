import type { Category, PaperRecord } from "../types";
import {
  IconBook,
  IconNotebook,
  IconSearch,
  IconCompass,
  IconSparkle,
  IconSettings,
  IconImport,
  IconPlus,
  IconEdit,
  IconTrash,
} from "./icons";

type ViewMode = "library" | "notebooks" | "search" | "explorer" | "ai";

type SidebarProps = {
  viewMode: ViewMode;
  setViewMode: (mode: ViewMode) => void;
  papers: PaperRecord[];
  categories: Category[];
  selectedCategoryId: string | null;
  setSelectedCategoryId: (id: string | null) => void;
  draggedPaperId: string | null;
  dragActive: boolean;
  busy: boolean;
  onImport: () => void;
  onOpenAISettings: () => void;
  onOpenCategoryModal: (categoryId?: string) => void;
  onDeleteCategory: (categoryId: string) => void;
  onCategoryDrop: (categoryId: string) => void;
};

const NAV_ITEMS: Array<{ mode: ViewMode; label: string; Icon: typeof IconBook }> = [
  { mode: "library", label: "Library", Icon: IconBook },
  { mode: "notebooks", label: "Notebooks", Icon: IconNotebook },
  { mode: "search", label: "Search", Icon: IconSearch },
  { mode: "explorer", label: "Explorer", Icon: IconCompass },
  { mode: "ai", label: "AI Assistant", Icon: IconSparkle },
];

export function Sidebar({
  viewMode,
  setViewMode,
  papers,
  categories,
  selectedCategoryId,
  setSelectedCategoryId,
  draggedPaperId,
  dragActive,
  busy,
  onImport,
  onOpenAISettings,
  onOpenCategoryModal,
  onDeleteCategory,
  onCategoryDrop,
}: SidebarProps) {
  return (
    <aside className="app-sidebar">
      {/* ── Header ──────────────────────────────────────────────── */}
      <div className="sidebar-header">
        <div className="app-logo">
          <span className="app-logo-mark">R</span>
          <span className="app-logo-text">ResearchHub</span>
        </div>
        <button
          className="btn-import"
          onClick={onImport}
          disabled={busy}
          title="Import PDF (⌘O)"
        >
          <IconImport size={15} />
          <span>Import PDF</span>
        </button>
      </div>

      {/* ── Categories ──────────────────────────────────────────── */}
      <div className="sidebar-section">
        <div className="section-label">
          <span>Categories</span>
          <button
            className="btn-section-action"
            onClick={() => onOpenCategoryModal()}
            title="New category"
            aria-label="New category"
          >
            <IconPlus size={12} />
          </button>
        </div>
        <div className="category-list">
          {/* All Papers */}
          <div
            className={`category-item ${selectedCategoryId === null ? "active" : ""}`}
            onClick={() => setSelectedCategoryId(null)}
            onDragOver={(e) => {
              if (draggedPaperId) { e.preventDefault(); e.currentTarget.classList.add("drag-over"); }
            }}
            onDragLeave={(e) => e.currentTarget.classList.remove("drag-over")}
            onDrop={(e) => {
              e.preventDefault();
              e.currentTarget.classList.remove("drag-over");
            }}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => e.key === "Enter" && setSelectedCategoryId(null)}
          >
            <div className="category-dot" style={{ backgroundColor: "#6366f1" }} />
            <span className="category-name">All Papers</span>
            <span className="category-count">{papers.length}</span>
          </div>

          {/* User-defined categories */}
          {categories.map((cat) => (
            <div
              key={cat.id}
              className={`category-item ${selectedCategoryId === cat.id ? "active" : ""}`}
              onClick={() => setSelectedCategoryId(cat.id)}
              onDragOver={(e) => {
                if (draggedPaperId) { e.preventDefault(); e.currentTarget.classList.add("drag-over"); }
              }}
              onDragLeave={(e) => e.currentTarget.classList.remove("drag-over")}
              onDrop={(e) => {
                e.preventDefault();
                e.currentTarget.classList.remove("drag-over");
                void onCategoryDrop(cat.id);
              }}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => e.key === "Enter" && setSelectedCategoryId(cat.id)}
            >
              <div className="category-dot" style={{ backgroundColor: cat.color }} />
              <span className="category-name">{cat.name}</span>
              <span className="category-count">
                {papers.filter((p) => p.categoryId === cat.id).length}
              </span>
              {cat.id !== "uncategorized" && (
                <div className="category-actions">
                  <button
                    className="btn-cat-action"
                    onClick={(e) => { e.stopPropagation(); onOpenCategoryModal(cat.id); }}
                    title="Edit category"
                    aria-label="Edit category"
                  >
                    <IconEdit size={11} />
                  </button>
                  <button
                    className="btn-cat-action btn-cat-delete"
                    onClick={(e) => { e.stopPropagation(); void onDeleteCategory(cat.id); }}
                    title="Delete category"
                    aria-label="Delete category"
                  >
                    <IconTrash size={11} />
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
      </div>

      {/* ── Navigation ──────────────────────────────────────────── */}
      <nav className="sidebar-nav" aria-label="Main navigation">
        {NAV_ITEMS.map(({ mode, label, Icon }) => (
          <button
            key={mode}
            className={`nav-item ${viewMode === mode ? "active" : ""}`}
            onClick={() => setViewMode(mode)}
            aria-current={viewMode === mode ? "page" : undefined}
          >
            <Icon size={15} />
            <span>{label}</span>
          </button>
        ))}
      </nav>

      {/* ── Footer ──────────────────────────────────────────────── */}
      <div className="sidebar-footer">
        <button
          className="btn-settings-footer"
          onClick={onOpenAISettings}
          title="AI & Settings"
        >
          <IconSettings size={14} />
          <span>Settings</span>
        </button>
      </div>

      {/* ── Drop overlay ────────────────────────────────────────── */}
      {dragActive && (
        <div className="drop-overlay" aria-live="polite">
          <div className="drop-overlay-content">
            <IconImport size={36} />
            <span>Drop PDF to import</span>
          </div>
        </div>
      )}
    </aside>
  );
}
