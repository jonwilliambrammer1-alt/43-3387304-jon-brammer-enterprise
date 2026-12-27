import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Download,
  ExternalLink,
  FileText,
  Layers,
  Search,
} from 'lucide-react';
import { CorpusPdfFile } from '../types';
import { PdfCanvasViewer } from './PdfCanvasViewer';

interface CombinedPdfViewProps {
  pdfFiles: CorpusPdfFile[];
  combinedMeta: { totalFiles: number; totalPages: number; byteLength: number } | null;
  extraPdfsBase64: string[];
  selectedSourceFile: string;
  selectedSourcePage?: number;
  sourceRequestKey?: number;
  onSelectSourceFile: (fileName: string, page?: number) => void;
}

export const CombinedPdfView: React.FC<CombinedPdfViewProps> = ({
  pdfFiles,
  combinedMeta,
  extraPdfsBase64,
  selectedSourceFile,
  selectedSourcePage,
  sourceRequestKey = 0,
  onSelectSourceFile,
}) => {
  const [viewTarget, setViewTarget] = useState<'combined' | 'source'>(
    sourceRequestKey > 0 ? 'source' : 'combined'
  );
  const [searchTerm, setSearchTerm] = useState('');
  const [downloadingCombined, setDownloadingCombined] = useState(false);
  const [customCombinedUrl, setCustomCombinedUrl] = useState<string | null>(null);
  const [customMeta, setCustomMeta] = useState<{
    totalPages: number;
    totalFiles: number;
    byteLength: number;
  } | null>(null);
  const [pdfError, setPdfError] = useState<string | null>(null);

  useEffect(() => {
    if (sourceRequestKey > 0) {
      setViewTarget('source');
    }
  }, [sourceRequestKey]);

  useEffect(() => {
    if (extraPdfsBase64.length === 0) {
      setCustomCombinedUrl(null);
      setCustomMeta(null);
      setPdfError(null);
      return;
    }

    let cancelled = false;
    let createdUrl: string | null = null;
    setPdfError(null);

    fetch('/api/combined-pdf', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ extraPdfsBase64 }),
    })
      .then(async (res) => {
        if (!res.ok) {
          const errData = await res.json().catch(() => ({}));
          throw new Error(errData.error || 'Failed to build merged PDF with uploaded files.');
        }
        const totalPagesHeader = Number(res.headers.get('X-Combined-Total-Pages') || 0);
        const totalFilesHeader = Number(res.headers.get('X-Combined-Total-Files') || 0);
        const blob = await res.blob();
        return { blob, totalPagesHeader, totalFilesHeader };
      })
      .then(({ blob, totalPagesHeader, totalFilesHeader }) => {
        if (cancelled) return;
        createdUrl = URL.createObjectURL(blob);
        setCustomCombinedUrl(createdUrl);
        if (totalPagesHeader > 0 || totalFilesHeader > 0) {
          setCustomMeta({
            totalPages: totalPagesHeader,
            totalFiles: totalFilesHeader,
            byteLength: blob.size,
          });
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setPdfError(
            err instanceof Error
              ? err.message
              : 'Unable to include extra PDFs in the combined preview.'
          );
        }
      });

    return () => {
      cancelled = true;
      if (createdUrl) {
        URL.revokeObjectURL(createdUrl);
      }
    };
  }, [extraPdfsBase64]);

  const activeSource =
    pdfFiles.find((f) => f.fileName === selectedSourceFile) ?? pdfFiles[0];

  const filteredFiles = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    if (!q) return pdfFiles;
    return pdfFiles.filter(
      (f) =>
        f.fileName.toLowerCase().includes(q) ||
        f.category.toLowerCase().includes(q) ||
        f.issuer.toLowerCase().includes(q) ||
        f.summary.toLowerCase().includes(q)
    );
  }, [pdfFiles, searchTerm]);

  const handleDownloadCombined = async () => {
    setPdfError(null);
    if (extraPdfsBase64.length === 0) {
      const link = document.createElement('a');
      link.href = '/api/combined-pdf?download=1';
      link.download = 'JON_BRAMMER_ENTERPRISE_COMBINED_CORPUS.pdf';
      link.click();
      return;
    }

    if (customCombinedUrl) {
      const link = document.createElement('a');
      link.href = customCombinedUrl;
      link.download = 'JON_BRAMMER_ENTERPRISE_COMBINED_CORPUS.pdf';
      link.click();
      return;
    }

    setDownloadingCombined(true);
    try {
      const res = await fetch('/api/combined-pdf', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ extraPdfsBase64 }),
      });
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.error || 'Failed to build combined PDF.');
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = 'JON_BRAMMER_ENTERPRISE_COMBINED_CORPUS.pdf';
      link.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setPdfError(err instanceof Error ? err.message : 'Unable to download combined PDF.');
    } finally {
      setDownloadingCombined(false);
    }
  };

  const activeCombinedUrl = customCombinedUrl ?? '/api/combined-pdf';

  const activePdfUrl =
    viewTarget === 'combined' ? activeCombinedUrl : activeSource.fileUrl;

  const openTabUrl =
    viewTarget === 'combined'
      ? activeCombinedUrl
      : selectedSourcePage
      ? `${activeSource.fileUrl}#page=${selectedSourcePage}`
      : activeSource.fileUrl;

  const fallbackTotalPages = useMemo(
    () => pdfFiles.reduce((sum, f) => sum + f.pageCount, 0),
    [pdfFiles]
  );

  const displayedTotalFiles =
    extraPdfsBase64.length > 0 && customMeta
      ? customMeta.totalFiles
      : combinedMeta?.totalFiles ?? pdfFiles.length;

  const displayedTotalPages =
    extraPdfsBase64.length > 0 && customMeta
      ? customMeta.totalPages
      : combinedMeta?.totalPages ?? fallbackTotalPages;

  const displayedBytes =
    extraPdfsBase64.length > 0 && customMeta
      ? customMeta.byteLength
      : combinedMeta?.byteLength ?? 4526930;

  const sizeMb = (displayedBytes / (1024 * 1024)).toFixed(2);

  return (
    <div className="flex h-full flex-col lg:flex-row">
      {/* Start Document Index */}
      <div className="flex w-full flex-col border-b border-slate-200 bg-white lg:w-76 lg:shrink-0 lg:border-b-0 lg:border-e">
        <div className="border-b border-slate-200 p-3.5 space-y-2.5">
          <button
            type="button"
            onClick={() => setViewTarget('combined')}
            className={`flex w-full items-start gap-2.5 rounded-lg border px-3 py-2.5 text-start transition-colors ${
              viewTarget === 'combined'
                ? 'border-blue-700 bg-blue-50/60'
                : 'border-slate-200 bg-slate-50 hover:bg-slate-100'
            }`}
          >
            <Layers
              className={`mt-0.5 h-4 w-4 shrink-0 ${
                viewTarget === 'combined' ? 'text-blue-700' : 'text-slate-500'
              }`}
              aria-hidden="true"
            />
            <div className="min-w-0 flex-1">
              <div className="text-xs font-semibold text-slate-900">
                Combined Master PDF
              </div>
              <div className="mt-0.5 font-mono text-[11px] tabular-nums text-slate-600">
                {`${displayedTotalFiles} files · ${displayedTotalPages} pages · ${sizeMb} MB`}
              </div>
            </div>
          </button>

          <div className="relative">
            <Search
              className="pointer-events-none absolute start-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400"
              aria-hidden="true"
            />
            <input
              type="search"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Filter individual source PDFs..."
              aria-label="Filter individual source PDFs"
              className="w-full rounded-lg border border-slate-200 bg-slate-50 py-1.5 pe-2.5 ps-8 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:bg-white focus:outline-none"
            />
          </div>
        </div>

        <div className="max-h-52 overflow-y-auto divide-y divide-slate-100 lg:max-h-none lg:flex-1">
          {filteredFiles.map((file) => {
            const active =
              viewTarget === 'source' && file.fileName === activeSource.fileName;
            return (
              <button
                key={file.id}
                type="button"
                onClick={() => {
                  onSelectSourceFile(file.fileName);
                  setViewTarget('source');
                }}
                className={`flex w-full items-start gap-2.5 px-3.5 py-2.5 text-start transition-colors ${
                  active ? 'bg-blue-50/60' : 'hover:bg-slate-50'
                }`}
              >
                <FileText
                  className={`mt-0.5 h-3.5 w-3.5 shrink-0 ${
                    active ? 'text-blue-700' : 'text-slate-400'
                  }`}
                  aria-hidden="true"
                />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-xs font-medium text-slate-900">
                    {file.fileName}
                  </div>
                  <div className="mt-0.5 text-[11px] text-slate-500">
                    {file.issuer} · {file.category} ·{' '}
                    <span className="font-mono tabular-nums">{file.pageCount}p</span>
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* End PDF Preview */}
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 bg-white px-4 py-3.5 sm:px-5">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-xs text-slate-500">
              <span>
                {viewTarget === 'combined'
                  ? 'Physically Merged Master Corpus'
                  : `${activeSource.issuer} · ${activeSource.category}`}
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">
                {viewTarget === 'combined'
                  ? `${displayedTotalPages} pages`
                  : `${activeSource.pageCount} pages`}
              </span>
            </div>
            <h2 className="mt-0.5 truncate font-display text-sm font-semibold text-slate-900">
              {viewTarget === 'combined'
                ? 'JON_BRAMMER_ENTERPRISE_COMBINED_CORPUS.pdf'
                : activeSource.fileName}
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <a
              href={openTabUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
            >
              <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Open Tab</span>
            </a>

            {viewTarget === 'combined' ? (
              <button
                type="button"
                onClick={handleDownloadCombined}
                disabled={downloadingCombined}
                className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-60 whitespace-nowrap shrink-0"
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                <span>
                  {downloadingCombined ? 'Building PDF...' : 'Download Combined PDF'}
                </span>
              </button>
            ) : (
              <a
                href={activeSource.fileUrl}
                download={activeSource.fileName}
                className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-slate-800 whitespace-nowrap shrink-0"
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Download File</span>
              </a>
            )}
          </div>
        </div>

        {pdfError && (
          <div
            role="alert"
            className="mx-4 mt-3 flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2 text-xs text-red-800"
          >
            <AlertTriangle className="h-4 w-4 shrink-0 text-red-600" aria-hidden="true" />
            <span>{pdfError}</span>
          </div>
        )}

        <div className="flex-1 bg-slate-100 p-4">
          <div className="mx-auto flex max-w-4xl flex-col overflow-hidden rounded-xl border border-slate-200 bg-white">
            <PdfCanvasViewer
              key={`${viewTarget}:${activePdfUrl}:${selectedSourcePage ?? 1}`}
              url={activePdfUrl}
              initialPage={viewTarget === 'source' ? selectedSourcePage ?? 1 : 1}
              title={
                viewTarget === 'combined'
                  ? 'Combined Master PDF Preview'
                  : `PDF Preview for ${activeSource.fileName}`
              }
              heightClass="h-[620px]"
              testId="combined-pdf-viewer"
            />
          </div>
        </div>
      </div>
    </div>
  );
};
