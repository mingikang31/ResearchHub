import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Document, Page, pdfjs } from "react-pdf";
import type { PDFDocumentProxy } from "pdfjs-dist";
import "react-pdf/dist/Page/AnnotationLayer.css";
import "react-pdf/dist/Page/TextLayer.css";
import workerSrc from "pdfjs-dist/build/pdf.worker.min.mjs?url";
import { api, errorMessage } from "../lib/api";
import {
  HIGHLIGHT_COLORS,
  HIGHLIGHT_ORDER,
  type HighlightColor,
  type HighlightRect,
  type PdfHighlight,
  coveredBy
} from "../lib/highlights";
import {
  clickRange,
  type PageText,
  readPageText,
  syncNativeSelection,
  wordAt,
  wordRects,
  wordText
} from "../lib/pdfSelection";
import { readLocal, writeLocal } from "../lib/view";
import { Spinner } from "./ui";
import { IconCopy, IconInfo, IconMinus, IconMore, IconPen, IconPlus, IconSparkle, IconTrash, IconX } from "./icons";

pdfjs.GlobalWorkerOptions.workerSrc = workerSrc;

// Resolved against the page URL so they work from the dev server and from file:// builds.
const PDF_OPTIONS = {
  cMapUrl: new URL("cmaps/", document.baseURI).href,
  cMapPacked: true,
  standardFontDataUrl: new URL("standard_fonts/", document.baseURI).href,
  verbosity: pdfjs.VerbosityLevel.ERRORS
};

const ZOOM_MIN = 0.5;
const ZOOM_MAX = 3;
const PAGE_GAP = 18;
const PAD_TOP = 28;
const DEFAULT_RATIO = 11 / 8.5;
const NOTE_GAP = 22;
const NOTE_SPACING = 10;
const DEFAULT_NOTE_HEIGHT = 64;
const MAX_PAGE_WIDTH = 920;
// Notes may reach this far (share of page width) into the page's own blank margin.
const NOTE_OVERLAP = 0.07;
const EDGE = 12;
// Pointer travel (px) before a press becomes a selection rather than a click.
const DRAG_THRESHOLD = 4;

export type SelectionAction = "explain" | "define" | "why";

export type HighlightHandlers = {
  highlights: PdfHighlight[];
  onCreate: (input: { pageNumber: number; rects: HighlightRect[]; text: string; color: HighlightColor }) => string;
  onUpdate: (id: string, patch: Partial<Pick<PdfHighlight, "color" | "note" | "rects" | "text">>) => void;
  onDelete: (id: string) => void;
  focusRequest: { id: string; nonce: number } | null;
};

type PdfViewerProps = {
  paperId: string;
  onError: (message: string) => void;
  onPageChange: (page: number, numPages: number) => void;
  onAskAboutSelection: (kind: SelectionAction, text: string) => void;
  highlightHandlers: HighlightHandlers;
};

/** The passage being selected. `done` turns true when the drag ends, which shows the toolbar. */
type SelectionState = { pageNumber: number; rects: HighlightRect[]; text: string; done: boolean };

type Side = "left" | "right";

/** Where an internal link (citation, figure, section) points, as fractions of its page. */
type DestMarker = { page: number; y: number | null; x: number | null; nonce: number };

/**
 * Reads the target position out of an explicit PDF destination array
 * ([pageRef, {name: "XYZ"}, left, top, zoom], FitH, FitR, …). PDF coordinates start at the
 * bottom-left, so they are converted through the page viewport.
 */
async function destinationPoint(
  pdf: PDFDocumentProxy,
  dest: unknown,
  pageNumber: number
): Promise<{ x: number | null; y: number } | null> {
  if (!Array.isArray(dest)) return null;
  const kind = (dest[1] as { name?: string } | undefined)?.name;
  let x: number | null = null;
  let y: number | null = null;
  if (kind === "XYZ") {
    x = typeof dest[2] === "number" ? dest[2] : null;
    y = typeof dest[3] === "number" ? dest[3] : null;
  } else if (kind === "FitH" || kind === "FitBH") {
    y = typeof dest[2] === "number" ? dest[2] : null;
  } else if (kind === "FitR") {
    x = typeof dest[2] === "number" ? dest[2] : null;
    y = typeof dest[5] === "number" ? dest[5] : null;
  }
  if (y === null) return null;
  const page = await pdf.getPage(pageNumber);
  const viewport = page.getViewport({ scale: 1 });
  const [left, top] = viewport.convertToViewportPoint(x ?? 0, y);
  const clamp = (value: number) => Math.min(1, Math.max(0, value));
  return { x: x === null ? null : clamp(left / viewport.width), y: clamp(top / viewport.height) };
}

type PlacedNote = {
  highlight: PdfHighlight;
  side: Side;
  top: number;
  anchorX: number;
  anchorY: number;
};

function clampZoom(value: number) {
  return Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, Math.round(value * 100) / 100));
}

function lastPageKey(paperId: string) {
  return `rh-last-page:${paperId}`;
}

/**
 * Places notes beside their highlights without overlap. Each note prefers the margin on the
 * side where its passage starts; if that would push it noticeably further from the passage
 * than the opposite margin, it switches sides. Ambiguous ones keep the two columns balanced.
 */
function layoutNotes(
  entries: Array<{ highlight: PdfHighlight; desired: number; startX: number }>,
  heightOf: (id: string) => number,
  dual: boolean
): Array<{ highlight: PdfHighlight; side: Side; top: number }> {
  const floors: Record<Side, number> = { left: -Infinity, right: -Infinity };
  const counts: Record<Side, number> = { left: 0, right: 0 };
  const placed: Array<{ highlight: PdfHighlight; side: Side; top: number }> = [];

  for (const entry of [...entries].sort((a, b) => a.desired - b.desired)) {
    const height = heightOf(entry.highlight.id);
    const topFor = (side: Side) => Math.max(entry.desired, floors[side]);
    let side: Side = "right";
    if (dual) {
      const preferred: Side | null = entry.startX < 0.45 ? "left" : entry.startX > 0.55 ? "right" : null;
      const shift = (candidate: Side) => topFor(candidate) - entry.desired;
      if (preferred) {
        // Stay on the passage's side unless that pushes the note well below it: a connector
        // crossing the page is messier than a note sitting one slot lower.
        const other: Side = preferred === "left" ? "right" : "left";
        side = shift(preferred) <= shift(other) + Math.max(140, height * 1.6) ? preferred : other;
      } else if (shift("left") !== shift("right")) {
        side = shift("left") < shift("right") ? "left" : "right";
      } else {
        side = counts.left < counts.right ? "left" : "right";
      }
    }
    const top = topFor(side);
    placed.push({ highlight: entry.highlight, side, top });
    floors[side] = top + height + NOTE_SPACING;
    counts[side] += 1;
  }
  return placed;
}

/** One rendered page. Memoised so notes, selection and scrolling never touch the canvas. */
const PdfPage = memo(function PdfPage({
  pageNumber,
  width,
  onRatio,
  onRendered
}: {
  pageNumber: number;
  width: number;
  onRatio: (pageNumber: number, ratio: number) => void;
  onRendered: (pageNumber: number) => void;
}) {
  return (
    <Page
      pageNumber={pageNumber}
      width={width}
      loading={null}
      onLoadSuccess={(page) => onRatio(pageNumber, page.originalHeight / page.originalWidth)}
      onRenderSuccess={() => onRendered(pageNumber)}
    />
  );
});

export function PdfViewer({ paperId, onError, onPageChange, onAskAboutSelection, highlightHandlers }: PdfViewerProps) {
  const { highlights } = highlightHandlers;
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const [bytes, setBytes] = useState<Uint8Array | null>(null);
  const [mode, setMode] = useState<"data" | "blob">("data");
  const [blobUrl, setBlobUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState<string | null>(null);
  const [numPages, setNumPages] = useState(0);
  const [defaultRatio, setDefaultRatio] = useState(DEFAULT_RATIO);
  const [ratios, setRatios] = useState<Record<number, number>>({});
  const [containerWidth, setContainerWidth] = useState(0);
  const [zoom, setZoom] = useState(1);
  const [currentPage, setCurrentPage] = useState(1);
  const [range, setRange] = useState<[number, number]>([0, 3]);
  const [resumePage, setResumePage] = useState<number | null>(null);
  const [pageInput, setPageInput] = useState("1");
  const [selection, setSelection] = useState<SelectionState | null>(null);
  const [flashId, setFlashId] = useState<string | null>(null);
  const [openNoteIds, setOpenNoteIds] = useState<Set<string>>(new Set());
  const [focusNote, setFocusNote] = useState<{ id: string; nonce: number } | null>(null);
  const [activeNoteId, setActiveNoteId] = useState<string | null>(null);
  const [noteHeights, setNoteHeights] = useState<Record<string, number>>({});
  const [showNotes, setShowNotes] = useState(() => readLocal("rh-margin-notes", "shown", ["shown", "hidden"]) === "shown");
  const [lastColor, setLastColor] = useState<HighlightColor>(() => readLocal<HighlightColor>("rh-highlight-color", "yellow", HIGHLIGHT_ORDER));
  const [destMarker, setDestMarker] = useState<DestMarker | null>(null);
  const [backStack, setBackStack] = useState<Array<{ top: number; page: number }>>([]);
  const pdfRef = useRef<PDFDocumentProxy | null>(null);
  const anchorRef = useRef<{ page: number; fraction: number } | null>(null);
  const flashTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const onErrorRef = useRef(onError);
  onErrorRef.current = onError;

  useEffect(() => writeLocal("rh-margin-notes", showNotes ? "shown" : "hidden"), [showNotes]);
  useEffect(() => writeLocal("rh-highlight-color", lastColor), [lastColor]);

  const flash = useCallback((id: string) => {
    setFlashId(id);
    if (flashTimer.current) clearTimeout(flashTimer.current);
    flashTimer.current = setTimeout(() => setFlashId(null), 1500);
  }, []);

  /* ── Load bytes for this paper ─────────────────────────────────── */

  useEffect(() => {
    let cancelled = false;
    setBytes(null);
    setMode("data");
    setNumPages(0);
    setRatios({});
    setDefaultRatio(DEFAULT_RATIO);
    setFailed(null);
    setLoading(true);
    setCurrentPage(1);
    setResumePage(null);
    setSelection(null);
    setOpenNoteIds(new Set());
    setActiveNoteId(null);
    setDestMarker(null);
    setBackStack([]);
    pdfRef.current = null;
    anchorRef.current = null;
    scrollRef.current?.scrollTo({ top: 0 });

    api("getPaperPdfData", paperId)
      .then((data) => {
        if (cancelled) return;
        if (!data || data.length === 0) {
          setFailed("The saved PDF file is missing. Re-import this paper to restore it.");
          setLoading(false);
          return;
        }
        setBytes(Uint8Array.from(data));
      })
      .catch((error) => {
        if (cancelled) return;
        setFailed(errorMessage(error, "Failed to load the PDF."));
        setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [paperId]);

  useEffect(() => {
    return () => {
      if (blobUrl) URL.revokeObjectURL(blobUrl);
    };
  }, [blobUrl]);

  // pdf.js transfers the buffer it is given to its worker, so hand it a fresh copy.
  const file = useMemo(() => {
    if (!bytes) return null;
    if (mode === "blob") return blobUrl;
    return { data: bytes.slice() };
  }, [bytes, mode, blobUrl]);

  /* ── Layout ────────────────────────────────────────────────────── */

  useEffect(() => {
    const element = scrollRef.current;
    if (!element) return;
    let timer: ReturnType<typeof setTimeout> | null = null;
    setContainerWidth(element.clientWidth);
    const observer = new ResizeObserver(() => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => setContainerWidth(element.clientWidth), 140);
    });
    observer.observe(element);
    return () => {
      observer.disconnect();
      if (timer) clearTimeout(timer);
    };
  }, []);

  // Highlights that show a sticky note in the margin.
  const stickies = useMemo(
    () => highlights.filter((highlight) => highlight.note.trim() || openNoteIds.has(highlight.id)),
    [highlights, openNoteIds]
  );
  const notesVisible = showNotes && stickies.length > 0;
  const noteWidth = Math.round(Math.min(236, Math.max(184, containerWidth * 0.16)));
  // The page width depends only on the reader's width and zoom, never on notes: opening or closing
  // a note must not re-render the PDF. Notes use the space beside the page and, if that is tight,
  // a little of the page's own blank margin; the page only slides sideways to make room.
  const baseWidth = Math.max(
    320,
    Math.min(MAX_PAGE_WIDTH, containerWidth - 56, (containerWidth - noteWidth - EDGE * 2) / (1 - NOTE_OVERLAP))
  );
  const pageWidth = Math.round(baseWidth * zoom);
  const minNoteSpace = noteWidth + EDGE - pageWidth * NOTE_OVERLAP;
  const dual = notesVisible && containerWidth >= pageWidth + minNoteSpace * 2;
  const rightSpace = notesVisible ? minNoteSpace : EDGE;
  const totalWidth = Math.round(Math.max(containerWidth, EDGE + pageWidth + rightSpace));
  const pageLeft = Math.round(Math.min((totalWidth - pageWidth) / 2, totalWidth - pageWidth - rightSpace));
  const noteInset = Math.max(-NOTE_GAP, noteWidth + EDGE - (totalWidth - pageWidth - pageLeft));
  // Relative to the page's left edge.
  const noteX: Record<Side, number> = { left: noteInset - noteWidth, right: pageWidth - noteInset };
  const shownWidth = useRef(pageWidth);
  const slides = shownWidth.current === pageWidth;
  useEffect(() => {
    shownWidth.current = pageWidth;
  }, [pageWidth]);

  const heights = useMemo(
    () => Array.from({ length: numPages }, (_unused, index) => Math.round(pageWidth * (ratios[index + 1] ?? defaultRatio))),
    [numPages, pageWidth, ratios, defaultRatio]
  );

  const offsets = useMemo(() => {
    const result: number[] = [];
    let y = PAD_TOP;
    for (const height of heights) {
      result.push(y);
      y += height + PAGE_GAP;
    }
    return result;
  }, [heights]);

  const totalHeight = numPages ? (offsets[numPages - 1] ?? 0) + (heights[numPages - 1] ?? 0) + 96 : 0;

  const placedNotes: PlacedNote[] = useMemo(() => {
    if (!notesVisible) return [];
    const entries = stickies
      .filter((highlight) => offsets[highlight.pageNumber - 1] !== undefined && highlight.rects.length > 0)
      .map((highlight) => {
        const pageTop = offsets[highlight.pageNumber - 1];
        const first = highlight.rects[0];
        return {
          highlight,
          desired: pageTop + first.y * heights[highlight.pageNumber - 1] - 10,
          startX: first.x + Math.min(first.w, 0.2) / 2
        };
      });
    return layoutNotes(entries, (id) => noteHeights[id] ?? DEFAULT_NOTE_HEIGHT, dual).map(({ highlight, side, top }) => {
      const pageTop = offsets[highlight.pageNumber - 1];
      const pageHeight = heights[highlight.pageNumber - 1];
      const first = highlight.rects[0];
      const edge =
        side === "left"
          ? Math.min(...highlight.rects.map((rect) => rect.x))
          : Math.max(...highlight.rects.map((rect) => rect.x + rect.w));
      return {
        highlight,
        side,
        top,
        anchorX: edge * pageWidth,
        anchorY: pageTop + (first.y + first.h / 2) * pageHeight
      };
    });
  }, [notesVisible, stickies, offsets, heights, noteHeights, dual, pageWidth]);

  const pageAt = useCallback(
    (y: number) => {
      let lo = 0;
      let hi = offsets.length - 1;
      let found = 0;
      while (lo <= hi) {
        const mid = (lo + hi) >> 1;
        if (offsets[mid] <= y) {
          found = mid;
          lo = mid + 1;
        } else {
          hi = mid - 1;
        }
      }
      return found;
    },
    [offsets]
  );

  const syncScroll = useCallback(() => {
    const element = scrollRef.current;
    if (!element || offsets.length === 0) return;
    const top = element.scrollTop;
    const viewport = element.clientHeight;
    const focusIndex = pageAt(top + viewport * 0.35);
    const firstIndex = pageAt(top);
    const lastIndex = pageAt(top + viewport);
    setCurrentPage(focusIndex + 1);
    setRange([Math.max(0, firstIndex - 2), Math.min(offsets.length - 1, lastIndex + 2)]);
    const height = heights[firstIndex] || 1;
    anchorRef.current = { page: firstIndex, fraction: (top - offsets[firstIndex]) / height };
  }, [offsets, heights, pageAt]);

  // Keep the reading position stable when the page size changes (zoom/resize/note margins).
  useLayoutEffect(() => {
    const element = scrollRef.current;
    const anchor = anchorRef.current;
    if (element && anchor && offsets[anchor.page] !== undefined) {
      element.scrollTop = offsets[anchor.page] + anchor.fraction * (heights[anchor.page] ?? 0);
    }
    syncScroll();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pageWidth, numPages]);

  useEffect(() => {
    const element = scrollRef.current;
    if (!element) return;
    let frame = 0;
    const handleScroll = () => {
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        syncScroll();
      });
    };
    element.addEventListener("scroll", handleScroll, { passive: true });
    return () => {
      element.removeEventListener("scroll", handleScroll);
      if (frame) cancelAnimationFrame(frame);
    };
  }, [syncScroll]);

  // Pinch / ctrl+wheel zoom needs a non-passive listener to suppress page scrolling.
  useEffect(() => {
    const element = scrollRef.current;
    if (!element) return;
    const handleWheel = (event: WheelEvent) => {
      if (!event.ctrlKey && !event.metaKey) return;
      event.preventDefault();
      setZoom((current) => clampZoom(current * Math.exp(-event.deltaY * 0.01)));
    };
    element.addEventListener("wheel", handleWheel, { passive: false });
    return () => element.removeEventListener("wheel", handleWheel);
  }, []);

  /* ── Page tracking, progress, resume ───────────────────────────── */

  useEffect(() => {
    setPageInput(String(currentPage));
    if (!numPages) return;
    onPageChange(currentPage, numPages);
    const timer = setTimeout(() => writeLocal(lastPageKey(paperId), String(currentPage)), 600);
    if (resumePage && currentPage >= resumePage - 1) setResumePage(null);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentPage, numPages, paperId]);

  useEffect(() => {
    if (!resumePage) return;
    const timer = setTimeout(() => setResumePage(null), 12000);
    return () => clearTimeout(timer);
  }, [resumePage]);

  const scrollToY = useCallback((top: number) => {
    scrollRef.current?.scrollTo({ top: Math.max(0, top), behavior: "smooth" });
  }, []);

  const scrollToPage = useCallback(
    (page: number) => {
      const index = Math.min(Math.max(page, 1), numPages) - 1;
      if (offsets[index] !== undefined) scrollToY(offsets[index] - 12);
    },
    [offsets, numPages, scrollToY]
  );

  /* ── Internal links: citations, figures, sections ──────────────── */

  // react-pdf keeps the onItemClick it was first given, so it calls through this ref to
  // always reach the current layout.
  const jumpToDestinationRef = useRef<(item: { dest?: unknown; pageNumber: number }) => void>(() => undefined);
  jumpToDestinationRef.current = ({ dest, pageNumber }) => {
    const element = scrollRef.current;
    const index = Math.min(Math.max(pageNumber, 1), numPages) - 1;
    if (!element || offsets[index] === undefined) return;
    const from = { top: element.scrollTop, page: currentPage };
    const go = (point: { x: number | null; y: number } | null) => {
      const fraction = point?.y ?? null;
      const pageTop = offsets[index];
      const target = fraction === null ? pageTop - 12 : pageTop + fraction * heights[index] - element.clientHeight * 0.22;
      setBackStack((stack) => [...stack.slice(-19), from]);
      setResumePage(null);
      setSelection(null);
      scrollToY(target);
      setDestMarker({ page: index + 1, y: fraction, x: point?.x ?? null, nonce: Date.now() });
    };
    const pdf = pdfRef.current;
    if (!pdf) return go(null);
    destinationPoint(pdf, dest, index + 1).then(go, () => go(null));
  };

  const goBack = useCallback(() => {
    const last = backStack[backStack.length - 1];
    if (!last) return;
    scrollToY(last.top);
    setBackStack((stack) => stack.slice(0, -1));
    setDestMarker(null);
  }, [backStack, scrollToY]);

  // ⌘[ (or ⌥←) goes back after following a link, wherever focus is in the reader.
  useEffect(() => {
    if (!backStack.length) return;
    const handle = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target?.closest("input, textarea, [contenteditable='true']")) return;
      if ((event.key === "[" && event.metaKey) || (event.key === "ArrowLeft" && event.altKey)) {
        event.preventDefault();
        goBack();
      }
    };
    window.addEventListener("keydown", handle);
    return () => window.removeEventListener("keydown", handle);
  }, [backStack.length, goBack]);

  useEffect(() => {
    if (!destMarker) return;
    const timer = setTimeout(() => setDestMarker((current) => (current?.nonce === destMarker.nonce ? null : current)), 2600);
    return () => clearTimeout(timer);
  }, [destMarker]);

  // Jump to a highlight requested from the side panel.
  const focusRequest = highlightHandlers.focusRequest;
  useEffect(() => {
    if (!focusRequest || !numPages) return;
    const highlight = highlights.find((entry) => entry.id === focusRequest.id);
    if (!highlight || offsets[highlight.pageNumber - 1] === undefined) return;
    const pageTop = offsets[highlight.pageNumber - 1];
    const y = pageTop + (highlight.rects[0]?.y ?? 0) * heights[highlight.pageNumber - 1];
    scrollToY(y - (scrollRef.current?.clientHeight ?? 600) * 0.3);
    flash(highlight.id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusRequest?.nonce, numPages]);

  /* ── Notes ─────────────────────────────────────────────────────── */

  const openNote = useCallback(
    (id: string) => {
      setOpenNoteIds((current) => (current.has(id) ? current : new Set(current).add(id)));
      setShowNotes(true);
      setActiveNoteId(id);
      setFocusNote({ id, nonce: Date.now() });
    },
    []
  );

  const closeEmptyNote = useCallback((id: string) => {
    setOpenNoteIds((current) => {
      if (!current.has(id)) return current;
      const next = new Set(current);
      next.delete(id);
      return next;
    });
  }, []);

  /* ── Selection & highlight clicks ──────────────────────────────── */

  const pageTexts = useRef(new Map<number, PageText>());
  const endDrag = useRef<(() => void) | null>(null);
  useEffect(() => () => endDrag.current?.(), [paperId]);

  const pageText = (slot: HTMLElement): PageText | null => {
    const pageNumber = Number(slot.dataset.page);
    const cached = pageTexts.current.get(pageNumber);
    if (cached?.words[0].startNode.isConnected && Math.abs(cached.width - slot.offsetWidth) < 1) return cached;
    const fresh = readPageText(slot);
    if (fresh) pageTexts.current.set(pageNumber, fresh);
    else pageTexts.current.delete(pageNumber);
    return fresh;
  };

  const clearSelection = useCallback(() => {
    window.getSelection()?.removeAllRanges();
    setSelection(null);
  }, []);

  const handleRatio = useCallback((pageNumber: number, ratio: number) => {
    setRatios((current) => (Math.abs((current[pageNumber] ?? 0) - ratio) < 0.001 ? current : { ...current, [pageNumber]: ratio }));
  }, []);
  // The canvas is redrawn: word edges have to be read from it again.
  const handleRendered = useCallback((pageNumber: number) => void pageTexts.current.delete(pageNumber), []);
  const handleItemClick = useCallback((item: { dest?: unknown; pageNumber: number }) => jumpToDestinationRef.current(item), []);

  const clickHighlight = (slot: HTMLElement, clientX: number, clientY: number) => {
    const box = slot.getBoundingClientRect();
    const fx = (clientX - box.left) / box.width;
    const fy = (clientY - box.top) / box.height;
    const pageNumber = Number(slot.dataset.page);
    const hit = highlights.find(
      (highlight) =>
        highlight.pageNumber === pageNumber &&
        highlight.rects.some((r) => fx >= r.x && fx <= r.x + r.w && fy >= r.y - 0.002 && fy <= r.y + r.h + 0.002)
    );
    if (hit) openNote(hit.id);
    else setActiveNoteId(null);
  };

  // Selecting text: the press, drag and release are handled here rather than by the browser, so the
  // passage always follows whole words and what is shown while dragging is exactly what is saved.
  const handleMouseDown = (event: React.MouseEvent) => {
    const element = scrollRef.current;
    const target = event.target as HTMLElement;
    if (event.button !== 0 || !element || target.closest(".sticky-note, .selection-toolbar")) return;
    // A press on the scrollbar lands on the scroller itself, outside its content box.
    const frame = element.getBoundingClientRect();
    if (event.clientX > frame.left + element.clientWidth || event.clientY > frame.top + element.clientHeight) return;

    event.preventDefault(); // No native selection or link dragging. This also stops focus moving, so:
    element.focus({ preventScroll: true });
    endDrag.current?.();
    clearSelection();
    const slot = target.closest(".pdf-page-slot") as HTMLElement | null;
    if (!slot) {
      setActiveNoteId(null);
      return;
    }

    const page = pageText(slot);
    const pageNumber = Number(slot.dataset.page);
    const locate = (clientX: number, clientY: number) => {
      const box = slot.getBoundingClientRect();
      return { x: clientX - box.left, y: clientY - box.top };
    };
    const down = locate(event.clientX, event.clientY);
    const pressed = page ? wordAt(page, down.x, down.y) : 0;
    let span: [number, number] | null = null;
    let reached = pressed;
    const show = (next: [number, number], done: boolean) => {
      if (!page) return;
      if (!done && span && span[0] === next[0] && span[1] === next[1]) return;
      span = next;
      setSelection({ pageNumber, rects: wordRects(page, ...next), text: done ? wordText(page, ...next) : "", done });
      if (done) syncNativeSelection(page, ...next);
    };
    if (page && event.detail > 1) {
      show(clickRange(page, pressed, event.detail), true);
      return;
    }

    let dragging = false;
    let pointer = { x: event.clientX, y: event.clientY };
    let timer = 0;
    const update = () => {
      if (!page) return;
      const at = locate(pointer.x, pointer.y);
      reached = wordAt(page, at.x, at.y, reached);
      let from = pressed;
      let to = reached;
      // A drag that starts or stops in the space between two words doesn't include the word it hasn't touched.
      const forward = to >= from;
      const sameLine = (a: number, b: number) => page.words[a]?.line === page.words[b]?.line;
      if (from !== to) {
        if (forward && down.x > page.words[from].x1) from += 1;
        else if (!forward && down.x < page.words[from].x0) from -= 1;
      }
      if (from !== to) {
        if (forward && at.x < page.words[to].x0 && sameLine(to, to - 1)) to -= 1;
        else if (!forward && at.x > page.words[to].x1 && sameLine(to, to + 1)) to += 1;
      }
      show([from, to], false);
    };
    // Keep scrolling while the pointer is held at the top or bottom edge.
    const autoScroll = () => {
      const view = element.getBoundingClientRect();
      const over = pointer.y < view.top + 28 ? pointer.y - view.top - 28 : pointer.y > view.bottom - 28 ? pointer.y - view.bottom + 28 : 0;
      if (over) {
        element.scrollTop += Math.max(-18, Math.min(18, over * 0.35));
        update();
      }
      timer = requestAnimationFrame(autoScroll);
    };
    const move = (next: MouseEvent) => {
      pointer = { x: next.clientX, y: next.clientY };
      if (!dragging) {
        if (!page || Math.hypot(pointer.x - event.clientX, pointer.y - event.clientY) < DRAG_THRESHOLD) return;
        dragging = true;
        timer = requestAnimationFrame(autoScroll);
      }
      update();
    };
    const stop = () => {
      window.removeEventListener("mousemove", move);
      window.removeEventListener("mouseup", up);
      cancelAnimationFrame(timer);
      endDrag.current = null;
    };
    const up = (release: MouseEvent) => {
      stop();
      if (dragging) {
        if (span) show(span, true);
        // Releasing over the link the drag started on would otherwise follow it.
        const swallow = (click: MouseEvent) => {
          click.preventDefault();
          click.stopPropagation();
        };
        window.addEventListener("click", swallow, { capture: true, once: true });
        setTimeout(() => window.removeEventListener("click", swallow, { capture: true }), 0);
      } else if (!target.closest("a")) {
        clickHighlight(slot, release.clientX, release.clientY);
      }
    };
    window.addEventListener("mousemove", move);
    window.addEventListener("mouseup", up);
    endDrag.current = stop;
  };

  const createHighlight = (color: HighlightColor, withNote: boolean) => {
    if (!selection) return;
    const { pageNumber, rects, text } = selection;
    setLastColor(color);
    clearSelection();
    // Highlighting the same passage again changes the existing highlight instead of stacking another.
    const samePage = highlights.filter((entry) => entry.pageNumber === pageNumber);
    let id = samePage.find((entry) => coveredBy(rects, entry.rects) > 0.985)?.id;
    if (id) {
      highlightHandlers.onUpdate(id, { color });
    } else {
      const inside = samePage.filter((entry) => coveredBy(entry.rects, rects) > 0.9);
      const kept = inside.find((entry) => entry.note.trim()) ?? inside[0];
      if (kept) {
        id = kept.id;
        highlightHandlers.onUpdate(id, { color, rects, text });
        for (const entry of inside) if (entry !== kept && !entry.note.trim()) highlightHandlers.onDelete(entry.id);
      } else {
        id = highlightHandlers.onCreate({ pageNumber, rects, text, color });
      }
    }
    if (withNote) openNote(id);
  };

  const runSelectionAction = (kind: SelectionAction | "copy") => {
    if (!selection) return;
    if (kind === "copy") void api("copyText", selection.text).catch(() => undefined);
    else onAskAboutSelection(kind, selection.text);
    clearSelection();
  };

  // The toolbar sits above the passage, or below it when there is no room, and scrolls with it.
  const toolbar = (() => {
    const element = scrollRef.current;
    if (!selection?.done || !element) return null;
    const top = offsets[selection.pageNumber - 1] ?? 0;
    const height = heights[selection.pageNumber - 1] ?? 0;
    const first = selection.rects[0];
    const last = selection.rects[selection.rects.length - 1];
    const above = top + first.y * height;
    const below = above - element.scrollTop < 56;
    const half = Math.min(250, containerWidth / 2);
    const viewLeft = element.scrollLeft - pageLeft;
    const center = (first.x + first.w / 2) * pageWidth;
    return {
      below,
      left: Math.max(viewLeft + half, Math.min(viewLeft + containerWidth - half, center)),
      top: below ? top + (last.y + last.h) * height : above
    };
  })();

  const highlightsByPage = useMemo(() => {
    const map = new Map<number, PdfHighlight[]>();
    for (const highlight of highlights) {
      const list = map.get(highlight.pageNumber) ?? [];
      list.push(highlight);
      map.set(highlight.pageNumber, list);
    }
    return map;
  }, [highlights]);

  /* ── Render ────────────────────────────────────────────────────── */

  const zoomPercent = Math.round(zoom * 100);
  const noteCount = highlights.filter((highlight) => highlight.note.trim()).length;

  return (
    <div className="reader-main">
      <div
        className="pdf-scroll"
        ref={scrollRef}
        tabIndex={0}
        onMouseDown={handleMouseDown}
        onKeyDown={(event) => {
          if (event.target !== event.currentTarget) return;
          if (event.key === "+" || event.key === "=") setZoom((value) => clampZoom(value + 0.1));
          if (event.key === "-") setZoom((value) => clampZoom(value - 0.1));
          if (event.key === "0") setZoom(1);
          if (event.key === "Escape") clearSelection();

        }}
      >
        {file && (
          <Document
            key={`${paperId}-${mode}`}
            file={file}
            options={PDF_OPTIONS}
            externalLinkTarget="_blank"
            loading={null}
            error={null}
            onItemClick={handleItemClick}
            onLoadSuccess={(pdf) => {
              pdfRef.current = pdf;
              setNumPages(pdf.numPages);
              setLoading(false);
              void pdf.getPage(1).then((page) => {
                const viewport = page.getViewport({ scale: 1 });
                setDefaultRatio(viewport.height / viewport.width);
              });
              const saved = Number(readLocal(lastPageKey(paperId), "0"));
              if (saved > 1 && saved <= pdf.numPages) setResumePage(saved);
            }}
            onLoadError={(error) => {
              if (mode === "data" && bytes) {
                setBlobUrl(URL.createObjectURL(new Blob([bytes.slice()], { type: "application/pdf" })));
                setMode("blob");
                return;
              }
              setLoading(false);
              setFailed(`This PDF could not be rendered (${error.message}).`);
              onErrorRef.current(`Failed to render PDF: ${error.message}`);
            }}
          >
            <div className="pdf-pages" style={{ width: totalWidth, height: totalHeight }}>
             <div className={`pdf-track ${slides ? "slides" : ""}`} style={{ width: pageWidth, transform: `translateX(${pageLeft}px)` }}>
              {heights.map((height, index) => {
                const pageNumber = index + 1;
                const inRange = index >= range[0] && index <= range[1];
                const pageHighlights = highlightsByPage.get(pageNumber);
                return (
                  <div
                    key={pageNumber}
                    className="pdf-page-slot"
                    style={{ width: pageWidth, height, top: offsets[index], left: 0 }}
                    data-page={pageNumber}
                  >
                    {inRange && (
                      <PdfPage pageNumber={pageNumber} width={pageWidth} onRatio={handleRatio} onRendered={handleRendered} />
                    )}
                    {pageHighlights?.length || selection?.pageNumber === pageNumber ? (
                      <div className="hl-layer" aria-hidden>
                        {selection?.pageNumber === pageNumber &&
                          selection.rects.map((rect, rectIndex) => (
                            <div
                              key={`selection-${rectIndex}`}
                              className="hl-rect selecting"
                              style={{ left: `${rect.x * 100}%`, top: `${rect.y * 100}%`, width: `${rect.w * 100}%`, height: `${rect.h * 100}%` }}
                            />
                          ))}
                        {pageHighlights?.map((highlight) =>
                          highlight.rects.map((rect, rectIndex) => (
                            <div
                              key={`${highlight.id}-${rectIndex}`}
                              className={`hl-rect ${activeNoteId === highlight.id ? "active" : ""} ${flashId === highlight.id ? "flash" : ""}`}
                              style={{
                                left: `${rect.x * 100}%`,
                                top: `${rect.y * 100}%`,
                                width: `${rect.w * 100}%`,
                                height: `${rect.h * 100}%`,
                                background: HIGHLIGHT_COLORS[highlight.color].fill
                              }}
                            />
                          ))
                        )}
                      </div>
                    ) : null}
                    {destMarker?.page === pageNumber && (
                      <div
                        key={destMarker.nonce}
                        className={`dest-marker ${destMarker.y === null ? "whole-page" : ""}`}
                        style={
                          destMarker.y === null
                            ? undefined
                            : {
                                top: `${Math.max(0, destMarker.y * 100 - 0.6)}%`,
                                // Start at the target (e.g. the right-hand column of references).
                                left: `${destMarker.x !== null && destMarker.x > 0.04 && destMarker.x < 0.9 ? destMarker.x * 100 - 2 : 5}%`
                              }
                        }
                        aria-hidden
                      />
                    )}
                  </div>
                );
              })}

              {placedNotes.length > 0 && (
                <>
                  <svg className="note-connectors" width={pageWidth} height={totalHeight} aria-hidden>
                    {placedNotes.map(({ highlight, side, top, anchorX, anchorY }) => {
                      const endX = side === "left" ? noteX.left + noteWidth : noteX.right;
                      const endY = top + 18;
                      const midX = (anchorX + endX) / 2;
                      return (
                        <path
                          key={highlight.id}
                          d={`M ${anchorX + (side === "left" ? -2 : 2)} ${anchorY} C ${midX} ${anchorY}, ${midX} ${endY}, ${endX} ${endY}`}
                          stroke={HIGHLIGHT_COLORS[highlight.color].solid}
                          className={activeNoteId === highlight.id || flashId === highlight.id ? "strong" : ""}
                        />
                      );
                    })}
                  </svg>
                  {placedNotes.map(({ highlight, side, top }) => (
                    <StickyNote
                      key={highlight.id}
                      highlight={highlight}
                      side={side}
                      top={top}
                      left={noteX[side]}
                      width={noteWidth}
                      focusNonce={focusNote?.id === highlight.id ? focusNote.nonce : 0}
                      active={activeNoteId === highlight.id}
                      flash={flashId === highlight.id}
                      onActivate={() => setActiveNoteId(highlight.id)}
                      onHeight={(height) =>
                        setNoteHeights((current) =>
                          Math.abs((current[highlight.id] ?? 0) - height) < 2 ? current : { ...current, [highlight.id]: height }
                        )
                      }
                      onChange={(note) => highlightHandlers.onUpdate(highlight.id, { note })}
                      onColor={(color) => {
                        highlightHandlers.onUpdate(highlight.id, { color });
                        setLastColor(color);
                      }}
                      onDelete={() => highlightHandlers.onDelete(highlight.id)}
                      onAsk={() => onAskAboutSelection("explain", highlight.text)}
                      onLeaveEmpty={() => closeEmptyNote(highlight.id)}
                    />
                  ))}
                </>
              )}
      {toolbar && (
        <div className={`selection-toolbar ${toolbar.below ? "below" : ""}`} style={{ left: toolbar.left, top: toolbar.top }} onMouseDown={(event) => event.preventDefault()}>
              <span className="swatches">
                {HIGHLIGHT_ORDER.map((color) => (
                  <button
                    key={color}
                    className={`swatch ${color === lastColor ? "current" : ""}`}
                    style={{ background: HIGHLIGHT_COLORS[color].solid }}
                    title={`Highlight ${HIGHLIGHT_COLORS[color].label.toLowerCase()}`}
                    aria-label={`Highlight ${HIGHLIGHT_COLORS[color].label}`}
                    onClick={() => createHighlight(color, false)}
                  />
                ))}
              </span>
              <button onClick={() => createHighlight(lastColor, true)} title="Highlight and add a margin note">
                <IconPen size={13} /> Note
              </button>
              <span className="sep" />
          <button onClick={() => runSelectionAction("explain")}>
            <IconSparkle size={13} /> Explain
          </button>
          <button onClick={() => runSelectionAction("define")}>Define</button>
          <button onClick={() => runSelectionAction("why")}>Why it matters</button>
          <span className="sep" />
          <button onClick={() => runSelectionAction("copy")} title="Copy">
            <IconCopy size={13} />
          </button>
        </div>
      )}
             </div>
            </div>
          </Document>
        )}
      </div>

      {(loading || failed) && (
        <div className="pdf-status">
          {failed ? (
            <>
              <IconInfo size={22} />
              <span>{failed}</span>
            </>
          ) : (
            <>
              <Spinner size={22} />
              <span>Opening PDF…</span>
            </>
          )}
        </div>
      )}

      {backStack.length > 0 && (
        <div className="resume-pill back-pill">
          <button onClick={goBack} title="Go back to where you were (⌘[)">
            ← Back to page {backStack[backStack.length - 1].page}
          </button>
          <button className="icon-btn sm" onClick={() => setBackStack([])} aria-label="Dismiss">
            <IconX size={12} />
          </button>
        </div>
      )}

      {resumePage && backStack.length === 0 && (
        <div className="resume-pill">
          <button
            onClick={() => {
              scrollToPage(resumePage);
              setResumePage(null);
            }}
          >
            Continue at page {resumePage}
          </button>
          <button className="icon-btn sm" onClick={() => setResumePage(null)} aria-label="Dismiss">
            <IconX size={12} />
          </button>
        </div>
      )}

      {numPages > 0 && (
        <div className="floating-controls">
          <button
            className={`icon-btn ${notesVisible ? "active" : ""}`}
            onClick={() => setShowNotes((value) => !value)}
            disabled={stickies.length === 0}
            title={
              stickies.length
                ? showNotes
                  ? "Hide margin notes"
                  : "Show margin notes"
                : "Highlight text and choose Note, or click a highlight, to add a margin note"
            }
            aria-label="Toggle margin notes"
          >
            <IconPen size={14} />
          </button>
          {noteCount > 0 && <span className="note-count">{noteCount}</span>}
          <span className="floating-divider" />
          <span className="page-label">
            <input
              className="page-input"
              value={pageInput}
              aria-label="Page number"
              onChange={(event) => setPageInput(event.target.value.replace(/[^\d]/g, ""))}
              onKeyDown={(event) => {
                if (event.key === "Enter") {
                  scrollToPage(Number(pageInput) || 1);
                  event.currentTarget.blur();
                }
              }}
              onBlur={() => setPageInput(String(currentPage))}
            />
            / {numPages}
          </span>
          <span className="floating-divider" />
          <button
            className="icon-btn"
            onClick={() => setZoom((value) => clampZoom(value - 0.1))}
            disabled={zoom <= ZOOM_MIN}
            aria-label="Zoom out"
            title="Zoom out (−)"
          >
            <IconMinus size={14} />
          </button>
          <button className="zoom-label" onClick={() => setZoom(1)} title="Reset zoom (0)">
            {zoom === 1 ? "Auto" : `${zoomPercent}%`}
          </button>
          <button
            className="icon-btn"
            onClick={() => setZoom((value) => clampZoom(value + 0.1))}
            disabled={zoom >= ZOOM_MAX}
            aria-label="Zoom in"
            title="Zoom in (+)"
          >
            <IconPlus size={14} />
          </button>
        </div>
      )}
    </div>
  );
}

/* ── Margin sticky note ──────────────────────────────────────────── */

function StickyNote({
  highlight,
  side,
  top,
  left,
  width,
  focusNonce,
  active,
  flash,
  onActivate,
  onHeight,
  onChange,
  onColor,
  onDelete,
  onAsk,
  onLeaveEmpty
}: {
  highlight: PdfHighlight;
  side: Side;
  top: number;
  left: number;
  width: number;
  focusNonce: number;
  active: boolean;
  flash: boolean;
  onActivate: () => void;
  onHeight: (height: number) => void;
  onChange: (note: string) => void;
  onColor: (color: HighlightColor) => void;
  onDelete: () => void;
  onAsk: () => void;
  onLeaveEmpty: () => void;
}) {
  const [text, setText] = useState(highlight.note);
  const [optionsOpen, setOptionsOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);
  const pending = useRef<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  const palette = HIGHLIGHT_COLORS[highlight.color];

  // Pick up edits made elsewhere when not mid-typing.
  useEffect(() => {
    if (pending.current === null) setText(highlight.note);
  }, [highlight.note]);

  useEffect(() => {
    if (!focusNonce) return;
    const input = inputRef.current;
    if (!input) return;
    // Without preventScroll the browser jumps the PDF to bring the note into view.
    input.focus({ preventScroll: true });
    input.setSelectionRange(input.value.length, input.value.length);
  }, [focusNonce]);

  useEffect(() => {
    const element = rootRef.current;
    if (!element) return;
    const observer = new ResizeObserver(() => onHeight(element.offsetHeight));
    observer.observe(element);
    return () => observer.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const element = inputRef.current;
    if (!element) return;
    element.style.height = "auto";
    element.style.height = `${element.scrollHeight}px`;
  }, [text, width]);

  const flush = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    if (pending.current !== null) {
      onChangeRef.current(pending.current);
      pending.current = null;
    }
  };

  useEffect(() => flush, []);

  return (
    <div
      ref={rootRef}
      className={`sticky-note ${side} ${active ? "active" : ""} ${optionsOpen ? "expanded" : ""} ${flash ? "flash" : ""}`}
      style={{ top, left, width, ["--note-paper" as string]: palette.paper, ["--note-ink" as string]: palette.solid }}
      onMouseUp={(event) => event.stopPropagation()}
      onMouseDown={() => onActivate()}
      onClick={(event) => {
        if (event.target === event.currentTarget) inputRef.current?.focus();
      }}
      onBlur={(event) => {
        // Leaving the note entirely: save, fold the options away, and drop an empty note.
        if (rootRef.current?.contains(event.relatedTarget as Node)) return;
        flush();
        setOptionsOpen(false);
        if (!text.trim()) onLeaveEmpty();
      }}
    >
      <button
        className="sticky-toggle"
        title={optionsOpen ? "Hide options" : "Colour, quote and more"}
        aria-label="Note options"
        aria-expanded={optionsOpen}
        onMouseDown={(event) => event.preventDefault()}
        onClick={() => setOptionsOpen((value) => !value)}
      >
        <IconMore size={14} />
      </button>
      <textarea
        ref={inputRef}
        rows={1}
        value={text}
        placeholder="Write a note…"
        onFocus={onActivate}
        onChange={(event) => {
          setText(event.target.value);
          pending.current = event.target.value;
          if (timer.current) clearTimeout(timer.current);
          timer.current = setTimeout(flush, 600);
        }}
        onKeyDown={(event) => {
          if (event.key === "Escape") inputRef.current?.blur();
        }}
      />
      {optionsOpen && (
        <div className="sticky-options">
          <blockquote title={highlight.text}>“{highlight.text}”</blockquote>
          <div className="sticky-actions">
            <span className="swatches small">
              {HIGHLIGHT_ORDER.map((color) => (
                <button
                  key={color}
                  className={`swatch ${color === highlight.color ? "current" : ""}`}
                  style={{ background: HIGHLIGHT_COLORS[color].solid }}
                  title={HIGHLIGHT_COLORS[color].label}
                  aria-label={`Change to ${HIGHLIGHT_COLORS[color].label}`}
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => onColor(color)}
                />
              ))}
            </span>
            <span className="page-tag">p. {highlight.pageNumber}</span>
            <button className="icon-btn sm" title="Ask AI to explain" aria-label="Ask AI to explain" onClick={onAsk}>
              <IconSparkle size={12} />
            </button>
            <button className="icon-btn sm" title="Delete highlight and note" aria-label="Delete highlight and note" onClick={onDelete}>
              <IconTrash size={12} />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
