import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Building2,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  Download,
  FilePlus2,
  FileText,
  Filter,
  Link2,
  Loader2,
  Plus,
  RotateCcw,
  Search,
  Send,
  ShieldAlert,
  ShieldCheck,
  Tag,
  X,
  Zap,
} from 'lucide-react';
import {
  AgencyBurnNoticeRecord,
  AgencyDeliveryStatus,
  AgencyJurisdiction,
  AgencyPartner,
  AgencyPartnerStatus,
  BurnNoticeIssuer,
  BurnNoticeReason,
  BurnNoticeRecord,
  BurnNoticeSeverity,
  BurnNoticeStatus,
  BurnNoticeTargetType,
  NeuralCommunicationDispatch,
} from '../types';
import {
  AGENCY_BURN_NOTICE_TEMPLATES,
  AGENCY_DELIVERY_STATUS_OPTIONS,
  AGENCY_DISTRIBUTION_CHANNELS,
  AGENCY_JURISDICTION_OPTIONS,
  AgencyBurnNoticeTemplate,
  AgencyTrackingHealth,
  buildAgencyTrackingMatrix,
  collectAgencyNoticeTagCounts,
  computeAgencyBurnNoticeMetrics,
  createAgencyBurnNotice,
  createAgencyPartner,
  crossLogToInternalBurnNotice,
  deriveAgencyNoticeTags,
  filterAgencyBurnNotices,
  formatAgencyBurnNoticeMarkdown,
  formatAgencyNoticeTagLabel,
  formatAllAgencyTrackerCsv,
  generateAgencyBurnNoticePdf,
  generateNextAgencyNoticeCode,
  getAgencyDeliveryTone,
  getAgencyHealthTone,
  getUncoveredActiveAgencies,
  isAgencyNoticeOverdue,
  isPriorityAgencyNoticeTag,
  markAllReceiptsSent,
  parseAgencyNoticeTags,
  transitionAgencyNoticeStatus,
  updateAgencyReceiptStatus,
  validateAgencyBurnNoticeInput,
  validateAgencyPartnerInput,
} from '../utils/agencyBurnNotice';
import {
  BURN_NOTICE_REASON_OPTIONS,
  BURN_NOTICE_SEVERITY_OPTIONS,
  BURN_NOTICE_STATUS_OPTIONS,
  BURN_NOTICE_TARGET_OPTIONS,
  getBurnSeverityTone,
  getBurnStatusTone,
} from '../utils/burnNotice';

interface AgencyBurnNoticeViewProps {
  agencyNotices: AgencyBurnNoticeRecord[];
  agencies: AgencyPartner[];
  internalNotices: BurnNoticeRecord[];
  issuers: BurnNoticeIssuer[];
  dispatches: NeuralCommunicationDispatch[];
  activeActorLabel: string;
  onIssueAgencyNotice: (notice: AgencyBurnNoticeRecord) => void;
  onUpdateAgencyNotice: (notice: AgencyBurnNoticeRecord) => void;
  onAddAgency: (agency: AgencyPartner) => void;
  onUpdateAgencyStatus: (agencyId: string, status: AgencyPartnerStatus) => void;
  onCrossLogInternal: (notice: BurnNoticeRecord) => void;
  onBriefCore: (prompt: string) => void;
  onSyncDefaultAgencies?: () => number;
  onActivateAllAgenciesAndNotices?: () => {
    activatedNotices: number;
    addedAgencies: number;
    reactivatedAgencies: number;
  };
  onEnsureAllAgenciesActiveCoverage?: () => {
    createdNoticeCode: string | null;
    activatedNotices: number;
    coveredCount: number;
  };
  onResetSeedData?: () => void;
}

type AgencySubView = 'matrix' | 'tracker' | 'builder' | 'agencies';

function getTodayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

function getDefaultDueDate(): string {
  const dt = new Date();
  dt.setDate(dt.getDate() + 30);
  return dt.toISOString().slice(0, 10);
}

function getAgencyStatusTone(status: AgencyPartnerStatus): string {
  if (status === 'ACTIVE') return 'border-emerald-200 bg-emerald-50 text-emerald-800';
  if (status === 'PAUSED') return 'border-amber-200 bg-amber-50 text-amber-800';
  return 'border-slate-200 bg-slate-100 text-slate-600';
}

function formatStatusLabel(status: BurnNoticeStatus): string {
  return BURN_NOTICE_STATUS_OPTIONS.find((o) => o.value === status)?.label ?? status;
}

function formatReasonLabel(reason: BurnNoticeReason): string {
  return BURN_NOTICE_REASON_OPTIONS.find((o) => o.value === reason)?.label ?? reason;
}

function formatTargetLabel(target: BurnNoticeTargetType): string {
  return BURN_NOTICE_TARGET_OPTIONS.find((o) => o.value === target)?.label ?? target;
}

function formatJurisdictionLabel(j: AgencyJurisdiction): string {
  return AGENCY_JURISDICTION_OPTIONS.find((o) => o.value === j)?.label ?? j;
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

export const AgencyBurnNoticeView: React.FC<AgencyBurnNoticeViewProps> = ({
  agencyNotices,
  agencies,
  internalNotices,
  issuers,
  dispatches,
  activeActorLabel,
  onIssueAgencyNotice,
  onUpdateAgencyNotice,
  onAddAgency,
  onUpdateAgencyStatus,
  onCrossLogInternal,
  onBriefCore,
  onSyncDefaultAgencies,
  onActivateAllAgenciesAndNotices,
  onEnsureAllAgenciesActiveCoverage,
  onResetSeedData,
}) => {
  const [subView, setSubView] = useState<AgencySubView>('matrix');

  // Matrix filters
  const [matrixQuery, setMatrixQuery] = useState('');
  const [matrixJurisdiction, setMatrixJurisdiction] = useState<AgencyJurisdiction | 'all'>('all');
  const [matrixHealth, setMatrixHealth] = useState<AgencyTrackingHealth | 'all'>('all');
  const [matrixFeedback, setMatrixFeedback] = useState<string | null>(null);
  const [headerFeedback, setHeaderFeedback] = useState<string | null>(null);

  // Tracker filters
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedTags, setSelectedTags] = useState<string[]>([]);
  const [statusFilter, setStatusFilter] = useState<BurnNoticeStatus | 'all'>('all');
  const [severityFilter, setSeverityFilter] = useState<BurnNoticeSeverity | 'all'>('all');
  const [agencyFilter, setAgencyFilter] = useState<string>('all');
  const [onlyPendingReceipts, setOnlyPendingReceipts] = useState(false);
  const [onlyOverdue, setOnlyOverdue] = useState(false);

  // Tracker row state
  const [expandedTimelineIds, setExpandedTimelineIds] = useState<Record<string, boolean>>({});
  const [draftStatusByNotice, setDraftStatusByNotice] = useState<Record<string, BurnNoticeStatus>>({});
  const [draftNoteByNotice, setDraftNoteByNotice] = useState<Record<string, string>>({});
  const [receiptNotes, setReceiptNotes] = useState<Record<string, string>>({});
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [exportingPdfId, setExportingPdfId] = useState<string | null>(null);
  const [trackerFeedback, setTrackerFeedback] = useState<string | null>(null);
  const [trackerError, setTrackerError] = useState<string | null>(null);

  // Builder form state
  const activeIssuers = useMemo(() => issuers.filter((i) => i.status === 'ACTIVE'), [issuers]);
  const activeAgencies = useMemo(() => agencies.filter((a) => a.status === 'ACTIVE'), [agencies]);

  const [formIssuerId, setFormIssuerId] = useState<string>(() => activeIssuers[0]?.id ?? '');
  const [formRecipientIds, setFormRecipientIds] = useState<string[]>(() =>
    activeAgencies.slice(0, 2).map((a) => a.id)
  );
  const [formChannel, setFormChannel] = useState<string>(AGENCY_DISTRIBUTION_CHANNELS[0]);
  const [formTitle, setFormTitle] = useState('');
  const [formSeverity, setFormSeverity] = useState<BurnNoticeSeverity>('HIGH');
  const [formTargetType, setFormTargetType] = useState<BurnNoticeTargetType>('document');
  const [formTargetRef, setFormTargetRef] = useState('');
  const [formReason, setFormReason] = useState<BurnNoticeReason>('unverified-source');
  const [formSummary, setFormSummary] = useState('');
  const [formRequiredAction, setFormRequiredAction] = useState('');
  const [formEffectiveDate, setFormEffectiveDate] = useState<string>(getTodayIso);
  const [formReviewDueDate, setFormReviewDueDate] = useState<string>(getDefaultDueDate);
  const [formLinkedInternalCode, setFormLinkedInternalCode] = useState('');
  const [formTags, setFormTags] = useState('');
  const [formInitialNote, setFormInitialNote] = useState('');
  const [builderError, setBuilderError] = useState<string | null>(null);
  const [lastCreated, setLastCreated] = useState<AgencyBurnNoticeRecord | null>(null);

  // Add agency form state
  const [newAgencyName, setNewAgencyName] = useState('');
  const [newAgencyAcronym, setNewAgencyAcronym] = useState('');
  const [newAgencyJurisdiction, setNewAgencyJurisdiction] =
    useState<AgencyJurisdiction>('state');
  const [newAgencyDivision, setNewAgencyDivision] = useState('');
  const [newAgencyLiaison, setNewAgencyLiaison] = useState('');
  const [newAgencyChannel, setNewAgencyChannel] = useState('');
  const [newAgencyNotes, setNewAgencyNotes] = useState('');
  const [agencyFormError, setAgencyFormError] = useState<string | null>(null);
  const [agencyFormSuccess, setAgencyFormSuccess] = useState<string | null>(null);

  const todayIso = getTodayIso();

  useEffect(() => {
    if (!issuers.some((i) => i.id === formIssuerId && i.status === 'ACTIVE') && activeIssuers[0]) {
      setFormIssuerId(activeIssuers[0].id);
    }
  }, [activeIssuers, formIssuerId, issuers]);

  // Drop deactivated agencies from builder selection automatically
  useEffect(() => {
    const activeSet = new Set(activeAgencies.map((a) => a.id));
    setFormRecipientIds((prev) => {
      const next = prev.filter((id) => activeSet.has(id));
      return next.length === prev.length ? prev : next;
    });
  }, [activeAgencies]);

  const metrics = useMemo(
    () => computeAgencyBurnNoticeMetrics(agencyNotices, agencies, todayIso),
    [agencyNotices, agencies, todayIso]
  );

  const inactiveNoticeCount = useMemo(
    () => agencyNotices.filter((n) => n.status !== 'ACTIVE').length,
    [agencyNotices]
  );
  const inactiveAgencyCount = useMemo(
    () => agencies.filter((a) => a.status !== 'ACTIVE').length,
    [agencies]
  );
  const uncoveredActiveAgencies = useMemo(
    () => getUncoveredActiveAgencies(agencies, agencyNotices),
    [agencies, agencyNotices]
  );
  const hasInactiveAgencyState = inactiveNoticeCount > 0 || inactiveAgencyCount > 0;

  const handleActivateAllAgenciesAndNotices = () => {
    if (!onActivateAllAgenciesAndNotices) return;
    const res = onActivateAllAgenciesAndNotices();
    if (
      res.activatedNotices === 0 &&
      res.addedAgencies === 0 &&
      res.reactivatedAgencies === 0
    ) {
      setHeaderFeedback('All registered partner agencies and agency burn notices are already ACTIVE.');
      return;
    }
    const parts: string[] = [];
    if (res.activatedNotices > 0) {
      parts.push(
        `activated ${res.activatedNotices} agency burn notice${res.activatedNotices === 1 ? '' : 's'}`
      );
    }
    if (res.reactivatedAgencies > 0) {
      parts.push(
        `reactivated ${res.reactivatedAgencies} agency desk${res.reactivatedAgencies === 1 ? '' : 's'}`
      );
    }
    if (res.addedAgencies > 0) {
      parts.push(`synced ${res.addedAgencies} missing default agenc${res.addedAgencies === 1 ? 'y' : 'ies'}`);
    }
    setHeaderFeedback(`All-agency update complete: ${parts.join(', ')}.`);
  };

  const handleEnsureAllCoverage = () => {
    if (!onEnsureAllAgenciesActiveCoverage) return;
    const res = onEnsureAllAgenciesActiveCoverage();
    if (!res.createdNoticeCode && res.activatedNotices === 0) {
      setMatrixFeedback(
        `All ${activeAgencies.length} active partner agencies are already covered by an ACTIVE burn notice.`
      );
      return;
    }
    const parts: string[] = [];
    if (res.activatedNotices > 0) {
      parts.push(
        `activated ${res.activatedNotices} existing notice${res.activatedNotices === 1 ? '' : 's'}`
      );
    }
    if (res.createdNoticeCode) {
      parts.push(
        `issued ${res.createdNoticeCode} covering ${res.coveredCount} uncovered agenc${res.coveredCount === 1 ? 'y' : 'ies'}`
      );
    }
    setMatrixFeedback(`Coverage updated: ${parts.join(' and ')}.`);
  };

  const trackingMatrix = useMemo(
    () => buildAgencyTrackingMatrix(agencies, agencyNotices, todayIso),
    [agencies, agencyNotices, todayIso]
  );

  const jurisdictionCounts = useMemo(() => {
    const counts: Record<AgencyJurisdiction, number> = {
      federal: 0,
      state: 0,
      local: 0,
      oversight: 0,
    };
    for (const ag of agencies) counts[ag.jurisdiction] += 1;
    return counts;
  }, [agencies]);

  const filteredMatrix = useMemo(() => {
    const q = matrixQuery.trim().toLowerCase();
    return trackingMatrix.filter((row) => {
      if (matrixJurisdiction !== 'all' && row.agency.jurisdiction !== matrixJurisdiction) {
        return false;
      }
      if (matrixHealth !== 'all' && row.health !== matrixHealth) {
        return false;
      }
      if (!q) return true;
      return (
        row.agency.acronym.toLowerCase().includes(q) ||
        row.agency.name.toLowerCase().includes(q) ||
        row.agency.division.toLowerCase().includes(q) ||
        row.agency.liaisonName.toLowerCase().includes(q)
      );
    });
  }, [trackingMatrix, matrixQuery, matrixJurisdiction, matrixHealth]);

  const handleExportMatrixCsv = () => {
    const csv = formatAllAgencyTrackerCsv(filteredMatrix);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `all-agency-burn-notice-tracker-${todayIso}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    setMatrixFeedback(`Exported ${filteredMatrix.length} agencies to CSV.`);
  };

  const handleSyncDirectory = () => {
    if (!onSyncDefaultAgencies) return;
    const added = onSyncDefaultAgencies();
    setMatrixFeedback(
      added > 0
        ? `Added ${added} missing agency desk(s) from the full directory.`
        : 'All standard federal, state, local, and oversight agencies are already registered.'
    );
  };

  const handleOpenAgencyNotices = (agencyId: string) => {
    setAgencyFilter(agencyId);
    setSubView('tracker');
  };

  const handleBuildNoticeForAgency = (agencyId: string) => {
    setFormRecipientIds([agencyId]);
    setSubView('builder');
  };

  const selectJurisdictionRecipients = (jurisdiction: AgencyJurisdiction) => {
    const ids = activeAgencies
      .filter((a) => a.jurisdiction === jurisdiction)
      .map((a) => a.id);
    setFormRecipientIds(ids);
  };

  const availableTags = useMemo(
    () => collectAgencyNoticeTagCounts(agencyNotices, todayIso),
    [agencyNotices, todayIso]
  );

  const toggleTagFilter = (tag: string) => {
    setSelectedTags((prev) =>
      prev.includes(tag) ? prev.filter((item) => item !== tag) : [...prev, tag]
    );
  };

  const filteredNotices = useMemo(
    () =>
      filterAgencyBurnNotices(agencyNotices, {
        query: searchQuery,
        tags: selectedTags,
        status: statusFilter,
        severity: severityFilter,
        agencyId: agencyFilter,
        onlyPendingReceipts,
        onlyOverdue,
        todayIso,
      }),
    [
      agencyNotices,
      searchQuery,
      selectedTags,
      statusFilter,
      severityFilter,
      agencyFilter,
      onlyPendingReceipts,
      onlyOverdue,
      todayIso,
    ]
  );

  const issuerById = useMemo(() => {
    const map = new Map<string, BurnNoticeIssuer>();
    for (const iss of issuers) map.set(iss.id, iss);
    return map;
  }, [issuers]);

  const noticeCountByAgency = useMemo(() => {
    const map = new Map<string, number>();
    for (const notice of agencyNotices) {
      for (const id of notice.recipientAgencyIds) {
        map.set(id, (map.get(id) ?? 0) + 1);
      }
    }
    return map;
  }, [agencyNotices]);

  const nextCodePreview = useMemo(
    () => generateNextAgencyNoticeCode(agencyNotices),
    [agencyNotices]
  );

  const selectedIssuer = issuerById.get(formIssuerId);
  const selectedRecipientAgencies = useMemo(
    () => agencies.filter((a) => formRecipientIds.includes(a.id)),
    [agencies, formRecipientIds]
  );

  const hasActiveFilters =
    searchQuery.trim() !== '' ||
    selectedTags.length > 0 ||
    statusFilter !== 'all' ||
    severityFilter !== 'all' ||
    agencyFilter !== 'all' ||
    onlyPendingReceipts ||
    onlyOverdue;

  const handleClearFilters = () => {
    setSearchQuery('');
    setSelectedTags([]);
    setStatusFilter('all');
    setSeverityFilter('all');
    setAgencyFilter('all');
    setOnlyPendingReceipts(false);
    setOnlyOverdue(false);
  };

  const applyTemplate = (tpl: AgencyBurnNoticeTemplate) => {
    setFormSeverity(tpl.severity);
    setFormTargetType(tpl.targetType);
    setFormReason(tpl.reason);
    setFormTitle(tpl.title);
    setFormTargetRef(tpl.targetRefHint);
    setFormSummary(tpl.summary);
    setFormRequiredAction(tpl.requiredAction);
    setBuilderError(null);
    setLastCreated(null);
  };

  const handleQuickFillSource = (value: string) => {
    if (!value) return;
    if (value.startsWith('internal:')) {
      const id = value.slice('internal:'.length);
      const found = internalNotices.find((n) => n.id === id);
      if (!found) return;
      setFormTitle(found.title);
      setFormSeverity(found.severity);
      setFormTargetType(found.targetType);
      setFormTargetRef(found.targetRef);
      setFormReason(found.reason);
      setFormSummary(found.summary);
      setFormRequiredAction(found.requiredAction);
      setFormReviewDueDate(found.reviewDueDate || getDefaultDueDate());
      setFormLinkedInternalCode(found.noticeCode);
      return;
    }
    if (value.startsWith('dispatch:')) {
      const id = value.slice('dispatch:'.length);
      const found = dispatches.find((d) => d.id === id);
      if (!found) return;
      setFormTitle(`Agency Advisory Regarding Dispatch: ${found.subject}`);
      setFormTargetType('dispatch');
      setFormTargetRef(found.dispatchId);
      setFormReason('revoked');
      setFormSeverity('HIGH');
      setFormSummary(
        found.executiveBrief.slice(0, 260) ||
          `Retraction or advisory update issued for dispatch ${found.dispatchId} sent to ${found.targetAgency}.`
      );
      setFormRequiredAction(
        `Suspend reliance on ${found.dispatchId} and await a corrected verified dispatch.`
      );
      setFormLinkedInternalCode('');
    }
  };

  const toggleRecipientAgency = (agencyId: string) => {
    setFormRecipientIds((prev) =>
      prev.includes(agencyId) ? prev.filter((id) => id !== agencyId) : [...prev, agencyId]
    );
  };

  const handleCreateAgencyNotice = (e: React.FormEvent) => {
    e.preventDefault();
    setBuilderError(null);
    setLastCreated(null);

    const input = {
      title: formTitle,
      severity: formSeverity,
      targetType: formTargetType,
      targetRef: formTargetRef,
      reason: formReason,
      issuerId: formIssuerId,
      recipientAgencyIds: formRecipientIds,
      distributionChannel: formChannel,
      summary: formSummary,
      requiredAction: formRequiredAction,
      effectiveDate: formEffectiveDate,
      reviewDueDate: formReviewDueDate,
      linkedInternalNoticeCode: formLinkedInternalCode,
      tags: parseAgencyNoticeTags(formTags),
      note: formInitialNote,
    };

    const err = validateAgencyBurnNoticeInput(input, issuers, agencies);
    if (err) {
      setBuilderError(err);
      return;
    }
    const issuer = issuerById.get(formIssuerId);
    if (!issuer) {
      setBuilderError('Select an authorized active issuer.');
      return;
    }

    const created = createAgencyBurnNotice(input, issuer, agencies, agencyNotices);
    onIssueAgencyNotice(created);
    setLastCreated(created);

    setFormTitle('');
    setFormTargetRef('');
    setFormSummary('');
    setFormRequiredAction('');
    setFormLinkedInternalCode('');
    setFormTags('');
    setFormInitialNote('');
    setFormEffectiveDate(getTodayIso());
    setFormReviewDueDate(getDefaultDueDate());
  };

  const handleAddAgencySubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setAgencyFormError(null);
    setAgencyFormSuccess(null);

    const input = {
      name: newAgencyName,
      acronym: newAgencyAcronym,
      jurisdiction: newAgencyJurisdiction,
      division: newAgencyDivision,
      liaisonName: newAgencyLiaison,
      contactChannel: newAgencyChannel,
      notes: newAgencyNotes,
    };

    const err = validateAgencyPartnerInput(input, agencies);
    if (err) {
      setAgencyFormError(err);
      return;
    }

    const created = createAgencyPartner(input);
    onAddAgency(created);
    setAgencyFormSuccess(`Registered partner agency "${created.name}" (${created.acronym}).`);
    setNewAgencyName('');
    setNewAgencyAcronym('');
    setNewAgencyDivision('');
    setNewAgencyLiaison('');
    setNewAgencyChannel('');
    setNewAgencyNotes('');
  };

  const handleReceiptUpdate = (
    notice: AgencyBurnNoticeRecord,
    agencyId: string,
    nextStatus: AgencyDeliveryStatus
  ) => {
    const key = `${notice.id}:${agencyId}`;
    const note = receiptNotes[key] ?? '';
    const updated = updateAgencyReceiptStatus(
      notice,
      agencyId,
      nextStatus,
      activeActorLabel,
      note
    );
    onUpdateAgencyNotice(updated);
    setReceiptNotes((prev) => ({ ...prev, [key]: '' }));
    setTrackerError(null);
    setTrackerFeedback(`Updated ${notice.noticeCode} agency receipt to ${nextStatus}.`);
  };

  const handleMarkAllSent = (notice: AgencyBurnNoticeRecord) => {
    const updated = markAllReceiptsSent(notice, activeActorLabel);
    onUpdateAgencyNotice(updated);
    setTrackerError(null);
    setTrackerFeedback(`Marked pending agency recipients on ${notice.noticeCode} as SENT.`);
  };

  const handleApplyNoticeStatus = (notice: AgencyBurnNoticeRecord) => {
    const nextStatus = draftStatusByNotice[notice.id] ?? notice.status;
    const note = draftNoteByNotice[notice.id] ?? '';
    if (nextStatus === notice.status && !note.trim()) return;
    const updated = transitionAgencyNoticeStatus(notice, nextStatus, activeActorLabel, note);
    onUpdateAgencyNotice(updated);
    setDraftNoteByNotice((prev) => ({ ...prev, [notice.id]: '' }));
    setTrackerError(null);
    setTrackerFeedback(`Updated ${notice.noticeCode} lifecycle to ${formatStatusLabel(nextStatus)}.`);
  };

  const handleCopyMarkdown = async (notice: AgencyBurnNoticeRecord) => {
    const md = formatAgencyBurnNoticeMarkdown(notice, issuerById.get(notice.issuerId));
    const ok = await copyTextFallback(md);
    if (ok) {
      setCopiedId(notice.id);
      setTimeout(() => setCopiedId((prev) => (prev === notice.id ? null : prev)), 2000);
    }
  };

  const handleDownloadMarkdown = (notice: AgencyBurnNoticeRecord) => {
    const md = formatAgencyBurnNoticeMarkdown(notice, issuerById.get(notice.issuerId));
    const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${notice.noticeCode.toLowerCase()}-agency-burn-notice.md`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleDownloadPdf = async (notice: AgencyBurnNoticeRecord) => {
    setExportingPdfId(notice.id);
    setTrackerError(null);
    try {
      const result = await generateAgencyBurnNoticePdf(notice, issuerById.get(notice.issuerId));
      const blob = new Blob([result.pdfBytes.slice().buffer], { type: 'application/pdf' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = result.fileName;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      setTrackerFeedback(`Exported ${result.fileName} (${result.pageCount} page${result.pageCount === 1 ? '' : 's'}).`);
    } catch (err) {
      setTrackerError(
        err instanceof Error ? `PDF export failed: ${err.message}` : 'PDF export failed.'
      );
    } finally {
      setExportingPdfId(null);
    }
  };

  const handleCrossLog = (notice: AgencyBurnNoticeRecord) => {
    const issuer = issuerById.get(notice.issuerId) ?? activeIssuers[0];
    if (!issuer) {
      setTrackerError('Add or activate an issuer in Burn Noticeer before cross-logging.');
      return;
    }
    const created = crossLogToInternalBurnNotice(notice, issuer, internalNotices);
    onCrossLogInternal(created);
    setTrackerError(null);
    setTrackerFeedback(`Cross-logged ${notice.noticeCode} into internal ledger as ${created.noticeCode}.`);
  };

  return (
    <div className="mx-auto max-w-5xl space-y-6 px-4 py-6 sm:px-6">
      {/* Header & KPIs */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-4 lg:flex-nowrap">
          <div className="min-w-0 flex-1 space-y-1.5">
            <div className="flex items-center gap-2 text-xs font-medium text-blue-700">
              <Building2 className="h-4 w-4" aria-hidden="true" />
              <span>Multi-Agency Advisory &amp; Receipt Ledger</span>
            </div>
            <h2 className="font-display text-xl font-semibold text-slate-900">
              Agency Burn Noticeer
            </h2>
            <p className="max-w-xl text-xs leading-relaxed text-slate-600">
              Build, export, and track partner-agency revocation, spoofed-sender, and boundary
              hold notices with per-agency delivery receipts and formatted PDF/Markdown packets.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 lg:shrink-0">
            {onActivateAllAgenciesAndNotices && (
              <button
                type="button"
                onClick={handleActivateAllAgenciesAndNotices}
                disabled={!hasInactiveAgencyState}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  hasInactiveAgencyState
                    ? 'bg-red-700 text-white hover:bg-red-800'
                    : 'border border-emerald-200 bg-emerald-50 text-emerald-800 cursor-default'
                }`}
              >
                {hasInactiveAgencyState ? (
                  <Zap className="h-3.5 w-3.5" aria-hidden="true" />
                ) : (
                  <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                <span>
                  {hasInactiveAgencyState
                    ? `Activate All Notices & Agencies (${inactiveNoticeCount + inactiveAgencyCount})`
                    : `All Active (${agencyNotices.length} / ${agencies.length})`}
                </span>
              </button>
            )}
            {onSyncDefaultAgencies && (
              <button
                type="button"
                onClick={handleSyncDirectory}
                className="inline-flex items-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50 px-3 py-1.5 text-xs font-medium text-blue-800 transition-colors hover:bg-blue-100"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Sync All Agencies</span>
              </button>
            )}
            {onResetSeedData && (
              <button
                type="button"
                onClick={onResetSeedData}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Restore Seed Agencies</span>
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
            <strong>Unclassified Boundary:</strong> Packets built here are local institutional
            partner-agency advisories for Burn Noticer Gov — Jon Brammer Enterprise (EIN 43-3387304
            · JONB). Marking a receipt as SENT or ACKNOWLEDGED logs manual dispatch status — it does
            not transmit over live federal or law-enforcement networks.
          </span>
        </div>

        <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5">
            <div className="text-[11px] font-medium text-slate-500">Active Notices</div>
            <div className="mt-1 font-mono text-xl font-semibold tabular-nums text-red-700">
              {metrics.activeNotices}
            </div>
          </div>
          <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5">
            <div className="text-[11px] font-medium text-slate-500">Critical Open</div>
            <div className="mt-1 font-mono text-xl font-semibold tabular-nums text-red-800">
              {metrics.criticalOpen}
            </div>
          </div>
          <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5">
            <div className="text-[11px] font-medium text-slate-500">Overdue Reviews</div>
            <div className="mt-1 font-mono text-xl font-semibold tabular-nums text-slate-900">
              {metrics.overdueReviews}
            </div>
          </div>
          <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5">
            <div className="text-[11px] font-medium text-slate-500">Active Agencies</div>
            <div className="mt-1 font-mono text-xl font-semibold tabular-nums text-blue-700">
              {metrics.activeAgencies}
            </div>
          </div>
          <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5">
            <div className="text-[11px] font-medium text-slate-500">Acknowledged</div>
            <div className="mt-1 font-mono text-xl font-semibold tabular-nums text-emerald-700">
              {metrics.acknowledgedReceipts}/{metrics.totalReceipts}
            </div>
          </div>
          <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5">
            <div className="text-[11px] font-medium text-slate-500">Ack Rate</div>
            <div className="mt-1 font-mono text-xl font-semibold tabular-nums text-slate-900">
              {metrics.acknowledgmentRatePct}%
            </div>
          </div>
        </div>
      </section>

      {/* Sub-view Tabs */}
      <div
        role="tablist"
        aria-label="Agency burn noticeer sections"
        className="flex flex-wrap items-center gap-1 rounded-xl border border-slate-200 bg-white p-1.5"
      >
        {(
          [
            {
              id: 'matrix',
              label: `All-Agency Tracker (${agencies.length})`,
              icon: Building2,
            },
            {
              id: 'tracker',
              label: `Notice Ledger (${agencyNotices.length})`,
              icon: ShieldCheck,
            },
            {
              id: 'builder',
              label: 'Build Agency Notice',
              icon: FilePlus2,
            },
            {
              id: 'agencies',
              label: `Agency Registry (${agencies.length})`,
              icon: Plus,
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

      {/* ALL-AGENCY TRACKER MATRIX */}
      {subView === 'matrix' && (
        <section className="space-y-4">
          <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
                <span className="font-semibold text-slate-900">Jurisdictions:</span>
                <span className="rounded border border-slate-200 bg-slate-50 px-2 py-0.5 font-mono text-[11px]">
                  Federal: {jurisdictionCounts.federal}
                </span>
                <span className="rounded border border-slate-200 bg-slate-50 px-2 py-0.5 font-mono text-[11px]">
                  State: {jurisdictionCounts.state}
                </span>
                <span className="rounded border border-slate-200 bg-slate-50 px-2 py-0.5 font-mono text-[11px]">
                  Local: {jurisdictionCounts.local}
                </span>
                <span className="rounded border border-slate-200 bg-slate-50 px-2 py-0.5 font-mono text-[11px]">
                  Oversight: {jurisdictionCounts.oversight}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {(matrixQuery.trim() !== '' ||
                  matrixJurisdiction !== 'all' ||
                  matrixHealth !== 'all') && (
                  <button
                    type="button"
                    onClick={() => {
                      setMatrixQuery('');
                      setMatrixJurisdiction('all');
                      setMatrixHealth('all');
                    }}
                    className="rounded-lg px-2.5 py-1.5 text-xs font-medium text-blue-700 hover:bg-blue-50"
                  >
                    Reset filters
                  </button>
                )}
                <button
                  type="button"
                  disabled={filteredMatrix.length === 0}
                  onClick={handleExportMatrixCsv}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <Download className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Export CSV</span>
                </button>
                {onEnsureAllAgenciesActiveCoverage && (
                  <button
                    type="button"
                    disabled={uncoveredActiveAgencies.length === 0 && inactiveNoticeCount === 0}
                    onClick={handleEnsureAllCoverage}
                    className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                      uncoveredActiveAgencies.length > 0 || inactiveNoticeCount > 0
                        ? 'bg-blue-700 text-white hover:bg-blue-800'
                        : 'border border-emerald-200 bg-emerald-50 text-emerald-800 cursor-default'
                    }`}
                  >
                    {uncoveredActiveAgencies.length > 0 || inactiveNoticeCount > 0 ? (
                      <Zap className="h-3.5 w-3.5" aria-hidden="true" />
                    ) : (
                      <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                    <span>
                      {uncoveredActiveAgencies.length > 0
                        ? `Activate All-Agency Coverage (${uncoveredActiveAgencies.length})`
                        : inactiveNoticeCount > 0
                          ? `Activate Pending Notices (${inactiveNoticeCount})`
                          : `All ${activeAgencies.length} Covered`}
                    </span>
                  </button>
                )}
                <button
                  type="button"
                  disabled={activeAgencies.length === 0}
                  onClick={() => {
                    setFormRecipientIds(activeAgencies.map((a) => a.id));
                    setSubView('builder');
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <Send className="h-3 w-3" aria-hidden="true" />
                  <span>Broadcast to All ({activeAgencies.length})</span>
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div className="relative">
                <Search
                  className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-slate-400"
                  aria-hidden="true"
                />
                <input
                  type="text"
                  aria-label="Search all agencies"
                  value={matrixQuery}
                  onChange={(e) => setMatrixQuery(e.target.value)}
                  placeholder="Search acronym, agency, division, or liaison..."
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 py-2 pl-9 pr-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:bg-white focus:outline-none"
                />
              </div>
              <select
                aria-label="Filter agencies by jurisdiction"
                value={matrixJurisdiction}
                onChange={(e) =>
                  setMatrixJurisdiction(e.target.value as AgencyJurisdiction | 'all')
                }
                className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 focus:border-blue-600 focus:bg-white focus:outline-none"
              >
                <option value="all">All jurisdictions ({agencies.length})</option>
                {AGENCY_JURISDICTION_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label} ({jurisdictionCounts[opt.value]})
                  </option>
                ))}
              </select>
              <select
                aria-label="Filter agencies by tracking health"
                value={matrixHealth}
                onChange={(e) => setMatrixHealth(e.target.value as AgencyTrackingHealth | 'all')}
                className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 focus:border-blue-600 focus:bg-white focus:outline-none"
              >
                <option value="all">All tracking states</option>
                <option value="escalated">Escalated / Overdue</option>
                <option value="action-needed">Pending / Sent</option>
                <option value="all-clear">All Clear (100% Ack)</option>
                <option value="no-notices">No Notices Yet</option>
              </select>
            </div>
          </div>

          {matrixFeedback && (
            <div
              role="status"
              className="flex items-center justify-between gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-xs text-emerald-800"
            >
              <span className="inline-flex items-center gap-2">
                <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                {matrixFeedback}
              </span>
              <button
                type="button"
                onClick={() => setMatrixFeedback(null)}
                className="text-[11px] font-medium underline"
              >
                Dismiss
              </button>
            </div>
          )}

          {filteredMatrix.length === 0 ? (
            <div className="rounded-xl border border-slate-200 bg-white px-6 py-10 text-center">
              <p className="text-sm font-medium text-slate-800">
                No agencies match the current filters.
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Try clearing your search term, jurisdiction, or tracking state filter.
              </p>
              <button
                type="button"
                onClick={() => {
                  setMatrixQuery('');
                  setMatrixJurisdiction('all');
                  setMatrixHealth('all');
                }}
                className="mt-4 inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100"
              >
                Reset filters
              </button>
            </div>
          ) : (
            <>
              {/* Desktop Matrix Table */}
              <div className="hidden overflow-x-auto rounded-xl border border-slate-200 bg-white md:block">
                <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
                  <thead className="bg-slate-50 text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                    <tr>
                      <th className="px-3.5 py-3">Agency</th>
                      <th className="px-2.5 py-3">Jurisdiction</th>
                      <th className="px-2.5 py-3">Health</th>
                      <th className="px-2 py-3 text-center">Notices</th>
                      <th className="whitespace-nowrap px-2.5 py-3 text-center">
                        P / S / A / E
                      </th>
                      <th className="px-2.5 py-3">Ack Rate</th>
                      <th className="px-3 py-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 bg-white">
                    {filteredMatrix.map((row) => (
                      <tr key={row.agency.id} className="hover:bg-slate-50/70">
                        <td className="max-w-[215px] px-3.5 py-3">
                          <div className="flex items-center gap-2">
                            <span className="font-mono font-semibold text-slate-900">
                              {row.agency.acronym}
                            </span>
                            {row.agency.status !== 'ACTIVE' && (
                              <span
                                className={`rounded border px-1.5 py-0.5 font-mono text-[9px] font-semibold uppercase ${getAgencyStatusTone(
                                  row.agency.status
                                )}`}
                              >
                                {row.agency.status}
                              </span>
                            )}
                          </div>
                          <div className="truncate text-[11px] text-slate-600">
                            {row.agency.name}
                          </div>
                        </td>
                        <td className="px-2.5 py-3 text-[11px] text-slate-600">
                          {formatJurisdictionLabel(row.agency.jurisdiction)}
                        </td>
                        <td className="px-2.5 py-3">
                          <span
                            className={`inline-flex whitespace-nowrap rounded border px-2 py-0.5 font-mono text-[10px] font-semibold uppercase ${getAgencyHealthTone(
                              row.health
                            )}`}
                          >
                            {row.health === 'escalated'
                              ? 'Escalated'
                              : row.health === 'action-needed'
                                ? 'Action Needed'
                                : row.health === 'all-clear'
                                  ? 'All Clear'
                                  : 'No Notices'}
                          </span>
                        </td>
                        <td className="px-3 py-3 text-center font-mono font-semibold tabular-nums text-slate-900">
                          {row.totalNotices}
                        </td>
                        <td className="whitespace-nowrap px-3 py-3 text-center font-mono text-[11px] tabular-nums text-slate-600">
                          <span
                            className={row.pendingCount > 0 ? 'font-semibold text-slate-900' : ''}
                          >
                            {row.pendingCount}
                          </span>{' '}
                          /{' '}
                          <span className={row.sentCount > 0 ? 'font-semibold text-blue-700' : ''}>
                            {row.sentCount}
                          </span>{' '}
                          /{' '}
                          <span
                            className={
                              row.acknowledgedCount > 0 ? 'font-semibold text-emerald-700' : ''
                            }
                          >
                            {row.acknowledgedCount}
                          </span>{' '}
                          /{' '}
                          <span
                            className={row.escalatedCount > 0 ? 'font-semibold text-red-700' : ''}
                          >
                            {row.escalatedCount}
                          </span>
                        </td>
                        <td className="px-3 py-3">
                          <div className="flex items-center gap-2">
                            <div className="h-1.5 w-16 overflow-hidden rounded-full bg-slate-200">
                              <div
                                className={`h-full rounded-full ${
                                  row.acknowledgmentRatePct === 100
                                    ? 'bg-emerald-600'
                                    : row.acknowledgmentRatePct > 0
                                      ? 'bg-blue-600'
                                      : 'bg-slate-400'
                                }`}
                                style={{ width: `${row.acknowledgmentRatePct}%` }}
                              />
                            </div>
                            <span className="font-mono text-[11px] tabular-nums text-slate-700">
                              {row.totalNotices > 0 ? `${row.acknowledgmentRatePct}%` : '—'}
                            </span>
                          </div>
                        </td>
                        <td className="px-3 py-3 text-right">
                          <div className="inline-flex items-center gap-1.5">
                            {row.totalNotices > 0 && (
                              <button
                                type="button"
                                onClick={() => handleOpenAgencyNotices(row.agency.id)}
                                className="rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
                              >
                                Notices
                              </button>
                            )}
                            <button
                              type="button"
                              disabled={row.agency.status !== 'ACTIVE'}
                              onClick={() => handleBuildNoticeForAgency(row.agency.id)}
                              className="rounded-md bg-slate-900 px-2 py-1 text-[11px] font-medium text-white hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-40"
                            >
                              Issue
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Mobile Matrix Cards */}
              <div className="space-y-2.5 md:hidden">
                {filteredMatrix.map((row) => (
                  <article
                    key={row.agency.id}
                    className="space-y-2.5 rounded-xl border border-slate-200 bg-white p-3.5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-mono text-xs font-semibold text-slate-900">
                            {row.agency.acronym}
                          </span>
                          <span className="rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[10px] text-slate-600">
                            {formatJurisdictionLabel(row.agency.jurisdiction)}
                          </span>
                        </div>
                        <div className="mt-0.5 text-xs text-slate-700">{row.agency.name}</div>
                      </div>
                      <span
                        className={`shrink-0 rounded border px-1.5 py-0.5 font-mono text-[9px] font-semibold uppercase ${getAgencyHealthTone(
                          row.health
                        )}`}
                      >
                        {row.health === 'escalated'
                          ? 'Escalated'
                          : row.health === 'action-needed'
                            ? 'Action'
                            : row.health === 'all-clear'
                              ? 'Clear'
                              : 'None'}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2 text-[11px] text-slate-600">
                      <span className="font-mono tabular-nums">
                        Total {row.totalNotices} · P:{row.pendingCount} S:{row.sentCount} A:
                        {row.acknowledgedCount} E:{row.escalatedCount}
                      </span>
                      <div className="flex items-center gap-1.5">
                        {row.totalNotices > 0 && (
                          <button
                            type="button"
                            onClick={() => handleOpenAgencyNotices(row.agency.id)}
                            className="rounded-md border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700"
                          >
                            Notices
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={row.agency.status !== 'ACTIVE'}
                          onClick={() => handleBuildNoticeForAgency(row.agency.id)}
                          className="rounded-md bg-slate-900 px-2.5 py-1 text-[11px] font-medium text-white disabled:opacity-40"
                        >
                          Issue
                        </button>
                      </div>
                    </div>
                  </article>
                ))}
              </div>
            </>
          )}
        </section>
      )}

      {/* TRACKER */}
      {subView === 'tracker' && (
        <section className="space-y-4">
          <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-xs font-medium text-slate-700">
                <Filter className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
                <span>Filter Agency Notices &amp; Receipts</span>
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
                <Search
                  className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-slate-400"
                  aria-hidden="true"
                />
                <input
                  type="text"
                  aria-label="Search agency burn notices"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search code, title, agency, action, or #tag..."
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 py-2 pl-9 pr-8 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:bg-white focus:outline-none"
                />
                {searchQuery && (
                  <button
                    type="button"
                    aria-label="Clear search"
                    onClick={() => setSearchQuery('')}
                    className="absolute right-2 top-2 rounded p-0.5 text-slate-400 hover:bg-slate-200 hover:text-slate-700"
                  >
                    <X className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                )}
              </div>
              <select
                aria-label="Filter by status"
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as BurnNoticeStatus | 'all')}
                className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 focus:border-blue-600 focus:bg-white focus:outline-none"
              >
                <option value="all">All statuses</option>
                {BURN_NOTICE_STATUS_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
              <select
                aria-label="Filter by severity"
                value={severityFilter}
                onChange={(e) => setSeverityFilter(e.target.value as BurnNoticeSeverity | 'all')}
                className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 focus:border-blue-600 focus:bg-white focus:outline-none"
              >
                <option value="all">All severities</option>
                {BURN_NOTICE_SEVERITY_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
              <select
                aria-label="Filter by partner agency"
                value={agencyFilter}
                onChange={(e) => setAgencyFilter(e.target.value)}
                className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 focus:border-blue-600 focus:bg-white focus:outline-none"
              >
                <option value="all">All partner agencies</option>
                {agencies.map((ag) => (
                  <option key={ag.id} value={ag.id}>
                    {ag.acronym} — {ag.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <div className="flex flex-wrap items-center gap-4">
                <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-slate-700">
                  <input
                    type="checkbox"
                    checked={statusFilter === 'ACTIVE'}
                    onChange={(e) => setStatusFilter(e.target.checked ? 'ACTIVE' : 'all')}
                    className="h-3.5 w-3.5 rounded border-slate-300 text-red-700"
                  />
                  <span>Active only</span>
                </label>
                <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-slate-700">
                  <input
                    type="checkbox"
                    checked={onlyPendingReceipts}
                    onChange={(e) => setOnlyPendingReceipts(e.target.checked)}
                    className="h-3.5 w-3.5 rounded border-slate-300 text-blue-700"
                  />
                  <span>Unacknowledged receipts only</span>
                </label>
                <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-slate-700">
                  <input
                    type="checkbox"
                    checked={onlyOverdue}
                    onChange={(e) => setOnlyOverdue(e.target.checked)}
                    className="h-3.5 w-3.5 rounded border-slate-300 text-blue-700"
                  />
                  <span>Overdue reviews only</span>
                </label>
              </div>
              <span className="font-mono text-[11px] tabular-nums text-slate-500">
                Showing {filteredNotices.length} of {agencyNotices.length} notices
              </span>
            </div>

            {availableTags.length > 0 && (
              <div className="border-t border-slate-100 pt-2.5">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="mr-1 inline-flex items-center gap-1 text-[11px] font-medium text-slate-500">
                    <Tag className="h-3 w-3" aria-hidden="true" />
                    <span>Tags:</span>
                  </span>
                  {availableTags.map(({ tag, label, count, isPriority }) => {
                    const active = selectedTags.includes(tag);
                    const tone = active
                      ? isPriority
                        ? 'border-red-700 bg-red-700 text-white'
                        : 'border-blue-700 bg-blue-700 text-white'
                      : isPriority
                        ? 'border-red-200 bg-red-50/70 text-red-800 hover:border-red-300 hover:bg-red-100/80'
                        : 'border-slate-200 bg-slate-50 text-slate-700 hover:border-slate-300 hover:bg-slate-100';
                    return (
                      <button
                        key={tag}
                        type="button"
                        aria-pressed={active}
                        onClick={() => toggleTagFilter(tag)}
                        className={`inline-flex items-center gap-1.5 rounded border px-2 py-0.5 text-[11px] font-medium transition-colors ${tone}`}
                      >
                        <span>#{label}</span>
                        <span
                          className={`font-mono text-[10px] tabular-nums ${
                            active ? 'text-white/85' : 'text-slate-500'
                          }`}
                        >
                          {count}
                        </span>
                      </button>
                    );
                  })}
                  {selectedTags.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setSelectedTags([])}
                      className="ml-1 text-[11px] font-medium text-slate-500 underline hover:text-slate-800"
                    >
                      Clear tags
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>

          {trackerError && (
            <div
              role="alert"
              className="flex items-center justify-between gap-2 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2 text-xs text-red-800"
            >
              <span className="inline-flex items-center gap-2">
                <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                {trackerError}
              </span>
              <button
                type="button"
                onClick={() => setTrackerError(null)}
                className="text-[11px] font-medium underline"
              >
                Dismiss
              </button>
            </div>
          )}

          {trackerFeedback && (
            <div
              role="status"
              className="flex items-center justify-between gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-xs text-emerald-800"
            >
              <span className="inline-flex items-center gap-2">
                <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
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

          {filteredNotices.length === 0 ? (
            <div className="rounded-xl border border-slate-200 bg-white px-6 py-12 text-center">
              <Building2 className="mx-auto h-7 w-7 text-slate-300" aria-hidden="true" />
              <h3 className="mt-3 font-display text-sm font-semibold text-slate-900">
                No matching agency burn notices
              </h3>
              <p className="mt-1 text-xs text-slate-500">
                Adjust filters or build a new multi-agency advisory packet.
              </p>
              <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
                {hasActiveFilters && (
                  <button
                    type="button"
                    onClick={handleClearFilters}
                    className="rounded-lg border border-slate-200 bg-white px-3.5 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-50"
                  >
                    Reset filters
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setSubView('builder')}
                  className="rounded-lg bg-blue-700 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-blue-800"
                >
                  Build Agency Notice
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              {filteredNotices.map((notice) => {
                const overdue = isAgencyNoticeOverdue(notice, todayIso);
                const ackCount = notice.receipts.filter((r) => r.status === 'ACKNOWLEDGED').length;
                const pendingCount = notice.receipts.filter((r) => r.status === 'PENDING').length;
                const ackPct =
                  notice.receipts.length > 0
                    ? Math.round((ackCount / notice.receipts.length) * 100)
                    : 0;
                const timelineOpen = Boolean(expandedTimelineIds[notice.id]);
                const draftStatus = draftStatusByNotice[notice.id] ?? notice.status;
                const draftNote = draftNoteByNotice[notice.id] ?? '';

                return (
                  <article
                    key={notice.id}
                    data-testid={`agency-notice-card-${notice.noticeCode}`}
                    className="overflow-hidden rounded-xl border border-slate-200 bg-white"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-200 bg-slate-50 px-5 py-3.5">
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-xs font-semibold tabular-nums text-slate-900">
                            {notice.noticeCode}
                          </span>
                          <span
                            className={`rounded border px-2 py-0.5 font-mono text-[10px] font-semibold uppercase ${getBurnSeverityTone(
                              notice.severity
                            )}`}
                          >
                            {notice.severity}
                          </span>
                          <span
                            className={`rounded border px-2 py-0.5 font-mono text-[10px] font-semibold uppercase ${getBurnStatusTone(
                              notice.status
                            )}`}
                          >
                            {formatStatusLabel(notice.status)}
                          </span>
                          {notice.linkedInternalNoticeCode && (
                            <span className="inline-flex items-center gap-1 rounded border border-blue-200 bg-blue-50 px-2 py-0.5 font-mono text-[10px] font-semibold text-blue-800">
                              <Link2 className="h-2.5 w-2.5" aria-hidden="true" />
                              {notice.linkedInternalNoticeCode}
                            </span>
                          )}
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
                            Issuer: <strong className="text-slate-800">{notice.issuerName}</strong>
                          </span>
                          <span>
                            Reason: <strong className="text-slate-800">{formatReasonLabel(notice.reason)}</strong>
                          </span>
                          <span className="font-mono tabular-nums text-slate-500">
                            Effective {notice.effectiveDate} · Due {notice.reviewDueDate}
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center gap-1 pt-0.5">
                          {deriveAgencyNoticeTags(notice, todayIso).map((tag) => {
                            const active = selectedTags.includes(tag);
                            const priority = isPriorityAgencyNoticeTag(tag);
                            const tone = active
                              ? priority
                                ? 'border-red-700 bg-red-700 text-white'
                                : 'border-blue-700 bg-blue-700 text-white'
                              : 'border-slate-200 bg-white text-slate-600 hover:border-blue-300 hover:text-blue-800';
                            return (
                              <button
                                key={tag}
                                type="button"
                                aria-pressed={active}
                                title={`Filter notices tagged #${formatAgencyNoticeTagLabel(tag)}`}
                                onClick={() => toggleTagFilter(tag)}
                                className={`rounded border px-1.5 py-0.5 font-mono text-[10px] font-medium transition-colors ${tone}`}
                              >
                                #{formatAgencyNoticeTagLabel(tag)}
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleDownloadPdf(notice)}
                          disabled={exportingPdfId === notice.id}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-1.5 text-xs font-medium text-blue-800 hover:bg-blue-100 disabled:opacity-60"
                        >
                          {exportingPdfId === notice.id ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <FileText className="h-3.5 w-3.5" />
                          )}
                          <span>PDF Bulletin</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleCopyMarkdown(notice)}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                        >
                          {copiedId === notice.id ? (
                            <Check className="h-3.5 w-3.5 text-emerald-600" />
                          ) : (
                            <Copy className="h-3.5 w-3.5" />
                          )}
                          <span>{copiedId === notice.id ? 'Copied' : 'Copy MD'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDownloadMarkdown(notice)}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                        >
                          <Download className="h-3.5 w-3.5" />
                          <span>.md</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleCrossLog(notice)}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                        >
                          <Plus className="h-3.5 w-3.5" />
                          <span>Cross-Log</span>
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            onBriefCore(
                              `Review partner agency burn notice ${notice.noticeCode} ("${notice.title}", Severity: ${notice.severity}, Recipients: ${notice.receipts.map((r) => r.agencyAcronym).join(', ')}). Recommend plain-language FCC follow-up and acknowledgment escalation steps.`
                            )
                          }
                          className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-2.5 py-1.5 text-xs font-medium text-white hover:bg-slate-800"
                        >
                          <Send className="h-3 w-3" />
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
                          <div className="break-words font-mono text-xs text-slate-900">
                            {notice.targetRef}
                          </div>
                        </div>
                        <div className="space-y-1">
                          <div className="text-[11px] font-medium uppercase tracking-wide text-slate-500">
                            Distribution Channel
                          </div>
                          <div className="text-xs text-slate-800">{notice.distributionChannel}</div>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                        <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                          <div className="text-[11px] font-medium text-slate-500">
                            Plain-Language Agency Summary
                          </div>
                          <p className="mt-1 text-xs leading-relaxed text-slate-800">
                            {notice.summary}
                          </p>
                        </div>
                        <div className="rounded-lg border border-blue-200 bg-blue-50/60 p-3">
                          <div className="text-[11px] font-medium text-blue-800">
                            Required Partner Agency Action
                          </div>
                          <p className="mt-1 text-xs leading-relaxed text-slate-900">
                            {notice.requiredAction}
                          </p>
                        </div>
                      </div>

                      {/* Recipient Agency Receipt Ledger */}
                      <div className="space-y-2.5 rounded-lg border border-slate-200 bg-slate-50/60 p-3.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="space-y-1">
                            <div className="text-xs font-semibold text-slate-900">
                              Partner Agency Receipt Ledger ({ackCount}/{notice.receipts.length}{' '}
                              acknowledged · {ackPct}%)
                            </div>
                            <div className="h-1.5 w-48 overflow-hidden rounded-full bg-slate-200">
                              <div
                                className="h-full rounded-full bg-emerald-600 transition-all"
                                style={{ width: `${ackPct}%` }}
                              />
                            </div>
                          </div>
                          {pendingCount > 0 && (
                            <button
                              type="button"
                              onClick={() => handleMarkAllSent(notice)}
                              className="inline-flex items-center gap-1.5 rounded-lg border border-blue-200 bg-white px-2.5 py-1 text-[11px] font-medium text-blue-800 hover:bg-blue-50"
                            >
                              <Send className="h-3 w-3" />
                              <span>Mark {pendingCount} Pending as Sent</span>
                            </button>
                          )}
                        </div>

                        <div className="divide-y divide-slate-200 rounded-lg border border-slate-200 bg-white">
                          {notice.receipts.map((receipt) => {
                            const noteKey = `${notice.id}:${receipt.agencyId}`;
                            return (
                              <div
                                key={receipt.agencyId}
                                className="flex flex-col gap-2.5 p-3 lg:flex-row lg:items-center lg:justify-between"
                              >
                                <div className="min-w-0 flex-1">
                                  <div className="flex flex-wrap items-center gap-2">
                                    <span className="font-mono text-xs font-semibold text-slate-900">
                                      {receipt.agencyAcronym}
                                    </span>
                                    <span
                                      className={`rounded border px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase ${getAgencyDeliveryTone(
                                        receipt.status
                                      )}`}
                                    >
                                      {receipt.status}
                                    </span>
                                    <span className="truncate text-[11px] text-slate-500">
                                      {receipt.agencyName}
                                    </span>
                                  </div>
                                  <p className="mt-1 text-[11px] text-slate-600">
                                    {receipt.liaisonNote}{' '}
                                    <span className="font-mono text-[10px] text-slate-400">
                                      ({receipt.updatedAtIso.slice(0, 10)})
                                    </span>
                                  </p>
                                </div>
                                <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                                  <input
                                    type="text"
                                    value={receiptNotes[noteKey] ?? ''}
                                    onChange={(e) =>
                                      setReceiptNotes((prev) => ({
                                        ...prev,
                                        [noteKey]: e.target.value,
                                      }))
                                    }
                                    placeholder="Liaison note..."
                                    aria-label={`Receipt note for ${receipt.agencyAcronym}`}
                                    className="w-36 rounded-md border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:bg-white focus:outline-none"
                                  />
                                  {AGENCY_DELIVERY_STATUS_OPTIONS.filter(
                                    (o) => o.value !== 'PENDING'
                                  ).map((opt) => (
                                    <button
                                      key={opt.value}
                                      type="button"
                                      disabled={receipt.status === opt.value}
                                      onClick={() =>
                                        handleReceiptUpdate(notice, receipt.agencyId, opt.value)
                                      }
                                      className={`rounded-md border px-2 py-1 text-[10px] font-medium transition-colors ${
                                        receipt.status === opt.value
                                          ? 'border-slate-900 bg-slate-900 text-white cursor-default'
                                          : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                                      }`}
                                    >
                                      {opt.label}
                                    </button>
                                  ))}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>

                      {/* Notice Lifecycle Transition */}
                      <div className="flex flex-col gap-2 rounded-lg border border-slate-200 bg-slate-50 p-3 sm:flex-row sm:items-center">
                        <label
                          htmlFor={`abn-status-${notice.id}`}
                          className="shrink-0 text-[11px] font-medium text-slate-600"
                        >
                          Notice status:
                        </label>
                        <select
                          id={`abn-status-${notice.id}`}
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
                          placeholder="Optional transition note..."
                          aria-label={`Transition note for ${notice.noticeCode}`}
                          className="flex-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none"
                        />
                        <button
                          type="button"
                          onClick={() => handleApplyNoticeStatus(notice)}
                          disabled={draftStatus === notice.status && !draftNote.trim()}
                          className="shrink-0 rounded-lg bg-blue-700 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-blue-800 disabled:cursor-not-allowed disabled:opacity-50"
                        >
                          Apply
                        </button>
                      </div>

                      {/* Footer Digest & Timeline */}
                      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2">
                        <button
                          type="button"
                          aria-expanded={timelineOpen}
                          onClick={() =>
                            setExpandedTimelineIds((prev) => ({
                              ...prev,
                              [notice.id]: !prev[notice.id],
                            }))
                          }
                          className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-900"
                        >
                          {timelineOpen ? (
                            <ChevronUp className="h-3.5 w-3.5" />
                          ) : (
                            <ChevronDown className="h-3.5 w-3.5" />
                          )}
                          <span>
                            Audit Timeline ({notice.timeline.length}{' '}
                            {notice.timeline.length === 1 ? 'event' : 'events'})
                          </span>
                        </button>
                        <span className="font-mono text-[11px] text-slate-500">
                          Digest: <span className="text-slate-800">{notice.integrityHash}</span>
                        </span>
                      </div>

                      {timelineOpen && (
                        <ol className="space-y-2 border-l-2 border-slate-200 pl-4">
                          {notice.timeline.map((evt) => (
                            <li key={evt.id} className="text-xs text-slate-700">
                              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 font-mono text-[11px] text-slate-500">
                                <span>{evt.timestampIso.slice(0, 19).replace('T', ' ')}Z</span>
                                <span className="font-semibold text-slate-800">{evt.action}</span>
                                {evt.fromStatus && evt.toStatus && (
                                  <span>
                                    {evt.fromStatus} → {evt.toStatus}
                                  </span>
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
                  </article>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* BUILDER */}
      {subView === 'builder' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-5">
          <form
            onSubmit={handleCreateAgencyNotice}
            className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 lg:col-span-3"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
              <div>
                <h3 className="font-display text-sm font-semibold text-slate-900">
                  Build Partner Agency Burn Notice
                </h3>
                <p className="text-[11px] text-slate-500">
                  Next code:{' '}
                  <span className="font-mono font-semibold text-slate-800">{nextCodePreview}</span>
                </p>
              </div>
              <select
                aria-label="Quick-fill from internal notice or dispatch"
                defaultValue=""
                onChange={(e) => {
                  handleQuickFillSource(e.target.value);
                  e.target.value = '';
                }}
                className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-700 focus:border-blue-600 focus:bg-white focus:outline-none"
              >
                <option value="">Import from ledger...</option>
                {internalNotices.length > 0 && (
                  <optgroup label="Internal Burn Notices">
                    {internalNotices.map((n) => (
                      <option key={n.id} value={`internal:${n.id}`}>
                        {n.noticeCode} — {n.title.slice(0, 36)}
                      </option>
                    ))}
                  </optgroup>
                )}
                {dispatches.length > 0 && (
                  <optgroup label="Neural GovComm Dispatches">
                    {dispatches.slice(0, 8).map((d) => (
                      <option key={d.id} value={`dispatch:${d.id}`}>
                        {d.dispatchId} — {d.subject.slice(0, 36)}
                      </option>
                    ))}
                  </optgroup>
                )}
              </select>
            </div>

            {/* Templates */}
            <div className="space-y-1.5">
              <div className="text-[11px] font-medium text-slate-600">Advisory Templates</div>
              <div className="flex flex-wrap gap-1.5">
                {AGENCY_BURN_NOTICE_TEMPLATES.map((tpl) => (
                  <button
                    key={tpl.id}
                    type="button"
                    onClick={() => applyTemplate(tpl)}
                    className="rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-medium text-slate-700 transition-colors hover:border-blue-300 hover:bg-blue-50 hover:text-blue-900"
                  >
                    {tpl.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Recipients Multi-Select */}
            <div className="space-y-2 rounded-lg border border-slate-200 bg-slate-50/70 p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-medium text-slate-800">
                  Recipient Partner Agencies ({formRecipientIds.length}/{activeAgencies.length}{' '}
                  active)
                </span>
                <div className="flex flex-wrap items-center gap-2 text-[11px]">
                  <button
                    type="button"
                    onClick={() => setFormRecipientIds(activeAgencies.map((a) => a.id))}
                    className="font-semibold text-blue-700 hover:underline"
                  >
                    All Active
                  </button>
                  {AGENCY_JURISDICTION_OPTIONS.map((j) => (
                    <button
                      key={j.value}
                      type="button"
                      onClick={() => selectJurisdictionRecipients(j.value)}
                      className="text-slate-600 hover:text-slate-900 hover:underline"
                    >
                      {j.label.split(' ')[0]}
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() => setFormRecipientIds([])}
                    className="font-medium text-slate-500 hover:text-slate-800"
                  >
                    Clear
                  </button>
                </div>
              </div>
              <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                {agencies.map((ag) => {
                  const checked = formRecipientIds.includes(ag.id);
                  const disabled = ag.status !== 'ACTIVE';
                  return (
                    <label
                      key={ag.id}
                      className={`flex cursor-pointer items-start gap-2 rounded-md border px-2.5 py-2 text-xs transition-colors ${
                        disabled
                          ? 'cursor-not-allowed border-slate-200 bg-slate-100 text-slate-400'
                          : checked
                            ? 'border-blue-300 bg-blue-50 text-slate-900'
                            : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        disabled={disabled}
                        onChange={() => toggleRecipientAgency(ag.id)}
                        className="mt-0.5 h-3.5 w-3.5 rounded border-slate-300 text-blue-700"
                      />
                      <span className="min-w-0">
                        <span className="block font-mono text-[11px] font-semibold">
                          {ag.acronym}{' '}
                          {disabled && <span className="font-normal">({ag.status})</span>}
                        </span>
                        <span className="block truncate text-[10px] text-slate-500">
                          {ag.division}
                        </span>
                      </span>
                    </label>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <label htmlFor="abn-issuer" className="block text-xs font-medium text-slate-700">
                  Authorized Issuer
                </label>
                <select
                  id="abn-issuer"
                  value={formIssuerId}
                  onChange={(e) => setFormIssuerId(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 focus:border-blue-600 focus:bg-white focus:outline-none"
                >
                  {issuers.map((iss) => (
                    <option key={iss.id} value={iss.id} disabled={iss.status !== 'ACTIVE'}>
                      {iss.name} ({iss.status})
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1.5">
                <label htmlFor="abn-channel" className="block text-xs font-medium text-slate-700">
                  Distribution Channel
                </label>
                <select
                  id="abn-channel"
                  value={formChannel}
                  onChange={(e) => setFormChannel(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 focus:border-blue-600 focus:bg-white focus:outline-none"
                >
                  {AGENCY_DISTRIBUTION_CHANNELS.map((ch) => (
                    <option key={ch} value={ch}>
                      {ch}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="abn-title" className="block text-xs font-medium text-slate-700">
                Agency Notice Title
              </label>
              <input
                id="abn-title"
                type="text"
                value={formTitle}
                onChange={(e) => setFormTitle(e.target.value)}
                placeholder="e.g., Quarantine Spoofed Bulletin Claiming JB-EG Authority"
                className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:bg-white focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div className="space-y-1.5">
                <label htmlFor="abn-severity" className="block text-xs font-medium text-slate-700">
                  Severity
                </label>
                <select
                  id="abn-severity"
                  value={formSeverity}
                  onChange={(e) => setFormSeverity(e.target.value as BurnNoticeSeverity)}
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 focus:border-blue-600 focus:bg-white focus:outline-none"
                >
                  {BURN_NOTICE_SEVERITY_OPTIONS.map((o) => (
                    <option key={o.value} value={o.value}>
                      {o.label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1.5">
                <label htmlFor="abn-target-type" className="block text-xs font-medium text-slate-700">
                  Target Type
                </label>
                <select
                  id="abn-target-type"
                  value={formTargetType}
                  onChange={(e) => setFormTargetType(e.target.value as BurnNoticeTargetType)}
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 focus:border-blue-600 focus:bg-white focus:outline-none"
                >
                  {BURN_NOTICE_TARGET_OPTIONS.map((o) => (
                    <option key={o.value} value={o.value}>
                      {o.label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1.5">
                <label htmlFor="abn-reason" className="block text-xs font-medium text-slate-700">
                  Reason
                </label>
                <select
                  id="abn-reason"
                  value={formReason}
                  onChange={(e) => setFormReason(e.target.value as BurnNoticeReason)}
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 focus:border-blue-600 focus:bg-white focus:outline-none"
                >
                  {BURN_NOTICE_REASON_OPTIONS.map((o) => (
                    <option key={o.value} value={o.value}>
                      {o.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div className="space-y-1.5">
                <label htmlFor="abn-target-ref" className="block text-xs font-medium text-slate-700">
                  Target Reference
                </label>
                <input
                  id="abn-target-ref"
                  type="text"
                  value={formTargetRef}
                  onChange={(e) => setFormTargetRef(e.target.value)}
                  placeholder="ID, PDF, or channel"
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:bg-white focus:outline-none"
                />
              </div>
              <div className="space-y-1.5">
                <label htmlFor="abn-effective" className="block text-xs font-medium text-slate-700">
                  Effective Date
                </label>
                <input
                  id="abn-effective"
                  type="date"
                  value={formEffectiveDate}
                  onChange={(e) => setFormEffectiveDate(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 focus:border-blue-600 focus:bg-white focus:outline-none"
                />
              </div>
              <div className="space-y-1.5">
                <label htmlFor="abn-due" className="block text-xs font-medium text-slate-700">
                  Review Due Date
                </label>
                <input
                  id="abn-due"
                  type="date"
                  value={formReviewDueDate}
                  onChange={(e) => setFormReviewDueDate(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 focus:border-blue-600 focus:bg-white focus:outline-none"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="abn-summary" className="block text-xs font-medium text-slate-700">
                Plain-Language Summary
              </label>
              <textarea
                id="abn-summary"
                rows={3}
                value={formSummary}
                onChange={(e) => setFormSummary(e.target.value)}
                placeholder="State clearly what partner agencies need to know and why the target is untrusted or superseded."
                className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:bg-white focus:outline-none"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="abn-action" className="block text-xs font-medium text-slate-700">
                Required Partner Agency Action
              </label>
              <textarea
                id="abn-action"
                rows={2}
                value={formRequiredAction}
                onChange={(e) => setFormRequiredAction(e.target.value)}
                placeholder="Specify the exact step recipient liaisons should take immediately."
                className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:bg-white focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div className="space-y-1.5">
                <label htmlFor="abn-linked" className="block text-xs font-medium text-slate-700">
                  Linked Internal Notice (Optional)
                </label>
                <input
                  id="abn-linked"
                  type="text"
                  value={formLinkedInternalCode}
                  onChange={(e) => setFormLinkedInternalCode(e.target.value)}
                  placeholder="e.g., BN-2026-001"
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:bg-white focus:outline-none"
                />
              </div>
              <div className="space-y-1.5">
                <label htmlFor="abn-tags" className="block text-xs font-medium text-slate-700">
                  Compliance Tags (Optional)
                </label>
                <input
                  id="abn-tags"
                  type="text"
                  value={formTags}
                  onChange={(e) => setFormTags(e.target.value)}
                  placeholder="e.g., pub-4557, cjis, audit"
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:bg-white focus:outline-none"
                />
              </div>
              <div className="space-y-1.5">
                <label htmlFor="abn-note" className="block text-xs font-medium text-slate-700">
                  Initial Audit Note (Optional)
                </label>
                <input
                  id="abn-note"
                  type="text"
                  value={formInitialNote}
                  onChange={(e) => setFormInitialNote(e.target.value)}
                  placeholder="e.g., Prepared for partner liaison review"
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:bg-white focus:outline-none"
                />
              </div>
            </div>

            {builderError && (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700"
              >
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                <span>{builderError}</span>
              </div>
            )}

            {lastCreated && (
              <div
                role="status"
                className="space-y-1.5 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-900"
              >
                <div className="flex items-center gap-2 font-medium">
                  <CheckCircle2 className="h-4 w-4 shrink-0" />
                  <span>
                    Built {lastCreated.noticeCode} for {lastCreated.receipts.length} agency
                    recipient(s).
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setSubView('tracker')}
                  className="font-medium underline"
                >
                  Open in Agency Notice Tracker
                </button>
              </div>
            )}

            <div className="flex justify-end pt-1">
              <button
                type="submit"
                disabled={activeIssuers.length === 0 || activeAgencies.length === 0}
                className="inline-flex items-center gap-2 rounded-lg bg-blue-700 px-5 py-2 text-xs font-medium text-white hover:bg-blue-800 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <ShieldAlert className="h-3.5 w-3.5" />
                <span>Build Agency Burn Notice</span>
              </button>
            </div>
          </form>

          {/* Preview */}
          <aside className="space-y-4 lg:col-span-2">
            <section className="space-y-3 rounded-xl border border-slate-200 bg-white p-5">
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-display text-sm font-semibold text-slate-900">
                  Agency Packet Preview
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
                  <dt className="text-[11px] font-medium text-slate-500">Code &amp; Schedule</dt>
                  <dd className="mt-0.5 font-mono text-[11px] text-slate-900">
                    {nextCodePreview} · Eff {formEffectiveDate} · Due {formReviewDueDate}
                  </dd>
                </div>
                <div className="border-b border-slate-100 pb-2">
                  <dt className="text-[11px] font-medium text-slate-500">Issuer Authority</dt>
                  <dd className="mt-0.5 text-slate-900">
                    {selectedIssuer ? `${selectedIssuer.name} — ${selectedIssuer.unit}` : '—'}
                  </dd>
                </div>
                <div className="border-b border-slate-100 pb-2">
                  <dt className="text-[11px] font-medium text-slate-500">
                    Recipients ({selectedRecipientAgencies.length})
                  </dt>
                  <dd className="mt-1 flex flex-wrap gap-1">
                    {selectedRecipientAgencies.length === 0 ? (
                      <span className="text-slate-400">Select one or more agencies</span>
                    ) : (
                      selectedRecipientAgencies.map((a) => (
                        <span
                          key={a.id}
                          className="rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-slate-800"
                        >
                          {a.acronym}
                        </span>
                      ))
                    )}
                  </dd>
                </div>
                <div className="border-b border-slate-100 pb-2">
                  <dt className="text-[11px] font-medium text-slate-500">Title &amp; Target</dt>
                  <dd className="mt-0.5 text-slate-900">
                    {formTitle.trim() || 'Untitled Agency Burn Notice'}
                    <div className="mt-0.5 font-mono text-[11px] text-slate-500">
                      {formatTargetLabel(formTargetType)}: {formTargetRef.trim() || '—'}
                    </div>
                  </dd>
                </div>
                <div>
                  <dt className="text-[11px] font-medium text-slate-500">Required Action</dt>
                  <dd className="mt-0.5 text-slate-800">
                    {formRequiredAction.trim() || 'Specify immediate partner agency action.'}
                  </dd>
                </div>
              </dl>
            </section>
          </aside>
        </div>
      )}

      {/* PARTNER AGENCY REGISTRY */}
      {subView === 'agencies' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-5">
          <section className="space-y-3 lg:col-span-3">
            <h3 className="font-display text-sm font-semibold text-slate-900">
              Registered Partner Agencies ({agencies.length})
            </h3>
            <div className="space-y-3">
              {agencies.map((ag) => {
                const count = noticeCountByAgency.get(ag.id) ?? 0;
                return (
                  <article
                    key={ag.id}
                    data-testid={`agency-partner-card-${ag.acronym}`}
                    className="space-y-3 rounded-xl border border-slate-200 bg-white p-4"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-xs font-semibold text-slate-900">
                            {ag.acronym}
                          </span>
                          <span
                            className={`rounded border px-2 py-0.5 font-mono text-[10px] font-semibold uppercase ${getAgencyStatusTone(
                              ag.status
                            )}`}
                          >
                            {ag.status}
                          </span>
                          <span className="rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[10px] font-medium text-slate-600">
                            {formatJurisdictionLabel(ag.jurisdiction)}
                          </span>
                        </div>
                        <h4 className="font-display text-sm font-semibold text-slate-900">
                          {ag.name}
                        </h4>
                        <div className="text-xs text-slate-700">{ag.division}</div>
                        <div className="text-[11px] text-slate-500">
                          Liaison: {ag.liaisonName} · Channel: {ag.contactChannel}
                        </div>
                        {ag.notes && (
                          <div className="text-[11px] text-slate-500">{ag.notes}</div>
                        )}
                      </div>
                      <div className="shrink-0 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-center">
                        <div className="font-mono text-lg font-semibold tabular-nums text-slate-900">
                          {count}
                        </div>
                        <div className="text-[10px] text-slate-500">Notices</div>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3">
                      <span className="text-[11px] text-slate-500">
                        {ag.status === 'ACTIVE'
                          ? 'Eligible to receive new agency burn notices.'
                          : 'Excluded from new notice distribution.'}
                      </span>
                      <div className="flex flex-wrap gap-1.5">
                        {(['ACTIVE', 'PAUSED', 'OFFBOARDED'] as const).map((status) => (
                          <button
                            key={status}
                            type="button"
                            disabled={ag.status === status}
                            onClick={() => onUpdateAgencyStatus(ag.id, status)}
                            className={`rounded-lg border px-2.5 py-1 text-[11px] font-medium transition-colors ${
                              ag.status === status
                                ? 'border-slate-900 bg-slate-900 text-white cursor-default'
                                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                            }`}
                          >
                            {status === 'ACTIVE'
                              ? 'Active'
                              : status === 'PAUSED'
                                ? 'Pause'
                                : 'Offboard'}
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
            onSubmit={handleAddAgencySubmit}
            className="h-fit space-y-3.5 rounded-xl border border-slate-200 bg-white p-5 lg:col-span-2"
          >
            <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
              <Building2 className="h-4 w-4 text-blue-700" />
              <h3 className="font-display text-sm font-semibold text-slate-900">
                Register Partner Agency
              </h3>
            </div>

            <div className="space-y-1">
              <label htmlFor="ag-name" className="block text-xs font-medium text-slate-700">
                Agency Name
              </label>
              <input
                id="ag-name"
                type="text"
                value={newAgencyName}
                onChange={(e) => setNewAgencyName(e.target.value)}
                placeholder="e.g., Travis County Sheriff's Office"
                className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 focus:border-blue-600 focus:bg-white focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <label htmlFor="ag-acronym" className="block text-xs font-medium text-slate-700">
                  Acronym
                </label>
                <input
                  id="ag-acronym"
                  type="text"
                  value={newAgencyAcronym}
                  onChange={(e) => setNewAgencyAcronym(e.target.value)}
                  placeholder="e.g., TCSO"
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-xs text-slate-900 focus:border-blue-600 focus:bg-white focus:outline-none"
                />
              </div>
              <div className="space-y-1">
                <label
                  htmlFor="ag-jurisdiction"
                  className="block text-xs font-medium text-slate-700"
                >
                  Jurisdiction
                </label>
                <select
                  id="ag-jurisdiction"
                  value={newAgencyJurisdiction}
                  onChange={(e) => setNewAgencyJurisdiction(e.target.value as AgencyJurisdiction)}
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2 text-xs text-slate-900 focus:border-blue-600 focus:bg-white focus:outline-none"
                >
                  {AGENCY_JURISDICTION_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="space-y-1">
              <label htmlFor="ag-division" className="block text-xs font-medium text-slate-700">
                Division / Office
              </label>
              <input
                id="ag-division"
                type="text"
                value={newAgencyDivision}
                onChange={(e) => setNewAgencyDivision(e.target.value)}
                placeholder="e.g., Records & Training Liaison"
                className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 focus:border-blue-600 focus:bg-white focus:outline-none"
              />
            </div>

            <div className="space-y-1">
              <label htmlFor="ag-liaison" className="block text-xs font-medium text-slate-700">
                Liaison / Desk (Optional)
              </label>
              <input
                id="ag-liaison"
                type="text"
                value={newAgencyLiaison}
                onChange={(e) => setNewAgencyLiaison(e.target.value)}
                placeholder="e.g., Duty Officer"
                className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 focus:border-blue-600 focus:bg-white focus:outline-none"
              />
            </div>

            <div className="space-y-1">
              <label htmlFor="ag-channel" className="block text-xs font-medium text-slate-700">
                Preferred Channel (Optional)
              </label>
              <input
                id="ag-channel"
                type="text"
                value={newAgencyChannel}
                onChange={(e) => setNewAgencyChannel(e.target.value)}
                placeholder="e.g., Signed PDF + Plain-Text Transcript"
                className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 focus:border-blue-600 focus:bg-white focus:outline-none"
              />
            </div>

            <div className="space-y-1">
              <label htmlFor="ag-notes" className="block text-xs font-medium text-slate-700">
                Notes (Optional)
              </label>
              <input
                id="ag-notes"
                type="text"
                value={newAgencyNotes}
                onChange={(e) => setNewAgencyNotes(e.target.value)}
                placeholder="e.g., Unclassified training coordination"
                className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 focus:border-blue-600 focus:bg-white focus:outline-none"
              />
            </div>

            {agencyFormError && (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700"
              >
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                <span>{agencyFormError}</span>
              </div>
            )}
            {agencyFormSuccess && (
              <div
                role="status"
                className="flex items-start gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800"
              >
                <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                <span>{agencyFormSuccess}</span>
              </div>
            )}

            <button
              type="submit"
              className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-slate-900 px-4 py-2 text-xs font-medium text-white hover:bg-slate-800"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Register Partner Agency</span>
            </button>
          </form>
        </div>
      )}
    </div>
  );
};
