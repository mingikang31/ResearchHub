import type { Category, PaperRecord } from "../types";
import { IconEdit, IconTrash } from "./icons";

type PaperCardProps = {
  paper: PaperRecord;
  isSelected: boolean;
  category?: Category;
  onSelect: () => void;
  onEdit: () => void;
  onDelete: () => void;
  onDragStart: () => void;
  onDragEnd: () => void;
};

export function formatPaperSubtitle(paper: PaperRecord): string {
  const byline = paper.authors.length
    ? paper.authors.slice(0, 3).join(", ")
    : "Unknown authors";
  const year = paper.year ? ` · ${paper.year}` : "";
  return `${byline}${year}`;
}

export function formatReadingTime(seconds: number): string {
  if (seconds < 60) return `${seconds}s`;
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  return `${hours}h ${minutes % 60}m`;
}

export function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

export function PaperCard({
  paper,
  isSelected,
  category,
  onSelect,
  onEdit,
  onDelete,
  onDragStart,
  onDragEnd,
}: PaperCardProps) {
  const categoryColor = category?.color ?? "#6366f1";

  return (
    <div
      className={`paper-card ${isSelected ? "selected" : ""}`}
      draggable
      onDragStart={onDragStart}
      onDragEnd={onDragEnd}
      onClick={onSelect}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => e.key === "Enter" && onSelect()}
      aria-selected={isSelected}
    >
      <div
        className="paper-card-color-bar"
        style={{ backgroundColor: categoryColor }}
        aria-hidden
      />
      <div className="paper-card-body">
        <h3 className="paper-card-title">{paper.title}</h3>
        <p className="paper-meta">{formatPaperSubtitle(paper)}</p>
        <div className="paper-stats">
          {paper.views > 0 && <span>{paper.views} {paper.views === 1 ? "view" : "views"}</span>}
          {paper.timeSpentSeconds > 0 && (
            <span>{formatReadingTime(paper.timeSpentSeconds)} read</span>
          )}
          <span>{formatDate(paper.importedAt)}</span>
        </div>
        {paper.readingProgress > 0 && (
          <div className="progress-bar" title={`${Math.round(paper.readingProgress)}% read`}>
            <div
              className="progress-fill"
              style={{ width: `${Math.min(100, paper.readingProgress)}%` }}
            />
          </div>
        )}
      </div>
      <div className="paper-card-actions">
        <button
          className="btn-paper-action"
          onClick={(e) => { e.stopPropagation(); onEdit(); }}
          title="Edit paper"
          aria-label="Edit paper"
        >
          <IconEdit size={13} />
        </button>
        <button
          className="btn-paper-action btn-paper-delete"
          onClick={(e) => { e.stopPropagation(); onDelete(); }}
          title="Delete paper"
          aria-label="Delete paper"
        >
          <IconTrash size={13} />
        </button>
      </div>
    </div>
  );
}
