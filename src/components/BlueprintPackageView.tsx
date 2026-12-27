import React, { useMemo, useState } from 'react';
import {
  Archive,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  Download,
  FileCode2,
  FileJson,
  FileText,
  HardDriveDownload,
  Loader2,
  PackageCheck,
  Share2,
  Smartphone,
  Trash2,
} from 'lucide-react';
import {
  BurnNoticeIssuer,
  BurnNoticeRecord,
  CognitiveTurn,
  CommOverrideAuditEntry,
  CorpusItem,
  CorpusPdfFile,
  DecisionVerdict,
  DocumentRecord,
  IntelligenceArtifact,
  NeuralCommunicationDispatch,
  StrategicDirective,
  TelemetryOperationalMode,
  UnFrameworkId,
  UnLanguageCode,
} from '../types';
import {
  BlueprintPackageBundle,
  buildBlueprintPackageBundle,
  buildDocuLedgerBlueprint,
  buildFullUncompressedBlueprint,
  buildFullUncompressedPackageBundle,
  FullUncompressedBlueprint,
  FullUncompressedPackageBundle,
  generateFullUncompressedOfflineAppHtml,
  generateStandaloneOfflineAppHtml,
  SavedBlueprintRecord,
} from '../utils/blueprintBuilder';
import {
  formatPdfExportStatus,
  generateBlueprintPdfReport,
} from '../utils/blueprintPdfReport';
import { formatBytes } from '../utils/zipBuilder';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { InstallDevicePanel } from './InstallDevicePanel';

interface BlueprintPackageViewProps {
  activeDoc: DocumentRecord;
  completedStepIds: Record<string, boolean>;
  pdfFiles: CorpusPdfFile[];
  totalPages: number;
  corpusItems: CorpusItem[];
  directives: StrategicDirective[];
  decisions: DecisionVerdict[];
  artifacts: IntelligenceArtifact[];
  dispatches: NeuralCommunicationDispatch[];
  turns?: CognitiveTurn[];
  commOverrideLogs?: CommOverrideAuditEntry[];
  selectedUnFrameworks?: UnFrameworkId[];
  operationalMode?: TelemetryOperationalMode;
  burnNotices: BurnNoticeRecord[];
  burnIssuers: BurnNoticeIssuer[];
  activeLanguage: UnLanguageCode;
  doctrines: {
    icTradecraft: boolean;
    femaDoctrine: boolean;
    dojCjis: boolean;
    fccDoctrine: boolean;
    unDrafting: boolean;
    webGrounding: boolean;
  };
  savedBlueprints: SavedBlueprintRecord[];
  onSaveBlueprint: (record: SavedBlueprintRecord) => void;
  onDeleteBlueprint: (id: string) => void;
}

function triggerDownload(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

function base64ToUint8Array(b64: string): Uint8Array {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function makeBlobPart(bytes: Uint8Array): BlobPart {
  return bytes.slice().buffer as ArrayBuffer;
}

function canShareFile(file: File): boolean {
  try {
    return (
      typeof navigator !== 'undefined' &&
      typeof navigator.share === 'function' &&
      typeof navigator.canShare === 'function' &&
      navigator.canShare({ files: [file] })
    );
  } catch {
    return false;
  }
}

export const BlueprintPackageView: React.FC<BlueprintPackageViewProps> = ({
  activeDoc,
  completedStepIds,
  pdfFiles,
  totalPages,
  corpusItems,
  directives,
  decisions,
  artifacts,
  dispatches,
  turns = [],
  commOverrideLogs = [],
  selectedUnFrameworks = [],
  operationalMode = 'non-simulation',
  burnNotices,
  burnIssuers,
  activeLanguage,
  doctrines,
  savedBlueprints,
  onSaveBlueprint,
  onDeleteBlueprint,
}) => {
  const { isInstallable, isInstalled, install } = usePWAInstall();

  const [labelInput, setLabelInput] = useState(
    () => `DocuLedger Blueprint (${new Date().toISOString().slice(0, 10)})`
  );
  const [isBuilding, setIsBuilding] = useState(false);
  const [isBuildingFull, setIsBuildingFull] = useState(false);
  const [isExportingPdf, setIsExportingPdf] = useState(false);
  const [exportingSavedPdfId, setExportingSavedPdfId] = useState<string | null>(null);
  const [bundle, setBundle] = useState<BlueprintPackageBundle | null>(null);
  const [fullBundle, setFullBundle] =
    useState<FullUncompressedPackageBundle | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [showMarkdownPreview, setShowMarkdownPreview] = useState(false);
  const [showFullMarkdownPreview, setShowFullMarkdownPreview] = useState(false);
  const [copiedDigest, setCopiedDigest] = useState(false);
  const [copiedFullDigest, setCopiedFullDigest] = useState(false);

  const liveCounts = useMemo(
    () => ({
      pdfs: pdfFiles.length,
      pages: totalPages,
      items: corpusItems.length,
      directives: directives.length,
      notices: burnNotices.length,
      issuers: burnIssuers.length,
      enabledDoctrines: Object.values(doctrines).filter(Boolean).length,
    }),
    [
      pdfFiles.length,
      totalPages,
      corpusItems.length,
      directives.length,
      burnNotices.length,
      burnIssuers.length,
      doctrines,
    ]
  );

  const buildInputBase = () => ({
    label: labelInput,
    activeDoc,
    completedStepIds,
    pdfFiles,
    totalPages,
    corpusItems,
    directives,
    decisions,
    artifacts,
    dispatches,
    turns,
    commOverrideLogs,
    selectedUnFrameworks,
    operationalMode,
    burnNotices,
    burnIssuers,
    activeLanguage,
    doctrines,
  });

  const handleBuildPackage = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsBuilding(true);
    setErrorMessage(null);
    setStatusMessage(null);

    try {
      const blueprint = buildDocuLedgerBlueprint(buildInputBase());
      const built = await buildBlueprintPackageBundle(blueprint);
      setBundle(built);
      onSaveBlueprint(built.savedRecord);
      setStatusMessage(
        `Built & saved compressed ${blueprint.blueprintId} — compressed JSON by ${built.compressionRatioPct}% (${formatBytes(
          built.jsonRawBytes
        )} → ${formatBytes(built.gzipBytes.byteLength)}) and compiled offline program + ZIP package.`
      );
    } catch (err) {
      setErrorMessage(
        err instanceof Error
          ? err.message
          : 'Failed to generate compressed blueprint package.'
      );
    } finally {
      setIsBuilding(false);
    }
  };

  const handleBuildFullUncompressed = async () => {
    setIsBuildingFull(true);
    setErrorMessage(null);
    setStatusMessage(null);

    try {
      const fullBp = buildFullUncompressedBlueprint({
        ...buildInputBase(),
        label: labelInput.trim()
          ? `${labelInput.trim()} (Full Uncompressed)`
          : undefined,
      });
      const built = await buildFullUncompressedPackageBundle(fullBp);
      setFullBundle(built);
      onSaveBlueprint(built.savedRecord);
      setStatusMessage(
        `Built FULL non-compressed ${fullBp.blueprintId} (${formatBytes(
          built.jsonRawBytes
        )} raw JSON · ${formatBytes(
          built.archiveBytes
        )} STORE .zip · 0% compression, nothing removed).`
      );
    } catch (err) {
      setErrorMessage(
        err instanceof Error
          ? err.message
          : 'Failed to generate full non-compressed blueprint package.'
      );
    } finally {
      setIsBuildingFull(false);
    }
  };

  const handleExportPdfReport = async (
    targetBlueprint?: FullUncompressedBlueprint,
    customLabel?: string
  ) => {
    setIsExportingPdf(true);
    setErrorMessage(null);
    setStatusMessage(null);

    try {
      const pdfBlueprint =
        targetBlueprint ??
        buildFullUncompressedBlueprint({
          ...buildInputBase(),
          label:
            customLabel ??
            (labelInput.trim() ? labelInput.trim() : undefined),
        });
      const result = await generateBlueprintPdfReport(pdfBlueprint);
      const blob = new Blob([makeBlobPart(result.pdfBytes)], {
        type: 'application/pdf',
      });
      triggerDownload(blob, result.fileName);
      setStatusMessage(formatPdfExportStatus(result));
    } catch (err) {
      setErrorMessage(
        err instanceof Error
          ? err.message
          : 'Failed to export formatted PDF compliance report.'
      );
    } finally {
      setIsExportingPdf(false);
    }
  };

  const handleExportSavedPdfReport = async (rec: SavedBlueprintRecord) => {
    setExportingSavedPdfId(rec.id);
    setErrorMessage(null);
    setStatusMessage(null);

    try {
      let targetBlueprint: FullUncompressedBlueprint | null = null;
      if (rec.mode === 'full-uncompressed' || rec.encoding === 'plain') {
        try {
          const jsonText = new TextDecoder().decode(
            base64ToUint8Array(rec.compressedPayloadB64)
          );
          const parsed = JSON.parse(jsonText);
          if (parsed && parsed.mode === 'full-uncompressed') {
            targetBlueprint = parsed as FullUncompressedBlueprint;
          }
        } catch {
          // Fallback to rebuilding from current workspace state with saved metadata
        }
      }

      if (!targetBlueprint) {
        const rebuilt = buildFullUncompressedBlueprint({
          ...buildInputBase(),
          label: rec.label,
          nowIso: rec.createdAtIso,
        });
        targetBlueprint = {
          ...rebuilt,
          blueprintId: rec.blueprintId,
          integrityDigest: rec.digest,
        };
      }

      const result = await generateBlueprintPdfReport(targetBlueprint);
      const blob = new Blob([makeBlobPart(result.pdfBytes)], {
        type: 'application/pdf',
      });
      triggerDownload(blob, result.fileName);
      setStatusMessage(formatPdfExportStatus(result));
    } catch (err) {
      setErrorMessage(
        err instanceof Error
          ? err.message
          : `Failed to export PDF report for ${rec.blueprintId}.`
      );
    } finally {
      setExportingSavedPdfId(null);
    }
  };

  const handleDownloadZip = () => {
    if (!bundle) return;
    const blob = new Blob([makeBlobPart(bundle.zipBytes)], {
      type: 'application/zip',
    });
    triggerDownload(blob, bundle.zipFileName);
    setStatusMessage(`Downloaded ${bundle.zipFileName}. Open your Files / Downloads folder to extract.`);
  };

  const handleDownloadStandaloneProgram = () => {
    if (!bundle) return;
    const blob = new Blob([bundle.standaloneHtml], {
      type: 'text/html;charset=utf-8',
    });
    triggerDownload(blob, bundle.standaloneFileName);
    setStatusMessage(
      `Downloaded standalone offline program ${bundle.standaloneFileName}. Open it directly in any browser on your phone or computer.`
    );
  };

  const handleDownloadGzip = () => {
    if (!bundle) return;
    const blob = new Blob([makeBlobPart(bundle.gzipBytes)], {
      type: bundle.gzipEncoding === 'gzip' ? 'application/gzip' : 'application/json',
    });
    triggerDownload(blob, bundle.gzipFileName);
    setStatusMessage(`Downloaded ${bundle.gzipFileName}.`);
  };

  const handleShareZipToFiles = async () => {
    if (!bundle) return;
    const file = new File([makeBlobPart(bundle.zipBytes)], bundle.zipFileName, {
      type: 'application/zip',
    });
    if (canShareFile(file)) {
      try {
        await navigator.share({
          title: bundle.blueprint.label,
          text: `DocuLedger compressed blueprint package (${bundle.blueprint.blueprintId})`,
          files: [file],
        });
        setStatusMessage('Opened system share sheet — tap "Save to Files" to store on your phone.');
        return;
      } catch (err) {
        if ((err as Error)?.name === 'AbortError') return;
      }
    }
    handleDownloadZip();
  };

  const handleCopyDigest = async () => {
    if (!bundle) return;
    try {
      await navigator.clipboard.writeText(bundle.blueprint.integrityDigest);
      setCopiedDigest(true);
      setTimeout(() => setCopiedDigest(false), 1800);
    } catch {
      // Ignore clipboard failure
    }
  };

  const handleDownloadSavedGzip = (rec: SavedBlueprintRecord) => {
    const bytes = base64ToUint8Array(rec.compressedPayloadB64);
    const ext = rec.encoding === 'gzip' ? '.json.gz' : '.json';
    const blob = new Blob([makeBlobPart(bytes)], {
      type: rec.encoding === 'gzip' ? 'application/gzip' : 'application/json',
    });
    triggerDownload(blob, `doculedger-blueprint-${rec.blueprintId.toLowerCase()}${ext}`);
    setStatusMessage(`Downloaded saved snapshot ${rec.blueprintId}${ext}.`);
  };

  const handleDownloadSavedProgram = (rec: SavedBlueprintRecord) => {
    const minimalStub = buildDocuLedgerBlueprint({
      label: rec.label,
      activeDoc,
      completedStepIds,
      pdfFiles,
      totalPages,
      corpusItems,
      directives,
      decisions,
      artifacts,
      dispatches,
      burnNotices,
      burnIssuers,
      activeLanguage,
      doctrines,
      nowIso: rec.createdAtIso,
    });
    const html = generateStandaloneOfflineAppHtml({
      blueprint: { ...minimalStub, blueprintId: rec.blueprintId, integrityDigest: rec.digest },
      payloadBase64: rec.compressedPayloadB64,
      encoding: rec.encoding,
      rawBytes: rec.rawBytes,
      compressedBytes: rec.gzipBytes,
      compressionRatioPct: rec.compressionRatioPct,
    });
    const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
    triggerDownload(blob, `doculedger-offline-program-${rec.blueprintId.toLowerCase()}.html`);
    setStatusMessage(`Downloaded offline program for saved snapshot ${rec.blueprintId}.`);
  };

  const handleShareSavedProgram = async (rec: SavedBlueprintRecord) => {
    const bytes = base64ToUint8Array(rec.compressedPayloadB64);
    const ext = rec.encoding === 'gzip' ? '.json.gz' : '.json';
    const fileName = `doculedger-blueprint-${rec.blueprintId.toLowerCase()}${ext}`;
    const file = new File([makeBlobPart(bytes)], fileName, {
      type: rec.encoding === 'gzip' ? 'application/gzip' : 'application/json',
    });
    if (canShareFile(file)) {
      try {
        await navigator.share({
          title: rec.label,
          files: [file],
        });
        return;
      } catch (err) {
        if ((err as Error)?.name === 'AbortError') return;
      }
    }
    handleDownloadSavedGzip(rec);
  };

  const handleDownloadFullZip = () => {
    if (!fullBundle) return;
    const blob = new Blob([makeBlobPart(fullBundle.zipBytes)], {
      type: 'application/zip',
    });
    triggerDownload(blob, fullBundle.zipFileName);
    setStatusMessage(
      `Downloaded full uncompressed ${fullBundle.zipFileName} (STORE method 0, nothing removed).`
    );
  };

  const handleDownloadFullProgram = () => {
    if (!fullBundle) return;
    const blob = new Blob([fullBundle.standaloneHtml], {
      type: 'text/html;charset=utf-8',
    });
    triggerDownload(blob, fullBundle.standaloneFileName);
    setStatusMessage(
      `Downloaded full uncompressed offline program ${fullBundle.standaloneFileName}.`
    );
  };

  const handleDownloadFullJson = () => {
    if (!fullBundle) return;
    const blob = new Blob([fullBundle.blueprintJson], {
      type: 'application/json;charset=utf-8',
    });
    triggerDownload(blob, fullBundle.jsonFileName);
    setStatusMessage(`Downloaded raw uncompressed JSON ${fullBundle.jsonFileName}.`);
  };

  const handleDownloadFullMd = () => {
    if (!fullBundle) return;
    const blob = new Blob([fullBundle.blueprintMd], {
      type: 'text/markdown;charset=utf-8',
    });
    triggerDownload(blob, fullBundle.mdFileName);
    setStatusMessage(`Downloaded full Markdown report ${fullBundle.mdFileName}.`);
  };

  const handleShareFullZipToFiles = async () => {
    if (!fullBundle) return;
    const file = new File([makeBlobPart(fullBundle.zipBytes)], fullBundle.zipFileName, {
      type: 'application/zip',
    });
    if (canShareFile(file)) {
      try {
        await navigator.share({
          title: fullBundle.blueprint.label,
          text: `DocuLedger FULL uncompressed blueprint package (${fullBundle.blueprint.blueprintId})`,
          files: [file],
        });
        setStatusMessage('Opened system share sheet — tap "Save to Files" to store on your phone.');
        return;
      } catch (err) {
        if ((err as Error)?.name === 'AbortError') return;
      }
    }
    handleDownloadFullZip();
  };

  const handleCopyFullDigest = async () => {
    if (!fullBundle) return;
    try {
      await navigator.clipboard.writeText(fullBundle.blueprint.integrityDigest);
      setCopiedFullDigest(true);
      setTimeout(() => setCopiedFullDigest(false), 1800);
    } catch {
      // Ignore clipboard failure
    }
  };

  const handleDownloadSavedFullOrCompressed = (rec: SavedBlueprintRecord) => {
    if (rec.mode === 'full-uncompressed' || rec.encoding === 'plain') {
      const jsonText = new TextDecoder().decode(base64ToUint8Array(rec.compressedPayloadB64));
      try {
        const parsed = JSON.parse(jsonText);
        if (parsed && parsed.mode === 'full-uncompressed') {
          const html = generateFullUncompressedOfflineAppHtml(parsed);
          const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
          triggerDownload(
            blob,
            `doculedger-full-uncompressed-program-${rec.blueprintId.toLowerCase()}.html`
          );
          setStatusMessage(`Downloaded full offline program for ${rec.blueprintId}.`);
          return;
        }
      } catch {
        // Fallback to standard download handler
      }
    }
    handleDownloadSavedProgram(rec);
  };

  return (
    <div className="mx-auto max-w-5xl space-y-6 px-4 py-6 sm:px-6">
      {/* Header & Honest Phone Save Explanation */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex items-center gap-2 text-xs font-medium text-blue-700">
              <Archive className="h-4 w-4" aria-hidden="true" />
              <span>Offline Packaging &amp; Mobile Delivery</span>
            </div>
            <h2 className="font-display text-xl font-semibold text-slate-900">
              Blueprint, Compressor &amp; Phone Files Package
            </h2>
            <p className="max-w-2xl text-xs leading-relaxed text-slate-600">
              Compile a full blueprint of the current DocuLedger build, compress it with
              GZIP and PKZIP DEFLATE, save a copy locally, and export a self-contained
              downloadable offline program ready for your phone&apos;s Files app.
            </p>
          </div>
          {!isInstalled && isInstallable && (
            <button
              type="button"
              onClick={install}
              className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-medium text-white hover:bg-slate-800 whitespace-nowrap shrink-0"
            >
              <Smartphone className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Install App on Phone</span>
            </button>
          )}
        </div>

        <div className="mt-4 rounded-lg border border-blue-200 bg-blue-50 px-3.5 py-2.5 text-xs text-blue-900">
          <strong>Saving to your phone&apos;s Files:</strong> Web browsers cannot push files
          onto your phone remotely. Build your package below, then tap{' '}
          <strong>Save to Phone Files</strong> (iPhone/Android share sheet) or{' '}
          <strong>Download</strong> to save the compressed <code className="font-mono">.zip</code>{' '}
          and standalone offline program directly into your device&apos;s{' '}
          <strong>Files / Downloads</strong> folder.
        </div>

        {/* Live Scope Summary */}
        <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5">
            <div className="text-[11px] text-slate-500">PDFs / Pages</div>
            <div className="mt-1 font-mono text-base font-semibold tabular-nums text-slate-900">
              {liveCounts.pdfs} / {liveCounts.pages}
            </div>
          </div>
          <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5">
            <div className="text-[11px] text-slate-500">Indexed Items</div>
            <div className="mt-1 font-mono text-base font-semibold tabular-nums text-slate-900">
              {liveCounts.items}
            </div>
          </div>
          <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5">
            <div className="text-[11px] text-slate-500">Directives</div>
            <div className="mt-1 font-mono text-base font-semibold tabular-nums text-slate-900">
              {liveCounts.directives}
            </div>
          </div>
          <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5">
            <div className="text-[11px] text-slate-500">Burn Notices</div>
            <div className="mt-1 font-mono text-base font-semibold tabular-nums text-slate-900">
              {liveCounts.notices}
            </div>
          </div>
          <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5">
            <div className="text-[11px] text-slate-500">Issuers</div>
            <div className="mt-1 font-mono text-base font-semibold tabular-nums text-slate-900">
              {liveCounts.issuers}
            </div>
          </div>
          <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5">
            <div className="text-[11px] text-slate-500">Doctrines On</div>
            <div className="mt-1 font-mono text-base font-semibold tabular-nums text-blue-700">
              {liveCounts.enabledDoctrines} / 6
            </div>
          </div>
        </div>
      </section>

      {/* Builder Form */}
      <form
        onSubmit={handleBuildPackage}
        className="rounded-xl border border-slate-200 bg-white p-5 space-y-4"
      >
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
          <div className="flex-1 space-y-1.5">
            <label
              htmlFor="bp-label-input"
              className="block text-xs font-medium text-slate-700"
            >
              Blueprint Snapshot Name
            </label>
            <input
              id="bp-label-input"
              type="text"
              value={labelInput}
              onChange={(e) => setLabelInput(e.target.value)}
              placeholder="e.g., DocuLedger Mobile Release Blueprint"
              className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:bg-white focus:outline-none"
            />
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="submit"
              disabled={isBuilding || isBuildingFull || isExportingPdf}
              className="inline-flex items-center justify-center gap-2 rounded-lg bg-blue-700 px-4 py-2.5 text-xs font-medium text-white transition-colors hover:bg-blue-800 disabled:opacity-60 whitespace-nowrap shrink-0"
            >
              {isBuilding ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <PackageCheck className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              <span>
                {isBuilding ? 'Compressing...' : 'Build Compressed Package'}
              </span>
            </button>
            <button
              type="button"
              onClick={handleBuildFullUncompressed}
              disabled={isBuilding || isBuildingFull || isExportingPdf}
              className="inline-flex items-center justify-center gap-2 rounded-lg bg-slate-900 px-4 py-2.5 text-xs font-medium text-white transition-colors hover:bg-slate-800 disabled:opacity-60 whitespace-nowrap shrink-0"
            >
              {isBuildingFull ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <Archive className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              <span>
                {isBuildingFull ? 'Packaging Full...' : 'Build Full Non-Compressed'}
              </span>
            </button>
            <button
              type="button"
              onClick={() => handleExportPdfReport()}
              disabled={isBuilding || isBuildingFull || isExportingPdf}
              className="inline-flex items-center justify-center gap-2 rounded-lg border border-blue-200 bg-blue-50 px-4 py-2.5 text-xs font-medium text-blue-900 transition-colors hover:bg-blue-100 disabled:opacity-60 whitespace-nowrap shrink-0"
            >
              {isExportingPdf ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <FileText className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              <span>{isExportingPdf ? 'Exporting PDF...' : 'Export PDF Report'}</span>
            </button>
          </div>
        </div>
        <p className="text-[11px] text-slate-500">
          <strong>Compressed</strong> shrinks JSON with GZIP + DEFLATE for fast mobile saving.{' '}
          <strong>Full Non-Compressed</strong> uses PKZIP <code className="font-mono">STORE</code>{' '}
          (0% compression) and keeps every PDF entry, corpus record, roadmap step, directive,
          verdict, full artifact, full dispatch, transcript turn, and burn notice audit timeline.{' '}
          <strong>Export PDF Report</strong> generates a formatted multi-page PDF compliance report
          directly from the entire blueprint package.
        </p>

        {statusMessage && (
          <div
            role="status"
            className="flex items-start gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs text-emerald-900"
          >
            <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>{statusMessage}</span>
          </div>
        )}

        {errorMessage && (
          <div
            role="alert"
            className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700"
          >
            {errorMessage}
          </div>
        )}
      </form>

      {/* Active Generated Package Downloads */}
      {bundle && (
        <section
          data-testid="active-blueprint-package"
          className="rounded-xl border border-slate-200 bg-white p-5 space-y-5"
        >
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-3">
            <div>
              <h3 className="font-display text-base font-semibold text-slate-900">
                {bundle.blueprint.label}
              </h3>
              <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-[11px] text-slate-500">
                <span className="font-semibold text-slate-800">
                  {bundle.blueprint.blueprintId}
                </span>
                <span>Method: {bundle.methodSummary} / {bundle.gzipEncoding.toUpperCase()}</span>
                <button
                  type="button"
                  onClick={handleCopyDigest}
                  className="inline-flex items-center gap-1 text-blue-700 hover:underline"
                >
                  {copiedDigest ? (
                    <Check className="h-3 w-3" aria-hidden="true" />
                  ) : (
                    <Copy className="h-3 w-3" aria-hidden="true" />
                  )}
                  <span>{copiedDigest ? 'Digest copied' : bundle.blueprint.integrityDigest}</span>
                </button>
              </div>
            </div>
            <span className="rounded border border-emerald-200 bg-emerald-50 px-2.5 py-1 font-mono text-[11px] font-semibold text-emerald-800">
              {bundle.compressionRatioPct}% JSON Compressed
            </span>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
              <div className="text-[11px] text-slate-500">Raw JSON Blueprint</div>
              <div className="mt-1 font-mono text-lg font-semibold tabular-nums text-slate-900">
                {formatBytes(bundle.jsonRawBytes)}
              </div>
            </div>
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
              <div className="text-[11px] text-slate-500">Compressed (.json.gz)</div>
              <div className="mt-1 font-mono text-lg font-semibold tabular-nums text-emerald-700">
                {formatBytes(bundle.gzipBytes.byteLength)}
              </div>
            </div>
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
              <div className="text-[11px] text-slate-500">Downloadable Program</div>
              <div className="mt-1 font-mono text-lg font-semibold tabular-nums text-blue-700">
                {formatBytes(new TextEncoder().encode(bundle.standaloneHtml).byteLength)}
              </div>
            </div>
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
              <div className="text-[11px] text-slate-500">Full Archive (.zip)</div>
              <div className="mt-1 font-mono text-lg font-semibold tabular-nums text-slate-900">
                {formatBytes(bundle.compressedZipBytes)}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
            <button
              type="button"
              onClick={handleDownloadZip}
              className="inline-flex items-center justify-center gap-2 rounded-lg bg-blue-700 px-4 py-2.5 text-xs font-medium text-white hover:bg-blue-800"
            >
              <Archive className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Download ZIP Package</span>
            </button>
            <button
              type="button"
              onClick={handleDownloadStandaloneProgram}
              className="inline-flex items-center justify-center gap-2 rounded-lg bg-slate-900 px-4 py-2.5 text-xs font-medium text-white hover:bg-slate-800"
            >
              <FileCode2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Download Offline Program</span>
            </button>
            <button
              type="button"
              onClick={() =>
                handleExportPdfReport(undefined, `${bundle.blueprint.label} - Full Report`)
              }
              disabled={isExportingPdf}
              className="inline-flex items-center justify-center gap-2 rounded-lg border border-blue-200 bg-blue-50 px-4 py-2.5 text-xs font-medium text-blue-900 hover:bg-blue-100 disabled:opacity-60"
            >
              {isExportingPdf ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <FileText className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              <span>{isExportingPdf ? 'Exporting...' : 'Export PDF Report'}</span>
            </button>
            <button
              type="button"
              onClick={handleShareZipToFiles}
              className="inline-flex items-center justify-center gap-2 rounded-lg border border-blue-200 bg-blue-50 px-4 py-2.5 text-xs font-medium text-blue-900 hover:bg-blue-100"
            >
              <Share2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Save to Phone Files</span>
            </button>
            <button
              type="button"
              onClick={handleDownloadGzip}
              className="inline-flex items-center justify-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <FileJson className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Download .json.gz</span>
            </button>
          </div>

          <div className="rounded-lg border border-slate-200 bg-slate-50 p-3.5">
            <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
              Archive Contents (6 files inside {bundle.zipFileName})
            </div>
            <pre className="mt-2 overflow-x-auto whitespace-pre-wrap font-mono text-[11px] leading-relaxed text-slate-700">
              {bundle.checksumManifest}
            </pre>
          </div>

          <div>
            <button
              type="button"
              aria-expanded={showMarkdownPreview}
              onClick={() => setShowMarkdownPreview((prev) => !prev)}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 hover:text-slate-900"
            >
              {showMarkdownPreview ? (
                <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
              ) : (
                <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              <span>{showMarkdownPreview ? 'Hide' : 'Preview'} BLUEPRINT.md</span>
            </button>
            {showMarkdownPreview && (
              <pre className="mt-2.5 max-h-80 overflow-y-auto rounded-lg border border-slate-200 bg-slate-50 p-4 font-mono text-[11px] leading-relaxed text-slate-800 whitespace-pre-wrap">
                {bundle.blueprintMd}
              </pre>
            )}
          </div>
        </section>
      )}

      {/* Full Non-Compressed Package Downloads */}
      {fullBundle && (
        <section
          data-testid="active-full-uncompressed-package"
          className="rounded-xl border border-slate-300 bg-white p-5 space-y-5"
        >
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-3">
            <div>
              <h3 className="font-display text-base font-semibold text-slate-900">
                {fullBundle.blueprint.label}
              </h3>
              <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-[11px] text-slate-500">
                <span className="font-semibold text-slate-800">
                  {fullBundle.blueprint.blueprintId}
                </span>
                <span>Method: {fullBundle.methodSummary} (Uncompressed)</span>
                <button
                  type="button"
                  onClick={handleCopyFullDigest}
                  className="inline-flex items-center gap-1 text-blue-700 hover:underline"
                >
                  {copiedFullDigest ? (
                    <Check className="h-3 w-3" aria-hidden="true" />
                  ) : (
                    <Copy className="h-3 w-3" aria-hidden="true" />
                  )}
                  <span>
                    {copiedFullDigest
                      ? 'Digest copied'
                      : fullBundle.blueprint.integrityDigest}
                  </span>
                </button>
              </div>
            </div>
            <span className="rounded border border-slate-300 bg-slate-100 px-2.5 py-1 font-mono text-[11px] font-semibold text-slate-800">
              FULL · 0% COMPRESSED · NOTHING REMOVED
            </span>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
              <div className="text-[11px] text-slate-500">Full Raw JSON</div>
              <div className="mt-1 font-mono text-lg font-semibold tabular-nums text-slate-900">
                {formatBytes(fullBundle.jsonRawBytes)}
              </div>
            </div>
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
              <div className="text-[11px] text-slate-500">Full Offline Program</div>
              <div className="mt-1 font-mono text-lg font-semibold tabular-nums text-blue-700">
                {formatBytes(new TextEncoder().encode(fullBundle.standaloneHtml).byteLength)}
              </div>
            </div>
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
              <div className="text-[11px] text-slate-500">Full .zip (STORE)</div>
              <div className="mt-1 font-mono text-lg font-semibold tabular-nums text-slate-900">
                {formatBytes(fullBundle.archiveBytes)}
              </div>
            </div>
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
              <div className="text-[11px] text-slate-500">Total Records Kept</div>
              <div className="mt-1 font-mono text-xs font-semibold leading-snug text-slate-800">
                {fullBundle.blueprint.counts.totalPdfFiles} PDFs ·{' '}
                {fullBundle.blueprint.counts.totalCorpusItems} items ·{' '}
                {fullBundle.blueprint.counts.totalRoadmapSteps} steps ·{' '}
                {fullBundle.blueprint.counts.totalDirectives} dir ·{' '}
                {fullBundle.blueprint.counts.totalArtifacts} art ·{' '}
                {fullBundle.blueprint.counts.totalBurnNotices} BN
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-6">
            <button
              type="button"
              onClick={handleDownloadFullZip}
              className="inline-flex items-center justify-center gap-2 rounded-lg bg-slate-900 px-3.5 py-2.5 text-xs font-medium text-white hover:bg-slate-800"
            >
              <Archive className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Full .zip (STORE)</span>
            </button>
            <button
              type="button"
              onClick={handleDownloadFullProgram}
              className="inline-flex items-center justify-center gap-2 rounded-lg bg-blue-700 px-3.5 py-2.5 text-xs font-medium text-white hover:bg-blue-800"
            >
              <FileCode2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Full Offline App</span>
            </button>
            <button
              type="button"
              onClick={() => handleExportPdfReport(fullBundle.blueprint)}
              disabled={isExportingPdf}
              className="inline-flex items-center justify-center gap-2 rounded-lg border border-blue-200 bg-blue-50 px-3.5 py-2.5 text-xs font-medium text-blue-900 hover:bg-blue-100 disabled:opacity-60"
            >
              {isExportingPdf ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <FileText className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              <span>{isExportingPdf ? 'Exporting...' : 'PDF Report'}</span>
            </button>
            <button
              type="button"
              onClick={handleShareFullZipToFiles}
              className="inline-flex items-center justify-center gap-2 rounded-lg border border-blue-200 bg-blue-50 px-3.5 py-2.5 text-xs font-medium text-blue-900 hover:bg-blue-100"
            >
              <Share2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Save to Phone Files</span>
            </button>
            <button
              type="button"
              onClick={handleDownloadFullJson}
              className="inline-flex items-center justify-center gap-2 rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <FileJson className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Full Raw .json</span>
            </button>
            <button
              type="button"
              onClick={handleDownloadFullMd}
              className="inline-flex items-center justify-center gap-2 rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Full .md</span>
            </button>
          </div>

          <div className="rounded-lg border border-slate-200 bg-slate-50 p-3.5">
            <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
              Archive Contents (7 uncompressed files inside {fullBundle.zipFileName})
            </div>
            <pre className="mt-2 overflow-x-auto whitespace-pre-wrap font-mono text-[11px] leading-relaxed text-slate-700">
              {fullBundle.checksumManifest}
            </pre>
          </div>

          <div>
            <button
              type="button"
              aria-expanded={showFullMarkdownPreview}
              onClick={() => setShowFullMarkdownPreview((prev) => !prev)}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 hover:text-slate-900"
            >
              {showFullMarkdownPreview ? (
                <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
              ) : (
                <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              <span>{showFullMarkdownPreview ? 'Hide' : 'Preview'} Full BLUEPRINT.md</span>
            </button>
            {showFullMarkdownPreview && (
              <pre className="mt-2.5 max-h-96 overflow-y-auto rounded-lg border border-slate-200 bg-slate-50 p-4 font-mono text-[11px] leading-relaxed text-slate-800 whitespace-pre-wrap">
                {fullBundle.blueprintMd}
              </pre>
            )}
          </div>
        </section>
      )}

      {/* Computer & Mobile Install Panel */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Smartphone className="h-4 w-4 text-blue-700" aria-hidden="true" />
            <h3 className="font-display text-sm font-semibold text-slate-900">
              Install DocuLedger on Computer &amp; Mobile
            </h3>
          </div>
          <span className="text-[11px] text-slate-500">
            Use the download buttons above to save compressed or full .zip archives into Files
          </span>
        </div>
        <InstallDevicePanel />
      </section>

      {/* Saved Blueprint Vault (localStorage) */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <HardDriveDownload className="h-4 w-4 text-slate-700" aria-hidden="true" />
            <h3 className="font-display text-sm font-semibold text-slate-900">
              Saved Blueprint Vault ({savedBlueprints.length})
            </h3>
          </div>
          <span className="text-[11px] text-slate-500">
            Stored compressed in browser localStorage
          </span>
        </div>

        {savedBlueprints.length === 0 ? (
          <div className="rounded-lg border border-dashed border-slate-200 bg-slate-50 px-4 py-8 text-center text-xs text-slate-500">
            No saved blueprints yet. Click <strong>Build, Compress &amp; Save Blueprint</strong>{' '}
            above to create your first compressed snapshot and downloadable offline program.
          </div>
        ) : (
          <div className="space-y-2.5">
            {savedBlueprints.map((rec) => (
              <article
                key={rec.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-slate-50 px-4 py-3"
              >
                <div className="min-w-0 space-y-0.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs font-semibold text-slate-900">
                      {rec.blueprintId}
                    </span>
                    <span
                      className={`rounded border px-1.5 py-0.5 font-mono text-[9px] font-semibold uppercase ${
                        rec.mode === 'full-uncompressed' || rec.encoding === 'plain'
                          ? 'border-slate-300 bg-white text-slate-700'
                          : 'border-emerald-200 bg-emerald-50 text-emerald-800'
                      }`}
                    >
                      {rec.mode === 'full-uncompressed' || rec.encoding === 'plain'
                        ? 'FULL · RAW'
                        : 'GZIP'}
                    </span>
                    <span className="text-xs font-medium text-slate-800">{rec.label}</span>
                  </div>
                  <div className="font-mono text-[11px] text-slate-500 tabular-nums">
                    {rec.createdAtIso.slice(0, 19).replace('T', ' ')}Z ·{' '}
                    {rec.mode === 'full-uncompressed' || rec.encoding === 'plain'
                      ? `${formatBytes(rec.rawBytes)} raw uncompressed`
                      : `${formatBytes(rec.gzipBytes)} ${rec.encoding.toUpperCase()} / ${formatBytes(
                          rec.rawBytes
                        )} raw (${rec.compressionRatioPct}% saved)`}{' '}
                    · {rec.noticeCount} burn notices · {rec.directiveCount} directives
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => handleDownloadSavedFullOrCompressed(rec)}
                    className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-2.5 py-1.5 text-[11px] font-medium text-white hover:bg-slate-800"
                  >
                    <FileCode2 className="h-3 w-3" aria-hidden="true" />
                    <span>Offline App</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleExportSavedPdfReport(rec)}
                    disabled={exportingSavedPdfId === rec.id}
                    aria-label={`Export PDF report for saved blueprint ${rec.blueprintId}`}
                    className="inline-flex items-center gap-1 rounded-lg border border-blue-200 bg-white px-2.5 py-1.5 text-[11px] font-medium text-blue-800 hover:bg-blue-50 disabled:opacity-60"
                  >
                    {exportingSavedPdfId === rec.id ? (
                      <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
                    ) : (
                      <FileText className="h-3 w-3" aria-hidden="true" />
                    )}
                    <span>PDF</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDownloadSavedGzip(rec)}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-medium text-slate-700 hover:bg-slate-100"
                  >
                    <Download className="h-3 w-3" aria-hidden="true" />
                    <span>{rec.encoding === 'gzip' ? '.gz' : '.json'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleShareSavedProgram(rec)}
                    className="inline-flex items-center gap-1 rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-1.5 text-[11px] font-medium text-blue-800 hover:bg-blue-100"
                  >
                    <Share2 className="h-3 w-3" aria-hidden="true" />
                    <span>Files</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onDeleteBlueprint(rec.id)}
                    aria-label={`Delete saved blueprint ${rec.blueprintId}`}
                    className="inline-flex items-center rounded-lg border border-slate-200 bg-white p-1.5 text-slate-500 hover:border-red-200 hover:bg-red-50 hover:text-red-700"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>
    </div>
  );
};
