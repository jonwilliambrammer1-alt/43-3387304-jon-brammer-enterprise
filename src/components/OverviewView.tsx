import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpDown,
  Check,
  Copy,
  Info,
  MessageSquare,
  RefreshCw,
  ShieldAlert,
  Loader2,
} from 'lucide-react';
import { CorpusItem, DocumentRecord, StrategicDirective } from '../types';
import { ComplianceRiskGauge } from './ComplianceRiskGauge';

interface OverviewViewProps {
  doc: DocumentRecord;
  completedIds: Record<string, boolean>;
  corpusItems: CorpusItem[];
  directives: StrategicDirective[];
  onOpenRoadmap: () => void;
  onInspectIrsNotices: () => void;
  onAskQuestion: (prompt: string) => void;
  onReanalyze: () => Promise<void>;
  isAnalyzing: boolean;
  analyzeError: string | null;
}

export const OverviewView: React.FC<OverviewViewProps> = ({
  doc,
  completedIds,
  corpusItems,
  directives,
  onOpenRoadmap,
  onInspectIrsNotices,
  onAskQuestion,
  onReanalyze,
  isAnalyzing,
  analyzeError,
}) => {
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [flagFilter, setFlagFilter] = useState<'all' | 'critical-warning' | 'critical' | 'warning' | 'info'>('all');
  const [flagSort, setFlagSort] = useState<'severity' | 'title'>('severity');
  const [formFilter, setFormFilter] = useState<'all' | 'immediate' | 'annual' | 'reference'>('all');
  const [formSort, setFormSort] = useState<'urgency' | 'code'>('urgency');
  const { analysis } = doc;

  const filteredFlags = useMemo(() => {
    const severityOrder = { critical: 3, warning: 2, info: 1 };
    const list = analysis.riskFlags.filter((flag) => {
      if (flagFilter === 'critical-warning') {
        return flag.severity === 'critical' || flag.severity === 'warning';
      }
      if (flagFilter !== 'all' && flag.severity !== flagFilter) return false;
      return true;
    });
    return [...list].sort((a, b) => {
      if (flagSort === 'title') return a.title.localeCompare(b.title);
      return severityOrder[b.severity] - severityOrder[a.severity];
    });
  }, [analysis.riskFlags, flagFilter, flagSort]);

  const filteredForms = useMemo(() => {
    const urgencyOrder = { immediate: 3, annual: 2, reference: 1 };
    const list = analysis.referencedForms.filter((form) => {
      if (formFilter !== 'all' && form.urgency !== formFilter) return false;
      return true;
    });
    return [...list].sort((a, b) => {
      if (formSort === 'code') return a.code.localeCompare(b.code);
      return urgencyOrder[b.urgency] - urgencyOrder[a.urgency];
    });
  }, [analysis.referencedForms, formFilter, formSort]);

  const handleCopyValue = async (label: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(label);
      setTimeout(() => setCopiedKey(null), 1600);
    } catch {
      // Clipboard write may be restricted by iframe permissions
    }
  };

  return (
    <div className="mx-auto max-w-4xl px-4 py-6 space-y-8 sm:px-6">
      {/* Header & Executive Summary */}
      <section className="space-y-4 border-b border-slate-200 pb-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1.5 min-w-0">
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
              <span>{analysis.issuingAuthority}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">{analysis.noticeCode}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">{analysis.noticeDate}</span>
            </div>
            <h1 className="font-display text-2xl font-semibold tracking-tight text-slate-900">
              {analysis.entityName}
            </h1>
            <p className="text-sm text-slate-600">{analysis.entityType}</p>
          </div>

          <button
            type="button"
            onClick={onReanalyze}
            disabled={isAnalyzing}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 hover:text-slate-900 disabled:cursor-not-allowed disabled:opacity-60 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
          >
            {isAnalyzing ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin text-blue-700" aria-hidden="true" />
            ) : (
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            <span>{isAnalyzing ? 'Analyzing PDF...' : 'Re-analyze PDF'}</span>
          </button>
        </div>

        {analyzeError && (
          <div
            role="alert"
            className="flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
          >
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" aria-hidden="true" />
            <span>{analyzeError}</span>
          </div>
        )}

        {/* 4-column Key Identifier Grid */}
        <div className="grid grid-cols-1 divide-y divide-slate-200 overflow-hidden rounded-xl border border-slate-200 bg-white sm:grid-cols-2 sm:divide-y-0 sm:divide-x rtl:divide-x-reverse lg:grid-cols-4">
          <div className="p-4">
            <div className="text-xs text-slate-500">{analysis.primaryIdentifierLabel}</div>
            <div className="mt-1 flex items-center justify-between gap-2">
              <span className="font-mono text-base font-semibold tabular-nums text-slate-900">
                {analysis.primaryIdentifierValue}
              </span>
              <button
                type="button"
                onClick={() => handleCopyValue('primary-id', analysis.primaryIdentifierValue)}
                aria-label="Copy primary identifier"
                className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                {copiedKey === 'primary-id' ? (
                  <Check className="h-3.5 w-3.5 text-emerald-600" />
                ) : (
                  <Copy className="h-3.5 w-3.5" />
                )}
              </button>
            </div>
          </div>

          <div className="p-4">
            <div className="text-xs text-slate-500">{analysis.secondaryIdentifierLabel}</div>
            <div className="mt-1 flex items-center justify-between gap-2">
              <span className="font-mono text-base font-semibold tabular-nums text-slate-900">
                {analysis.secondaryIdentifierValue}
              </span>
              <button
                type="button"
                onClick={() => handleCopyValue('secondary-id', analysis.secondaryIdentifierValue)}
                aria-label="Copy secondary identifier"
                className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                {copiedKey === 'secondary-id' ? (
                  <Check className="h-3.5 w-3.5 text-emerald-600" />
                ) : (
                  <Copy className="h-3.5 w-3.5" />
                )}
              </button>
            </div>
          </div>

          <div className="p-4">
            <div className="text-xs text-slate-500">Notice Date</div>
            <div className="mt-1 font-mono text-base font-semibold tabular-nums text-slate-900">
              {analysis.noticeDate}
            </div>
          </div>

          <div className="p-4">
            <div className="text-xs text-slate-500">Designated Care-Of</div>
            <div className="mt-1 truncate text-sm font-semibold text-slate-900" title={analysis.careOf}>
              {analysis.careOf}
            </div>
          </div>
        </div>

        <p className="text-sm leading-relaxed text-slate-700">{analysis.executiveSummary}</p>
      </section>

      {/* Compliance Risk Score Gauge */}
      <ComplianceRiskGauge
        doc={doc}
        completedIds={completedIds}
        corpusItems={corpusItems}
        directives={directives}
        onOpenRoadmap={onOpenRoadmap}
        onInspectIrsNotices={onInspectIrsNotices}
        onAskQuestion={onAskQuestion}
      />

      {/* Risk & Compliance Notices */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-900">
              Critical Regulatory Findings
            </h2>
            <p className="text-xs text-slate-500 font-mono tabular-nums">
              {filteredFlags.length} of {analysis.riskFlags.length} items shown
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex flex-wrap items-center gap-1 rounded-lg border border-slate-200 bg-slate-100 p-0.5">
              {(
                [
                  { id: 'all', label: 'All' },
                  { id: 'critical-warning', label: 'Critical & Deadlines' },
                  { id: 'critical', label: 'Action Required' },
                  { id: 'warning', label: 'Deadline Risk' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setFlagFilter(tab.id)}
                  className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    flagFilter === tab.id
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() =>
                setFlagSort((prev) => (prev === 'severity' ? 'title' : 'severity'))
              }
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
            >
              <ArrowUpDown className="h-3 w-3 text-slate-500" aria-hidden="true" />
              <span>Sort: {flagSort === 'severity' ? 'Severity' : 'Title'}</span>
            </button>
          </div>
        </div>

        <div className="divide-y divide-slate-200 overflow-hidden rounded-xl border border-slate-200 bg-white">
          {filteredFlags.length === 0 ? (
            <div className="px-6 py-8 text-center text-xs text-slate-500">
              No regulatory findings match the selected severity filter.
            </div>
          ) : (
            filteredFlags.map((flag, idx) => {
              const severityMeta =
                flag.severity === 'critical'
                  ? { label: 'Action required', color: 'text-red-700', Icon: ShieldAlert }
                  : flag.severity === 'warning'
                  ? { label: 'Deadline risk', color: 'text-amber-700', Icon: AlertTriangle }
                  : { label: 'Recordkeeping note', color: 'text-blue-700', Icon: Info };

              return (
                <div key={idx} className="flex flex-col gap-2 p-4 sm:flex-row sm:items-start sm:justify-between">
                  <div className="space-y-1">
                    <div className={`inline-flex items-center gap-1.5 text-xs font-medium ${severityMeta.color}`}>
                      <severityMeta.Icon className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>{severityMeta.label}</span>
                    </div>
                    <h3 className="font-display text-sm font-semibold text-slate-900">
                      {flag.title}
                    </h3>
                    <p className="text-sm leading-relaxed text-slate-600">{flag.detail}</p>
                  </div>

                  <button
                    type="button"
                    onClick={() =>
                      onAskQuestion(`Explain "${flag.title}" in detail for ${analysis.entityName} and tell us what exact steps to take next.`)
                    }
                    className="inline-flex items-center gap-1.5 self-start rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 hover:text-blue-700 whitespace-nowrap shrink-0"
                  >
                    <MessageSquare className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Clarify</span>
                  </button>
                </div>
              );
            })
          )}
        </div>
      </section>

      {/* Structured Field Dossier */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-base font-semibold text-slate-900">
            Extracted Record Fields
          </h2>
          <span className="text-xs text-slate-500">Click any copy icon to copy exact text</span>
        </div>

        <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
          <table className="w-full min-w-[420px] border-collapse text-start text-sm">
            <tbody className="divide-y divide-slate-200">
              {analysis.extractedFields.map((field) => (
                <tr key={field.label} className="hover:bg-slate-50/80 transition-colors">
                  <td className="w-2/5 px-4 py-2.5 text-xs font-medium text-slate-500">
                    {field.label}
                  </td>
                  <td
                    className={`px-4 py-2.5 text-slate-900 ${
                      field.isMonospace ? 'font-mono tabular-nums text-[13px]' : 'font-medium'
                    }`}
                  >
                    {field.value}
                  </td>
                  <td className="w-12 px-3 py-2.5 text-end">
                    <button
                      type="button"
                      onClick={() => handleCopyValue(field.label, field.value)}
                      aria-label={`Copy ${field.label}`}
                      className="inline-flex h-7 w-7 items-center justify-center rounded text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                    >
                      {copiedKey === field.label ? (
                        <Check className="h-3.5 w-3.5 text-emerald-600" />
                      ) : (
                        <Copy className="h-3.5 w-3.5" />
                      )}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Referenced IRS Forms & Publications */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-900">
              Referenced Forms &amp; Publications
            </h2>
            <p className="text-xs text-slate-500 font-mono tabular-nums">
              {filteredForms.length} of {analysis.referencedForms.length} cited in notice
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex flex-wrap items-center gap-1 rounded-lg border border-slate-200 bg-slate-100 p-0.5">
              {(
                [
                  { id: 'all', label: 'All' },
                  { id: 'immediate', label: 'Immediate' },
                  { id: 'annual', label: 'Annual' },
                  { id: 'reference', label: 'Guidance' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setFormFilter(tab.id)}
                  className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    formFilter === tab.id
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => setFormSort((prev) => (prev === 'urgency' ? 'code' : 'urgency'))}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
            >
              <ArrowUpDown className="h-3 w-3 text-slate-500" aria-hidden="true" />
              <span>Sort: {formSort === 'urgency' ? 'Urgency' : 'Form Code'}</span>
            </button>
          </div>
        </div>

        <div className="divide-y divide-slate-200 overflow-hidden rounded-xl border border-slate-200 bg-white">
          {filteredForms.length === 0 ? (
            <div className="px-6 py-8 text-center text-xs text-slate-500">
              No referenced IRS forms match the selected urgency filter.
            </div>
          ) : (
            filteredForms.map((form) => (
              <div
                key={form.code}
                className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0 space-y-0.5">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                    <span className="font-mono font-semibold text-slate-900">{form.code}</span>
                    <span aria-hidden="true">·</span>
                    <span className="capitalize">
                      {form.urgency === 'immediate'
                        ? 'Application pathway'
                        : form.urgency === 'annual'
                        ? 'Annual requirement'
                        : 'IRS guidance'}
                    </span>
                  </div>
                  <div className="text-sm font-medium text-slate-900">{form.title}</div>
                  <p className="text-xs leading-relaxed text-slate-600">{form.purpose}</p>
                </div>

                <button
                  type="button"
                  onClick={() =>
                    onAskQuestion(
                      `How does ${form.code} (${form.title}) apply to ${analysis.entityName}, and should we file it?`
                    )
                  }
                  className="inline-flex items-center gap-1.5 self-start rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 hover:text-blue-700 whitespace-nowrap shrink-0 sm:self-center"
                >
                  <MessageSquare className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Evaluate Applicability</span>
                </button>
              </div>
            ))
          )}
        </div>
      </section>
    </div>
  );
};
