import type { SavedHighlight } from "../types";

export type HighlightColor = "yellow" | "green" | "blue" | "pink" | "purple";

// Fills are opaque: the whole highlight layer is multiplied onto the page once, so overlapping
// highlights never add up to a darker band.
export const HIGHLIGHT_COLORS: Record<HighlightColor, { fill: string; solid: string; paper: string; label: string }> = {
  yellow: { fill: "rgb(253, 235, 161)", solid: "#d9a90f", paper: "#fff6cf", label: "Yellow" },
  green: { fill: "rgb(190, 243, 209)", solid: "#2f9e57", paper: "#e3f6e8", label: "Green" },
  blue: { fill: "rgb(198, 223, 253)", solid: "#3d7fd6", paper: "#e2eefc", label: "Blue" },
  pink: { fill: "rgb(251, 207, 230)", solid: "#d24b8e", paper: "#fbe4ef", label: "Pink" },
  purple: { fill: "rgb(223, 213, 253)", solid: "#7d5fd8", paper: "#eee8fc", label: "Purple" }
};

export const HIGHLIGHT_ORDER: HighlightColor[] = ["yellow", "green", "blue", "pink", "purple"];

/** Rect in page-relative fractions (0–1), so it survives zoom and resize. */
export type HighlightRect = { x: number; y: number; w: number; h: number };

export type PdfHighlight = {
  id: string;
  pageNumber: number;
  rects: HighlightRect[];
  text: string;
  color: HighlightColor;
  note: string;
  createdAt: string;
};

type StoredContent = { kind?: string; text?: string; color?: string };
type StoredPosition = { pageNumber?: number; rects?: HighlightRect[] };

export function fromSaved(saved: SavedHighlight): PdfHighlight | null {
  const content = (saved.content ?? {}) as StoredContent;
  const position = (saved.position ?? {}) as StoredPosition;
  if (!position.pageNumber || !Array.isArray(position.rects) || position.rects.length === 0) return null;
  const color = (HIGHLIGHT_ORDER as string[]).includes(content.color ?? "") ? (content.color as HighlightColor) : "yellow";
  return {
    id: saved.id,
    pageNumber: position.pageNumber,
    rects: position.rects,
    text: content.text ?? "",
    color,
    note: saved.comment?.text ?? "",
    createdAt: saved.createdAt
  };
}

export function toSaved(highlight: PdfHighlight): SavedHighlight {
  return {
    id: highlight.id,
    content: { kind: "rh-text-v1", text: highlight.text, color: highlight.color },
    position: { pageNumber: highlight.pageNumber, rects: highlight.rects },
    comment: highlight.note ? { text: highlight.note } : undefined,
    createdAt: highlight.createdAt
  };
}

/** Sort by reading order: page, then top edge. */
export function compareHighlights(a: PdfHighlight, b: PdfHighlight): number {
  return a.pageNumber - b.pageNumber || (a.rects[0]?.y ?? 0) - (b.rects[0]?.y ?? 0);
}

function area(rects: HighlightRect[]): number {
  return rects.reduce((sum, rect) => sum + rect.w * rect.h, 0);
}

/** Share of `inner` (0–1) that lies under `outer`. */
export function coveredBy(inner: HighlightRect[], outer: HighlightRect[]): number {
  let shared = 0;
  for (const a of inner) {
    for (const b of outer) {
      const w = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
      const h = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
      if (w > 0 && h > 0) shared += w * h;
    }
  }
  return Math.min(1, shared / (area(inner) || 1));
}

export function newHighlightId(): string {
  return typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `hl-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}
