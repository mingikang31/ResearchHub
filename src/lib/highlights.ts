import type { SavedHighlight } from "../types";

export type HighlightColor = "yellow" | "green" | "blue" | "pink" | "purple";

export const HIGHLIGHT_COLORS: Record<HighlightColor, { fill: string; solid: string; paper: string; label: string }> = {
  yellow: { fill: "rgba(250, 204, 21, 0.40)", solid: "#d9a90f", paper: "#fff6cf", label: "Yellow" },
  green: { fill: "rgba(74, 222, 128, 0.36)", solid: "#2f9e57", paper: "#e3f6e8", label: "Green" },
  blue: { fill: "rgba(96, 165, 250, 0.36)", solid: "#3d7fd6", paper: "#e2eefc", label: "Blue" },
  pink: { fill: "rgba(244, 114, 182, 0.34)", solid: "#d24b8e", paper: "#fbe4ef", label: "Pink" },
  purple: { fill: "rgba(167, 139, 250, 0.36)", solid: "#7d5fd8", paper: "#eee8fc", label: "Purple" }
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

/**
 * Converts a DOM selection range inside a rendered PDF page into page-relative rects.
 * Rects on the same line are merged so a highlight renders as clean bars.
 */
export function selectionGeometry(range: Range): { pageNumber: number; rects: HighlightRect[] } | null {
  const startNode = range.startContainer;
  const startElement = (startNode.nodeType === Node.ELEMENT_NODE ? startNode : startNode.parentElement) as Element | null;
  const slot = startElement?.closest(".pdf-page-slot") as HTMLElement | null;
  if (!slot) return null;
  const pageNumber = Number(slot.dataset.page);
  const box = slot.getBoundingClientRect();
  if (!pageNumber || box.width === 0 || box.height === 0) return null;

  const rects = Array.from(range.getClientRects())
    .filter((rect) => rect.width > 1 && rect.height > 2)
    .map((rect) => {
      const left = Math.max(rect.left, box.left);
      const top = Math.max(rect.top, box.top);
      const right = Math.min(rect.right, box.right);
      const bottom = Math.min(rect.bottom, box.bottom);
      return { x: (left - box.left) / box.width, y: (top - box.top) / box.height, w: (right - left) / box.width, h: (bottom - top) / box.height };
    })
    // Drop empty, clipped-away and implausibly tall rects (pdf.js end-of-content markers).
    .filter((rect) => rect.w > 0.002 && rect.h > 0.003 && rect.h < 0.06)
    .sort((a, b) => a.y - b.y || a.x - b.x);

  const merged: HighlightRect[] = [];
  for (const rect of rects) {
    const last = merged[merged.length - 1];
    const sameLine = last && Math.abs(last.y + last.h / 2 - (rect.y + rect.h / 2)) < Math.min(last.h, rect.h) * 0.5;
    if (sameLine && rect.x <= last.x + last.w + 0.012) {
      const right = Math.max(last.x + last.w, rect.x + rect.w);
      const bottom = Math.max(last.y + last.h, rect.y + rect.h);
      last.x = Math.min(last.x, rect.x);
      last.y = Math.min(last.y, rect.y);
      last.w = right - last.x;
      last.h = bottom - last.y;
    } else {
      merged.push({ ...rect });
    }
  }
  return merged.length ? { pageNumber, rects: merged } : null;
}

export function newHighlightId(): string {
  return typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `hl-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}
