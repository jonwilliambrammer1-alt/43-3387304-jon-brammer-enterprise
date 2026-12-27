import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  ExternalLink,
  FileText,
  Globe,
  Landmark,
  Loader2,
  MessageSquare,
  RefreshCw,
} from 'lucide-react';
import {
  ALL_IRS_OFFICIAL_FORMS,
  ExtensionJurisdiction,
  IRS_EXEMPTION_FORMS,
  IRS_EXTENSION_FORMS,
  IrsExtensionFormSpec,
  IrsFormCategory,
} from '../data/irsExtensions';
import { PdfCanvasViewer } from './PdfCanvasViewer';

interface TaxExtensionsViewProps {
  entityName: string;
  ein: string;
  careOf: string;
  onOpenInCombined: (fileName: string, page?: number) => void;
  onAskQuestion: (prompt: string) => void;
}

export const TaxExtensionsView: React.FC<TaxExtensionsViewProps> = ({
  entityName,
  ein,
  careOf,
  onOpenInCombined,
  onAskQuestion,
}) => {
  const [categoryFilter, setCategoryFilter] = useState<'all' | IrsFormCategory>('all');
  const [jurisdictionFilter, setJurisdictionFilter] = useState<
    'all' | ExtensionJurisdiction
  >('all');
  const [selectedId, setSelectedId] = useState<string>(ALL_IRS_OFFICIAL_FORMS[0].id);

  const [formValues, setFormValues] = useState({
    entityName: entityName || 'JON BRAMMER ENTERPRISE GOVERNMENT',
    ein: ein || '43-3387304',
    careOf: careOf || 'JON WILLIAM BRAMMER',
    streetAddress: '3801 SOUTH FIRST ST',
    city: 'AUSTIN',
    state: 'TX',
    zip: '78704',
    foreignCountry: '',
    returnCode: ALL_IRS_OFFICIAL_FORMS[0].defaultReturnCode,
    phone: '',
    email: '',
    taxYearEnd: '12/31/2026',
  });

  const [filledPreviewUrl, setFilledPreviewUrl] = useState<string | null>(null);
  const [isFilling, setIsFilling] = useState(false);
  const [isSyncing, setIsSyncing] = useState(false);
  const [syncMessage, setSyncMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const filteredForms = useMemo(() => {
    return ALL_IRS_OFFICIAL_FORMS.filter((f) => {
      if (categoryFilter !== 'all' && f.category !== categoryFilter) return false;
      if (
        jurisdictionFilter !== 'all' &&
        f.jurisdiction !== jurisdictionFilter &&
        f.jurisdiction !== 'both'
      ) {
        return false;
      }
      return true;
    });
  }, [categoryFilter, jurisdictionFilter]);

  const activeForm: IrsExtensionFormSpec =
    filteredForms.find((f) => f.id === selectedId) ??
    filteredForms[0] ??
    ALL_IRS_OFFICIAL_FORMS[0];

  useEffect(() => {
    return () => {
      if (filledPreviewUrl) {
        URL.revokeObjectURL(filledPreviewUrl);
      }
    };
  }, [filledPreviewUrl]);

  const handleSelectForm = (spec: IrsExtensionFormSpec) => {
    setSelectedId(spec.id);
    setFormValues((prev) => ({
      ...prev,
      returnCode: spec.defaultReturnCode,
    }));
    setErrorMessage(null);
    if (filledPreviewUrl) {
      URL.revokeObjectURL(filledPreviewUrl);
      setFilledPreviewUrl(null);
    }
  };

  const handleSyncFromIrs = async () => {
    setIsSyncing(true);
    setErrorMessage(null);
    setSyncMessage(null);
    try {
      const res = await fetch('/api/irs-extensions/sync', { method: 'POST' });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to sync official PDFs from IRS.gov.');
      }
      setSyncMessage(
        `Synced ${data.results?.length ?? ALL_IRS_OFFICIAL_FORMS.length} official IRS PDFs from IRS.gov.`
      );
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Unable to sync official IRS forms.'
      );
    } finally {
      setIsSyncing(false);
    }
  };

  const handleGenerateFilledPdf = async (downloadAfter: boolean) => {
    setIsFilling(true);
    setErrorMessage(null);
    try {
      const res = await fetch('/api/irs-extensions/fill', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fileName: activeForm.fileName,
          values: formValues,
          download: downloadAfter,
        }),
      });
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.error || 'Failed to populate IRS PDF form.');
      }
      const blob = await res.blob();
      const nextUrl = URL.createObjectURL(blob);

      if (filledPreviewUrl) {
        URL.revokeObjectURL(filledPreviewUrl);
      }
      setFilledPreviewUrl(nextUrl);

      if (downloadAfter) {
        const link = document.createElement('a');
        link.href = nextUrl;
        link.download = `FILLED_${activeForm.fileName}`;
        link.click();
      }
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Unable to populate IRS PDF.'
      );
    } finally {
      setIsFilling(false);
    }
  };

  const iframeSrc = filledPreviewUrl ?? activeForm.fileUrl;
  const isAcroFormFillable = activeForm.fillableFieldCount > 1;

  return (
    <div className="mx-auto max-w-6xl px-4 py-6 space-y-6 sm:px-6">
      {/* Header */}
      <div className="flex flex-col gap-4 border-b border-slate-200 pb-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
              <span>IRS.gov Official PDFs</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">
                {IRS_EXEMPTION_FORMS.length} exemptions + {IRS_EXTENSION_FORMS.length} extensions downloaded
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">EIN {ein}</span>
            </div>
            <h2 className="mt-1 font-display text-2xl font-semibold tracking-tight text-slate-900">
              US Government, Non-Tax &amp; International Tax Exemption &amp; Extension Forms
            </h2>
            <p className="mt-1 text-sm text-slate-600">
              Official IRS.gov tax-exemption certificates, non-tax recognition forms, and filing extensions stored locally for pre-filling, preview, and download.
            </p>
          </div>

          <button
            type="button"
            onClick={handleSyncFromIrs}
            disabled={isSyncing}
            className="inline-flex items-center gap-1.5 self-start rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60 whitespace-nowrap shrink-0 sm:self-auto"
          >
            {isSyncing ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin text-blue-700" aria-hidden="true" />
            ) : (
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            <span>{isSyncing ? 'Syncing IRS.gov...' : 'Sync from IRS.gov'}</span>
          </button>
        </div>

        {/* Category & Jurisdiction Filter Controls */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1 rounded-lg border border-slate-200 bg-slate-100 p-1">
            {(
              [
                { id: 'all', label: `All IRS Forms (${ALL_IRS_OFFICIAL_FORMS.length})` },
                { id: 'exemption', label: `Tax Exemptions (${IRS_EXEMPTION_FORMS.length})` },
                { id: 'extension', label: `Tax Extensions (${IRS_EXTENSION_FORMS.length})` },
              ] as const
            ).map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => setCategoryFilter(cat.id)}
                className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  categoryFilter === cat.id
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {cat.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-1 rounded-lg border border-slate-200 bg-slate-100 p-1">
            {(
              [
                { id: 'all', label: 'All Jurisdictions' },
                { id: 'us-gov', label: 'US Gov & Non-Tax' },
                { id: 'international', label: 'International Gov' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setJurisdictionFilter(tab.id)}
                className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  jurisdictionFilter === tab.id
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {syncMessage && (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-medium text-emerald-800">
          <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-700" aria-hidden="true" />
          <span>{syncMessage}</span>
        </div>
      )}

      {errorMessage && (
        <div
          role="alert"
          className="flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-xs font-medium text-red-800"
        >
          <AlertTriangle className="h-4 w-4 shrink-0 text-red-700" aria-hidden="true" />
          <span>{errorMessage}</span>
        </div>
      )}

      {/* Main Split Workspace */}
      <div className="grid grid-cols-1 divide-y divide-slate-200 overflow-hidden rounded-xl border border-slate-200 bg-white lg:grid-cols-12 lg:divide-x lg:divide-y-0 rtl:divide-x-reverse">
        {/* Left: Form Catalog */}
        <div className="max-h-[820px] overflow-y-auto divide-y divide-slate-200 lg:col-span-5">
          {filteredForms.map((spec) => {
            const active = spec.id === activeForm.id;
            const ScopeIcon =
              spec.jurisdiction === 'international' ? Globe : Landmark;
            return (
              <div
                key={spec.id}
                className={`p-4 transition-colors ${
                  active ? 'bg-blue-50/50' : 'hover:bg-slate-50'
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <button
                    type="button"
                    onClick={() => handleSelectForm(spec)}
                    className="min-w-0 flex-1 text-start focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 rounded"
                  >
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                      <span className="font-mono font-semibold text-slate-900">
                        {spec.formNumber}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="font-medium text-slate-700">
                        {spec.category === 'exemption' ? 'Tax Exemption' : 'Tax Extension'}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="inline-flex items-center gap-1 text-slate-600">
                        <ScopeIcon className="h-3 w-3" aria-hidden="true" />
                        <span>{spec.jurisdictionLabel}</span>
                      </span>
                    </div>
                    <div className="mt-1 text-sm font-semibold text-slate-900">
                      {spec.title}
                    </div>
                    <p className="mt-1 text-xs leading-relaxed text-slate-600">
                      {spec.summary}
                    </p>
                    <div className="mt-2 flex flex-wrap items-center gap-2 text-[11px] text-slate-500">
                      <span className="font-mono tabular-nums">
                        {spec.pageCount} {spec.pageCount === 1 ? 'page' : 'pages'}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">
                        {spec.fillableFieldCount > 1
                          ? `${spec.fillableFieldCount} fillable fields`
                          : 'Pay.gov / Reference PDF'}
                      </span>
                    </div>
                  </button>

                  <a
                    href={spec.fileUrl}
                    download={spec.fileName}
                    aria-label={`Download ${spec.formNumber} PDF`}
                    title={`Download ${spec.formNumber}`}
                    className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 hover:text-slate-900"
                  >
                    <Download className="h-3.5 w-3.5" aria-hidden="true" />
                  </a>
                </div>
              </div>
            );
          })}
        </div>

        {/* Right: Pre-Fill Controls & Interactive Fillable PDF Viewer */}
        <div className="flex flex-col divide-y divide-slate-200 lg:col-span-7">
          {/* Selected Form Action Header */}
          <div className="flex flex-wrap items-center justify-between gap-3 p-4">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                <span className="font-mono font-semibold text-slate-900">
                  {activeForm.formNumber}
                </span>
                <span aria-hidden="true">·</span>
                <span>{activeForm.applicableReturns}</span>
              </div>
              <div className="mt-0.5 flex flex-wrap items-center gap-2 font-mono text-xs text-slate-600">
                <span className="truncate">{activeForm.fileName}</span>
                {filledPreviewUrl && (
                  <span className="inline-flex items-center gap-1 font-sans text-[11px] font-medium text-emerald-700">
                    <CheckCircle2 className="h-3 w-3 shrink-0" aria-hidden="true" />
                    <span>Pre-Filled Preview Active</span>
                  </span>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <a
                href={activeForm.fileUrl}
                download={activeForm.fileName}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Download PDF</span>
              </a>
              <a
                href={iframeSrc}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
              >
                <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Open Tab</span>
              </a>
              <button
                type="button"
                onClick={() => onOpenInCombined(activeForm.fileName, 1)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
              >
                <FileText className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Combined Viewer</span>
              </button>
            </div>
          </div>

          {/* Pre-Fill AcroForm Fields */}
          <div className="space-y-3 bg-slate-50/70 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="font-display text-sm font-semibold text-slate-900">
                  {isAcroFormFillable
                    ? `Pre-Fill ${activeForm.formNumber} PDF Fields`
                    : `${activeForm.formNumber} Official IRS Electronic Filing Specification`}
                </h3>
                <p className="text-xs text-slate-500">{activeForm.returnCodeHint}</p>
              </div>
              <button
                type="button"
                onClick={() =>
                  onAskQuestion(
                    `Explain how ${activeForm.formNumber} (${activeForm.title}) applies to ${formValues.entityName} (EIN ${formValues.ein}) for U.S. government, non-tax exempt status, or international government filings, and list exact entries required.`
                  )
                }
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 hover:text-blue-700 whitespace-nowrap shrink-0"
              >
                <MessageSquare className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Ask AI Guidance</span>
              </button>
            </div>

            {isAcroFormFillable && (
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                <div>
                  <label className="block text-[11px] font-medium text-slate-600">
                    Entity / Filer Legal Name
                  </label>
                  <input
                    type="text"
                    value={formValues.entityName}
                    onChange={(e) =>
                      setFormValues((prev) => ({ ...prev, entityName: e.target.value }))
                    }
                    className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-medium text-slate-600">
                    EIN / Identifying Number
                  </label>
                  <input
                    type="text"
                    value={formValues.ein}
                    onChange={(e) =>
                      setFormValues((prev) => ({ ...prev, ein: e.target.value }))
                    }
                    className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs tabular-nums text-slate-900 focus:border-blue-600 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-medium text-slate-600">
                    Street Address
                  </label>
                  <input
                    type="text"
                    value={formValues.streetAddress}
                    onChange={(e) =>
                      setFormValues((prev) => ({ ...prev, streetAddress: e.target.value }))
                    }
                    className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
                  />
                </div>

                <div className="grid grid-cols-3 gap-2">
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600">City</label>
                    <input
                      type="text"
                      value={formValues.city}
                      onChange={(e) =>
                        setFormValues((prev) => ({ ...prev, city: e.target.value }))
                      }
                      className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600">State</label>
                    <input
                      type="text"
                      value={formValues.state}
                      onChange={(e) =>
                        setFormValues((prev) => ({ ...prev, state: e.target.value }))
                      }
                      className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600">ZIP</label>
                    <input
                      type="text"
                      value={formValues.zip}
                      onChange={(e) =>
                        setFormValues((prev) => ({ ...prev, zip: e.target.value }))
                      }
                      className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2 py-1.5 font-mono text-xs tabular-nums text-slate-900 focus:border-blue-600 focus:outline-none"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-medium text-slate-600">
                    Care-Of / Officer Contact
                  </label>
                  <input
                    type="text"
                    value={formValues.careOf}
                    onChange={(e) =>
                      setFormValues((prev) => ({ ...prev, careOf: e.target.value }))
                    }
                    className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
                  />
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600">
                      Exempt / Return Code
                    </label>
                    <input
                      type="text"
                      value={formValues.returnCode}
                      onChange={(e) =>
                        setFormValues((prev) => ({ ...prev, returnCode: e.target.value }))
                      }
                      className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs tabular-nums text-slate-900 focus:border-blue-600 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600">
                      Country (Intl / Foreign Gov)
                    </label>
                    <input
                      type="text"
                      placeholder="e.g., United States or Foreign Gov"
                      value={formValues.foreignCountry}
                      onChange={(e) =>
                        setFormValues((prev) => ({
                          ...prev,
                          foreignCountry: e.target.value,
                        }))
                      }
                      className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none"
                    />
                  </div>
                </div>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <a
                href={activeForm.irsSourceUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="text-xs text-blue-700 hover:underline"
              >
                Official IRS source: {activeForm.irsSourceUrl}
              </a>

              {isAcroFormFillable && (
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleGenerateFilledPdf(false)}
                    disabled={isFilling}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-100 disabled:opacity-60 whitespace-nowrap shrink-0"
                  >
                    {isFilling ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                    ) : (
                      <FileText className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                    <span>Preview Pre-Filled PDF</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleGenerateFilledPdf(true)}
                    disabled={isFilling}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-blue-800 disabled:opacity-60 whitespace-nowrap shrink-0"
                  >
                    <Download className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Download Filled PDF</span>
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* Embedded Fillable PDF Viewer */}
          <div className="bg-slate-100 p-3">
            <div className="overflow-hidden rounded-lg border border-slate-200 bg-white">
              <PdfCanvasViewer
                key={iframeSrc}
                url={iframeSrc}
                title={`Official IRS ${activeForm.formNumber} PDF`}
                heightClass="h-[540px]"
                testId="tax-extension-pdf-viewer"
              />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
