import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import {
  AgencyBurnNoticeRecord,
  AgencyDeliveryReceipt,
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
} from '../types';
import {
  BURN_NOTICE_REASON_OPTIONS,
  BURN_NOTICE_TARGET_OPTIONS,
  computeDeterministicDigest,
  createBurnNoticeRecord,
} from './burnNotice';
import { sanitizePdfText, wrapTextLines } from './blueprintPdfReport';

export const AGENCY_JURISDICTION_OPTIONS: Array<{
  value: AgencyJurisdiction;
  label: string;
}> = [
  { value: 'federal', label: 'Federal' },
  { value: 'state', label: 'State' },
  { value: 'local', label: 'Local / County' },
  { value: 'oversight', label: 'Oversight / Regulatory' },
];

export const AGENCY_PARTNER_STATUS_OPTIONS: Array<{
  value: AgencyPartnerStatus;
  label: string;
}> = [
  { value: 'ACTIVE', label: 'Active' },
  { value: 'PAUSED', label: 'Paused' },
  { value: 'OFFBOARDED', label: 'Offboarded' },
];

export const AGENCY_DELIVERY_STATUS_OPTIONS: Array<{
  value: AgencyDeliveryStatus;
  label: string;
}> = [
  { value: 'PENDING', label: 'Pending' },
  { value: 'SENT', label: 'Sent' },
  { value: 'ACKNOWLEDGED', label: 'Acknowledged' },
  { value: 'ESCALATED', label: 'Escalated' },
];

export const AGENCY_DISTRIBUTION_CHANNELS: string[] = [
  'Neural GovComm Signed Packet (Markdown/PDF)',
  'Plain-Language Email + Verified Transcript',
  'Executive Portal / Liaison Briefing',
  'ICS-205 Redundant Multi-Channel Alert',
];

export interface AgencyBurnNoticeTemplate {
  id: string;
  label: string;
  severity: BurnNoticeSeverity;
  targetType: BurnNoticeTargetType;
  reason: BurnNoticeReason;
  title: string;
  targetRefHint: string;
  summary: string;
  requiredAction: string;
}

export const AGENCY_BURN_NOTICE_TEMPLATES: AgencyBurnNoticeTemplate[] = [
  {
    id: 'tpl-spoofed-dispatch',
    label: 'Spoofed Agency Dispatch',
    severity: 'CRITICAL',
    targetType: 'dispatch',
    reason: 'spoofed',
    title: 'Alert: Unverified / Spoofed Communication Impersonating JB-EG',
    targetRefHint: 'Dispatch ID or spoofed sender header',
    summary:
      'An external message claiming affiliation with JON BRAMMER ENTERPRISE GOVERNMENT (EIN 43-3387304) failed origin verification and must be treated as untrusted.',
    requiredAction:
      'Quarantine the message, do not act on embedded payment or credential requests, and verify authenticity directly with the listed Executive Director office before responding.',
  },
  {
    id: 'tpl-superseded-packet',
    label: 'Superseded Grant / Filing Packet',
    severity: 'HIGH',
    targetType: 'entity-notice',
    reason: 'superseded',
    title: 'Retract Superseded Compliance / Grant Submission Packet',
    targetRefHint: 'Packet ID, Form reference, or PDF filename',
    summary:
      'A previously shared compliance or grant support packet has been replaced by an updated verified revision with corrected entity or filing references.',
    requiredAction:
      'Remove the prior version from active review queues and rely exclusively on the newly issued revision referencing EIN 43-3387304 / Name Control JONB.',
  },
  {
    id: 'tpl-credential-hold',
    label: 'Credential Claim Hold',
    severity: 'HIGH',
    targetType: 'credential',
    reason: 'unverified-source',
    title: 'Hold Reliance on Pending or Incomplete Training Credential',
    targetRefHint: 'Certificate code or source PDF page',
    summary:
      'Specific training modules remain marked "Needs Improvement" or pending re-verification and are excluded from official passed-credential claims.',
    requiredAction:
      'Do not score or cite the flagged modules as completed credentials until updated pass verification records are transmitted.',
  },
  {
    id: 'tpl-data-boundary',
    label: 'Data Boundary / Pub 4557 Notice',
    severity: 'CRITICAL',
    targetType: 'external-source',
    reason: 'compromised',
    title: 'Mandatory Boundary Hold on Unredacted Sensitive Submissions',
    targetRefHint: 'Affected workflow or third-party AI/web endpoint',
    summary:
      'Unapproved external processing paths fall outside documented IRS Pub 4557 and public CJIS-aligned boundary controls for taxpayer or regulated data.',
    requiredAction:
      'Halt unredacted uploads immediately, preserve audit logs, and route authorized documents strictly through verified agency channels.',
  },
  {
    id: 'tpl-channel-rotation',
    label: 'Channel / Key Epoch Rotation',
    severity: 'ADVISORY',
    targetType: 'key-epoch',
    reason: 'expired',
    title: 'Verify Updated Signing Key Epoch Before Accepting Bulletins',
    targetRefHint: 'Retired key ID or legacy email channel',
    summary:
      'An older signing key epoch or plain-email status channel has been retired as part of scheduled communications hygiene.',
    requiredAction:
      'Update recipient verification profiles to the current active epoch and archive dispatches relying on retired plain-email templates.',
  },
];

export const INITIAL_AGENCY_PARTNERS: AgencyPartner[] = [
  {
    id: 'ag-tx-dps',
    name: 'Texas Department of Public Safety (TX DPS / CSA)',
    acronym: 'TX DPS',
    jurisdiction: 'state',
    division: 'CJIS Systems Agency (CSA) Liaison Desk',
    liaisonName: 'TX DPS Public Information & Policy Liaison',
    contactChannel: 'Verified Liaison Portal / Plain-Language Packet',
    status: 'ACTIVE',
    notes: 'Public CJIS security-policy alignment & boundary guidance.',
    createdAtIso: '2026-12-10T10:00:00.000Z',
  },
  {
    id: 'ag-tdcj',
    name: 'Texas Department of Criminal Justice (TDCJ)',
    acronym: 'TDCJ',
    jurisdiction: 'state',
    division: 'Training & External Partner Compliance',
    liaisonName: 'TDCJ Partner Programs Coordinator',
    contactChannel: 'Signed Packet + Plain-Text Transcript',
    status: 'ACTIVE',
    notes: 'Corrections training & credential verification notices.',
    createdAtIso: '2026-12-10T10:15:00.000Z',
  },
  {
    id: 'ag-doj-ojp',
    name: 'U.S. Department of Justice (DOJ / OJP)',
    acronym: 'DOJ/OJP',
    jurisdiction: 'federal',
    division: 'Office of Justice Programs — Grants Desk',
    liaisonName: 'OJP Public Grants Information Desk',
    contactChannel: 'Official Grant Correspondence / PDF Bulletin',
    status: 'ACTIVE',
    notes: 'Unclassified grant compliance & public justice.gov alignment.',
    createdAtIso: '2026-12-11T09:00:00.000Z',
  },
  {
    id: 'ag-fema-r6',
    name: 'FEMA Region 6 / Texas Division of Emergency Management (TDEM)',
    acronym: 'FEMA R6 / TDEM',
    jurisdiction: 'federal',
    division: 'Emergency Management & ICS Coordination',
    liaisonName: 'Region 6 Preparedness Liaison',
    contactChannel: 'ICS-205 Plain-Language Alert Packet',
    status: 'ACTIVE',
    notes: 'NIMS/ICS readiness & whole-community preparedness advisories.',
    createdAtIso: '2026-12-11T14:30:00.000Z',
  },
  {
    id: 'ag-fcc-pshsb',
    name: 'Federal Communications Commission (FCC / PSHSB)',
    acronym: 'FCC/PSHSB',
    jurisdiction: 'oversight',
    division: 'Public Safety & Homeland Security Bureau',
    liaisonName: 'Public Alerting & Accessibility Desk',
    contactChannel: 'Accessible Plain-Language Bulletin + Transcript',
    status: 'ACTIVE',
    notes: 'Plain-language WEA/EAS formatting & Section 508 parity notices.',
    createdAtIso: '2026-12-12T11:00:00.000Z',
  },
  {
    id: 'ag-irs-tege',
    name: 'IRS Tax Exempt & Government Entities (TE/GE)',
    acronym: 'IRS TE/GE',
    jurisdiction: 'federal',
    division: 'EO Determinations & Filing Compliance',
    liaisonName: 'Tax-Exempt Filing Correspondence',
    contactChannel: 'Written Notice / Certified Filing Reference',
    status: 'ACTIVE',
    notes: 'EIN 43-3387304, CP575E & Form 990 / 1023-EZ status tracking.',
    createdAtIso: '2026-12-12T16:00:00.000Z',
  },
  {
    id: 'ag-dhs-cisa',
    name: 'Cybersecurity and Infrastructure Security Agency (DHS / CISA)',
    acronym: 'CISA/DHS',
    jurisdiction: 'federal',
    division: 'Cybersecurity Advisories & Region 6 Outreach',
    liaisonName: 'CISA Public Advisory & Resilience Desk',
    contactChannel: 'Plain-Language Signed Advisory (Markdown/PDF)',
    status: 'ACTIVE',
    notes: 'Public cybersecurity alerts, KEV alignment & spoofed-origin reporting.',
    createdAtIso: '2026-12-13T09:00:00.000Z',
  },
  {
    id: 'ag-fbi-cjis',
    name: 'FBI Criminal Justice Information Services Division (CJIS)',
    acronym: 'FBI/CJIS',
    jurisdiction: 'federal',
    division: 'Public Security Policy & Compliance Reference',
    liaisonName: 'CJIS Policy Reference Desk (via State CSA)',
    contactChannel: 'Written Policy Reference Packet (Unclassified)',
    status: 'ACTIVE',
    notes: 'Unclassified CJIS Security Policy baseline reference (no restricted NCIC/NLETS link).',
    createdAtIso: '2026-12-13T09:30:00.000Z',
  },
  {
    id: 'ag-treasury-fincen',
    name: 'U.S. Department of the Treasury / FinCEN',
    acronym: 'FinCEN',
    jurisdiction: 'federal',
    division: 'Entity Reporting & Compliance Advisory Desk',
    liaisonName: 'Public Financial Compliance Desk',
    contactChannel: 'Official Written Notice / PDF Bulletin',
    status: 'ACTIVE',
    notes: 'Beneficial-ownership, fraud-alert & financial governance references.',
    createdAtIso: '2026-12-13T10:00:00.000Z',
  },
  {
    id: 'ag-gsa-sam',
    name: 'U.S. General Services Administration (GSA / SAM.gov)',
    acronym: 'GSA/SAM',
    jurisdiction: 'federal',
    division: 'Entity Validation & UEI/CAGE Support',
    liaisonName: 'Federal Service Desk (FSD) Reference',
    contactChannel: 'Entity Registration Support Packet',
    status: 'ACTIVE',
    notes: 'Tracks federal grant/contract entity validation & legal-name consistency.',
    createdAtIso: '2026-12-13T10:30:00.000Z',
  },
  {
    id: 'ag-hhs-oig',
    name: 'U.S. Department of Health & Human Services (HHS / OIG)',
    acronym: 'HHS/OIG',
    jurisdiction: 'federal',
    division: 'Oversight, Grants Integrity & Exclusions Desk',
    liaisonName: 'Public Grants Compliance Liaison',
    contactChannel: 'Plain-Language PDF Bulletin + Audit Log',
    status: 'ACTIVE',
    notes: 'Tracks public-health & nonprofit grant integrity advisories.',
    createdAtIso: '2026-12-13T11:00:00.000Z',
  },
  {
    id: 'ag-gao',
    name: 'U.S. Government Accountability Office (GAO)',
    acronym: 'US GAO',
    jurisdiction: 'oversight',
    division: 'Yellow Book / Audit Standards Reference',
    liaisonName: 'Public Audit Standards Liaison',
    contactChannel: 'Public Compliance Reference Packet',
    status: 'ACTIVE',
    notes: 'Federal internal-control & audit-readiness standards alignment.',
    createdAtIso: '2026-12-13T11:30:00.000Z',
  },
  {
    id: 'ag-tx-comptroller',
    name: 'Texas Comptroller of Public Accounts (CPA)',
    acronym: 'TX CPA',
    jurisdiction: 'state',
    division: 'Exempt Organizations & State Procurement',
    liaisonName: 'Texas Exempt Entities Correspondence Desk',
    contactChannel: 'Written Notice / Verified PDF Packet',
    status: 'ACTIVE',
    notes: 'State tax exemption verification, CMBL & HUB procurement filings.',
    createdAtIso: '2026-12-14T09:00:00.000Z',
  },
  {
    id: 'ag-tx-sos',
    name: 'Texas Secretary of State (TX SOS)',
    acronym: 'TX SOS',
    jurisdiction: 'state',
    division: 'Corporations & Nonprofit Entity Filings',
    liaisonName: 'Business & Public Filings Liaison',
    contactChannel: 'Certified Filing Reference / PDF Notice',
    status: 'ACTIVE',
    notes: 'Certificate of formation, registered agent & periodic report tracking.',
    createdAtIso: '2026-12-14T09:30:00.000Z',
  },
  {
    id: 'ag-tx-oag',
    name: 'Office of the Attorney General of Texas (TX OAG)',
    acronym: 'TX OAG',
    jurisdiction: 'state',
    division: 'Charitable Trusts & Open Records Division',
    liaisonName: 'Public Integrity & Nonprofit Notice Desk',
    contactChannel: 'Written Legal Correspondence / PDF',
    status: 'ACTIVE',
    notes: 'State nonprofit governance, charitable oversight & public-info alignment.',
    createdAtIso: '2026-12-14T10:00:00.000Z',
  },
  {
    id: 'ag-travis-county',
    name: 'Travis County Office of Emergency Management & Purchasing',
    acronym: 'Travis Co.',
    jurisdiction: 'local',
    division: 'Local Emergency Coordination & Vendor Desk',
    liaisonName: 'County Partner Liaison',
    contactChannel: 'Plain-Language Email + Verified Transcript',
    status: 'ACTIVE',
    notes: 'Local Austin/Travis County vendor & readiness advisory tracking.',
    createdAtIso: '2026-12-14T11:00:00.000Z',
  },
  {
    id: 'ag-city-austin',
    name: 'City of Austin Homeland Security & Emergency Management',
    acronym: 'Austin HSEM',
    jurisdiction: 'local',
    division: 'Community Preparedness & Partner Programs',
    liaisonName: 'Austin HSEM Partner Coordinator',
    contactChannel: 'Accessible Plain-Language Alert Packet',
    status: 'ACTIVE',
    notes: 'Headquarters municipality (3801 South First St, Austin, TX 78704).',
    createdAtIso: '2026-12-14T11:30:00.000Z',
  },
  {
    id: 'ag-un-oversight',
    name: 'UN Public Governance & SDG Framework Reference Desk',
    acronym: 'UN/SDG',
    jurisdiction: 'oversight',
    division: 'Multilateral Standards (UNESCO / UNODC / DPO)',
    liaisonName: 'International Standards Reference Contact',
    contactChannel: '6-Language Official Drafting Packet',
    status: 'ACTIVE',
    notes: 'Multilingual governance & transparency drafting alignment.',
    createdAtIso: '2026-12-14T12:00:00.000Z',
  },
];

function buildSeedAgencyNotice(params: {
  id: string;
  noticeCode: string;
  title: string;
  severity: BurnNoticeSeverity;
  status: BurnNoticeStatus;
  targetType: BurnNoticeTargetType;
  targetRef: string;
  reason: BurnNoticeReason;
  issuerId: string;
  issuerName: string;
  issuerUnit: string;
  recipientAgencies: Array<{ agencyId: string; status: AgencyDeliveryStatus; note: string }>;
  distributionChannel: string;
  summary: string;
  requiredAction: string;
  effectiveDate: string;
  reviewDueDate: string;
  issuedAtIso: string;
  linkedInternalNoticeCode?: string;
  initNote: string;
}): AgencyBurnNoticeRecord {
  const receipts: AgencyDeliveryReceipt[] = params.recipientAgencies
    .map((entry): AgencyDeliveryReceipt | null => {
      const agency = INITIAL_AGENCY_PARTNERS.find((a) => a.id === entry.agencyId);
      if (!agency) return null;
      const receipt: AgencyDeliveryReceipt = {
        agencyId: agency.id,
        agencyName: agency.name,
        agencyAcronym: agency.acronym,
        status: entry.status,
        updatedAtIso: params.issuedAtIso,
        liaisonNote: entry.note,
      };
      if (entry.status !== 'PENDING') receipt.sentAtIso = params.issuedAtIso;
      if (entry.status === 'ACKNOWLEDGED') receipt.acknowledgedAtIso = params.issuedAtIso;
      return receipt;
    })
    .filter((r): r is AgencyDeliveryReceipt => r !== null);

  const recipientAgencyIds = receipts.map((r) => r.agencyId);
  const integrityHash = computeDeterministicDigest(
    `${params.noticeCode}|${params.issuerId}|${params.targetRef}|${recipientAgencyIds.join(',')}|${params.issuedAtIso}|${params.summary}`
  );

  return {
    id: params.id,
    noticeCode: params.noticeCode,
    title: params.title,
    severity: params.severity,
    status: params.status,
    targetType: params.targetType,
    targetRef: params.targetRef,
    reason: params.reason,
    issuerId: params.issuerId,
    issuerName: params.issuerName,
    issuerUnit: params.issuerUnit,
    recipientAgencyIds,
    receipts,
    distributionChannel: params.distributionChannel,
    summary: params.summary,
    requiredAction: params.requiredAction,
    effectiveDate: params.effectiveDate,
    reviewDueDate: params.reviewDueDate,
    issuedAtIso: params.issuedAtIso,
    updatedAtIso: params.issuedAtIso,
    integrityHash,
    linkedInternalNoticeCode: params.linkedInternalNoticeCode,
    timeline: [
      {
        id: `evt-${params.id}-init`,
        timestampIso: params.issuedAtIso,
        actor: `${params.issuerName} (${params.issuerUnit})`,
        action: 'ISSUED',
        toStatus: params.status,
        note: params.initNote,
      },
    ],
  };
}

export const INITIAL_AGENCY_BURN_NOTICES: AgencyBurnNoticeRecord[] = [
  buildSeedAgencyNotice({
    id: 'abn-seed-001',
    noticeCode: 'ABN-2026-001',
    title: 'Exclude 3 Incomplete Edovo Criminal Justice Modules from Grant Packets',
    severity: 'HIGH',
    status: 'ACTIVE',
    targetType: 'credential',
    targetRef: '_certificates6975734814639240309__1__183f8149.pdf (pp. 9, 10, 12)',
    reason: 'unverified-source',
    issuerId: 'iss-exec-director',
    issuerName: 'JON WILLIAM BRAMMER',
    issuerUnit: 'Office of the Executive Director',
    recipientAgencies: [
      {
        agencyId: 'ag-tdcj',
        status: 'ACKNOWLEDGED',
        note: 'Partner packet updated to exclude incomplete modules pending retakes.',
      },
      {
        agencyId: 'ag-doj-ojp',
        status: 'SENT',
        note: 'Awaiting liaison confirmation of revised grant attachment.',
      },
    ],
    distributionChannel: 'Neural GovComm Signed Packet (Markdown/PDF)',
    summary:
      'Three criminal justice modules are recorded as "Needs Improvement" and are not eligible to be cited as completed credentials in agency submissions.',
    requiredAction:
      'Use only the 9 passed Edovo modules and 27 CypherWorx certificates when scoring or reviewing capability packages.',
    effectiveDate: '2026-12-16',
    reviewDueDate: '2027-01-31',
    issuedAtIso: '2026-12-16T15:00:00.000Z',
    linkedInternalNoticeCode: 'BN-2026-001',
    initNote: 'External agency advisory generated from internal hold BN-2026-001.',
  }),
  buildSeedAgencyNotice({
    id: 'abn-seed-002',
    noticeCode: 'ABN-2026-002',
    title: 'Quarantine Unredacted Taxpayer & CJI Records from Unapproved AI Endpoints',
    severity: 'CRITICAL',
    status: 'ACTIVE',
    targetType: 'external-source',
    targetRef: 'Unapproved Public Commercial AI Tools (IRS Pub 4557 / CJIS Boundary)',
    reason: 'compromised',
    issuerId: 'iss-infosec-desk',
    issuerName: 'Information Security & Boundary Desk',
    issuerUnit: 'JB-EG Security & CJIS-Aligned Oversight',
    recipientAgencies: [
      {
        agencyId: 'ag-tx-dps',
        status: 'ACKNOWLEDGED',
        note: 'Noted in unclassified boundary alignment log.',
      },
      {
        agencyId: 'ag-irs-tege',
        status: 'PENDING',
        note: 'Queued for written compliance packet inclusion.',
      },
      {
        agencyId: 'ag-fema-r6',
        status: 'SENT',
        note: 'Shared with Region 6 preparedness liaison.',
      },
    ],
    distributionChannel: 'ICS-205 Redundant Multi-Channel Alert',
    summary:
      'External partners are notified that JON BRAMMER ENTERPRISE GOVERNMENT strictly prohibits unredacted sensitive filings or CJI payloads inside unapproved AI endpoints.',
    requiredAction:
      'Verify authorized boundary transmission before sharing sensitive identifiers or taxpayer records with any third-party tool.',
    effectiveDate: '2026-12-19',
    reviewDueDate: '2027-01-15',
    issuedAtIso: '2026-12-19T11:30:00.000Z',
    linkedInternalNoticeCode: 'BN-2026-002',
    initNote: 'Multi-agency boundary notice issued following BN-2026-002.',
  }),
];

export interface CreateAgencyPartnerInput {
  name: string;
  acronym: string;
  jurisdiction: AgencyJurisdiction;
  division: string;
  liaisonName: string;
  contactChannel: string;
  notes?: string;
}

export interface CreateAgencyBurnNoticeInput {
  title: string;
  severity: BurnNoticeSeverity;
  targetType: BurnNoticeTargetType;
  targetRef: string;
  reason: BurnNoticeReason;
  issuerId: string;
  recipientAgencyIds: string[];
  distributionChannel: string;
  summary: string;
  requiredAction: string;
  effectiveDate: string;
  reviewDueDate: string;
  linkedInternalNoticeCode?: string;
  tags?: string[];
  note?: string;
}

export interface AgencyBurnNoticeFilters {
  query?: string;
  tags?: string[];
  status?: BurnNoticeStatus | 'all';
  severity?: BurnNoticeSeverity | 'all';
  agencyId?: string | 'all';
  onlyPendingReceipts?: boolean;
  onlyOverdue?: boolean;
  todayIso?: string;
}

export interface AgencyBurnNoticeMetrics {
  totalNotices: number;
  activeNotices: number;
  criticalOpen: number;
  overdueReviews: number;
  activeAgencies: number;
  totalReceipts: number;
  acknowledgedReceipts: number;
  pendingOrSentReceipts: number;
  escalatedReceipts: number;
  acknowledgmentRatePct: number;
}

export function generateNextAgencyNoticeCode(
  existing: AgencyBurnNoticeRecord[],
  year = new Date().getFullYear()
): string {
  const prefix = `ABN-${year}-`;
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

export function validateAgencyPartnerInput(
  input: CreateAgencyPartnerInput,
  existing: AgencyPartner[]
): string | null {
  const name = input.name.trim();
  const acronym = input.acronym.trim();
  const division = input.division.trim();

  if (name.length < 3) return 'Agency name must be at least 3 characters.';
  if (acronym.length < 2 || acronym.length > 20) {
    return 'Agency acronym must be between 2 and 20 characters.';
  }
  if (division.length < 2) return 'Division, bureau, or office name is required.';

  const duplicate = existing.some(
    (ag) =>
      ag.name.trim().toLowerCase() === name.toLowerCase() ||
      (ag.acronym.trim().toLowerCase() === acronym.toLowerCase() &&
        ag.division.trim().toLowerCase() === division.toLowerCase())
  );
  if (duplicate) {
    return 'This agency or acronym + division pair is already registered.';
  }
  return null;
}

export function createAgencyPartner(
  input: CreateAgencyPartnerInput,
  nowIso = new Date().toISOString()
): AgencyPartner {
  return {
    id: `ag-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    name: input.name.trim(),
    acronym: input.acronym.trim().toUpperCase(),
    jurisdiction: input.jurisdiction,
    division: input.division.trim(),
    liaisonName: input.liaisonName.trim() || `${input.acronym.trim().toUpperCase()} Liaison Desk`,
    contactChannel:
      input.contactChannel.trim() || 'Plain-Language Signed Bulletin (Markdown/PDF)',
    status: 'ACTIVE',
    notes: input.notes?.trim() || '',
    createdAtIso: nowIso,
  };
}

export function validateAgencyBurnNoticeInput(
  input: CreateAgencyBurnNoticeInput,
  issuers: BurnNoticeIssuer[],
  agencies: AgencyPartner[]
): string | null {
  if (input.title.trim().length < 4) {
    return 'Notice title must be at least 4 characters.';
  }
  if (input.targetRef.trim().length < 2) {
    return 'Target reference (ID, PDF, credential, or channel) is required.';
  }
  if (input.summary.trim().length < 10) {
    return 'Provide a clear plain-language summary (at least 10 characters).';
  }
  if (input.requiredAction.trim().length < 6) {
    return 'Specify the required action for recipient agencies.';
  }
  if (!input.effectiveDate || !/^\d{4}-\d{2}-\d{2}$/.test(input.effectiveDate)) {
    return 'Choose a valid effective date (YYYY-MM-DD).';
  }
  if (!input.reviewDueDate || !/^\d{4}-\d{2}-\d{2}$/.test(input.reviewDueDate)) {
    return 'Choose a valid review due date (YYYY-MM-DD).';
  }
  if (input.reviewDueDate < input.effectiveDate) {
    return 'Review due date cannot be earlier than the effective date.';
  }
  const issuer = issuers.find((i) => i.id === input.issuerId);
  if (!issuer) {
    return 'Select an authorized issuer from the Issuer Registry.';
  }
  if (issuer.status !== 'ACTIVE') {
    return `Issuer "${issuer.name}" is ${issuer.status.toLowerCase()} and cannot issue agency burn notices.`;
  }
  const uniqueIds = Array.from(new Set(input.recipientAgencyIds));
  if (uniqueIds.length === 0) {
    return 'Select at least one active partner agency recipient.';
  }
  for (const agId of uniqueIds) {
    const agency = agencies.find((a) => a.id === agId);
    if (!agency) {
      return `Selected agency recipient (${agId}) was not found in the registry.`;
    }
    if (agency.status !== 'ACTIVE') {
      return `Agency "${agency.name}" is ${agency.status.toLowerCase()} and cannot receive new notices.`;
    }
  }
  return null;
}

export function createAgencyBurnNotice(
  input: CreateAgencyBurnNoticeInput,
  issuer: BurnNoticeIssuer,
  agencies: AgencyPartner[],
  existing: AgencyBurnNoticeRecord[],
  nowIso = new Date().toISOString()
): AgencyBurnNoticeRecord {
  const year = Number.parseInt(nowIso.slice(0, 4), 10) || new Date().getFullYear();
  const noticeCode = generateNextAgencyNoticeCode(existing, year);
  const uniqueRecipientIds = Array.from(new Set(input.recipientAgencyIds));
  const selectedAgencies = uniqueRecipientIds
    .map((id) => agencies.find((a) => a.id === id))
    .filter((a): a is AgencyPartner => Boolean(a));

  const receipts: AgencyDeliveryReceipt[] = selectedAgencies.map((ag) => ({
    agencyId: ag.id,
    agencyName: ag.name,
    agencyAcronym: ag.acronym,
    status: 'PENDING',
    updatedAtIso: nowIso,
    liaisonNote: 'Packet built locally; awaiting agency dispatch.',
  }));

  const summary = input.summary.trim();
  const targetRef = input.targetRef.trim();
  const title = input.title.trim();
  const requiredAction = input.requiredAction.trim();
  const integrityHash = computeDeterministicDigest(
    `${noticeCode}|${issuer.id}|${targetRef}|${uniqueRecipientIds.join(',')}|${nowIso}|${summary}`
  );
  const id = `abn-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;

  const normalizedTags = Array.from(
    new Set((input.tags ?? []).map(normalizeAgencyNoticeTag).filter(Boolean))
  ).slice(0, 12);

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
    recipientAgencyIds: selectedAgencies.map((a) => a.id),
    receipts,
    distributionChannel:
      input.distributionChannel.trim() || AGENCY_DISTRIBUTION_CHANNELS[0],
    summary,
    requiredAction,
    effectiveDate: input.effectiveDate,
    reviewDueDate: input.reviewDueDate,
    issuedAtIso: nowIso,
    updatedAtIso: nowIso,
    integrityHash,
    linkedInternalNoticeCode: input.linkedInternalNoticeCode?.trim() || undefined,
    tags: normalizedTags.length > 0 ? normalizedTags : undefined,
    timeline: [
      {
        id: `evt-${id}-issued`,
        timestampIso: nowIso,
        actor: `${issuer.name} (${issuer.unit})`,
        action: 'ISSUED',
        toStatus: 'ACTIVE',
        note:
          input.note?.trim() ||
          `Agency burn notice built for ${selectedAgencies.length} partner agency recipient(s): ${selectedAgencies.map((a) => a.acronym).join(', ')}.`,
      },
    ],
  };
}

export function updateAgencyReceiptStatus(
  notice: AgencyBurnNoticeRecord,
  agencyId: string,
  nextStatus: AgencyDeliveryStatus,
  actor: string,
  note = '',
  nowIso = new Date().toISOString()
): AgencyBurnNoticeRecord {
  const targetReceipt = notice.receipts.find((r) => r.agencyId === agencyId);
  if (!targetReceipt) return notice;

  const cleanActor = actor.trim() || 'Agency Liaison Desk';
  const cleanNote =
    note.trim() ||
    `${targetReceipt.agencyAcronym} delivery receipt updated to ${nextStatus}.`;

  const receipts = notice.receipts.map((r) => {
    if (r.agencyId !== agencyId) return r;
    return {
      ...r,
      status: nextStatus,
      sentAtIso:
        r.sentAtIso ?? (nextStatus !== 'PENDING' ? nowIso : undefined),
      acknowledgedAtIso:
        nextStatus === 'ACKNOWLEDGED' ? nowIso : r.acknowledgedAtIso,
      updatedAtIso: nowIso,
      liaisonNote: cleanNote,
    };
  });

  return {
    ...notice,
    receipts,
    updatedAtIso: nowIso,
    timeline: [
      {
        id: `evt-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        timestampIso: nowIso,
        actor: cleanActor,
        action: nextStatus === 'ACKNOWLEDGED' ? 'ACKNOWLEDGED' : 'UPDATED',
        toStatus: notice.status,
        note: `[${targetReceipt.agencyAcronym}] ${cleanNote}`,
      },
      ...notice.timeline,
    ],
  };
}

export function markAllReceiptsSent(
  notice: AgencyBurnNoticeRecord,
  actor: string,
  nowIso = new Date().toISOString()
): AgencyBurnNoticeRecord {
  const pendingCount = notice.receipts.filter((r) => r.status === 'PENDING').length;
  if (pendingCount === 0) return notice;

  const receipts = notice.receipts.map((r) => {
    if (r.status !== 'PENDING') return r;
    return {
      ...r,
      status: 'SENT' as const,
      sentAtIso: nowIso,
      updatedAtIso: nowIso,
      liaisonNote: `Marked dispatched via ${notice.distributionChannel}.`,
    };
  });

  return {
    ...notice,
    receipts,
    updatedAtIso: nowIso,
    timeline: [
      {
        id: `evt-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        timestampIso: nowIso,
        actor: actor.trim() || 'Agency Liaison Desk',
        action: 'UPDATED',
        toStatus: notice.status,
        note: `Marked ${pendingCount} pending agency recipient(s) as SENT via ${notice.distributionChannel}.`,
      },
      ...notice.timeline,
    ],
  };
}

export function transitionAgencyNoticeStatus(
  notice: AgencyBurnNoticeRecord,
  nextStatus: BurnNoticeStatus,
  actor: string,
  note = '',
  nowIso = new Date().toISOString()
): AgencyBurnNoticeRecord {
  if (notice.status === nextStatus && !note.trim()) return notice;
  const cleanNote =
    note.trim() || `Notice lifecycle updated from ${notice.status} to ${nextStatus}.`;
  return {
    ...notice,
    status: nextStatus,
    updatedAtIso: nowIso,
    timeline: [
      {
        id: `evt-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        timestampIso: nowIso,
        actor: actor.trim() || 'Authorized Officer',
        action: 'STATUS_CHANGED',
        fromStatus: notice.status,
        toStatus: nextStatus,
        note: cleanNote,
      },
      ...notice.timeline,
    ],
  };
}

export function isAgencyNoticeOverdue(
  notice: AgencyBurnNoticeRecord,
  todayIso = new Date().toISOString().slice(0, 10)
): boolean {
  if (notice.status !== 'ACTIVE' && notice.status !== 'UNDER_REVIEW') return false;
  return Boolean(notice.reviewDueDate) && notice.reviewDueDate < todayIso;
}

const TAG_LABEL_OVERRIDES: Record<string, string> = {
  critical: 'Critical',
  high: 'High Priority',
  overdue: 'Overdue',
  compromised: 'Compromised',
  spoofed: 'Spoofed',
  unverified: 'Unverified',
  superseded: 'Superseded',
  revoked: 'Revoked',
  credential: 'Credential',
  'external-source': 'External Source',
  dispatch: 'Dispatch',
  'pub-4557': 'Pub 4557',
  cjis: 'CJIS',
  'tax-compliance': 'Tax Compliance',
  'ai-boundary': 'AI Boundary',
  'grant-packet': 'Grant Packet',
  edovo: 'Edovo',
  'ics-205': 'ICS-205',
  govcomm: 'GovComm',
  'linked-bn': 'Linked BN',
  irs: 'IRS',
  tdcj: 'TDCJ',
  fema: 'FEMA',
  doj: 'DOJ',
};

const PRIORITY_TAG_ORDER = new Set(['critical', 'overdue', 'compromised', 'spoofed', 'high']);

export function normalizeAgencyNoticeTag(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/^#+/, '')
    .replace(/[\s_]+/g, '-')
    .replace(/[^a-z0-9-]/g, '')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 32);
}

export function parseAgencyNoticeTags(raw: string): string[] {
  const seen = new Set<string>();
  const tags: string[] = [];
  for (const part of raw.split(/[,;\n]+/)) {
    const clean = normalizeAgencyNoticeTag(part);
    if (!clean || seen.has(clean)) continue;
    seen.add(clean);
    tags.push(clean);
    if (tags.length >= 12) break;
  }
  return tags;
}

export function formatAgencyNoticeTagLabel(tag: string): string {
  const normalized = normalizeAgencyNoticeTag(tag);
  if (!normalized) return '';
  if (TAG_LABEL_OVERRIDES[normalized]) return TAG_LABEL_OVERRIDES[normalized];
  return normalized
    .split('-')
    .map((segment) => {
      if (segment.length <= 3 && /^(bn|abn|ai|id|irs|doj|fema|cisa|dps|cjis|ein|pii)$/i.test(segment)) {
        return segment.toUpperCase();
      }
      return segment.charAt(0).toUpperCase() + segment.slice(1);
    })
    .join(' ');
}

export function isPriorityAgencyNoticeTag(tag: string): boolean {
  return PRIORITY_TAG_ORDER.has(normalizeAgencyNoticeTag(tag));
}

export function deriveAgencyNoticeTags(
  notice: AgencyBurnNoticeRecord,
  todayIso = new Date().toISOString().slice(0, 10)
): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  const add = (value: string) => {
    const clean = normalizeAgencyNoticeTag(value);
    if (!clean || seen.has(clean)) return;
    seen.add(clean);
    result.push(clean);
  };

  if (notice.severity === 'CRITICAL') add('critical');
  else if (notice.severity === 'HIGH') add('high');
  if (isAgencyNoticeOverdue(notice, todayIso)) add('overdue');

  if (notice.reason === 'compromised') add('compromised');
  else if (notice.reason === 'spoofed') add('spoofed');
  else if (notice.reason === 'unverified-source') add('unverified');
  else if (notice.reason === 'superseded') add('superseded');
  else if (notice.reason === 'revoked') add('revoked');

  if (notice.targetType === 'credential') add('credential');
  else if (notice.targetType === 'dispatch') add('dispatch');

  const haystack = [
    notice.title,
    notice.targetRef,
    notice.summary,
    notice.requiredAction,
    notice.distributionChannel,
  ].join(' ');

  if (/\bpub[\s-]?4557\b/i.test(haystack)) add('pub-4557');
  if (/\bcji[s]?\b/i.test(haystack)) add('cjis');
  if (/\btaxpayer|\birs\b|\b501\(c\)|\bein\b/i.test(haystack)) add('tax-compliance');
  if (/\bai\s+(?:endpoint|tool|model)|\bpublic commercial ai/i.test(haystack)) add('ai-boundary');
  if (/\bgrant\b/i.test(haystack)) add('grant-packet');
  if (/\bedovo\b/i.test(haystack)) add('edovo');
  if (/\bics[\s-]?205\b/i.test(haystack)) add('ics-205');
  if (/\bgovcomm\b/i.test(haystack)) add('govcomm');
  if (notice.linkedInternalNoticeCode?.trim()) add('linked-bn');

  for (const custom of notice.tags ?? []) {
    add(custom);
  }

  return result;
}

export function collectAgencyNoticeTagCounts(
  notices: AgencyBurnNoticeRecord[],
  todayIso = new Date().toISOString().slice(0, 10)
): Array<{ tag: string; label: string; count: number; isPriority: boolean }> {
  const counts = new Map<string, number>();
  for (const notice of notices) {
    for (const tag of deriveAgencyNoticeTags(notice, todayIso)) {
      counts.set(tag, (counts.get(tag) ?? 0) + 1);
    }
  }
  return Array.from(counts.entries())
    .map(([tag, count]) => ({
      tag,
      label: formatAgencyNoticeTagLabel(tag),
      count,
      isPriority: isPriorityAgencyNoticeTag(tag),
    }))
    .sort((a, b) => {
      if (a.isPriority !== b.isPriority) return a.isPriority ? -1 : 1;
      if (b.count !== a.count) return b.count - a.count;
      return a.label.localeCompare(b.label);
    });
}

export function filterAgencyBurnNotices(
  notices: AgencyBurnNoticeRecord[],
  filters: AgencyBurnNoticeFilters
): AgencyBurnNoticeRecord[] {
  const todayIso = filters.todayIso ?? new Date().toISOString().slice(0, 10);
  const tokens = (filters.query ?? '')
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .map((t) => t.replace(/^#+/, ''))
    .filter(Boolean);
  const selectedTags = Array.from(
    new Set((filters.tags ?? []).map(normalizeAgencyNoticeTag).filter(Boolean))
  );

  return notices.filter((notice) => {
    if (filters.status && filters.status !== 'all' && notice.status !== filters.status) {
      return false;
    }
    if (filters.severity && filters.severity !== 'all' && notice.severity !== filters.severity) {
      return false;
    }
    if (
      filters.agencyId &&
      filters.agencyId !== 'all' &&
      !notice.recipientAgencyIds.includes(filters.agencyId)
    ) {
      return false;
    }
    if (
      filters.onlyPendingReceipts &&
      !notice.receipts.some((r) => r.status === 'PENDING' || r.status === 'SENT' || r.status === 'ESCALATED')
    ) {
      return false;
    }
    if (filters.onlyOverdue && !isAgencyNoticeOverdue(notice, todayIso)) {
      return false;
    }

    const needsTags = selectedTags.length > 0 || tokens.length > 0;
    const noticeTags = needsTags ? deriveAgencyNoticeTags(notice, todayIso) : [];

    if (selectedTags.length > 0 && !selectedTags.every((t) => noticeTags.includes(t))) {
      return false;
    }

    if (tokens.length === 0) return true;

    const reasonLabel =
      BURN_NOTICE_REASON_OPTIONS.find((r) => r.value === notice.reason)?.label ?? notice.reason;
    const targetLabel =
      BURN_NOTICE_TARGET_OPTIONS.find((t) => t.value === notice.targetType)?.label ??
      notice.targetType;
    const searchable = [
      notice.noticeCode,
      notice.title,
      notice.targetRef,
      notice.targetType,
      targetLabel,
      notice.reason,
      reasonLabel,
      notice.severity,
      notice.status,
      notice.summary,
      notice.requiredAction,
      notice.issuerName,
      notice.issuerUnit,
      notice.distributionChannel,
      notice.linkedInternalNoticeCode ?? '',
      ...notice.receipts.flatMap((r) => [r.agencyName, r.agencyAcronym, r.liaisonNote]),
      ...noticeTags.flatMap((tag) => [tag, formatAgencyNoticeTagLabel(tag)]),
    ]
      .join(' ')
      .toLowerCase();

    return tokens.every((token) => searchable.includes(token));
  });
}

export function computeAgencyBurnNoticeMetrics(
  notices: AgencyBurnNoticeRecord[],
  agencies: AgencyPartner[],
  todayIso = new Date().toISOString().slice(0, 10)
): AgencyBurnNoticeMetrics {
  let activeNotices = 0;
  let criticalOpen = 0;
  let overdueReviews = 0;
  let totalReceipts = 0;
  let acknowledgedReceipts = 0;
  let pendingOrSentReceipts = 0;
  let escalatedReceipts = 0;

  for (const notice of notices) {
    if (notice.status === 'ACTIVE') activeNotices++;
    if (
      notice.severity === 'CRITICAL' &&
      (notice.status === 'ACTIVE' || notice.status === 'UNDER_REVIEW')
    ) {
      criticalOpen++;
    }
    if (isAgencyNoticeOverdue(notice, todayIso)) overdueReviews++;

    for (const r of notice.receipts) {
      totalReceipts++;
      if (r.status === 'ACKNOWLEDGED') acknowledgedReceipts++;
      else if (r.status === 'ESCALATED') escalatedReceipts++;
      else pendingOrSentReceipts++;
    }
  }

  return {
    totalNotices: notices.length,
    activeNotices,
    criticalOpen,
    overdueReviews,
    activeAgencies: agencies.filter((a) => a.status === 'ACTIVE').length,
    totalReceipts,
    acknowledgedReceipts,
    pendingOrSentReceipts,
    escalatedReceipts,
    acknowledgmentRatePct:
      totalReceipts > 0 ? Math.round((acknowledgedReceipts / totalReceipts) * 100) : 0,
  };
}

export function crossLogToInternalBurnNotice(
  agencyNotice: AgencyBurnNoticeRecord,
  issuer: BurnNoticeIssuer,
  existingInternal: BurnNoticeRecord[],
  nowIso = new Date().toISOString()
): BurnNoticeRecord {
  const scope = agencyNotice.receipts.map((r) => r.agencyAcronym).join(', ');
  return createBurnNoticeRecord(
    {
      title: `[Agency Cross-Log] ${agencyNotice.title}`,
      severity: agencyNotice.severity,
      targetType: agencyNotice.targetType,
      targetRef: agencyNotice.targetRef,
      reason: agencyNotice.reason,
      issuerId: issuer.id,
      affectedScope: `Partner Agencies: ${scope}`,
      summary: agencyNotice.summary,
      requiredAction: agencyNotice.requiredAction,
      reviewDueDate: agencyNotice.reviewDueDate,
      note: `Cross-logged from Agency Burn Notice ${agencyNotice.noticeCode}.`,
    },
    issuer,
    existingInternal,
    nowIso
  );
}

export function formatAgencyBurnNoticeMarkdown(
  notice: AgencyBurnNoticeRecord,
  issuer?: BurnNoticeIssuer
): string {
  const reasonLabel =
    BURN_NOTICE_REASON_OPTIONS.find((r) => r.value === notice.reason)?.label ?? notice.reason;
  const targetLabel =
    BURN_NOTICE_TARGET_OPTIONS.find((t) => t.value === notice.targetType)?.label ??
    notice.targetType;
  const ackCount = notice.receipts.filter((r) => r.status === 'ACKNOWLEDGED').length;

  return [
    `# PARTNER AGENCY BURN NOTICE — ${notice.noticeCode}`,
    `**Classification Boundary:** Unclassified Institutional Partner Advisory (Locally Generated in DocuLedger — Not a live federal network transmission)`,
    `**Severity:** ${notice.severity} | **Status:** ${notice.status} | **Effective:** ${notice.effectiveDate} | **Review Due:** ${notice.reviewDueDate}`,
    '',
    '## 5-Element Plain-Language Agency Advisory (FCC / NIMS Format)',
    `- **1. Source Authority:** ${notice.issuerName} — ${notice.issuerUnit}${
      issuer?.authorityBasis ? ` (${issuer.authorityBasis})` : ''
    }`,
    `- **2. Event / Reason:** ${reasonLabel} — ${notice.title}`,
    `- **3. Target Reference:** ${targetLabel}: \`${notice.targetRef}\``,
    `- **4. Required Agency Action:** ${notice.requiredAction}`,
    `- **5. Distribution Channel:** ${notice.distributionChannel}`,
    '',
    '## Summary',
    notice.summary,
    '',
    `## Recipient Agency Receipt Ledger (${ackCount}/${notice.receipts.length} Acknowledged)`,
    ...notice.receipts.map(
      (r) =>
        `- **${r.agencyAcronym}** (${r.agencyName}) — \`${r.status}\` · Updated ${r.updatedAtIso.slice(0, 10)} · ${r.liaisonNote}`
    ),
    '',
    '## Integrity & Audit Trail',
    `- **Entity Reference:** JON BRAMMER ENTERPRISE GOVERNMENT (EIN 43-3387304 · JONB)`,
    `- **Integrity Digest:** \`${notice.integrityHash}\``,
    ...(notice.linkedInternalNoticeCode
      ? [`- **Linked Internal Notice:** \`${notice.linkedInternalNoticeCode}\``]
      : []),
    ...(notice.tags && notice.tags.length > 0
      ? [`- **Compliance Tags:** ${notice.tags.map((t) => `\`#${t}\``).join(', ')}`]
      : []),
    '',
    ...notice.timeline.map(
      (evt) =>
        `- \`${evt.timestampIso.slice(0, 19).replace('T', ' ')}Z\` · **${evt.action}**${
          evt.toStatus ? ` -> ${evt.toStatus}` : ''
        } · ${evt.actor}: ${evt.note}`
    ),
  ].join('\n');
}

export function getAgencyDeliveryTone(status: AgencyDeliveryStatus): string {
  if (status === 'ACKNOWLEDGED') {
    return 'border-emerald-200 bg-emerald-50 text-emerald-800';
  }
  if (status === 'ESCALATED') {
    return 'border-red-200 bg-red-50 text-red-800';
  }
  if (status === 'SENT') {
    return 'border-blue-200 bg-blue-50 text-blue-800';
  }
  return 'border-slate-200 bg-slate-100 text-slate-700';
}

export async function generateAgencyBurnNoticePdf(
  notice: AgencyBurnNoticeRecord,
  issuer?: BurnNoticeIssuer
): Promise<{ pdfBytes: Uint8Array; fileName: string; pageCount: number }> {
  const pdfDoc = await PDFDocument.create();
  pdfDoc.setTitle(`${notice.noticeCode} - Partner Agency Burn Notice`);
  pdfDoc.setAuthor('JON BRAMMER ENTERPRISE GOVERNMENT (EIN 43-3387304)');
  pdfDoc.setSubject('Unclassified Institutional Partner Agency Advisory');

  const regular = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const bold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
  const mono = await pdfDoc.embedFont(StandardFonts.Courier);

  const pageWidth = 612;
  const pageHeight = 792;
  const marginX = 44;
  const contentWidth = pageWidth - marginX * 2;
  const minY = 54;

  let page = pdfDoc.addPage([pageWidth, pageHeight]);
  let y = pageHeight - 48;

  const ensureSpace = (needed: number) => {
    if (y - needed < minY) {
      page = pdfDoc.addPage([pageWidth, pageHeight]);
      y = pageHeight - 48;
    }
  };

  const drawTextBlock = (
    text: string,
    opts: {
      font?: typeof regular;
      size?: number;
      color?: ReturnType<typeof rgb>;
      lineGap?: number;
      indent?: number;
    } = {}
  ) => {
    const font = opts.font ?? regular;
    const size = opts.size ?? 9.5;
    const color = opts.color ?? rgb(0.12, 0.16, 0.23);
    const lineHeight = size + (opts.lineGap ?? 3.5);
    const indent = opts.indent ?? 0;
    const lines = wrapTextLines(text, font, size, contentWidth - indent);
    for (const line of lines) {
      ensureSpace(lineHeight + 2);
      if (line) {
        page.drawText(line, { x: marginX + indent, y: y - size, size, font, color });
      }
      y -= lineHeight;
    }
  };

  // Top Header Banner
  const accent =
    notice.severity === 'CRITICAL'
      ? rgb(0.7, 0.11, 0.11)
      : notice.severity === 'HIGH'
        ? rgb(0.71, 0.33, 0.04)
        : rgb(0.11, 0.31, 0.85);

  page.drawRectangle({
    x: 0,
    y: pageHeight - 92,
    width: pageWidth,
    height: 92,
    color: rgb(0.06, 0.09, 0.16),
  });
  page.drawRectangle({
    x: 0,
    y: pageHeight - 96,
    width: pageWidth,
    height: 4,
    color: accent,
  });

  page.drawText(sanitizePdfText(`PARTNER AGENCY BURN NOTICE  |  ${notice.noticeCode}`), {
    x: marginX,
    y: pageHeight - 32,
    size: 10,
    font: bold,
    color: rgb(0.85, 0.9, 0.98),
  });
  page.drawText(sanitizePdfText(`SEVERITY: ${notice.severity}   STATUS: ${notice.status}`), {
    x: marginX,
    y: pageHeight - 49,
    size: 8.5,
    font: mono,
    color: rgb(0.95, 0.97, 1),
  });

  const titleLines = wrapTextLines(notice.title, bold, 13.5, contentWidth).slice(0, 2);
  let titleY = pageHeight - 70;
  for (const line of titleLines) {
    page.drawText(line, {
      x: marginX,
      y: titleY,
      size: 13.5,
      font: bold,
      color: rgb(1, 1, 1),
    });
    titleY -= 15;
  }

  y = pageHeight - 116;

  // Unclassified boundary note
  drawTextBlock(
    'UNCLASSIFIED BOUNDARY: Locally generated institutional advisory packet for DocuLedger (EIN 43-3387304 / JONB). Not a classified federal network transmission.',
    { font: bold, size: 7.5, color: rgb(0.57, 0.25, 0.05), lineGap: 2.5 }
  );
  y -= 8;

  // Metadata strip
  const reasonLabel =
    BURN_NOTICE_REASON_OPTIONS.find((r) => r.value === notice.reason)?.label ?? notice.reason;
  const targetLabel =
    BURN_NOTICE_TARGET_OPTIONS.find((t) => t.value === notice.targetType)?.label ??
    notice.targetType;

  const drawSectionHeading = (label: string) => {
    ensureSpace(28);
    y -= 6;
    page.drawText(sanitizePdfText(label.toUpperCase()), {
      x: marginX,
      y: y - 9,
      size: 8.5,
      font: bold,
      color: rgb(0.11, 0.31, 0.85),
    });
    y -= 13;
    page.drawLine({
      start: { x: marginX, y },
      end: { x: pageWidth - marginX, y },
      thickness: 0.75,
      color: rgb(0.85, 0.88, 0.92),
    });
    y -= 8;
  };

  drawSectionHeading('5-Element Plain-Language Agency Advisory (FCC / NIMS Format)');
  drawTextBlock(
    `1. Source Authority: ${notice.issuerName} - ${notice.issuerUnit}${issuer?.authorityBasis ? ` (${issuer.authorityBasis})` : ''}`,
    { size: 9 }
  );
  drawTextBlock(`2. Event / Reason: ${reasonLabel}`, { size: 9 });
  drawTextBlock(`3. Target Reference (${targetLabel}): ${notice.targetRef}`, { size: 9 });
  drawTextBlock(`4. Distribution Channel: ${notice.distributionChannel}`, { size: 9 });
  drawTextBlock(
    `5. Effective: ${notice.effectiveDate}   |   Review Due: ${notice.reviewDueDate}   |   Issued: ${notice.issuedAtIso.slice(0, 10)}`,
    { size: 9 }
  );

  drawSectionHeading('Executive Summary');
  drawTextBlock(notice.summary, { size: 9.5, lineGap: 4 });

  drawSectionHeading('Required Partner Agency Action');
  drawTextBlock(notice.requiredAction, { font: bold, size: 9.5, lineGap: 4 });

  const ackCount = notice.receipts.filter((r) => r.status === 'ACKNOWLEDGED').length;
  drawSectionHeading(
    `Recipient Agency Receipt Ledger (${ackCount}/${notice.receipts.length} Acknowledged)`
  );
  for (const receipt of notice.receipts) {
    ensureSpace(32);
    drawTextBlock(
      `[${receipt.status}] ${receipt.agencyAcronym} - ${receipt.agencyName}`,
      { font: bold, size: 8.8, lineGap: 2.5 }
    );
    drawTextBlock(
      `Updated: ${receipt.updatedAtIso.slice(0, 10)} | Note: ${receipt.liaisonNote}`,
      { size: 8.2, color: rgb(0.32, 0.38, 0.46), indent: 10, lineGap: 2.5 }
    );
    y -= 3;
  }

  drawSectionHeading('Integrity Fingerprint & Audit Trail');
  drawTextBlock(`Digest: ${notice.integrityHash}`, { font: mono, size: 8 });
  if (notice.linkedInternalNoticeCode) {
    drawTextBlock(`Linked Internal Notice: ${notice.linkedInternalNoticeCode}`, {
      font: mono,
      size: 8,
    });
  }
  y -= 4;
  for (const evt of notice.timeline) {
    drawTextBlock(
      `${evt.timestampIso.slice(0, 19).replace('T', ' ')}Z | ${evt.action}${evt.toStatus ? ` -> ${evt.toStatus}` : ''} | ${evt.actor}: ${evt.note}`,
      { size: 7.8, color: rgb(0.28, 0.33, 0.41), lineGap: 2.5 }
    );
  }

  // Page footers
  const pages = pdfDoc.getPages();
  pages.forEach((p, idx) => {
    p.drawText(
      sanitizePdfText(
        `${notice.noticeCode}  |  JON BRAMMER ENTERPRISE GOVERNMENT (EIN 43-3387304)  |  Page ${idx + 1} of ${pages.length}`
      ),
      {
        x: marginX,
        y: 26,
        size: 7.5,
        font: regular,
        color: rgb(0.45, 0.5, 0.58),
      }
    );
  });

  const pdfBytes = await pdfDoc.save();
  return {
    pdfBytes,
    fileName: `${notice.noticeCode.toLowerCase()}-agency-burn-notice.pdf`,
    pageCount: pages.length,
  };
}

export type AgencyTrackingHealth = 'escalated' | 'action-needed' | 'all-clear' | 'no-notices';

export interface AgencyTrackingRow {
  agency: AgencyPartner;
  totalNotices: number;
  activeNotices: number;
  overdueNotices: number;
  pendingCount: number;
  sentCount: number;
  acknowledgedCount: number;
  escalatedCount: number;
  acknowledgmentRatePct: number;
  health: AgencyTrackingHealth;
  lastUpdatedIso: string | null;
}

export function mergeMissingDefaultAgencies(
  existing: AgencyPartner[],
  defaults: AgencyPartner[] = INITIAL_AGENCY_PARTNERS
): { next: AgencyPartner[]; addedCount: number } {
  const existingIds = new Set(existing.map((a) => a.id));
  const existingNames = new Set(existing.map((a) => a.name.trim().toLowerCase()));
  const missing = defaults.filter(
    (d) => !existingIds.has(d.id) && !existingNames.has(d.name.trim().toLowerCase())
  );
  if (missing.length === 0) {
    return { next: existing, addedCount: 0 };
  }
  return { next: [...existing, ...missing], addedCount: missing.length };
}

export function buildAgencyTrackingMatrix(
  agencies: AgencyPartner[],
  notices: AgencyBurnNoticeRecord[],
  todayIso = new Date().toISOString().slice(0, 10)
): AgencyTrackingRow[] {
  const rows: AgencyTrackingRow[] = agencies.map((agency) => {
    let totalNotices = 0;
    let activeNotices = 0;
    let overdueNotices = 0;
    let pendingCount = 0;
    let sentCount = 0;
    let acknowledgedCount = 0;
    let escalatedCount = 0;
    let lastUpdatedIso: string | null = null;

    for (const notice of notices) {
      const receipt = notice.receipts.find((r) => r.agencyId === agency.id);
      if (!receipt) continue;
      totalNotices++;
      if (notice.status === 'ACTIVE' || notice.status === 'UNDER_REVIEW') {
        activeNotices++;
      }
      if (isAgencyNoticeOverdue(notice, todayIso)) {
        overdueNotices++;
      }
      if (receipt.status === 'PENDING') pendingCount++;
      else if (receipt.status === 'SENT') sentCount++;
      else if (receipt.status === 'ACKNOWLEDGED') acknowledgedCount++;
      else if (receipt.status === 'ESCALATED') escalatedCount++;

      if (!lastUpdatedIso || receipt.updatedAtIso > lastUpdatedIso) {
        lastUpdatedIso = receipt.updatedAtIso;
      }
    }

    const acknowledgmentRatePct =
      totalNotices > 0 ? Math.round((acknowledgedCount / totalNotices) * 100) : 0;

    let health: AgencyTrackingHealth = 'no-notices';
    if (totalNotices > 0) {
      if (escalatedCount > 0 || overdueNotices > 0) health = 'escalated';
      else if (pendingCount > 0 || sentCount > 0) health = 'action-needed';
      else health = 'all-clear';
    }

    return {
      agency,
      totalNotices,
      activeNotices,
      overdueNotices,
      pendingCount,
      sentCount,
      acknowledgedCount,
      escalatedCount,
      acknowledgmentRatePct,
      health,
      lastUpdatedIso,
    };
  });

  const healthOrder: Record<AgencyTrackingHealth, number> = {
    escalated: 0,
    'action-needed': 1,
    'all-clear': 2,
    'no-notices': 3,
  };

  rows.sort(
    (a, b) =>
      healthOrder[a.health] - healthOrder[b.health] ||
      b.totalNotices - a.totalNotices ||
      a.agency.acronym.localeCompare(b.agency.acronym)
  );

  return rows;
}

export function getAgencyHealthTone(health: AgencyTrackingHealth): string {
  if (health === 'escalated') return 'border-red-200 bg-red-50 text-red-800';
  if (health === 'action-needed') return 'border-amber-200 bg-amber-50 text-amber-800';
  if (health === 'all-clear') return 'border-emerald-200 bg-emerald-50 text-emerald-800';
  return 'border-slate-200 bg-slate-50 text-slate-600';
}

function escapeCsvCell(value: string | number): string {
  const s = String(value);
  if (/[",\n\r]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export function formatAllAgencyTrackerCsv(rows: AgencyTrackingRow[]): string {
  const headers = [
    'Acronym',
    'Agency Name',
    'Jurisdiction',
    'Status',
    'Division',
    'Health',
    'Total Notices',
    'Active Notices',
    'Overdue Notices',
    'Pending',
    'Sent',
    'Acknowledged',
    'Escalated',
    'Ack Rate (%)',
    'Last Updated',
    'Liaison',
    'Channel',
  ];

  const lines = [
    headers.join(','),
    ...rows.map((r) =>
      [
        r.agency.acronym,
        r.agency.name,
        r.agency.jurisdiction,
        r.agency.status,
        r.agency.division,
        r.health,
        r.totalNotices,
        r.activeNotices,
        r.overdueNotices,
        r.pendingCount,
        r.sentCount,
        r.acknowledgedCount,
        r.escalatedCount,
        r.acknowledgmentRatePct,
        r.lastUpdatedIso ? r.lastUpdatedIso.slice(0, 10) : '',
        r.agency.liaisonName,
        r.agency.contactChannel,
      ]
        .map(escapeCsvCell)
        .join(',')
    ),
  ];

  return lines.join('\n');
}

export function activateAllAgencyBurnNotices(
  notices: AgencyBurnNoticeRecord[],
  actor: string,
  nowIso = new Date().toISOString()
): { next: AgencyBurnNoticeRecord[]; activatedCount: number } {
  const cleanActor = actor.trim() || 'Authorized Officer';
  let activatedCount = 0;

  const next = notices.map((notice) => {
    if (notice.status === 'ACTIVE') return notice;
    activatedCount++;
    return transitionAgencyNoticeStatus(
      notice,
      'ACTIVE',
      cleanActor,
      'Batch activation: restored to ACTIVE status via Activate All Agency Burn Notices.',
      nowIso
    );
  });

  return { next: activatedCount > 0 ? next : notices, activatedCount };
}

export function activateAllAgencyPartners(
  agencies: AgencyPartner[],
  defaults: AgencyPartner[] = INITIAL_AGENCY_PARTNERS
): { next: AgencyPartner[]; addedCount: number; reactivatedCount: number } {
  const merged = mergeMissingDefaultAgencies(agencies, defaults);
  let reactivatedCount = 0;

  const next = merged.next.map((agency) => {
    if (agency.status === 'ACTIVE') return agency;
    reactivatedCount++;
    return { ...agency, status: 'ACTIVE' as const };
  });

  return {
    next: reactivatedCount > 0 ? next : merged.next,
    addedCount: merged.addedCount,
    reactivatedCount,
  };
}

export function getUncoveredActiveAgencies(
  agencies: AgencyPartner[],
  notices: AgencyBurnNoticeRecord[]
): AgencyPartner[] {
  const coveredIds = new Set<string>();
  for (const notice of notices) {
    if (notice.status === 'ACTIVE') {
      for (const agencyId of notice.recipientAgencyIds) {
        coveredIds.add(agencyId);
      }
    }
  }
  return agencies.filter((agency) => agency.status === 'ACTIVE' && !coveredIds.has(agency.id));
}

export function ensureAllAgenciesActiveNotice(
  notices: AgencyBurnNoticeRecord[],
  agencies: AgencyPartner[],
  issuer: BurnNoticeIssuer,
  actor: string,
  nowIso = new Date().toISOString()
): {
  nextNotices: AgencyBurnNoticeRecord[];
  createdNotice: AgencyBurnNoticeRecord | null;
  activatedNoticeCount: number;
  uncoveredCount: number;
} {
  const activated = activateAllAgencyBurnNotices(notices, actor, nowIso);
  const uncovered = getUncoveredActiveAgencies(agencies, activated.next);

  if (uncovered.length === 0) {
    return {
      nextNotices: activated.next,
      createdNotice: null,
      activatedNoticeCount: activated.activatedCount,
      uncoveredCount: 0,
    };
  }

  const effectiveDate = nowIso.slice(0, 10);
  const reviewDate = new Date(Date.parse(nowIso) || Date.now());
  reviewDate.setUTCDate(reviewDate.getUTCDate() + 30);
  const reviewDueDate = reviewDate.toISOString().slice(0, 10);

  const createdNotice = createAgencyBurnNotice(
    {
      title: `Active All-Agency Standing Burn Notice Coverage (${uncovered.length} Desk${uncovered.length === 1 ? '' : 's'})`,
      severity: 'HIGH',
      targetType: 'external-source',
      targetRef: 'All Active Partner Agencies — EIN 43-3387304 / JONB Verification & Boundary Standing Advisory',
      reason: 'unverified-source',
      issuerId: issuer.id,
      recipientAgencyIds: uncovered.map((ag) => ag.id),
      distributionChannel: 'ICS-205 Redundant Multi-Channel Alert',
      summary:
        'Standing active advisory extending DocuLedger verification, spoofed-sender quarantine, and IRS Pub 4557 / public CJIS-aligned boundary controls across all uncovered partner agency desks.',
      requiredAction:
        'Confirm sender identity (EIN 43-3387304 · JONB), reject unverified or unredacted external submissions, and log acknowledgment for active agency coverage tracking.',
      effectiveDate,
      reviewDueDate,
      note: `Auto-generated via Activate All-Agency Coverage for ${uncovered.length} previously uncovered active agency desk(s).`,
    },
    issuer,
    agencies,
    activated.next,
    nowIso
  );

  return {
    nextNotices: [createdNotice, ...activated.next],
    createdNotice,
    activatedNoticeCount: activated.activatedCount,
    uncoveredCount: uncovered.length,
  };
}


