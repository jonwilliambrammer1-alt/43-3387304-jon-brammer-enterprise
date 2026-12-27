import React, { useEffect, useState } from 'react';
import { AlertTriangle, Check, Copy, Download, FileEdit, Languages, Loader2 } from 'lucide-react';
import { DocumentRecord, UnFrameworkId, UnLanguageCode } from '../types';
import {
  UN_DRAFT_TEMPLATES,
  UN_FRAMEWORK_DEFINITIONS,
} from '../data/unGovernanceStandards';
import { getUnLanguageMeta, UiDictionary, UN_LANGUAGES } from '../data/unLocalization';
import { CORPUS_STATS } from '../data/mergedCorpus';
import { MarkdownRenderer } from './MarkdownRenderer';

interface DraftStudioViewProps {
  doc: DocumentRecord;
  extraCorpusDocs?: Array<{ name: string; summary: string; entityName?: string }>;
  extraPdfsBase64?: string[];
  activeLanguage: UnLanguageCode;
  ui: UiDictionary;
  selectedUnFrameworks: UnFrameworkId[];
  onToggleUnFramework: (id: UnFrameworkId) => void;
}

const DRAFT_TEMPLATES = [
  {
    id: 'merged-capability-statement',
    title: `Organizational Capability Statement (EIN + All ${CORPUS_STATS.totalCerts} Credentials)`,
    description:
      `Government, grantmaker, and contracting capability brief uniting EIN 43-3387304 with all ${CORPUS_STATS.totalHours} IACET hours, ICS command, cybersecurity, and Python/AI certificates.`,
  },
  {
    id: 'executive-bio-grant',
    title: `Executive Director & Governance Bio (${CORPUS_STATS.totalFiles}-PDF Synthesis)`,
    description:
      'Formal leadership narrative for Form 1023/1023-EZ Part V, grant applications, or board packets backed by verified Edovo and CypherWorx records.',
  },
  {
    id: 'bank-ein-verification',
    title: 'Bank & Grantmaker EIN Verification Cover Letter',
    description:
      'Formal transmittal letter accompanying your CP575E copy for opening organizational bank accounts or onboarding grant portals.',
  },
  {
    id: 'irs-correction-letter',
    title: 'IRS Name or Address Correction Notice',
    description:
      'Official correspondence addressed to the IRS Philadelphia Service Center (PA 19255-0023) referencing EIN 43-3387304 and Name Control JONB.',
  },
  {
    id: 'pub-4557-safeguard-policy',
    title: 'Publication 4557 & InfoSec EIN Safeguard Policy',
    description:
      'Internal data protection policy combining IRS Publication 4557 standards with Information Security Awareness (RAKK7UK) controls.',
  },
  {
    id: 'exemption-readiness-brief',
    title: 'Federal Tax-Exempt Application Readiness Brief',
    description:
      'Executive decision memo comparing Form 1023, 1023-EZ, 1024-A, and governmental exemption for your officers.',
  },
];

export const DraftStudioView: React.FC<DraftStudioViewProps> = ({
  doc,
  extraCorpusDocs = [],
  extraPdfsBase64 = [],
  activeLanguage,
  ui,
  selectedUnFrameworks,
  onToggleUnFramework,
}) => {
  const [selectedTemplate, setSelectedTemplate] = useState(DRAFT_TEMPLATES[0].title);
  const [customNotes, setCustomNotes] = useState('');
  const [outputLanguage, setOutputLanguage] = useState<UnLanguageCode>(activeLanguage);
  const [enableUnStandards, setEnableUnStandards] = useState<boolean>(true);
  const [draftContent, setDraftContent] = useState('');
  const [draftLanguage, setDraftLanguage] = useState<UnLanguageCode>(activeLanguage);
  const [translateTarget, setTranslateTarget] = useState<UnLanguageCode>(activeLanguage);
  const [isGenerating, setIsGenerating] = useState(false);
  const [isTranslating, setIsTranslating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [viewMode, setViewMode] = useState<'preview' | 'edit'>('preview');

  useEffect(() => {
    setOutputLanguage(activeLanguage);
    setTranslateTarget(activeLanguage);
  }, [activeLanguage]);

  const handleSelectUnTemplate = (
    title: string,
    recommended: UnFrameworkId[]
  ) => {
    setSelectedTemplate(title);
    setEnableUnStandards(true);
    for (const id of recommended) {
      if (!selectedUnFrameworks.includes(id)) {
        onToggleUnFramework(id);
      }
    }
  };

  const handleGenerate = async () => {
    setIsGenerating(true);
    setError(null);
    try {
      const response = await fetch('/api/draft', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          useDefaultPdf: doc.isDefault,
          activeFileName: doc.isDefault ? doc.name : undefined,
          pdfBase64: doc.pdfBase64,
          extraCorpusDocs,
          extraPdfsBase64,
          templateType: selectedTemplate,
          customNotes: customNotes.trim(),
          outputLanguage,
          enableUnStandards,
          selectedUnFrameworks,
        }),
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || 'Failed to generate draft.');
      }
      setDraftContent(data.draft || '');
      setDraftLanguage((data.language as UnLanguageCode) || outputLanguage);
      setViewMode('preview');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to generate draft.');
    } finally {
      setIsGenerating(false);
    }
  };

  const handleTranslateDraft = async () => {
    if (!draftContent.trim() || isTranslating) return;
    setIsTranslating(true);
    setError(null);
    try {
      const response = await fetch('/api/translate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          content: draftContent,
          targetLanguage: translateTarget,
        }),
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || 'Failed to translate document.');
      }
      setDraftContent(data.translatedContent || draftContent);
      setDraftLanguage(translateTarget);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to translate document.');
    } finally {
      setIsTranslating(false);
    }
  };

  const handleCopy = async () => {
    if (!draftContent) return;
    try {
      await navigator.clipboard.writeText(draftContent);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard write may be restricted by iframe permissions
    }
  };

  const handleDownload = () => {
    if (!draftContent) return;
    const blob = new Blob([draftContent], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${selectedTemplate.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${draftLanguage}.md`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const draftLangMeta = getUnLanguageMeta(draftLanguage);

  return (
    <div className="mx-auto max-w-4xl px-4 py-6 space-y-6 sm:px-6">
      <div className="border-b border-slate-200 pb-5">
        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
          <span>{ui.draftKicker}</span>
          <span aria-hidden="true">·</span>
          <span className="font-mono tabular-nums">{doc.analysis.primaryIdentifierValue}</span>
          <span aria-hidden="true">·</span>
          <span>{CORPUS_STATS.totalFiles + extraCorpusDocs.length} PDFs Indexed</span>
        </div>
        <h2 className="mt-1 font-display text-2xl font-semibold tracking-tight text-slate-900">
          {ui.draftHeading}
        </h2>
        <p className="mt-1 text-sm text-slate-600">{ui.draftSubheading}</p>
      </div>

      {/* UN Public Governance Standards (Drafting Only) */}
      <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <div className="text-xs font-semibold text-slate-900">
              {ui.unStandardsToggleLabel}
            </div>
            <p className="text-xs text-slate-600">{ui.unStandardsToggleDesc}</p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={enableUnStandards}
            onClick={() => setEnableUnStandards((prev) => !prev)}
            className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
              enableUnStandards
                ? 'border-blue-700 bg-blue-50 text-blue-800'
                : 'border-slate-200 bg-slate-50 text-slate-600 hover:text-slate-900'
            }`}
          >
            {enableUnStandards ? 'Enabled' : 'Disabled'}
          </button>
        </div>

        {enableUnStandards && (
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            {UN_FRAMEWORK_DEFINITIONS.map((fw) => {
              const checked = selectedUnFrameworks.includes(fw.id);
              return (
                <button
                  key={fw.id}
                  type="button"
                  aria-pressed={checked}
                  onClick={() => onToggleUnFramework(fw.id)}
                  className={`flex items-start gap-2.5 rounded-lg border p-3 text-start transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                    checked
                      ? 'border-blue-600 bg-blue-50/40'
                      : 'border-slate-200 bg-slate-50/50 hover:border-slate-300'
                  }`}
                >
                  <span
                    className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded border ${
                      checked
                        ? 'border-blue-700 bg-blue-700 text-white'
                        : 'border-slate-300 bg-white'
                    }`}
                  >
                    {checked && <Check className="h-3 w-3" aria-hidden="true" />}
                  </span>
                  <div className="min-w-0 space-y-0.5">
                    <div className="text-xs font-semibold text-slate-900">{fw.title}</div>
                    <div className="text-[11px] text-slate-500">{fw.authority}</div>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* UN Global Governance Templates */}
      <div className="space-y-2.5">
        <h3 className="font-display text-xs font-semibold text-slate-700">
          {ui.unTemplatesLabel}
        </h3>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          {UN_DRAFT_TEMPLATES.map((tpl) => {
            const active = selectedTemplate === tpl.title;
            return (
              <button
                key={tpl.id}
                type="button"
                onClick={() => handleSelectUnTemplate(tpl.title, tpl.recommendedFrameworks)}
                className={`rounded-xl border p-4 text-start transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                  active
                    ? 'border-blue-700 bg-blue-50/40'
                    : 'border-slate-200 bg-white hover:border-slate-300'
                }`}
              >
                <div className="font-display text-sm font-semibold text-slate-900">
                  {tpl.title}
                </div>
                <p className="mt-1.5 text-xs leading-relaxed text-slate-600">{tpl.description}</p>
              </button>
            );
          })}
        </div>
      </div>

      {/* Entity & Compliance Templates */}
      <div className="space-y-2.5">
        <h3 className="font-display text-xs font-semibold text-slate-700">
          {ui.domesticTemplatesLabel}
        </h3>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {DRAFT_TEMPLATES.map((tpl) => {
            const active = selectedTemplate === tpl.title;
            return (
              <button
                key={tpl.id}
                type="button"
                onClick={() => setSelectedTemplate(tpl.title)}
                className={`rounded-xl border p-4 text-start transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                  active
                    ? 'border-blue-700 bg-blue-50/40'
                    : 'border-slate-200 bg-white hover:border-slate-300'
                }`}
              >
                <div className="font-display text-sm font-semibold text-slate-900">
                  {tpl.title}
                </div>
                <p className="mt-1.5 text-xs leading-relaxed text-slate-600">{tpl.description}</p>
              </button>
            );
          })}
        </div>
      </div>

      {/* Output Language & Instructions */}
      <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-3">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div className="space-y-1">
            <label htmlFor="draft-output-lang" className="block text-xs font-medium text-slate-700">
              {ui.outputLangLabel}
            </label>
            <select
              id="draft-output-lang"
              value={outputLanguage}
              onChange={(e) => setOutputLanguage(e.target.value as UnLanguageCode)}
              className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:bg-white focus:outline-none"
            >
              {UN_LANGUAGES.map((lang) => (
                <option key={lang.code} value={lang.code}>
                  {lang.nativeName} ({lang.englishName})
                </option>
              ))}
            </select>
          </div>

          <div className="sm:col-span-2 space-y-1">
            <label htmlFor="custom-draft-notes" className="block text-xs font-medium text-slate-700">
              {ui.additionalNotesLabel}
            </label>
            <div className="flex flex-col gap-3 sm:flex-row">
              <input
                id="custom-draft-notes"
                type="text"
                value={customNotes}
                onChange={(e) => setCustomNotes(e.target.value)}
                placeholder={ui.additionalNotesPlaceholder}
                className="flex-1 rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:bg-white focus:outline-none"
              />
              <button
                type="button"
                onClick={handleGenerate}
                disabled={isGenerating}
                className="inline-flex items-center justify-center gap-2 rounded-lg bg-blue-700 px-5 py-2 text-xs font-medium text-white transition-colors hover:bg-blue-800 disabled:cursor-not-allowed disabled:opacity-60 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
              >
                {isGenerating ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                ) : (
                  <FileEdit className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                <span>{isGenerating ? ui.draftingBtn : ui.draftDocumentBtn}</span>
              </button>
            </div>
          </div>
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
        >
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}

      {draftContent ? (
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-slate-50 px-4 py-3">
            <div className="flex items-center gap-1 rounded-lg border border-slate-200 bg-white p-0.5">
              <button
                type="button"
                onClick={() => setViewMode('preview')}
                className={`rounded-md px-3 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  viewMode === 'preview' ? 'bg-slate-900 text-white' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {ui.formattedPreview}
              </button>
              <button
                type="button"
                onClick={() => setViewMode('edit')}
                className={`rounded-md px-3 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  viewMode === 'edit' ? 'bg-slate-900 text-white' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {ui.editMarkdown}
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2 py-1">
                <Languages className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
                <select
                  value={translateTarget}
                  onChange={(e) => setTranslateTarget(e.target.value as UnLanguageCode)}
                  aria-label="Translate draft to UN official language"
                  className="bg-transparent text-xs text-slate-700 focus:outline-none"
                >
                  {UN_LANGUAGES.map((l) => (
                    <option key={l.code} value={l.code}>
                      {l.nativeName}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={handleTranslateDraft}
                  disabled={isTranslating}
                  className="rounded bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-800 hover:bg-slate-200 disabled:opacity-50 whitespace-nowrap shrink-0"
                >
                  {isTranslating ? ui.translatingBtn : ui.translateTo}
                </button>
              </div>

              <button
                type="button"
                onClick={handleCopy}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
              >
                {copied ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
                <span>{copied ? ui.copiedBtn : ui.copyBtn}</span>
              </button>
              <button
                type="button"
                onClick={handleDownload}
                className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800 whitespace-nowrap shrink-0"
              >
                <Download className="h-3.5 w-3.5" />
                <span>{ui.downloadBtn}</span>
              </button>
            </div>
          </div>

          {viewMode === 'preview' ? (
            <div dir={draftLangMeta.isRtl ? 'rtl' : 'ltr'} className="p-6">
              <MarkdownRenderer content={draftContent} />
            </div>
          ) : (
            <textarea
              dir={draftLangMeta.isRtl ? 'rtl' : 'ltr'}
              value={draftContent}
              onChange={(e) => setDraftContent(e.target.value)}
              rows={18}
              aria-label="Editable draft markdown"
              className="w-full resize-y border-0 bg-white p-6 font-mono text-xs leading-relaxed text-slate-800 focus:outline-none"
            />
          )}
        </div>
      ) : (
        <div className="rounded-xl border border-dashed border-slate-300 bg-white px-6 py-12 text-center">
          <p className="text-sm font-medium text-slate-900">{ui.draftEmptyTitle}</p>
          <p className="mt-1 text-xs text-slate-500">{ui.draftEmptyDesc}</p>
        </div>
      )}
    </div>
  );
};
