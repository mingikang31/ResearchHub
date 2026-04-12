import { RefObject } from "react";
import { Document, Page } from "react-pdf";
import { Spinner } from "../Spinner";

const PDF_RENDER_OPTIONS = {
  cMapUrl: "/cmaps/",
  cMapPacked: true,
  standardFontDataUrl: "/standard_fonts/",
} as const;

type PDFViewerProps = {
  paperTitle?: string;
  paperPdfData: Uint8Array | null;
  paperPdfBlobUrl: string;
  isPdfBusy: boolean;
  pdfPageCount: number;
  pdfPageWidth: number;
  pdfRenderEpoch: number;
  pdfFileVersion: number;
  pdfCompatibilityMode: "data" | "blob";
  isWindowResizing: boolean;
  pdfViewportRef: RefObject<HTMLDivElement | null>;
  onLoadSuccess: (numPages: number) => void;
  onLoadError: (error: Error) => void;
};

export function PDFViewer({
  paperTitle,
  paperPdfData,
  paperPdfBlobUrl,
  isPdfBusy,
  pdfPageCount,
  pdfPageWidth,
  pdfRenderEpoch,
  pdfFileVersion,
  pdfCompatibilityMode,
  isWindowResizing,
  pdfViewportRef,
  onLoadSuccess,
  onLoadError,
}: PDFViewerProps) {
  const hasSource = !!(paperPdfData || paperPdfBlobUrl);

  return (
    <div className="pdf-viewer">
      <div className="pdf-toolbar">
        <div className="pdf-toolbar-title">
          {paperTitle && (
            <span className="pdf-doc-title" title={paperTitle}>{paperTitle}</span>
          )}
        </div>
        <div className="pdf-page-indicator">
          {isPdfBusy
            ? "Loading…"
            : pdfPageCount > 0
              ? `${pdfPageCount} page${pdfPageCount !== 1 ? "s" : ""}`
              : hasSource
                ? "Rendering…"
                : ""}
        </div>
      </div>

      <div className="pdf-canvas-shell" ref={pdfViewportRef}>
        {/* Initial skeleton — shown when PDF is loading and no data yet */}
        {isPdfBusy && !hasSource && <PDFLoadingSkeleton />}

        {/* Main document layer */}
        {hasSource && (
          <div className={`pdf-document-layer ${isPdfBusy ? "busy" : ""}`}>
            <Document
              key={`pdf-${pdfRenderEpoch}-${pdfFileVersion}-${pdfCompatibilityMode}`}
              file={
                pdfCompatibilityMode === "blob"
                  ? paperPdfBlobUrl
                  : { data: paperPdfData ?? new Uint8Array() }
              }
              options={PDF_RENDER_OPTIONS}
              loading={<PDFLoadingSkeleton />}
              onLoadSuccess={({ numPages }: { numPages: number }) => onLoadSuccess(numPages)}
              onLoadError={onLoadError}
              error={
                <div className="pdf-error-state">
                  <p>Failed to render PDF.</p>
                </div>
              }
            >
              {isWindowResizing ? (
                <div className="pdf-resize-placeholder">
                  <Spinner size="large" />
                  <p className="pdf-hint-text">Resizing…</p>
                </div>
              ) : (
                Array.from({ length: pdfPageCount }, (_unused, index) => (
                  <Page
                    key={`page-${index + 1}`}
                    pageNumber={index + 1}
                    width={pdfPageWidth}
                    loading={<PDFPageSkeleton width={pdfPageWidth} />}
                  />
                ))
              )}
            </Document>
          </div>
        )}

        {/* Overlay spinner when switching between already-loaded papers */}
        {isPdfBusy && hasSource && (
          <div className="pdf-loading-overlay">
            <Spinner size="large" />
            <p className="pdf-hint-text">Opening article…</p>
          </div>
        )}
      </div>
    </div>
  );
}

/* ── Skeleton components ─────────────────────────────────────────── */

export function PDFLoadingSkeleton() {
  return (
    <div className="pdf-skeleton-stack">
      <PDFPageSkeleton opacity={1} />
      <PDFPageSkeleton opacity={0.6} />
      <PDFPageSkeleton opacity={0.35} />
    </div>
  );
}

function PDFPageSkeleton({ width, opacity = 1 }: { width?: number; opacity?: number }) {
  return (
    <div
      className="pdf-skeleton-page"
      style={{ width: width ? `${width}px` : undefined, opacity }}
      aria-hidden
    >
      <div className="pdf-skeleton-shimmer" />
      {/* Title-like block */}
      <div className="pdf-skeleton-line" style={{ width: "60%", height: 18, marginBottom: 12 }} />
      {/* Author line */}
      <div className="pdf-skeleton-line" style={{ width: "40%", height: 12, marginBottom: 20 }} />
      {/* Abstract block */}
      {[95, 90, 88, 92, 85, 60].map((w, i) => (
        <div key={i} className="pdf-skeleton-line" style={{ width: `${w}%`, height: 10, marginBottom: 6 }} />
      ))}
      <div style={{ height: 20 }} />
      {/* Body text */}
      {[88, 92, 85, 90, 78, 94, 86, 91, 83, 70].map((w, i) => (
        <div key={i} className="pdf-skeleton-line" style={{ width: `${w}%`, height: 10, marginBottom: 6 }} />
      ))}
    </div>
  );
}
