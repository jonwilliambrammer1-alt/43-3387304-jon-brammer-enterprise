import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  Download,
  FilePlus2,
  Filter,
  RotateCcw,
  Search,
  Send,
  ShieldAlert,
  ShieldCheck,
  UserCheck,
  UserPlus,
  Zap,
} from 'lucide-react';
import {
  BurnNoticeIssuer,
  BurnNoticeIssuerStatus,
  BurnNoticeReason,
  BurnNoticeRecord,
  BurnNoticeSeverity,
  BurnNoticeStatus,
  BurnNoticeTargetType,
  CorpusItem,
  NeuralCommunicationDispatch,
} from '../types';
import {
  acknowledgeBurnNotice,
  BURN_NOTICE_REASON_OPTIONS,
  BURN_NOTICE_SEVERITY_OPTIONS,
  BURN_NOTICE_STATUS_OPTIONS,
  BURN_NOTICE_TARGET_OPTIONS,
  computeBurnNoticeMetrics,
  createBurnNoticeIssuer,
  createBurnNoticeRecord,
  filterBurnNotices,
  formatBurnNoticeMarkdown,
  generateNextNoticeCode,
  getBurnSeverityTone,
  getBurnStatusTone,
  isReviewOverdue,
  transitionBurnNoticeStatus,
  validateBurnNoticeInput,
  validateIssuerInput,
} from '../utils/burnNotice';

export interface BurnNoticePrefill {
  targetType: BurnNoticeTargetType;
  targetRef: string;
  title: string;
  summary?: string;
  key: number;
}

interface BurnNoticeViewProps {
  notices: BurnNoticeRecord[];
  issuers: BurnNoticeIssuer[];
  corpusItems: CorpusItem[];
  dispatches: NeuralCommunicationDispatch[];
  prefill?: BurnNoticePrefill | null;
  activeActorLabel: string;
  onIssueNotice: (notice: BurnNoticeRecord) => void;
  onUpdateNotice: (notice: BurnNoticeRecord) => void;
  onAddIssuer: (issuer: BurnNoticeIssuer) => void;
  onUpdateIssuerStatus: (issuerId: string, status: BurnNoticeIssuerStatus) => void;
  onBriefCore: (prompt: string) => void;
  onActivateAllNotices?: () => { activatedNotices: number; activatedIssuers: number };
  onResetDemoData?: () => void;
}

type BurnNoticeSubView = 'tracker' | 'issuer' | 'issuers';

function getDefaultReviewDueDate(): string {
  const date = new Date();
  date.setDate(date.getDate() + 30);
  return date.toISOString().slice(0, 10);
}

function getIssuerStatusTone(status: BurnNoticeIssuerStatus): string {
  if (status === 'ACTIVE') {
    return 'border-emerald-200 bg-emerald-50 text-emerald-800';
  }
  if (status === 'SUSPENDED') {
    return 'border-amber-200 bg-amber-50 text-amber-800';
  }
  return 'border-slate-200 bg-slate-100 text-slate-600';
}

function formatStatusLabel(status: BurnNoticeStatus): string {
  return (
    BURN_NOTICE_STATUS_OPTIONS.find((opt) => opt.value === status)?.label ?? status
  );
}

function formatTargetLabel(targetType: BurnNoticeTargetType): string {
  return (
    BURN_NOTICE_TARGET_OPTIONS.find((opt) => opt.value === targetType)?.label ??
    targetType
  );
}

function formatReasonLabel(reason: BurnNoticeReason): string {
  return (
    BURN_NOTICE_REASON_OPTIONS.find((opt) => opt.value === reason)?.label ?? reason
  );
}

function copyTextFallback(text: string): Promise<boolean> {
  if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
    return navigator.clipboard
      .writeText(text)
      .then(() => true)
      .catch(() => false);
  }
  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(textarea);
    return Promise.resolve(ok);
  } catch {
    return Promise.resolve(false);
  }
}

export const BurnNoticeView: React.FC<BurnNoticeViewProps> = ({
  notices,
  issuers,
  corpusItems,
  dispatches,
  prefill,
  activeActorLabel,
  onIssueNotice,
  onUpdateNotice,
  onAddIssuer,
  onUpdateIssuerStatus,
  onBriefCore,
  onActivateAllNotices,
  onResetDemoData,
}) => {
  const [subView, setSubView] = useState<BurnNoticeSubView>(
    prefill ? 'issuer' : 'tracker'
  );

  // Tracker filter state
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<BurnNoticeStatus | 'all'>('all');
  const [severityFilter, setSeverityFilter] = useState<BurnNoticeSeverity | 'all'>('all');
  const [targetFilter, setTargetFilter] = useState<BurnNoticeTargetType | 'all'>('all');
  const [issuerFilter, setIssuerFilter] = useState<string>('all');
  const [onlyOverdue, setOnlyOverdue] = useState(false);

  // Tracker row state
  const [expandedTimelineIds, setExpandedTimelineIds] = useState<Record<string, boolean>>({});
  const [draftStatusByNotice, setDraftStatusByNotice] = useState<
    Record<string, BurnNoticeStatus>
  >({});
  const [draftNoteByNotice, setDraftNoteByNotice] = useState<Record<string, string>>({});
  const [copiedNoticeId, setCopiedNoticeId] = useState<string | null>(null);
  const [trackerFeedback, setTrackerFeedback] = useState<string | null>(null);
  const [headerFeedback, setHeaderFeedback] = useState<string | null>(null);

  // Noticeer / Issuer form state
  const activeIssuers = useMemo(
    () => issuers.filter((iss) => iss.status === 'ACTIVE'),
    [issuers]
  );
  const [formTitle, setFormTitle] = useState('');
  const [formSeverity, setFormSeverity] = useState<BurnNoticeSeverity>('HIGH');
  const [formTargetType, setFormTargetType] =
    useState<BurnNoticeTargetType>('document');
  const [formTargetRef, setFormTargetRef] = useState('');
  const [formReason, setFormReason] = useState<BurnNoticeReason>('unverified-source');
  const [formIssuerId, setFormIssuerId] = useState<string>(
    () => activeIssuers[0]?.id ?? issuers[0]?.id ?? ''
  );
  const [formAffectedScope, setFormAffectedScope] = useState(
    'All JB-EG Workspaces & Active Partners'
  );
  const [formSummary, setFormSummary] = useState('');
  const [formRequiredAction, setFormRequiredAction] = useState('');
  const [formReviewDueDate, setFormReviewDueDate] = useState<string>(
    getDefaultReviewDueDate
  );
  const [formInitialNote, setFormInitialNote] = useState('');
  const [issueError, setIssueError] = useState<string | null>(null);
  const [lastIssuedNotice, setLastIssuedNotice] = useState<BurnNoticeRecord | null>(null);

  // Add issuer form state
  const [newIssuerName, setNewIssuerName] = useState('');
  const [newIssuerRole, setNewIssuerRole] = useState('');
  const [newIssuerUnit, setNewIssuerUnit] = useState('');
  const [newIssuerAuthority, setNewIssuerAuthority] = useState('');
  const [newIssuerContact, setNewIssuerContact] = useState('');
  const [issuerFormError, setIssuerFormError] = useState<string | null>(null);
  const [issuerFormSuccess, setIssuerFormSuccess] = useState<string | null>(null);

  const todayIso = new Date().toISOString().slice(0, 10);

  // Keep selected issuer aligned when issuers list changes
  useEffect(() => {
    const currentValid = issuers.some(
      (i) => i.id === formIssuerId && i.status === 'ACTIVE'
    );
    if (!currentValid && activeIssuers.length > 0) {
      setFormIssuerId(activeIssuers[0].id);
    }
  }, [activeIssuers, formIssuerId, issuers]);

  // Apply external prefill (e.g., from Neural GovComm active dispatch)
  useEffect(() => {
    if (!prefill) return;
    setSubView('issuer');
    setFormTargetType(prefill.targetType);
    setFormTargetRef(prefill.targetRef);
    setFormTitle(prefill.title);
    if (prefill.summary) {
      setFormSummary(prefill.summary);
    }
    setFormReason('revoked');
    setFormSeverity('HIGH');
    setFormRequiredAction(
      `Halt distribution of "${prefill.targetRef}", notify recipients, and issue a corrected signed replacement if needed.`
    );
    setIssueError(null);
    setLastIssuedNotice(null);
  }, [prefill]);

  const metrics = useMemo(
    () => computeBurnNoticeMetrics(notices, issuers, todayIso),
    [notices, issuers, todayIso]
  );

  const inactiveNoticeCount = useMemo(
    () => notices.filter((n) => n.status !== 'ACTIVE').length,
    [notices]
  );
  const inactiveIssuerCount = useMemo(
    () => issuers.filter((iss) => iss.status !== 'ACTIVE').length,
    [issuers]
  );
  const hasInactiveRecords = inactiveNoticeCount > 0 || inactiveIssuerCount > 0;

  const handleActivateAll = () => {
    if (!onActivateAllNotices) return;
    const res = onActivateAllNotices();
    if (res.activatedNotices === 0 && res.activatedIssuers === 0) {
      setHeaderFeedback('All burn notices and authorized issuers are already ACTIVE.');
      return;
    }
    const parts: string[] = [];
    if (res.activatedNotices > 0) {
      parts.push(
        `${res.activatedNotices} burn notice${res.activatedNotices === 1 ? '' : 's'}`
      );
    }
    if (res.activatedIssuers > 0) {
      parts.push(`${res.activatedIssuers} issuer${res.activatedIssuers === 1 ? '' : 's'}`);
    }
    setHeaderFeedback(`Activated ${parts.join(' and ')}.`);
  };

  const filteredNotices = useMemo(
    () =>
      filterBurnNotices(notices, {
        query: searchQuery,
        status: statusFilter,
        severity: severityFilter,
        targetType: targetFilter,
        issuerId: issuerFilter,
        onlyOverdue,
        todayIso,
      }),
    [
      notices,
      searchQuery,
      statusFilter,
      severityFilter,
      targetFilter,
      issuerFilter,
      onlyOverdue,
      todayIso,
    ]
  );

  const issuerById = useMemo(() => {
    const map = new Map<string, BurnNoticeIssuer>();
    for (const iss of issuers) {
      map.set(iss.id, iss);
    }
    return map;
  }, [issuers]);

  const issuedCountByIssuer = useMemo(() => {
    const counts = new Map<string, number>();
    for (const notice of notices) {
      counts.set(notice.issuerId, (counts.get(notice.issuerId) ?? 0) + 1);
    }
    return counts;
  }, [notices]);

  const selectedIssuer = issuerById.get(formIssuerId);
  const nextNoticeCodePreview = useMemo(
    () => generateNextNoticeCode(notices),
    [notices]
  );

  const quickFillDispatches = useMemo(() => dispatches.slice(0, 8), [dispatches]);
  const quickFillCorpus = useMemo(() => {
    const flagged = corpusItems.filter((item) => item.status !== 'Passed');
    const rest = corpusItems.filter((item) => item.status === 'Passed').slice(0, 8);
    return [...flagged, ...rest].slice(0, 12);
  }, [corpusItems]);

  const handleQuickFill = (value: string) => {
    if (!value) return;
    if (value.startsWith('dispatch:')) {
      const id = value.slice('dispatch:'.length);
      const found = dispatches.find((d) => d.id === id);
      if (!found) return;
      setFormTargetType('dispatch');
      setFormTargetRef(found.dispatchId);
      setFormTitle(`Revoke / Advisory for Dispatch: ${found.subject}`);
      setFormSummary(
        found.executiveBrief.slice(0, 260) ||
          `Formal hold issued on dispatch ${found.dispatchId} addressed to ${found.targetAgency}.`
      );
      setFormRequiredAction(
        `Suspend reliance on ${found.dispatchId} and distribute a verified replacement to ${found.targetAgency}.`
      );
      return;
    }
    if (value.startsWith('corpus:')) {
      const id = value.slice('corpus:'.length);
      const found = corpusItems.find((c) => c.id === id);
      if (!found) return;
      setFormTargetType(found.issuer === 'IRS' ? 'entity-notice' : 'credential');
      setFormTargetRef(
        found.pageNumber
          ? `${found.title} (${found.fileName}, p. ${found.pageNumber})`
          : `${found.title} (${found.fileName})`
      );
      setFormTitle(`Advisory Hold on ${found.title}`);
      setFormReason(found.status === 'Passed' ? 'superseded' : 'unverified-source');
      setFormSummary(
        `${found.title} issued by ${found.issuer} is currently recorded as "${found.status}". ${found.summary}`.slice(
          0,
          320
        )
      );
      setFormRequiredAction(
        `Hold citations of "${found.title}" until updated verification or replacement record is uploaded.`
      );
    }
  };

  const handleIssueSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setIssueError(null);
    setLastIssuedNotice(null);

    const input = {
      title: formTitle,
      severity: formSeverity,
      targetType: formTargetType,
      targetRef: formTargetRef,
      reason: formReason,
      issuerId: formIssuerId,
      affectedScope: formAffectedScope,
      summary: formSummary,
      requiredAction: formRequiredAction,
      reviewDueDate: formReviewDueDate,
      note: formInitialNote,
    };

    const validationError = validateBurnNoticeInput(input, issuers);
    if (validationError) {
      setIssueError(validationError);
      return;
    }

    const issuer = issuerById.get(formIssuerId);
    if (!issuer) {
      setIssueError('Select an authorized active issuer.');
      return;
    }

    const record = createBurnNoticeRecord(input, issuer, notices);
    onIssueNotice(record);
    setLastIssuedNotice(record);

    setFormTitle('');
    setFormTargetRef('');
    setFormSummary('');
    setFormRequiredAction('');
    setFormInitialNote('');
    setFormReviewDueDate(getDefaultReviewDueDate());
  };

  const handleAddIssuerSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setIssuerFormError(null);
    setIssuerFormSuccess(null);

    const input = {
      name: newIssuerName,
      role: newIssuerRole,
      unit: newIssuerUnit,
      authorityBasis: newIssuerAuthority,
      contactRef: newIssuerContact,
    };

    const validationError = validateIssuerInput(input, issuers);
    if (validationError) {
      setIssuerFormError(validationError);
      return;
    }

    const created = createBurnNoticeIssuer(input);
    onAddIssuer(created);
    setIssuerFormSuccess(`Added authorized issuer "${created.name}" (${created.unit}).`);
    setNewIssuerName('');
    setNewIssuerRole('');
    setNewIssuerUnit('');
    setNewIssuerAuthority('');
    setNewIssuerContact('');
  };

  const handleAcknowledge = (notice: BurnNoticeRecord) => {
    const updated = acknowledgeBurnNotice(notice, activeActorLabel);
    onUpdateNotice(updated);
    setTrackerFeedback(`Acknowledged ${notice.noticeCode} as ${activeActorLabel}.`);
  };

  const handleApplyTransition = (notice: BurnNoticeRecord) => {
    const nextStatus = draftStatusByNotice[notice.id] ?? notice.status;
    const note = draftNoteByNotice[notice.id] ?? '';
    if (nextStatus === notice.status && !note.trim()) {
      return;
    }
    const updated = transitionBurnNoticeStatus(
      notice,
      nextStatus,
      activeActorLabel,
      note
    );
    onUpdateNotice(updated);
    setDraftNoteByNotice((prev) => ({ ...prev, [notice.id]: '' }));
    setTrackerFeedback(
      `Updated ${notice.noticeCode} to ${formatStatusLabel(nextStatus)}.`
    );
  };

  const handleCopyMarkdown = async (notice: BurnNoticeRecord) => {
    const md = formatBurnNoticeMarkdown(notice, issuerById.get(notice.issuerId));
    const ok = await copyTextFallback(md);
    if (ok) {
      setCopiedNoticeId(notice.id);
      setTimeout(() => setCopiedNoticeId((prev) => (prev === notice.id ? null : prev)), 2000);
    }
  };

  const handleDownloadMarkdown = (notice: BurnNoticeRecord) => {
    const md = formatBurnNoticeMarkdown(notice, issuerById.get(notice.issuerId));
    const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${notice.noticeCode.toLowerCase()}-burn-notice.md`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const handleClearFilters = () => {
    setSearchQuery('');
    setStatusFilter('all');
    setSeverityFilter('all');
    setTargetFilter('all');
    setIssuerFilter('all');
    setOnlyOverdue(false);
  };

  const hasActiveFilters =
    searchQuery.trim() !== '' ||
    statusFilter !== 'all' ||
    severityFilter !== 'all' ||
    targetFilter !== 'all' ||
    issuerFilter !== 'all' ||
    onlyOverdue;

  return (
    <div className="mx-auto max-w-5xl space-y-6 px-4 py-6 sm:px-6">
      {/* Header & Unclassified Boundary */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-4 lg:flex-nowrap">
          <div className="min-w-0 flex-1 space-y-1.5">
            <div className="flex items-center gap-2 text-xs font-medium text-blue-700">
              <ShieldAlert className="h-4 w-4" aria-hidden="true" />
              <span>Revocation &amp; Untrusted-Source Ledger</span>
            </div>
            <h2 className="font-display text-xl font-semibold text-slate-900">
              Burn Noticeer, Issuer &amp; Tracker
            </h2>
            <p className="max-w-xl text-xs leading-relaxed text-slate-600">
              Issue, authorize, and track institutional revocation, quarantine, and
              superseded-record advisories formatted with FCC plain-language alerting
              structure.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 lg:shrink-0">
            {onActivateAllNotices && (
              <button
                type="button"
                onClick={handleActivateAll}
                disabled={!hasInactiveRecords}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  hasInactiveRecords
                    ? 'bg-red-700 text-white hover:bg-red-800'
                    : 'border border-emerald-200 bg-emerald-50 text-emerald-800 cursor-default'
                }`}
              >
                {hasInactiveRecords ? (
                  <Zap className="h-3.5 w-3.5" aria-hidden="true" />
                ) : (
                  <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                <span>
                  {hasInactiveRecords
                    ? `Activate All Burn Notices (${inactiveNoticeCount + inactiveIssuerCount})`
                    : `All Active (${notices.length})`}
                </span>
              </button>
            )}
            {onResetDemoData && (
              <button
                type="button"
                onClick={onResetDemoData}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Restore Seed Advisories</span>
              </button>
            )}
          </div>
        </div>

        {headerFeedback && (
          <div
            role="status"
            className="mt-4 flex items-center justify-between gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-xs text-emerald-800"
          >
            <span className="inline-flex items-center gap-2">
              <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              {headerFeedback}
            </span>
            <button
              type="button"
              onClick={() => setHeaderFeedback(null)}
              className="text-[11px] font-medium underline shrink-0"
            >
              Dismiss
            </button>
          </div>
        )}

        <div className="mt-4 flex items-start gap-2.5 rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>
            <strong>Unclassified Boundary:</strong> Records in this ledger are internal
            institutional revocation and untrusted-source advisories for DocuLedger
            (EIN 43-3387304 · JONB). They are not classified agency burn notices or
            restricted-network transmissions.
          </span>
        </div>

        {/* KPI Summary Strip */}
        <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5">
            <div className="text-[11px] font-medium text-slate-500">Active</div>
            <div className="mt-1 font-mono text-xl font-semibold tabular-nums text-red-700">
              {metrics.active}
            </div>
          </div>
          <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5">
            <div className="text-[11px] font-medium text-slate-500">Critical Open</div>
            <div className="mt-1 font-mono text-xl font-semibold tabular-nums text-red-800">
              {metrics.criticalOpen}
            </div>
          </div>
          <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5">
            <div className="text-[11px] font-medium text-slate-500">Under Review</div>
            <div className="mt-1 font-mono text-xl font-semibold tabular-nums text-amber-800">
              {metrics.underReview}
            </div>
          </div>
          <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5">
            <div className="text-[11px] font-medium text-slate-500">Overdue Review</div>
            <div className="mt-1 font-mono text-xl font-semibold tabular-nums text-slate-900">
              {metrics.overdueReview}
            </div>
          </div>
          <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5">
            <div className="text-[11px] font-medium text-slate-500">
              Contained / Rescinded
            </div>
            <div className="mt-1 font-mono text-xl font-semibold tabular-nums text-emerald-700">
              {metrics.containedOrRescinded}
            </div>
          </div>
          <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5">
            <div className="text-[11px] font-medium text-slate-500">Active Issuers</div>
            <div className="mt-1 font-mono text-xl font-semibold tabular-nums text-blue-700">
              {metrics.activeIssuers}
            </div>
          </div>
        </div>
      </section>

      {/* Internal View Switcher */}
      <div
        role="tablist"
        aria-label="Burn noticeer workspace sections"
        className="flex flex-wrap items-center gap-1 rounded-xl border border-slate-200 bg-white p-1.5"
      >
        {(
          [
            {
              id: 'tracker',
              label: `Burn Noticeer Tracker (${notices.length})`,
              icon: ShieldCheck,
            },
            {
              id: 'issuer',
              label: 'Issue Burn Notice',
              icon: FilePlus2,
            },
            {
              id: 'issuers',
              label: `Issuer Registry (${issuers.length})`,
              icon: UserCheck,
            },
          ] as const
        ).map((tab) => {
          const Icon = tab.icon;
          const active = subView === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setSubView(tab.id)}
              className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                active
                  ? 'bg-blue-700 text-white'
                  : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
              }`}
            >
              <Icon className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* TRACKER TAB */}
      {subView === 'tracker' && (
        <section className="space-y-4">
          {/* Filter Bar */}
          <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-xs font-medium text-slate-700">
                <Filter className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
                <span>Filter Burn Notice Ledger</span>
              </div>
              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={handleClearFilters}
                  className="text-xs font-medium text-blue-700 hover:text-blue-800"
                >
                  Reset filters
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
              <div className="relative lg:col-span-2">
                <label htmlFor="bn-search" className="sr-only">
                  Search burn notices
                </label>
                <Search
                  className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-slate-400"
                  aria-hidden="true"
                />
                <input
                  id="bn-search"
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search code, title, target, issuer, or scope..."
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 py-2 pl-9 pr-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:bg-white focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="bn-filter-status" className="sr-only">
                  Filter by status
                </label>
                <select
                  id="bn-filter-status"
                  value={statusFilter}
                  onChange={(e) =>
                    setStatusFilter(e.target.value as BurnNoticeStatus | 'all')
                  }
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 focus:border-blue-600 focus:bg-white focus:outline-none"
                >
                  <option value="all">All statuses</option>
                  {BURN_NOTICE_STATUS_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="bn-filter-severity" className="sr-only">
                  Filter by severity
                </label>
                <select
                  id="bn-filter-severity"
                  value={severityFilter}
                  onChange={(e) =>
                    setSeverityFilter(e.target.value as BurnNoticeSeverity | 'all')
                  }
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 focus:border-blue-600 focus:bg-white focus:outline-none"
                >
                  <option value="all">All severities</option>
                  {BURN_NOTICE_SEVERITY_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="bn-filter-target" className="sr-only">
                  Filter by target type
                </label>
                <select
                  id="bn-filter-target"
                  value={targetFilter}
                  onChange={(e) =>
                    setTargetFilter(e.target.value as BurnNoticeTargetType | 'all')
                  }
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 focus:border-blue-600 focus:bg-white focus:outline-none"
                >
                  <option value="all">All targets</option>
                  {BURN_NOTICE_TARGET_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <div className="flex flex-wrap items-center gap-4">
                <div className="flex items-center gap-2">
                  <label htmlFor="bn-filter-issuer" className="text-xs text-slate-500">
                    Issuer:
                  </label>
                  <select
                    id="bn-filter-issuer"
                    value={issuerFilter}
                    onChange={(e) => setIssuerFilter(e.target.value)}
                    className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-900 focus:border-blue-600 focus:bg-white focus:outline-none"
                  >
                    <option value="all">All issuers</option>
                    {issuers.map((iss) => (
                      <option key={iss.id} value={iss.id}>
                        {iss.name} ({iss.status})
                      </option>
                    ))}
                  </select>
                </div>

                <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-slate-700">
                  <input
                    type="checkbox"
                    checked={statusFilter === 'ACTIVE'}
                    onChange={(e) => setStatusFilter(e.target.checked ? 'ACTIVE' : 'all')}
                    className="h-3.5 w-3.5 rounded border-slate-300 text-red-700 focus:ring-red-600"
                  />
                  <span>Active only</span>
                </label>

                <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-slate-700">
                  <input
                    type="checkbox"
                    checked={onlyOverdue}
                    onChange={(e) => setOnlyOverdue(e.target.checked)}
                    className="h-3.5 w-3.5 rounded border-slate-300 text-blue-700 focus:ring-blue-600"
                  />
                  <span>Overdue reviews only</span>
                </label>
              </div>

              <div className="font-mono text-[11px] tabular-nums text-slate-500">
                Showing {filteredNotices.length} of {notices.length} notices
              </div>
            </div>
          </div>

          {trackerFeedback && (
            <div
              role="status"
              className="flex items-center justify-between gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-xs text-emerald-800"
            >
              <span className="inline-flex items-center gap-2">
                <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                {trackerFeedback}
              </span>
              <button
                type="button"
                onClick={() => setTrackerFeedback(null)}
                className="text-[11px] font-medium underline"
              >
                Dismiss
              </button>
            </div>
          )}

          {/* Notice Cards */}
          {filteredNotices.length === 0 ? (
            <div className="rounded-xl border border-slate-200 bg-white px-6 py-12 text-center">
              <ShieldCheck
                className="mx-auto h-7 w-7 text-slate-300"
                aria-hidden="true"
              />
              <h3 className="mt-3 font-display text-sm font-semibold text-slate-900">
                No matching burn notices
              </h3>
              <p className="mt-1 text-xs text-slate-500">
                Adjust your search or filters, or issue a new institutional advisory.
              </p>
              <div className="mt-4 flex flex-wrap justify-center gap-2">
                {hasActiveFilters && (
                  <button
                    type="button"
                    onClick={handleClearFilters}
                    className="rounded-lg border border-slate-200 bg-white px-3.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    Reset filters
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setSubView('issuer')}
                  className="rounded-lg bg-blue-700 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-blue-800"
                >
                  Issue Burn Notice
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              {filteredNotices.map((notice) => {
                const overdue = isReviewOverdue(notice, todayIso);
                const timelineOpen = Boolean(expandedTimelineIds[notice.id]);
                const draftStatus = draftStatusByNotice[notice.id] ?? notice.status;
                const draftNote = draftNoteByNotice[notice.id] ?? '';
                const copied = copiedNoticeId === notice.id;

                return (
                  <article
                    key={notice.id}
                    data-testid={`burn-notice-card-${notice.noticeCode}`}
                    className="overflow-hidden rounded-xl border border-slate-200 bg-white"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-200 bg-slate-50 px-5 py-3.5">
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-xs font-semibold tabular-nums text-slate-900">
                            {notice.noticeCode}
                          </span>
                          <span
                            className={`inline-flex items-center rounded border px-2 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wide ${getBurnSeverityTone(
                              notice.severity
                            )}`}
                          >
                            {notice.severity}
                          </span>
                          <span
                            className={`inline-flex items-center rounded border px-2 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wide ${getBurnStatusTone(
                              notice.status
                            )}`}
                          >
                            {formatStatusLabel(notice.status)}
                          </span>
                          {overdue && (
                            <span className="inline-flex items-center gap-1 rounded border border-red-300 bg-red-100 px-2 py-0.5 font-mono text-[10px] font-semibold text-red-900">
                              <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                              Review Overdue
                            </span>
                          )}
                        </div>
                        <h3 className="font-display text-sm font-semibold text-slate-900">
                          {notice.title}
                        </h3>
                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-600">
                          <span>
                            Issuer: <strong className="text-slate-800">{notice.issuerName}</strong>{' '}
                            ({notice.issuerUnit})
                          </span>
                          <span>
                            Reason: <strong className="text-slate-800">{formatReasonLabel(notice.reason)}</strong>
                          </span>
                          <span className="font-mono tabular-nums text-slate-500">
                            Review Due: {notice.reviewDueDate}
                          </span>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleCopyMarkdown(notice)}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                        >
                          {copied ? (
                            <Check className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
                          ) : (
                            <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                          )}
                          <span>{copied ? 'Copied' : 'Copy MD'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDownloadMarkdown(notice)}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                        >
                          <Download className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>.md</span>
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            onBriefCore(
                              `Review institutional burn notice ${notice.noticeCode} ("${notice.title}", Severity: ${notice.severity}, Status: ${notice.status}, Target: ${notice.targetRef}). Assess compliance impact under EIN 43-3387304 and recommend immediate containment and plain-language FCC notification steps.`
                            )
                          }
                          className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-2.5 py-1.5 text-xs font-medium text-white hover:bg-slate-800"
                        >
                          <Send className="h-3 w-3" aria-hidden="true" />
                          <span>Brief Core</span>
                        </button>
                      </div>
                    </div>

                    <div className="space-y-4 px-5 py-4">
                      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                        <div className="space-y-1">
                          <div className="text-[11px] font-medium uppercase tracking-wide text-slate-500">
                            Target ({formatTargetLabel(notice.targetType)})
                          </div>
                          <div className="font-mono text-xs text-slate-900 break-words">
                            {notice.targetRef}
                          </div>
                        </div>
                        <div className="space-y-1">
                          <div className="text-[11px] font-medium uppercase tracking-wide text-slate-500">
                            Affected Scope
                          </div>
                          <div className="text-xs text-slate-800">{notice.affectedScope}</div>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                        <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                          <div className="text-[11px] font-medium text-slate-500">
                            Plain-Language Summary
                          </div>
                          <p className="mt-1 text-xs leading-relaxed text-slate-800">
                            {notice.summary}
                          </p>
                        </div>
                        <div className="rounded-lg border border-blue-200 bg-blue-50/60 p-3">
                          <div className="text-[11px] font-medium text-blue-800">
                            Required Containment / Action
                          </div>
                          <p className="mt-1 text-xs leading-relaxed text-slate-900">
                            {notice.requiredAction}
                          </p>
                        </div>
                      </div>

                      {/* Verification & Acknowledgment Strip */}
                      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3">
                        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-slate-600">
                          <span className="font-mono text-slate-500">
                            Digest: <span className="text-slate-800">{notice.integrityHash}</span>
                          </span>
                          <span>
                            Acknowledged ({notice.acknowledgedBy.length}):{' '}
                            <span className="text-slate-800">
                              {notice.acknowledgedBy.join(', ') || 'None'}
                            </span>
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleAcknowledge(notice)}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-1.5 text-xs font-medium text-emerald-800 transition-colors hover:bg-emerald-100"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Acknowledge Receipt</span>
                        </button>
                      </div>

                      {/* Inline Lifecycle Transition */}
                      <div className="flex flex-col gap-2 rounded-lg border border-slate-200 bg-slate-50 p-3 sm:flex-row sm:items-center">
                        <label
                          htmlFor={`bn-status-${notice.id}`}
                          className="text-[11px] font-medium text-slate-600 shrink-0"
                        >
                          Update status:
                        </label>
                        <select
                          id={`bn-status-${notice.id}`}
                          value={draftStatus}
                          onChange={(e) =>
                            setDraftStatusByNotice((prev) => ({
                              ...prev,
                              [notice.id]: e.target.value as BurnNoticeStatus,
                            }))
                          }
                          className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
                        >
                          {BURN_NOTICE_STATUS_OPTIONS.map((opt) => (
                            <option key={opt.value} value={opt.value}>
                              {opt.label}
                            </option>
                          ))}
                        </select>
                        <input
                          type="text"
                          value={draftNote}
                          onChange={(e) =>
                            setDraftNoteByNotice((prev) => ({
                              ...prev,
                              [notice.id]: e.target.value,
                            }))
                          }
                          placeholder="Optional transition note for audit trail..."
                          aria-label={`Transition note for ${notice.noticeCode}`}
                          className="flex-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none"
                        />
                        <button
                          type="button"
                          onClick={() => handleApplyTransition(notice)}
                          disabled={draftStatus === notice.status && !draftNote.trim()}
                          className="rounded-lg bg-blue-700 px-3.5 py-1.5 text-xs font-medium text-white transition-colors hover:bg-blue-800 disabled:cursor-not-allowed disabled:opacity-50 whitespace-nowrap shrink-0"
                        >
                          Apply
                        </button>
                      </div>

                      {/* Expandable Audit Timeline */}
                      <div>
                        <button
                          type="button"
                          aria-expanded={timelineOpen}
                          aria-controls={`bn-timeline-${notice.id}`}
                          onClick={() =>
                            setExpandedTimelineIds((prev) => ({
                              ...prev,
                              [notice.id]: !prev[notice.id],
                            }))
                          }
                          className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-900"
                        >
                          {timelineOpen ? (
                            <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
                          ) : (
                            <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                          )}
                          <span>
                            Audit Timeline ({notice.timeline.length}{' '}
                            {notice.timeline.length === 1 ? 'event' : 'events'})
                          </span>
                        </button>

                        {timelineOpen && (
                          <ol
                            id={`bn-timeline-${notice.id}`}
                            className="mt-2.5 space-y-2 border-l-2 border-slate-200 pl-4"
                          >
                            {notice.timeline.map((evt) => (
                              <li key={evt.id} className="text-xs text-slate-700">
                                <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 font-mono text-[11px] text-slate-500">
                                  <span className="tabular-nums">
                                    {evt.timestampIso.slice(0, 19).replace('T', ' ')}Z
                                  </span>
                                  <span className="font-semibold text-slate-800">
                                    {evt.action}
                                  </span>
                                  {evt.fromStatus && evt.toStatus && (
                                    <span>
                                      {evt.fromStatus} → {evt.toStatus}
                                    </span>
                                  )}
                                  {!evt.fromStatus && evt.toStatus && (
                                    <span>{evt.toStatus}</span>
                                  )}
                                </div>
                                <div className="mt-0.5 text-slate-800">
                                  <span className="font-medium">{evt.actor}:</span> {evt.note}
                                </div>
                              </li>
                            ))}
                          </ol>
                        )}
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* ISSUE / NOTICEER TAB */}
      {subView === 'issuer' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-5">
          <form
            onSubmit={handleIssueSubmit}
            className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 lg:col-span-3"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
              <div>
                <h3 className="font-display text-sm font-semibold text-slate-900">
                  Issue Institutional Burn Notice
                </h3>
                <p className="text-[11px] text-slate-500">
                  Next sequential code:{' '}
                  <span className="font-mono font-semibold text-slate-800">
                    {nextNoticeCodePreview}
                  </span>
                </p>
              </div>
              <select
                aria-label="Quick-fill from existing record"
                defaultValue=""
                onChange={(e) => {
                  handleQuickFill(e.target.value);
                  e.target.value = '';
                }}
                className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-700 focus:border-blue-600 focus:bg-white focus:outline-none"
              >
                <option value="">Quick-fill target...</option>
                {quickFillDispatches.length > 0 && (
                  <optgroup label="Recent GovComm Dispatches">
                    {quickFillDispatches.map((d) => (
                      <option key={d.id} value={`dispatch:${d.id}`}>
                        {d.dispatchId} — {d.subject.slice(0, 38)}
                      </option>
                    ))}
                  </optgroup>
                )}
                <optgroup label="Ledger & Corpus Records">
                  {quickFillCorpus.map((c) => (
                    <option key={c.id} value={`corpus:${c.id}`}>
                      [{c.status}] {c.title.slice(0, 38)}
                    </option>
                  ))}
                </optgroup>
              </select>
            </div>

            {activeIssuers.length === 0 && (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800"
              >
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>
                  No active issuers are currently available. Open the Issuer Registry to
                  activate or add an authorized issuer before creating a notice.
                </span>
              </div>
            )}

            <div className="space-y-1.5">
              <label
                htmlFor="bn-form-issuer"
                className="block text-xs font-medium text-slate-700"
              >
                Authorized Issuer
              </label>
              <select
                id="bn-form-issuer"
                value={formIssuerId}
                onChange={(e) => setFormIssuerId(e.target.value)}
                className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 focus:border-blue-600 focus:bg-white focus:outline-none"
              >
                {issuers.map((iss) => (
                  <option
                    key={iss.id}
                    value={iss.id}
                    disabled={iss.status !== 'ACTIVE'}
                  >
                    {iss.name} — {iss.unit} ({iss.status})
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="bn-form-title"
                className="block text-xs font-medium text-slate-700"
              >
                Notice Title
              </label>
              <input
                id="bn-form-title"
                type="text"
                value={formTitle}
                onChange={(e) => setFormTitle(e.target.value)}
                placeholder="e.g., Quarantine Unverified External Dispatch or Superseded Filing"
                className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:bg-white focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div className="space-y-1.5">
                <label
                  htmlFor="bn-form-severity"
                  className="block text-xs font-medium text-slate-700"
                >
                  Severity
                </label>
                <select
                  id="bn-form-severity"
                  value={formSeverity}
                  onChange={(e) =>
                    setFormSeverity(e.target.value as BurnNoticeSeverity)
                  }
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 focus:border-blue-600 focus:bg-white focus:outline-none"
                >
                  {BURN_NOTICE_SEVERITY_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="bn-form-target-type"
                  className="block text-xs font-medium text-slate-700"
                >
                  Target Type
                </label>
                <select
                  id="bn-form-target-type"
                  value={formTargetType}
                  onChange={(e) =>
                    setFormTargetType(e.target.value as BurnNoticeTargetType)
                  }
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 focus:border-blue-600 focus:bg-white focus:outline-none"
                >
                  {BURN_NOTICE_TARGET_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="bn-form-reason"
                  className="block text-xs font-medium text-slate-700"
                >
                  Reason
                </label>
                <select
                  id="bn-form-reason"
                  value={formReason}
                  onChange={(e) => setFormReason(e.target.value as BurnNoticeReason)}
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 focus:border-blue-600 focus:bg-white focus:outline-none"
                >
                  {BURN_NOTICE_REASON_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <label
                  htmlFor="bn-form-target-ref"
                  className="block text-xs font-medium text-slate-700"
                >
                  Target Reference (ID, File, or Channel)
                </label>
                <input
                  id="bn-form-target-ref"
                  type="text"
                  value={formTargetRef}
                  onChange={(e) => setFormTargetRef(e.target.value)}
                  placeholder="e.g., DSP-2026-0042 or legacy email template"
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:bg-white focus:outline-none"
                />
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="bn-form-due"
                  className="block text-xs font-medium text-slate-700"
                >
                  Review Due Date
                </label>
                <input
                  id="bn-form-due"
                  type="date"
                  value={formReviewDueDate}
                  onChange={(e) => setFormReviewDueDate(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 focus:border-blue-600 focus:bg-white focus:outline-none"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="bn-form-scope"
                className="block text-xs font-medium text-slate-700"
              >
                Affected Scope
              </label>
              <input
                id="bn-form-scope"
                type="text"
                value={formAffectedScope}
                onChange={(e) => setFormAffectedScope(e.target.value)}
                placeholder="e.g., Capability Statements, Grant Submissions, Partner Agencies"
                className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:bg-white focus:outline-none"
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="bn-form-summary"
                className="block text-xs font-medium text-slate-700"
              >
                Plain-Language Summary (FCC Inverted Pyramid)
              </label>
              <textarea
                id="bn-form-summary"
                rows={3}
                value={formSummary}
                onChange={(e) => setFormSummary(e.target.value)}
                placeholder="State clearly what happened, why the target should not be trusted or cited, and the verified evidence."
                className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:bg-white focus:outline-none"
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="bn-form-action"
                className="block text-xs font-medium text-slate-700"
              >
                Required Action / Containment Step
              </label>
              <textarea
                id="bn-form-action"
                rows={2}
                value={formRequiredAction}
                onChange={(e) => setFormRequiredAction(e.target.value)}
                placeholder="Tell recipients exactly what to stop doing, replace, or verify immediately."
                className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:bg-white focus:outline-none"
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="bn-form-note"
                className="block text-xs font-medium text-slate-700"
              >
                Initial Audit Note (Optional)
              </label>
              <input
                id="bn-form-note"
                type="text"
                value={formInitialNote}
                onChange={(e) => setFormInitialNote(e.target.value)}
                placeholder="e.g., Triggered by routine compliance verification"
                className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:bg-white focus:outline-none"
              />
            </div>

            {issueError && (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700"
              >
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>{issueError}</span>
              </div>
            )}

            {lastIssuedNotice && (
              <div
                role="status"
                className="space-y-2 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-900"
              >
                <div className="flex items-center gap-2 font-medium">
                  <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>
                    Issued {lastIssuedNotice.noticeCode}: {lastIssuedNotice.title}
                  </span>
                </div>
                <div className="font-mono text-[11px] text-emerald-800">
                  Digest: {lastIssuedNotice.integrityHash}
                </div>
                <button
                  type="button"
                  onClick={() => setSubView('tracker')}
                  className="font-medium text-emerald-900 underline"
                >
                  Open in Burn Noticeer Tracker
                </button>
              </div>
            )}

            <div className="flex justify-end pt-1">
              <button
                type="submit"
                disabled={activeIssuers.length === 0}
                className="inline-flex items-center gap-2 rounded-lg bg-blue-700 px-5 py-2 text-xs font-medium text-white transition-colors hover:bg-blue-800 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <ShieldAlert className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Issue Burn Notice</span>
              </button>
            </div>
          </form>

          {/* Live 5-Element Plain-Language Preview & Recent Advisories */}
          <div className="space-y-4 lg:col-span-2">
            <section className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-display text-sm font-semibold text-slate-900">
                  FCC 5-Element Preview
                </h3>
                <span
                  className={`rounded border px-2 py-0.5 font-mono text-[10px] font-semibold uppercase ${getBurnSeverityTone(
                    formSeverity
                  )}`}
                >
                  {formSeverity}
                </span>
              </div>

              <dl className="space-y-2.5 text-xs">
                <div className="border-b border-slate-100 pb-2">
                  <dt className="text-[11px] font-medium text-slate-500">
                    1. Source Authority
                  </dt>
                  <dd className="mt-0.5 text-slate-900">
                    {selectedIssuer
                      ? `${selectedIssuer.name} — ${selectedIssuer.unit}`
                      : 'Select an active issuer'}
                  </dd>
                </div>
                <div className="border-b border-slate-100 pb-2">
                  <dt className="text-[11px] font-medium text-slate-500">
                    2. Event / Reason
                  </dt>
                  <dd className="mt-0.5 text-slate-900">
                    {formatReasonLabel(formReason)} —{' '}
                    {formTitle.trim() || 'Untitled Burn Notice'}
                  </dd>
                </div>
                <div className="border-b border-slate-100 pb-2">
                  <dt className="text-[11px] font-medium text-slate-500">
                    3. Affected Target &amp; Scope
                  </dt>
                  <dd className="mt-0.5 text-slate-900 break-words">
                    {formatTargetLabel(formTargetType)}:{' '}
                    <span className="font-mono text-[11px]">
                      {formTargetRef.trim() || '—'}
                    </span>
                    <div className="mt-0.5 text-slate-600">
                      {formAffectedScope.trim() || 'All JB-EG Workspaces'}
                    </div>
                  </dd>
                </div>
                <div className="border-b border-slate-100 pb-2">
                  <dt className="text-[11px] font-medium text-slate-500">
                    4. Required Action
                  </dt>
                  <dd className="mt-0.5 text-slate-900">
                    {formRequiredAction.trim() || 'Specify immediate action steps.'}
                  </dd>
                </div>
                <div>
                  <dt className="text-[11px] font-medium text-slate-500">
                    5. Code / Review Due
                  </dt>
                  <dd className="mt-0.5 font-mono text-[11px] tabular-nums text-slate-800">
                    {nextNoticeCodePreview} · Review due {formReviewDueDate || '—'}
                  </dd>
                </div>
              </dl>
            </section>

            <section className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="font-display text-sm font-semibold text-slate-900">
                  Recent Notices
                </h3>
                <button
                  type="button"
                  onClick={() => setSubView('tracker')}
                  className="text-[11px] font-medium text-blue-700 hover:underline"
                >
                  View all
                </button>
              </div>
              <ul className="space-y-2">
                {notices.slice(0, 4).map((n) => (
                  <li
                    key={n.id}
                    className="rounded-lg border border-slate-200 bg-slate-50 p-2.5 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-[11px] font-semibold text-slate-900">
                        {n.noticeCode}
                      </span>
                      <span
                        className={`rounded border px-1.5 py-0.5 font-mono text-[9px] font-semibold uppercase ${getBurnStatusTone(
                          n.status
                        )}`}
                      >
                        {formatStatusLabel(n.status)}
                      </span>
                    </div>
                    <div className="mt-1 truncate font-medium text-slate-800">
                      {n.title}
                    </div>
                    <div className="mt-0.5 text-[11px] text-slate-500">
                      {n.issuerName}
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          </div>
        </div>
      )}

      {/* ISSUER REGISTRY TAB */}
      {subView === 'issuers' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-5">
          <section className="space-y-3 lg:col-span-3">
            <h3 className="font-display text-sm font-semibold text-slate-900">
              Authorized Burn Notice Issuers ({issuers.length})
            </h3>
            <div className="space-y-3">
              {issuers.map((issuer) => {
                const count = issuedCountByIssuer.get(issuer.id) ?? 0;
                return (
                  <article
                    key={issuer.id}
                    data-testid={`issuer-card-${issuer.id}`}
                    className="rounded-xl border border-slate-200 bg-white p-4 space-y-3"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <h4 className="font-display text-sm font-semibold text-slate-900">
                            {issuer.name}
                          </h4>
                          <span
                            className={`rounded border px-2 py-0.5 font-mono text-[10px] font-semibold uppercase ${getIssuerStatusTone(
                              issuer.status
                            )}`}
                          >
                            {issuer.status}
                          </span>
                        </div>
                        <div className="text-xs text-slate-700">
                          {issuer.role} · <span className="text-slate-500">{issuer.unit}</span>
                        </div>
                        <div className="font-mono text-[11px] text-slate-500">
                          Authority: {issuer.authorityBasis}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          Contact: {issuer.contactRef}
                        </div>
                      </div>
                      <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-center shrink-0">
                        <div className="font-mono text-lg font-semibold tabular-nums text-slate-900">
                          {count}
                        </div>
                        <div className="text-[10px] text-slate-500">
                          {count === 1 ? 'Notice Issued' : 'Notices Issued'}
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3">
                      <span className="text-[11px] text-slate-500">
                        {issuer.status === 'ACTIVE'
                          ? 'Authorized to issue new burn notices.'
                          : 'Blocked from issuing new burn notices.'}
                      </span>
                      <div className="flex flex-wrap items-center gap-1.5">
                        {(['ACTIVE', 'SUSPENDED', 'RETIRED'] as const).map((status) => (
                          <button
                            key={status}
                            type="button"
                            onClick={() => onUpdateIssuerStatus(issuer.id, status)}
                            disabled={issuer.status === status}
                            className={`rounded-lg border px-2.5 py-1 text-[11px] font-medium transition-colors ${
                              issuer.status === status
                                ? 'border-slate-900 bg-slate-900 text-white cursor-default'
                                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                            }`}
                          >
                            {status === 'ACTIVE'
                              ? 'Active'
                              : status === 'SUSPENDED'
                              ? 'Suspend'
                              : 'Retire'}
                          </button>
                        ))}
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          </section>

          <form
            onSubmit={handleAddIssuerSubmit}
            className="h-fit space-y-4 rounded-xl border border-slate-200 bg-white p-5 lg:col-span-2"
          >
            <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
              <UserPlus className="h-4 w-4 text-blue-700" aria-hidden="true" />
              <h3 className="font-display text-sm font-semibold text-slate-900">
                Add Authorized Issuer
              </h3>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="iss-name"
                className="block text-xs font-medium text-slate-700"
              >
                Issuer Name
              </label>
              <input
                id="iss-name"
                type="text"
                value={newIssuerName}
                onChange={(e) => setNewIssuerName(e.target.value)}
                placeholder="e.g., Compliance Audit Desk"
                className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:bg-white focus:outline-none"
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="iss-role"
                className="block text-xs font-medium text-slate-700"
              >
                Role / Title
              </label>
              <input
                id="iss-role"
                type="text"
                value={newIssuerRole}
                onChange={(e) => setNewIssuerRole(e.target.value)}
                placeholder="e.g., Records Verification Officer"
                className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:bg-white focus:outline-none"
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="iss-unit"
                className="block text-xs font-medium text-slate-700"
              >
                Unit / Office
              </label>
              <input
                id="iss-unit"
                type="text"
                value={newIssuerUnit}
                onChange={(e) => setNewIssuerUnit(e.target.value)}
                placeholder="e.g., JB-EG Compliance & Filing Office"
                className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:bg-white focus:outline-none"
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="iss-authority"
                className="block text-xs font-medium text-slate-700"
              >
                Authority Basis / Reference
              </label>
              <input
                id="iss-authority"
                type="text"
                value={newIssuerAuthority}
                onChange={(e) => setNewIssuerAuthority(e.target.value)}
                placeholder="e.g., IRS Notice CP575E / EIN 43-3387304"
                className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:bg-white focus:outline-none"
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="iss-contact"
                className="block text-xs font-medium text-slate-700"
              >
                Contact Reference (Optional)
              </label>
              <input
                id="iss-contact"
                type="text"
                value={newIssuerContact}
                onChange={(e) => setNewIssuerContact(e.target.value)}
                placeholder="e.g., Internal Registry Desk"
                className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:bg-white focus:outline-none"
              />
            </div>

            {issuerFormError && (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700"
              >
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>{issuerFormError}</span>
              </div>
            )}

            {issuerFormSuccess && (
              <div
                role="status"
                className="flex items-start gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800"
              >
                <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>{issuerFormSuccess}</span>
              </div>
            )}

            <button
              type="submit"
              className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-slate-900 px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-slate-800"
            >
              <UserPlus className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Register Issuer</span>
            </button>
          </form>
        </div>
      )}
    </div>
  );
};
