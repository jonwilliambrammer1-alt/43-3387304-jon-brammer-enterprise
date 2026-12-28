import {
  BurnNoticeIssuer,
  BurnNoticeReason,
  BurnNoticeRecord,
  BurnNoticeSeverity,
  BurnNoticeStatus,
  BurnNoticeTargetType,
} from '../types';

export const BURN_NOTICE_SEVERITY_OPTIONS: Array<{
  value: BurnNoticeSeverity;
  label: string;
  description: string;
}> = [
  {
    value: 'CRITICAL',
    label: 'Critical',
    description: 'Immediate quarantine — stop reliance or distribution immediately.',
  },
  {
    value: 'HIGH',
    label: 'High',
    description: 'Urgent hold — verify replacement or complete remediation before use.',
  },
  {
    value: 'ADVISORY',
    label: 'Advisory',
    description: 'Informational deprecation — transition references to current authority.',
  },
];

export const BURN_NOTICE_STATUS_OPTIONS: Array<{
  value: BurnNoticeStatus;
  label: string;
}> = [
  { value: 'ACTIVE', label: 'Active' },
  { value: 'UNDER_REVIEW', label: 'Under Review' },
  { value: 'CONTAINED', label: 'Contained' },
  { value: 'RESCINDED', label: 'Rescinded' },
  { value: 'ARCHIVED', label: 'Archived' },
];

export const BURN_NOTICE_TARGET_OPTIONS: Array<{
  value: BurnNoticeTargetType;
  label: string;
}> = [
  { value: 'dispatch', label: 'GovComm Dispatch' },
  { value: 'credential', label: 'Credential / Certificate' },
  { value: 'document', label: 'Document / PDF Notice' },
  { value: 'channel', label: 'Communication Channel' },
  { value: 'external-source', label: 'External AI / Web Source' },
  { value: 'key-epoch', label: 'Key Epoch / Signature' },
  { value: 'entity-notice', label: 'Entity / Tax Filing' },
];

export const BURN_NOTICE_REASON_OPTIONS: Array<{
  value: BurnNoticeReason;
  label: string;
}> = [
  { value: 'compromised', label: 'Compromised / Exposed' },
  { value: 'superseded', label: 'Superseded by Newer Version' },
  { value: 'revoked', label: 'Revoked / Withdrawn' },
  { value: 'spoofed', label: 'Fraudulent / Spoofed Origin' },
  { value: 'unverified-source', label: 'Unverified / Incomplete Source' },
  { value: 'expired', label: 'Expired / Out of Compliance' },
];

export const INITIAL_BURN_ISSUERS: BurnNoticeIssuer[] = [
  {
    id: 'iss-exec-director',
    name: 'JON WILLIAM BRAMMER',
    role: 'Executive Director & Primary Officer',
    unit: 'Office of the Executive Director',
    authorityBasis: 'IRS Notice CP575E · EIN 43-3387304 · Name Control JONB',
    contactRef: '3801 South First St, Austin, TX 78704',
    status: 'ACTIVE',
    createdAtIso: '2026-12-09T12:00:00.000Z',
  },
  {
    id: 'iss-infosec-desk',
    name: 'Information Security & Boundary Desk',
    role: 'Security & Data Protection Issuer',
    unit: 'JB-EG Security & CJIS-Aligned Oversight',
    authorityBasis: 'RAKK7UK · IRS Pub 4557 · Public NIST SP 800-53',
    contactRef: 'Enclave Policy Desk (Unclassified Boundary)',
    status: 'ACTIVE',
    createdAtIso: '2026-12-10T09:00:00.000Z',
  },
  {
    id: 'iss-comm-coml',
    name: 'Communications & Alerting Officer',
    role: 'FCC Plain-Language & ICS-205 Issuer',
    unit: 'JB-EG Communications Unit (COML)',
    authorityBasis: 'JDHDD0K · 9FR4VNK · N96L8TK · PKK17UK',
    contactRef: 'Neural GovComm & FCC Strategy Desk',
    status: 'ACTIVE',
    createdAtIso: '2026-12-12T15:30:00.000Z',
  },
];

export function computeDeterministicDigest(payload: string): string {
  // Lightweight synchronous FNV-1a double-width hex digest for deterministic local fingerprints
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < payload.length; i++) {
    const ch = payload.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= ch + (i & 0xff);
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  const partA = (h1 >>> 0).toString(16).padStart(8, '0');
  const partB = (h2 >>> 0).toString(16).padStart(8, '0');
  const partC = ((h1 ^ h2) >>> 0).toString(16).padStart(8, '0');
  const partD = ((Math.imul(h1, 31) + h2) >>> 0).toString(16).padStart(8, '0');
  return `bn-sig-${partA}${partB}${partC}${partD}`;
}

function buildSeedNotice(
  params: Omit<BurnNoticeRecord, 'integrityHash' | 'timeline'> & {
    note: string;
  }
): BurnNoticeRecord {
  const { note, ...rest } = params;
  const integrityHash = computeDeterministicDigest(
    `${rest.noticeCode}|${rest.issuerId}|${rest.targetRef}|${rest.severity}|${rest.issuedAtIso}|${rest.summary}`
  );
  return {
    ...rest,
    integrityHash,
    timeline: [
      {
        id: `evt-${rest.id}-init`,
        timestampIso: rest.issuedAtIso,
        actor: `${rest.issuerName} (${rest.issuerUnit})`,
        action: 'ISSUED',
        toStatus: rest.status,
        note,
      },
    ],
  };
}

export const INITIAL_BURN_NOTICES: BurnNoticeRecord[] = [
  buildSeedNotice({
    id: 'bn-seed-001',
    noticeCode: 'BN-2026-001',
    title: 'Hold Citations on 3 Incomplete Edovo Criminal Justice Modules',
    severity: 'HIGH',
    status: 'ACTIVE',
    targetType: 'credential',
    targetRef: '_certificates6975734814639240309__1__183f8149.pdf (pp. 9, 10, 12)',
    reason: 'unverified-source',
    issuerId: 'iss-exec-director',
    issuerName: 'JON WILLIAM BRAMMER',
    issuerUnit: 'Office of the Executive Director',
    affectedScope: 'Capability Statements, Grant Proposals, External Briefs',
    summary:
      'Criminal Process: The Basics, In the Courtroom, and Blackstone’s Criminal Procedure are currently marked "Needs Improvement" and must not be cited as passed credentials.',
    requiredAction:
      'Exclude these three modules from passed-credential claims until retake certificates are uploaded and verified.',
    issuedAtIso: '2026-12-15T14:00:00.000Z',
    reviewDueDate: '2027-01-31',
    updatedAtIso: '2026-12-15T14:00:00.000Z',
    acknowledgedBy: ['Office of the Executive Director'],
    note: 'Baseline advisory issued from merged 94-page Master PDF audit.',
  }),
  buildSeedNotice({
    id: 'bn-seed-002',
    noticeCode: 'BN-2026-002',
    title: 'Quarantine Unapproved External AI Endpoints for Sensitive Records',
    severity: 'CRITICAL',
    status: 'UNDER_REVIEW',
    targetType: 'external-source',
    targetRef: 'Unapproved Public Commercial AI Prompts (IRS Pub 4557 / CJI Boundary)',
    reason: 'compromised',
    issuerId: 'iss-infosec-desk',
    issuerName: 'Information Security & Boundary Desk',
    issuerUnit: 'JB-EG Security & CJIS-Aligned Oversight',
    affectedScope: 'All Staff, Contractors, Tax Filings, Partner Agency Workflows',
    summary:
      'Do not paste unredacted taxpayer records, personal identifiers, or regulated criminal-justice information into unapproved external AI tools outside documented boundaries.',
    requiredAction:
      'Use only authorized boundary workflows, redact PII before external review, and log any suspected exposure immediately.',
    issuedAtIso: '2026-12-18T10:30:00.000Z',
    reviewDueDate: '2027-01-15',
    updatedAtIso: '2026-12-18T10:30:00.000Z',
    acknowledgedBy: ['Information Security & Boundary Desk'],
    note: 'Active boundary advisory aligned with public IRS Pub 4557 and FBI CJIS Security Policy guidance.',
  }),
  buildSeedNotice({
    id: 'bn-seed-003',
    noticeCode: 'BN-2026-003',
    title: 'Legacy Unauthenticated Plain-Email Bulletins Superseded',
    severity: 'ADVISORY',
    status: 'CONTAINED',
    targetType: 'channel',
    targetRef: 'Plain Unauthenticated Email Status Broadcasts',
    reason: 'superseded',
    issuerId: 'iss-comm-coml',
    issuerName: 'Communications & Alerting Officer',
    issuerUnit: 'JB-EG Communications Unit (COML)',
    affectedScope: 'Inter-Agency Updates, Internal Readiness Alerts',
    summary:
      'Unauthenticated plain-email status blasts are superseded by signed Neural GovComm dispatches formatted with FCC plain-language inverted-pyramid standards.',
    requiredAction:
      'Route official agency advisories through signed dispatches paired with plain-text transcripts and verified sender identity (EIN 43-3387304 / JONB).',
    issuedAtIso: '2026-12-20T08:15:00.000Z',
    reviewDueDate: '2027-03-01',
    updatedAtIso: '2026-12-20T08:15:00.000Z',
    acknowledgedBy: [
      'Communications & Alerting Officer',
      'Office of the Executive Director',
    ],
    note: 'Containment completed; legacy template retired in favor of FCC-aligned signed bulletins.',
  }),
];

export interface CreateBurnNoticeInput {
  title: string;
  severity: BurnNoticeSeverity;
  targetType: BurnNoticeTargetType;
  targetRef: string;
  reason: BurnNoticeReason;
  issuerId: string;
  affectedScope: string;
  summary: string;
  requiredAction: string;
  reviewDueDate: string;
  note?: string;
}

export interface CreateIssuerInput {
  name: string;
  role: string;
  unit: string;
  authorityBasis: string;
  contactRef: string;
}

export interface BurnNoticeFilters {
  query?: string;
  status?: BurnNoticeStatus | 'all';
  severity?: BurnNoticeSeverity | 'all';
  targetType?: BurnNoticeTargetType | 'all';
  issuerId?: string | 'all';
  onlyOverdue?: boolean;
  todayIso?: string;
}

export interface BurnNoticeMetrics {
  total: number;
  active: number;
  underReview: number;
  criticalOpen: number;
  containedOrRescinded: number;
  archived: number;
  overdueReview: number;
  totalAcknowledgments: number;
  activeIssuers: number;
}

export function generateNextNoticeCode(
  existing: BurnNoticeRecord[],
  year = new Date().getFullYear()
): string {
  const prefix = `BN-${year}-`;
  let maxSeq = 0;
  for (const notice of existing) {
    if (notice.noticeCode.startsWith(prefix)) {
      const seq = Number.parseInt(notice.noticeCode.slice(prefix.length), 10);
      if (Number.isFinite(seq) && seq > maxSeq) {
        maxSeq = seq;
      }
    }
  }
  return `${prefix}${String(maxSeq + 1).padStart(3, '0')}`;
}

export function validateIssuerInput(
  input: CreateIssuerInput,
  existing: BurnNoticeIssuer[]
): string | null {
  const name = input.name.trim();
  const role = input.role.trim();
  const unit = input.unit.trim();
  const authorityBasis = input.authorityBasis.trim();

  if (name.length < 2) return 'Issuer name must be at least 2 characters.';
  if (role.length < 2) return 'Issuer role or title is required.';
  if (unit.length < 2) return 'Issuing unit or office is required.';
  if (authorityBasis.length < 3) return 'Authority basis or reference code is required.';

  const duplicate = existing.some(
    (iss) =>
      iss.name.trim().toLowerCase() === name.toLowerCase() &&
      iss.unit.trim().toLowerCase() === unit.toLowerCase()
  );
  if (duplicate) {
    return 'An issuer with the same name and unit already exists in the registry.';
  }
  return null;
}

export function createBurnNoticeIssuer(
  input: CreateIssuerInput,
  nowIso = new Date().toISOString()
): BurnNoticeIssuer {
  return {
    id: `iss-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    name: input.name.trim(),
    role: input.role.trim(),
    unit: input.unit.trim(),
    authorityBasis: input.authorityBasis.trim(),
    contactRef: input.contactRef.trim() || 'Internal Registry Desk',
    status: 'ACTIVE',
    createdAtIso: nowIso,
  };
}

export function validateBurnNoticeInput(
  input: CreateBurnNoticeInput,
  issuers: BurnNoticeIssuer[]
): string | null {
  if (input.title.trim().length < 4) {
    return 'Notice title must be at least 4 characters.';
  }
  if (input.targetRef.trim().length < 2) {
    return 'Target reference (ID, document, credential, or channel) is required.';
  }
  if (input.summary.trim().length < 10) {
    return 'Provide a clear plain-language summary (at least 10 characters).';
  }
  if (input.requiredAction.trim().length < 6) {
    return 'Specify the required containment or action step.';
  }
  if (!input.reviewDueDate || !/^\d{4}-\d{2}-\d{2}$/.test(input.reviewDueDate)) {
    return 'Choose a valid review due date (YYYY-MM-DD).';
  }
  const issuer = issuers.find((i) => i.id === input.issuerId);
  if (!issuer) {
    return 'Select an authorized issuer from the Issuer Registry.';
  }
  if (issuer.status !== 'ACTIVE') {
    return `Issuer "${issuer.name}" is ${issuer.status.toLowerCase()} and cannot issue new burn notices.`;
  }
  return null;
}

export function createBurnNoticeRecord(
  input: CreateBurnNoticeInput,
  issuer: BurnNoticeIssuer,
  existing: BurnNoticeRecord[],
  nowIso = new Date().toISOString()
): BurnNoticeRecord {
  const year = Number.parseInt(nowIso.slice(0, 4), 10) || new Date().getFullYear();
  const noticeCode = generateNextNoticeCode(existing, year);
  const title = input.title.trim();
  const targetRef = input.targetRef.trim();
  const summary = input.summary.trim();
  const requiredAction = input.requiredAction.trim();
  const affectedScope = input.affectedScope.trim() || 'All JB-EG Workspaces & Active Partners';
  const integrityHash = computeDeterministicDigest(
    `${noticeCode}|${issuer.id}|${targetRef}|${input.severity}|${nowIso}|${summary}`
  );
  const actorLabel = `${issuer.name} (${issuer.unit})`;
  const id = `bn-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;

  return {
    id,
    noticeCode,
    title,
    severity: input.severity,
    status: 'ACTIVE',
    targetType: input.targetType,
    targetRef,
    reason: input.reason,
    issuerId: issuer.id,
    issuerName: issuer.name,
    issuerUnit: issuer.unit,
    affectedScope,
    summary,
    requiredAction,
    issuedAtIso: nowIso,
    reviewDueDate: input.reviewDueDate,
    updatedAtIso: nowIso,
    acknowledgedBy: [issuer.unit],
    integrityHash,
    timeline: [
      {
        id: `evt-${id}-issued`,
        timestampIso: nowIso,
        actor: actorLabel,
        action: 'ISSUED',
        toStatus: 'ACTIVE',
        note: input.note?.trim() || `Burn notice formally issued against "${targetRef}".`,
      },
    ],
  };
}

export function transitionBurnNoticeStatus(
  notice: BurnNoticeRecord,
  nextStatus: BurnNoticeStatus,
  actor: string,
  note: string,
  nowIso = new Date().toISOString()
): BurnNoticeRecord {
  if (notice.status === nextStatus && !note.trim()) {
    return notice;
  }
  const cleanActor = actor.trim() || 'Authorized Officer';
  const cleanNote =
    note.trim() || `Lifecycle status updated from ${notice.status} to ${nextStatus}.`;

  return {
    ...notice,
    status: nextStatus,
    updatedAtIso: nowIso,
    timeline: [
      {
        id: `evt-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        timestampIso: nowIso,
        actor: cleanActor,
        action: 'STATUS_CHANGED',
        fromStatus: notice.status,
        toStatus: nextStatus,
        note: cleanNote,
      },
      ...notice.timeline,
    ],
  };
}

export function acknowledgeBurnNotice(
  notice: BurnNoticeRecord,
  actor: string,
  note = '',
  nowIso = new Date().toISOString()
): BurnNoticeRecord {
  const cleanActor = actor.trim() || 'Operator Review (EIN 43-3387304)';
  const alreadyAcked = notice.acknowledgedBy.some(
    (entry) => entry.toLowerCase() === cleanActor.toLowerCase()
  );
  const nextAckList = alreadyAcked
    ? notice.acknowledgedBy
    : [...notice.acknowledgedBy, cleanActor];

  return {
    ...notice,
    acknowledgedBy: nextAckList,
    updatedAtIso: nowIso,
    timeline: [
      {
        id: `evt-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        timestampIso: nowIso,
        actor: cleanActor,
        action: 'ACKNOWLEDGED',
        toStatus: notice.status,
        note: note.trim() || `Acknowledged receipt and required action for ${notice.noticeCode}.`,
      },
      ...notice.timeline,
    ],
  };
}

export function isReviewOverdue(
  notice: BurnNoticeRecord,
  todayIso = new Date().toISOString().slice(0, 10)
): boolean {
  if (notice.status !== 'ACTIVE' && notice.status !== 'UNDER_REVIEW') {
    return false;
  }
  return Boolean(notice.reviewDueDate) && notice.reviewDueDate < todayIso;
}

export function filterBurnNotices(
  notices: BurnNoticeRecord[],
  filters: BurnNoticeFilters
): BurnNoticeRecord[] {
  const q = (filters.query ?? '').trim().toLowerCase();
  const todayIso = filters.todayIso ?? new Date().toISOString().slice(0, 10);

  return notices.filter((notice) => {
    if (filters.status && filters.status !== 'all' && notice.status !== filters.status) {
      return false;
    }
    if (filters.severity && filters.severity !== 'all' && notice.severity !== filters.severity) {
      return false;
    }
    if (
      filters.targetType &&
      filters.targetType !== 'all' &&
      notice.targetType !== filters.targetType
    ) {
      return false;
    }
    if (filters.issuerId && filters.issuerId !== 'all' && notice.issuerId !== filters.issuerId) {
      return false;
    }
    if (filters.onlyOverdue && !isReviewOverdue(notice, todayIso)) {
      return false;
    }
    if (!q) return true;
    return (
      notice.noticeCode.toLowerCase().includes(q) ||
      notice.title.toLowerCase().includes(q) ||
      notice.targetRef.toLowerCase().includes(q) ||
      notice.summary.toLowerCase().includes(q) ||
      notice.issuerName.toLowerCase().includes(q) ||
      notice.issuerUnit.toLowerCase().includes(q) ||
      notice.affectedScope.toLowerCase().includes(q)
    );
  });
}

export function computeBurnNoticeMetrics(
  notices: BurnNoticeRecord[],
  issuers: BurnNoticeIssuer[],
  todayIso = new Date().toISOString().slice(0, 10)
): BurnNoticeMetrics {
  let active = 0;
  let underReview = 0;
  let criticalOpen = 0;
  let containedOrRescinded = 0;
  let archived = 0;
  let overdueReview = 0;
  let totalAcknowledgments = 0;

  for (const notice of notices) {
    totalAcknowledgments += notice.acknowledgedBy.length;
    if (notice.status === 'ACTIVE') active++;
    if (notice.status === 'UNDER_REVIEW') underReview++;
    if (notice.status === 'CONTAINED' || notice.status === 'RESCINDED') {
      containedOrRescinded++;
    }
    if (notice.status === 'ARCHIVED') archived++;
    if (
      notice.severity === 'CRITICAL' &&
      (notice.status === 'ACTIVE' || notice.status === 'UNDER_REVIEW')
    ) {
      criticalOpen++;
    }
    if (isReviewOverdue(notice, todayIso)) overdueReview++;
  }

  const activeIssuers = issuers.filter((iss) => iss.status === 'ACTIVE').length;

  return {
    total: notices.length,
    active,
    underReview,
    criticalOpen,
    containedOrRescinded,
    archived,
    overdueReview,
    totalAcknowledgments,
    activeIssuers,
  };
}

export function formatBurnNoticeMarkdown(
  notice: BurnNoticeRecord,
  issuer?: BurnNoticeIssuer
): string {
  const reasonLabel =
    BURN_NOTICE_REASON_OPTIONS.find((r) => r.value === notice.reason)?.label ?? notice.reason;
  const targetLabel =
    BURN_NOTICE_TARGET_OPTIONS.find((t) => t.value === notice.targetType)?.label ??
    notice.targetType;

  return [
    `# INSTITUTIONAL BURN NOTICE — ${notice.noticeCode}`,
    `**Classification Scope:** Unclassified Institutional Revocation / Untrusted-Source Advisory (DocuLedger)`,
    `**Severity:** ${notice.severity} | **Status:** ${notice.status}`,
    '',
    '## 5-Element Plain-Language Alert (FCC / NIMS Format)',
    `- **1. Source Authority:** ${notice.issuerName} — ${notice.issuerUnit}${
      issuer?.authorityBasis ? ` (${issuer.authorityBasis})` : ''
    }`,
    `- **2. Event / Reason:** ${reasonLabel} — ${notice.title}`,
    `- **3. Affected Target & Scope:** ${targetLabel}: \`${notice.targetRef}\` (${notice.affectedScope})`,
    `- **4. Required Action:** ${notice.requiredAction}`,
    `- **5. Issued / Next Review:** Issued ${notice.issuedAtIso.slice(0, 10)} · Review Due ${notice.reviewDueDate}`,
    '',
    '## Summary',
    notice.summary,
    '',
    '## Tracking & Verification',
    `- **Integrity Digest:** \`${notice.integrityHash}\``,
    `- **Entity Reference:** JON BRAMMER ENTERPRISE GOVERNMENT (EIN 43-3387304 · JONB)`,
    `- **Acknowledgments (${notice.acknowledgedBy.length}):** ${
      notice.acknowledgedBy.join(', ') || 'None recorded'
    }`,
    '',
    '## Lifecycle Audit Trail',
    ...notice.timeline.map(
      (evt) =>
        `- \`${evt.timestampIso.slice(0, 19).replace('T', ' ')}Z\` · **${evt.action}**${
          evt.toStatus ? ` -> ${evt.toStatus}` : ''
        } · ${evt.actor}: ${evt.note}`
    ),
  ].join('\n');
}

export function getBurnSeverityTone(severity: BurnNoticeSeverity): string {
  if (severity === 'CRITICAL') {
    return 'border-red-200 bg-red-50 text-red-800';
  }
  if (severity === 'HIGH') {
    return 'border-amber-200 bg-amber-50 text-amber-900';
  }
  return 'border-slate-200 bg-slate-100 text-slate-700';
}

export function getBurnStatusTone(status: BurnNoticeStatus): string {
  if (status === 'ACTIVE') {
    return 'border-red-200 bg-white text-red-700';
  }
  if (status === 'UNDER_REVIEW') {
    return 'border-amber-200 bg-amber-50 text-amber-800';
  }
  if (status === 'CONTAINED' || status === 'RESCINDED') {
    return 'border-emerald-200 bg-emerald-50 text-emerald-800';
  }
  return 'border-slate-200 bg-slate-50 text-slate-600';
}

export function activateAllBurnNotices(
  notices: BurnNoticeRecord[],
  actor: string,
  nowIso = new Date().toISOString()
): { next: BurnNoticeRecord[]; activatedCount: number } {
  const cleanActor = actor.trim() || 'Authorized Officer';
  let activatedCount = 0;

  const next = notices.map((notice) => {
    if (notice.status === 'ACTIVE') return notice;
    activatedCount++;
    return transitionBurnNoticeStatus(
      notice,
      'ACTIVE',
      cleanActor,
      'Batch activation: restored to ACTIVE status via Activate All Burn Notices.',
      nowIso
    );
  });

  return { next: activatedCount > 0 ? next : notices, activatedCount };
}

export function activateAllBurnIssuers(
  issuers: BurnNoticeIssuer[]
): { next: BurnNoticeIssuer[]; activatedCount: number } {
  let activatedCount = 0;

  const next = issuers.map((issuer) => {
    if (issuer.status === 'ACTIVE') return issuer;
    activatedCount++;
    return { ...issuer, status: 'ACTIVE' as const };
  });

  return { next: activatedCount > 0 ? next : issuers, activatedCount };
}

