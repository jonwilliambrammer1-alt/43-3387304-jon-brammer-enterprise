import React, { useEffect, useRef, useState } from 'react';
import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import {
  AlertTriangle,
  ChevronLeft,
  ChevronRight,
  Loader2,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

interface PdfCanvasViewerProps {
  url: string;
  title: string;
  initialPage?: number;
  heightClass?: string;
  testId?: string;
  onDocumentLoaded?: (info: { numPages: number }) => void;
}

export const PdfCanvasViewer: React.FC<PdfCanvasViewerProps> = ({
  url,
  title,
  initialPage = 1,
  heightClass = 'h-[620px]',
  testId = 'pdf-canvas-viewer',
  onDocumentLoaded,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const pdfDocRef = useRef<pdfjsLib.PDFDocumentProxy | null>(null);

  const [numPages, setNumPages] = useState(0);
  const [pageNumber, setPageNumber] = useState(Math.max(1, initialPage));
  const [zoomScale, setZoomScale] = useState(1.0);
  const [containerWidth, setContainerWidth] = useState(720);
  const [isLoadingDoc, setIsLoadingDoc] = useState(true);
  const [isRenderingPage, setIsRenderingPage] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    setPageNumber(Math.max(1, initialPage));
  }, [initialPage, url]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const measure = () => {
      const nextWidth = Math.max(260, el.clientWidth - 24);
      setContainerWidth((prev) => (Math.abs(prev - nextWidth) > 4 ? nextWidth : prev));
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    let cancelled = false;
    const abortCtrl = new AbortController();

    const loadPdf = async () => {
      setIsLoadingDoc(true);
      setLoadError(null);
      if (pdfDocRef.current) {
        try {
          const old = pdfDocRef.current as unknown as {
            destroy?: () => Promise<void>;
            cleanup?: () => Promise<void>;
          };
          if (typeof old.destroy === 'function') {
            await old.destroy();
          } else if (typeof old.cleanup === 'function') {
            await old.cleanup();
          }
        } catch {
          // ignore cleanup failure
        }
        pdfDocRef.current = null;
      }

      try {
        const resp = await fetch(url, { signal: abortCtrl.signal });
        if (!resp.ok) {
          const textErr = await resp.text().catch(() => '');
          throw new Error(
            textErr.startsWith('{')
              ? JSON.parse(textErr).error || `HTTP ${resp.status}`
              : `Unable to load PDF (${resp.status}).`
          );
        }
        const bytes = await resp.arrayBuffer();
        if (cancelled) return;

        const loadingTask = pdfjsLib.getDocument({
          data: bytes,
          standardFontDataUrl: '/pdfjs-standard-fonts/',
        });
        const doc = await loadingTask.promise;
        if (cancelled) {
          const cleanupDoc = doc as unknown as { destroy?: () => Promise<void> };
          await cleanupDoc.destroy?.();
          return;
        }
        pdfDocRef.current = doc;
        setNumPages(doc.numPages);
        setPageNumber((prev) => Math.min(Math.max(1, prev), doc.numPages));
        onDocumentLoaded?.({ numPages: doc.numPages });
      } catch (err) {
        if (cancelled || (err instanceof DOMException && err.name === 'AbortError')) {
          return;
        }
        setLoadError(err instanceof Error ? err.message : 'Unable to render PDF preview.');
        setNumPages(0);
      } finally {
        if (!cancelled) {
          setIsLoadingDoc(false);
        }
      }
    };

    void loadPdf();

    return () => {
      cancelled = true;
      abortCtrl.abort();
      if (pdfDocRef.current) {
        const old = pdfDocRef.current as unknown as { destroy?: () => Promise<void> };
        pdfDocRef.current = null;
        void old.destroy?.();
      }
    };
  }, [url, onDocumentLoaded]);

  useEffect(() => {
    const doc = pdfDocRef.current;
    const canvas = canvasRef.current;
    if (!doc || !canvas || numPages === 0 || isLoadingDoc) return;

    let cancelled = false;
    let renderTask: pdfjsLib.RenderTask | null = null;

    const renderPage = async () => {
      setIsRenderingPage(true);
      try {
        const safePage = Math.min(Math.max(1, pageNumber), doc.numPages);
        const page = await doc.getPage(safePage);
        if (cancelled) return;

        const baseViewport = page.getViewport({ scale: 1 });
        const fitScale = Math.min(1.6, Math.max(0.45, containerWidth / baseViewport.width));
        const effectiveScale = fitScale * zoomScale;
        const viewport = page.getViewport({ scale: effectiveScale });

        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        canvas.width = Math.floor(viewport.width * dpr);
        canvas.height = Math.floor(viewport.height * dpr);
        canvas.style.width = `${Math.floor(viewport.width)}px`;
        canvas.style.height = `${Math.floor(viewport.height)}px`;

        const ctx = canvas.getContext('2d');
        if (!ctx) return;

        renderTask = page.render({
          canvasContext: ctx,
          canvas,
          transform: dpr !== 1 ? [dpr, 0, 0, dpr, 0, 0] : undefined,
          viewport,
          annotationMode: pdfjsLib.AnnotationMode.ENABLE_FORMS,
        });

        await renderTask.promise;
      } catch (err) {
        if (
          !cancelled &&
          !(err instanceof Error && err.name === 'RenderingCancelledException')
        ) {
          setLoadError(err instanceof Error ? err.message : 'Unable to render PDF page.');
        }
      } finally {
        if (!cancelled) {
          setIsRenderingPage(false);
        }
      }
    };

    void renderPage();

    return () => {
      cancelled = true;
      if (renderTask) {
        renderTask.cancel();
      }
    };
  }, [pageNumber, zoomScale, containerWidth, numPages, isLoadingDoc]);

  return (
    <div
      data-testid={testId}
      data-page-count={numPages}
      data-current-page={pageNumber}
      aria-label={title}
      className={`flex flex-col overflow-hidden bg-slate-100 ${heightClass}`}
    >
      {/* Inline PDF Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-white px-3 py-2 text-xs">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setPageNumber((p) => Math.max(1, p - 1))}
            disabled={pageNumber <= 1 || numPages === 0}
            aria-label="Previous PDF page"
            className="inline-flex h-7 w-7 items-center justify-center rounded border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 disabled:opacity-40"
          >
            <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
          <span className="min-w-[84px] text-center font-mono text-[11px] tabular-nums text-slate-700">
            {numPages > 0 ? `Page ${pageNumber} / ${numPages}` : 'Loading...'}
          </span>
          <button
            type="button"
            onClick={() => setPageNumber((p) => Math.min(numPages, p + 1))}
            disabled={pageNumber >= numPages || numPages === 0}
            aria-label="Next PDF page"
            className="inline-flex h-7 w-7 items-center justify-center rounded border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 disabled:opacity-40"
          >
            <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setZoomScale((z) => Math.max(0.6, Number((z - 0.15).toFixed(2))))}
            aria-label="Zoom out PDF"
            className="inline-flex h-7 w-7 items-center justify-center rounded border border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
          >
            <ZoomOut className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => setZoomScale(1.0)}
            className="rounded border border-slate-200 bg-white px-2 py-1 font-mono text-[11px] tabular-nums text-slate-700 hover:bg-slate-50"
          >
            {Math.round(zoomScale * 100)}%
          </button>
          <button
            type="button"
            onClick={() => setZoomScale((z) => Math.min(2.0, Number((z + 0.15).toFixed(2))))}
            aria-label="Zoom in PDF"
            className="inline-flex h-7 w-7 items-center justify-center rounded border border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
          >
            <ZoomIn className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Rendered PDF Page Canvas */}
      <div
        ref={containerRef}
        className="relative flex flex-1 items-start justify-center overflow-auto p-3"
      >
        {isLoadingDoc ? (
          <div className="flex h-full items-center gap-2 text-xs text-slate-600">
            <Loader2 className="h-4 w-4 animate-spin text-blue-700" aria-hidden="true" />
            <span>Rendering PDF document...</span>
          </div>
        ) : loadError ? (
          <div
            role="alert"
            className="m-4 flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-800"
          >
            <AlertTriangle className="h-4 w-4 shrink-0 text-red-600" aria-hidden="true" />
            <span>{loadError}</span>
          </div>
        ) : (
          <div className="relative inline-block rounded border border-slate-300 bg-white shadow-sm">
            <canvas ref={canvasRef} className="block" />
            {isRenderingPage && (
              <div className="absolute right-2 top-2 rounded bg-white/90 p-1 shadow-xs">
                <Loader2 className="h-3.5 w-3.5 animate-spin text-blue-700" aria-hidden="true" />
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
