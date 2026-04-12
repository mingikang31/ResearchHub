import { useCallback, useEffect, useRef, useState } from "react";
import { PDFViewer } from "../components/PDFViewer";
import { PaperCard } from "../components/PaperCard";
import type { Category, PaperRecord } from "../types";

type LibraryViewProps = {
  /* data */
  filteredPapers: PaperRecord[];
  papers: PaperRecord[];
  categories: Category[];
  selectedPaperId: string | null;
  selectedPaper: PaperRecord | null;
  selectedCategoryId: string | null;
  /* PDF state owned by App */
  paperPdfData: Uint8Array | null;
  paperPdfBlobUrl: string;
  isPdfBusy: boolean;
  setIsPdfBusy: (v: boolean) => void;
  pdfPageCount: number;
  setPdfPageCount: (n: number) => void;
  pdfFileVersion: number;
  setPdfFileVersion: React.Dispatch<React.SetStateAction<number>>;
  pdfCompatibilityMode: "data" | "blob";
  setPdfCompatibilityMode: (mode: "data" | "blob") => void;
  /* callbacks */
  setSelectedPaperId: (id: string) => void;
  setDraggedPaperId: (id: string | null) => void;
  onEditPaper: (paper: PaperRecord) => void;
  onDeletePaper: (paperId: string) => void;
  onBrowseImport: () => void;
  setStatus: (msg: string) => void;
};

const MIN_LIST_PANE  = 220;
const MIN_READER_PANE = 280;
const DEFAULT_LIST_WIDTH = 380;

export function LibraryView({
  filteredPapers,
  papers,
  categories,
  selectedPaperId,
  selectedPaper,
  selectedCategoryId,
  paperPdfData,
  paperPdfBlobUrl,
  isPdfBusy,
  setIsPdfBusy,
  pdfPageCount,
  setPdfPageCount,
  pdfFileVersion,
  setPdfFileVersion,
  pdfCompatibilityMode,
  setPdfCompatibilityMode,
  setSelectedPaperId,
  setDraggedPaperId,
  onEditPaper,
  onDeletePaper,
  onBrowseImport,
  setStatus,
}: LibraryViewProps) {

  /* ── Layout refs ─────────────────────────────────────────────── */
  const containerRef   = useRef<HTMLDivElement>(null);
  const pdfViewportRef = useRef<HTMLDivElement>(null);

  /* ── Pane-resize state ───────────────────────────────────────── */
  const [isPaneResizing, setIsPaneResizing] = useState(false);
  const paneWidthRef    = useRef(DEFAULT_LIST_WIDTH);
  const pendingPaneRef  = useRef<number | null>(null);
  const paneRafRef      = useRef<number | null>(null);
  const isPaneResizingRef = useRef(false);

  /* ── PDF-width state ─────────────────────────────────────────── */
  const [pdfPageWidth, setPdfPageWidth] = useState(860);
  const [isWindowResizing, setIsWindowResizing] = useState(false);
  const pendingWidthRef  = useRef<number | null>(null);
  const widthRafRef      = useRef<number | null>(null);
  const isWinResizingRef = useRef(false);
  const winResizeTimeout = useRef<NodeJS.Timeout | null>(null);
  const syncWidthRef     = useRef<(() => void) | null>(null);

  /* bump key forces a fresh <Document> on mount */
  const [pdfRenderKey] = useState(() => Date.now());

  /* ── Apply pane width to CSS var ─────────────────────────────── */
  const applyPaneWidth = useCallback((w: number) => {
    paneWidthRef.current = Math.round(w);
    containerRef.current?.style.setProperty("--library-pane-width", `${paneWidthRef.current}px`);
  }, []);

  useEffect(() => { applyPaneWidth(DEFAULT_LIST_WIDTH); }, [applyPaneWidth]);

  /* ── Sync pdf page width from viewport container ─────────────── */
  const scheduleSyncWidth = useCallback((force = false) => {
    if (isWinResizingRef.current && !force) return;
    const vp = pdfViewportRef.current;
    if (!vp) return;
    const next = Math.max(320, Math.floor(vp.clientWidth - 40));
    pendingWidthRef.current = next;
    if (widthRafRef.current !== null) return;
    widthRafRef.current = window.requestAnimationFrame(() => {
      widthRafRef.current = null;
      const w = pendingWidthRef.current;
      if (w === null) return;
      setPdfPageWidth(prev => Math.abs(prev - w) >= 1 ? w : prev);
      pendingWidthRef.current = null;
    });
  }, []);

  /* store ref so pane-resize end can call it */
  useEffect(() => { syncWidthRef.current = () => scheduleSyncWidth(true); }, [scheduleSyncWidth]);

  /* ResizeObserver on pdf viewport */
  useEffect(() => {
    const vp = pdfViewportRef.current;
    if (!vp) return;
    scheduleSyncWidth(true);
    const ro = new ResizeObserver(() => {
      if (!isPaneResizingRef.current && !isWinResizingRef.current) scheduleSyncWidth(false);
    });
    ro.observe(vp);
    return () => { ro.disconnect(); if (widthRafRef.current) { window.cancelAnimationFrame(widthRafRef.current); widthRafRef.current = null; } };
  }, [scheduleSyncWidth, paperPdfData, selectedPaperId]);

  /* ResizeObserver on container (clamp pane width) */
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const ro = new ResizeObserver(([entry]) => {
      if (!entry || isPaneResizingRef.current || isWinResizingRef.current) return;
      const maxLeft = Math.max(MIN_LIST_PANE, entry.contentRect.width - MIN_READER_PANE);
      const clamped = Math.min(Math.max(paneWidthRef.current, MIN_LIST_PANE), maxLeft);
      if (Math.abs(clamped - paneWidthRef.current) >= 1) applyPaneWidth(clamped);
      window.requestAnimationFrame(() => syncWidthRef.current?.());
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [applyPaneWidth]);

  /* window resize debounce */
  useEffect(() => {
    const onResize = () => {
      if (!isWinResizingRef.current) { isWinResizingRef.current = true; setIsWindowResizing(true); }
      if (winResizeTimeout.current) clearTimeout(winResizeTimeout.current);
      winResizeTimeout.current = setTimeout(() => {
        winResizeTimeout.current = null;
        isWinResizingRef.current = false;
        setIsWindowResizing(false);
        syncWidthRef.current?.();
      }, 220);
    };
    window.addEventListener("resize", onResize);
    return () => {
      window.removeEventListener("resize", onResize);
      if (winResizeTimeout.current) clearTimeout(winResizeTimeout.current);
    };
  }, []);

  /* pane-resize mouse handlers */
  useEffect(() => {
    const onMove = (e: MouseEvent) => {
      if (!isPaneResizingRef.current) return;
      const bounds = containerRef.current?.getBoundingClientRect();
      if (!bounds) return;
      const maxLeft = Math.max(MIN_LIST_PANE, bounds.width - MIN_READER_PANE);
      const next = Math.min(Math.max(e.clientX - bounds.left, MIN_LIST_PANE), maxLeft);
      pendingPaneRef.current = next;
      if (paneRafRef.current !== null) return;
      paneRafRef.current = window.requestAnimationFrame(() => {
        paneRafRef.current = null;
        const w = pendingPaneRef.current;
        if (w === null) return;
        applyPaneWidth(w);
        pendingPaneRef.current = null;
      });
    };
    const onUp = () => {
      if (!isPaneResizingRef.current) return;
      if (paneRafRef.current !== null) { window.cancelAnimationFrame(paneRafRef.current); paneRafRef.current = null; }
      if (pendingPaneRef.current !== null) { applyPaneWidth(pendingPaneRef.current); pendingPaneRef.current = null; }
      isPaneResizingRef.current = false;
      setIsPaneResizing(false);
      document.body.style.cursor = "";
      document.body.style.userSelect = "";
      syncWidthRef.current?.();
    };
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
    return () => {
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
      if (paneRafRef.current) window.cancelAnimationFrame(paneRafRef.current);
      document.body.style.cursor = "";
      document.body.style.userSelect = "";
    };
  }, [applyPaneWidth]);

  const startPaneResize = () => {
    pendingPaneRef.current = null;
    isPaneResizingRef.current = true;
    setIsPaneResizing(true);
    document.body.style.cursor = "col-resize";
    document.body.style.userSelect = "none";
  };

  /* ── Derived ─────────────────────────────────────────────────── */
  const categoryLabel = selectedCategoryId
    ? (categories.find(c => c.id === selectedCategoryId)?.name ?? "Papers")
    : "All Papers";

  const hasPdfContent = !!(paperPdfData || paperPdfBlobUrl) || isPdfBusy;

  return (
    <div className={`library-view ${isPaneResizing ? "resizing" : ""}`} ref={containerRef}>
      {/* ── Paper list ──────────────────────────────────────────── */}
      <div className="library-list-pane">
        <div className="library-list-header">
          <h2>{categoryLabel}</h2>
          <span className="paper-count">
            {filteredPapers.length} {filteredPapers.length === 1 ? "paper" : "papers"}
          </span>
        </div>

        {filteredPapers.length === 0 ? (
          <div className="library-empty">
            {papers.length === 0 ? (
              <>
                <div className="library-empty-icon" aria-hidden>
                  <svg width="52" height="52" viewBox="0 0 52 52" fill="none">
                    <rect x="9" y="7" width="24" height="32" rx="3" stroke="currentColor" strokeWidth="1.8" />
                    <rect x="14" y="13" width="14" height="2.5" rx="1.25" fill="currentColor" opacity=".4" />
                    <rect x="14" y="19" width="10" height="2" rx="1" fill="currentColor" opacity=".3" />
                    <rect x="14" y="24" width="12" height="2" rx="1" fill="currentColor" opacity=".3" />
                    <circle cx="37" cy="37" r="9" fill="var(--accent-light)" stroke="var(--accent)" strokeWidth="1.8" />
                    <path d="M34 37h6M37 34v6" stroke="var(--accent)" strokeWidth="1.8" strokeLinecap="round" />
                  </svg>
                </div>
                <p className="library-empty-title">No papers yet</p>
                <p className="library-empty-sub">Import a PDF to start reading and annotating</p>
                <button className="btn-primary" onClick={onBrowseImport}>Import PDF</button>
              </>
            ) : (
              <p className="library-empty-sub">No papers in this category</p>
            )}
          </div>
        ) : (
          <div className="paper-list">
            {filteredPapers.map(paper => (
              <PaperCard
                key={paper.id}
                paper={paper}
                isSelected={paper.id === selectedPaperId}
                category={categories.find(c => c.id === paper.categoryId)}
                onSelect={() => setSelectedPaperId(paper.id)}
                onEdit={() => onEditPaper(paper)}
                onDelete={() => void onDeletePaper(paper.id)}
                onDragStart={() => setDraggedPaperId(paper.id)}
                onDragEnd={() => setDraggedPaperId(null)}
              />
            ))}
          </div>
        )}
      </div>

      {/* ── Resize handle ───────────────────────────────────────── */}
      <div
        className={`library-resizer ${isPaneResizing ? "active" : ""}`}
        onMouseDown={startPaneResize}
        role="separator"
        aria-orientation="vertical"
        aria-label="Resize panes"
      />

      {/* ── PDF reader ──────────────────────────────────────────── */}
      <div className={`library-reader-pane ${isPaneResizing ? "no-pointer" : ""}`}>
        {selectedPaper && hasPdfContent ? (
          <PDFViewer
            paperTitle={selectedPaper.title}
            paperPdfData={paperPdfData}
            paperPdfBlobUrl={paperPdfBlobUrl}
            isPdfBusy={isPdfBusy}
            pdfPageCount={pdfPageCount}
            pdfPageWidth={pdfPageWidth}
            pdfRenderEpoch={pdfRenderKey}
            pdfFileVersion={pdfFileVersion}
            pdfCompatibilityMode={pdfCompatibilityMode}
            isWindowResizing={isWindowResizing}
            pdfViewportRef={pdfViewportRef}
            onLoadSuccess={numPages => { setPdfPageCount(numPages); setIsPdfBusy(false); }}
            onLoadError={error => {
              if (pdfCompatibilityMode === "data" && paperPdfBlobUrl) {
                setPdfCompatibilityMode("blob");
                setPdfFileVersion(v => v + 1);
                return;
              }
              setIsPdfBusy(false);
              if (!error.message.includes("Unexpected server response (0)")) {
                setStatus(`PDF render failed: ${error.message}`);
              }
            }}
          />
        ) : (
          <div className="reader-empty">
            {papers.length === 0 ? (
              <div className="reader-empty-content">
                <p className="reader-welcome-title">Welcome to ResearchHub</p>
                <p className="reader-welcome-sub">Import a PDF from the sidebar to get started</p>
              </div>
            ) : selectedPaper ? (
              <div className="reader-empty-content">
                <p>PDF file not found.</p>
                <p className="reader-welcome-sub">Re-import this paper to restore it.</p>
              </div>
            ) : (
              <div className="reader-empty-content">
                <p>Select a paper to start reading</p>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
