import type { User } from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import { ADMIN_EMAIL, db, handleFirestoreError, OperationType } from '../lib/firebase';
import type {
  AgencyBurnNoticeRecord,
  AgencyDeliveryReceipt,
  AgencyDeliveryStatus,
  AgencyJurisdiction,
  AgencyPartner,
  AgencyPartnerStatus,
  BurnNoticeReason,
  BurnNoticeSeverity,
  BurnNoticeStatus,
  BurnNoticeTargetType,
  StrategicDirective,
} from '../types';

export type CloudNoticeStatus = 'ACTIVE' | 'UNDER_REVIEW' | 'RESOLVED' | 'RETIRED';

export const MAX_SYNC_DOCS = 100;
const MAX_BATCH_OPS = 350;

export function sanitizeId(raw: string, fallbackPrefix = 'item'): string {
  const cleaned = String(raw || '')
    .trim()
    .replace(/[^a-zA-Z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 128);
  return cleaned.length > 0 ? cleaned : `${fallbackPrefix}-001`;
}

export function clampText(raw: string | undefined | null, maxLen: number, fallback = ''): string {
  const value = String(raw ?? fallback).trim();
  return value.length <= maxLen ? value : value.slice(0, maxLen);
}

export function ensureMinLength(raw: string, minLen: number, maxLen: number, fallback: string): string {
  const value = clampText(raw, maxLen, fallback);
  return value.length >= minLen ? value : clampText(fallback, maxLen, fallback);
}

export function sanitizeNoticeCode(raw: string, fallbackIndex = 1): string {
  const trimmed = String(raw || '').trim().toUpperCase();
  if (/^ABN-[0-9]{4}-[0-9]{3,6}$/.test(trimmed)) {
    return trimmed;
  }
  const yearMatch = trimmed.match(/20[0-9]{2}/);
  const year = yearMatch ? yearMatch[0] : String(new Date().getUTCFullYear());
  const digits = trimmed.replace(/\D/g, '').slice(-6);
  const suffix = digits.length >= 3 ? digits : String(fallbackIndex).padStart(3, '0');
  return `ABN-${year}-${suffix.slice(0, 6)}`;
}

export function toCloudNoticeStatus(status: BurnNoticeStatus): CloudNoticeStatus {
  switch (status) {
    case 'UNDER_REVIEW':
      return 'UNDER_REVIEW';
    case 'CONTAINED':
    case 'RESCINDED':
      return 'RESOLVED';
    case 'ARCHIVED':
      return 'RETIRED';
    case 'ACTIVE':
    default:
      return 'ACTIVE';
  }
}

export function fromCloudNoticeStatus(status: unknown): BurnNoticeStatus {
  switch (status) {
    case 'UNDER_REVIEW':
      return 'UNDER_REVIEW';
    case 'RESOLVED':
      return 'CONTAINED';
    case 'RETIRED':
      return 'ARCHIVED';
    case 'ACTIVE':
    default:
      return 'ACTIVE';
  }
}

function toCloudJurisdiction(value: string): AgencyJurisdiction {
  if (value === 'federal' || value === 'state' || value === 'local' || value === 'oversight') {
    return value;
  }
  return 'federal';
}

function toCloudPartnerStatus(value: string): AgencyPartnerStatus {
  if (value === 'ACTIVE' || value === 'PAUSED' || value === 'OFFBOARDED') {
    return value;
  }
  return 'ACTIVE';
}

function toCloudSeverity(value: string): 'CRITICAL' | 'HIGH' | 'MODERATE' | 'ADVISORY' {
  if (value === 'CRITICAL' || value === 'HIGH' || value === 'MODERATE' || value === 'ADVISORY') {
    return value;
  }
  return 'HIGH';
}

function toCloudReceiptStatus(value: string): AgencyDeliveryStatus {
  if (value === 'PENDING' || value === 'SENT' || value === 'ACKNOWLEDGED' || value === 'ESCALATED') {
    return value;
  }
  return 'PENDING';
}

function toCloudPriority(value: string): 'critical' | 'high' | 'standard' {
  if (value === 'critical' || value === 'high' || value === 'standard') {
    return value;
  }
  return 'standard';
}

function timestampToIso(value: unknown): string {
  if (value instanceof Timestamp) {
    return value.toDate().toISOString();
  }
  if (typeof value === 'string' && value.length > 0) {
    return value;
  }
  return new Date().toISOString();
}

export function toCloudAgencyPartnerPayload(partner: AgencyPartner, ownerId: string) {
  const id = sanitizeId(partner.id, 'agency');
  const payload: {
    id: string;
    ownerId: string;
    name: string;
    acronym: string;
    jurisdiction: AgencyJurisdiction;
    division: string;
    liaisonName: string;
    contactChannel: string;
    status: AgencyPartnerStatus;
    notes: string;
  } = {
    id,
    ownerId: sanitizeId(ownerId, 'user'),
    name: ensureMinLength(partner.name, 2, 180, 'Partner Agency'),
    acronym: ensureMinLength(partner.acronym, 2, 32, 'AGY'),
    jurisdiction: toCloudJurisdiction(partner.jurisdiction),
    division: clampText(partner.division, 180, ''),
    liaisonName: clampText(partner.liaisonName, 140, ''),
    contactChannel: clampText(partner.contactChannel, 160, ''),
    status: toCloudPartnerStatus(partner.status),
    notes: clampText(partner.notes, 500, ''),
  };
  return payload;
}

export function toCloudAgencyNoticePayload(
  notice: AgencyBurnNoticeRecord,
  ownerId: string,
  index = 1
) {
  const id = sanitizeId(notice.id, `abn-${index}`);
  const receipts = (notice.receipts || []).slice(0, 500);
  const recipientCount = receipts.length;
  const acknowledgedCount = Math.min(
    recipientCount,
    receipts.filter((r) => r.status === 'ACKNOWLEDGED').length
  );

  return {
    id,
    ownerId: sanitizeId(ownerId, 'user'),
    noticeCode: sanitizeNoticeCode(notice.noticeCode, index),
    title: ensureMinLength(notice.title, 3, 200, 'Agency Burn Notice'),
    severity: toCloudSeverity(notice.severity),
    status: toCloudNoticeStatus(notice.status),
    targetType: clampText(notice.targetType, 40, 'entity-notice'),
    targetRef: clampText(notice.targetRef, 200, 'Unspecified'),
    reason: clampText(notice.reason, 60, 'unverified-source'),
    issuerName: clampText(notice.issuerName, 160, 'Operator Command'),
    distributionChannel: clampText(notice.distributionChannel, 140, 'Direct Liaison'),
    summary: clampText(notice.summary, 2000, ''),
    requiredAction: clampText(notice.requiredAction, 1000, ''),
    effectiveDate: clampText(notice.effectiveDate, 20, new Date().toISOString().slice(0, 10)),
    reviewDueDate: clampText(notice.reviewDueDate, 20, new Date().toISOString().slice(0, 10)),
    integrityHash: clampText(notice.integrityHash, 128, ''),
    recipientCount,
    acknowledgedCount,
  };
}

export function toCloudReceiptPayload(receipt: AgencyDeliveryReceipt, ownerId: string) {
  const agencyId = sanitizeId(receipt.agencyId, 'agency');
  return {
    agencyId,
    ownerId: sanitizeId(ownerId, 'user'),
    agencyAcronym: ensureMinLength(receipt.agencyAcronym, 1, 32, 'AGY'),
    agencyName: clampText(receipt.agencyName, 180, 'Partner Agency'),
    status: toCloudReceiptStatus(receipt.status),
    liaisonNote: clampText(receipt.liaisonNote, 500, ''),
  };
}

export function toCloudDirectivePayload(directive: StrategicDirective, ownerId: string) {
  const id = sanitizeId(directive.id, 'directive');
  return {
    id,
    ownerId: sanitizeId(ownerId, 'user'),
    title: ensureMinLength(directive.title, 2, 200, 'Strategic Directive'),
    priority: toCloudPriority(directive.priority),
    category: clampText(directive.category, 80, 'Governance'),
    rationale: clampText(directive.rationale, 1000, ''),
    sourceCitations: clampText(directive.sourceCitations, 300, ''),
    completed: Boolean(directive.completed),
  };
}

export interface WorkspaceSyncPayload {
  agencies: AgencyPartner[];
  agencyNotices: AgencyBurnNoticeRecord[];
  directives: StrategicDirective[];
}

export interface PushSyncResult {
  agenciesCount: number;
  noticesCount: number;
  receiptsCount: number;
  directivesCount: number;
  skippedRetiredCount: number;
  syncedAtIso: string;
}

export interface PullSyncResult {
  agencies: AgencyPartner[];
  agencyNotices: AgencyBurnNoticeRecord[];
  directives: StrategicDirective[];
  pulledAtIso: string;
}

const inFlightUserDocEnsures = new Map<string, Promise<void>>();
const syncedUserDocSignatures = new Map<string, string>();

export async function ensureUserDocs(user: User): Promise<void> {
  const uid = user.uid;
  const existingInFlight = inFlightUserDocEnsures.get(uid);
  if (existingInFlight) {
    return existingInFlight;
  }

  const safeDisplayName = ensureMinLength(
    user.displayName || user.email?.split('@')[0] || 'Enterprise Operator',
    1,
    120,
    'Enterprise Operator'
  );
  const safePhotoUrl = user.photoURL ? clampText(user.photoURL, 500) : undefined;
  const safeEmail = user.email ? clampText(user.email, 254) : '';
  const signature = `${safeDisplayName}|${safePhotoUrl ?? ''}|${safeEmail}`;

  if (syncedUserDocSignatures.get(uid) === signature) {
    return;
  }

  const promise = (async () => {
    const userPath = `users/${uid}`;
    const privatePath = `users/${uid}/private/info`;
    const userRef = doc(db, 'users', uid);
    const privateRef = doc(db, 'users', uid, 'private', 'info');

    let existingProfile;
    try {
      existingProfile = await getDoc(userRef);
    } catch (err) {
      handleFirestoreError(err, OperationType.GET, userPath);
    }

    if (!existingProfile.exists()) {
      const profileData: Record<string, unknown> = {
        uid,
        displayName: safeDisplayName,
        role: 'member',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (safePhotoUrl) {
        profileData.photoUrl = safePhotoUrl;
      }
      try {
        await setDoc(userRef, profileData);
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, userPath);
      }
    } else {
      const current = existingProfile.data();
      const needsNameUpdate = current?.displayName !== safeDisplayName;
      const needsPhotoUpdate = Boolean(safePhotoUrl) && current?.photoUrl !== safePhotoUrl;
      if (needsNameUpdate || needsPhotoUpdate) {
        const updateData: Record<string, unknown> = {
          displayName: safeDisplayName,
          updatedAt: serverTimestamp(),
        };
        if (safePhotoUrl) {
          updateData.photoUrl = safePhotoUrl;
        }
        try {
          await updateDoc(userRef, updateData);
        } catch (err) {
          handleFirestoreError(err, OperationType.UPDATE, userPath);
        }
      }
    }

    if (safeEmail) {
      let existingPrivate;
      try {
        existingPrivate = await getDoc(privateRef);
      } catch (err) {
        handleFirestoreError(err, OperationType.GET, privatePath);
      }

      if (!existingPrivate.exists()) {
        try {
          await setDoc(privateRef, {
            uid,
            email: safeEmail,
            updatedAt: serverTimestamp(),
          });
        } catch (err) {
          handleFirestoreError(err, OperationType.CREATE, privatePath);
        }
      } else if (existingPrivate.data()?.email !== safeEmail) {
        try {
          await updateDoc(privateRef, {
            email: safeEmail,
            updatedAt: serverTimestamp(),
          });
        } catch (err) {
          handleFirestoreError(err, OperationType.UPDATE, privatePath);
        }
      }
    }

    syncedUserDocSignatures.set(uid, signature);
  })();

  inFlightUserDocEnsures.set(uid, promise);
  try {
    await promise;
  } finally {
    inFlightUserDocEnsures.delete(uid);
  }
}

export async function pushWorkspaceToCloud(
  user: User,
  workspace: WorkspaceSyncPayload
): Promise<PushSyncResult> {
  const uid = user.uid;
  const isAdmin = Boolean(user.emailVerified && user.email === ADMIN_EMAIL);

  const agenciesCol = collection(db, 'users', uid, 'agencyPartners');
  const noticesCol = collection(db, 'users', uid, 'agencyBurnNotices');
  const directivesCol = collection(db, 'users', uid, 'directives');

  let existingAgencyIds = new Set<string>();
  let existingNoticeStatuses = new Map<string, string>();
  let existingDirectiveIds = new Set<string>();

  try {
    const [agencySnap, noticeSnap, directiveSnap] = await Promise.all([
      getDocs(query(agenciesCol, limit(MAX_SYNC_DOCS))),
      getDocs(query(noticesCol, limit(MAX_SYNC_DOCS))),
      getDocs(query(directivesCol, limit(MAX_SYNC_DOCS))),
    ]);
    existingAgencyIds = new Set(agencySnap.docs.map((d) => d.id));
    noticeSnap.docs.forEach((d) => {
      const status = String(d.data()?.status || 'ACTIVE');
      existingNoticeStatuses.set(d.id, status);
    });
    existingDirectiveIds = new Set(directiveSnap.docs.map((d) => d.id));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, `users/${uid}`);
  }

  type BatchOp = (batch: ReturnType<typeof writeBatch>) => void;
  const agencyOps: BatchOp[] = [];
  const directiveOps: BatchOp[] = [];

  let agenciesCount = 0;
  let noticesCount = 0;
  let receiptsCount = 0;
  let directivesCount = 0;
  let skippedRetiredCount = 0;

  // 1. Partner agencies
  for (const partner of workspace.agencies.slice(0, MAX_SYNC_DOCS)) {
    const payload = toCloudAgencyPartnerPayload(partner, uid);
    const ref = doc(db, 'users', uid, 'agencyPartners', payload.id);
    if (existingAgencyIds.has(payload.id)) {
      const { name, acronym, jurisdiction, division, liaisonName, contactChannel, status, notes } =
        payload;
      agencyOps.push((batch) =>
        batch.update(ref, {
          name,
          acronym,
          jurisdiction,
          division,
          liaisonName,
          contactChannel,
          status,
          notes,
          updatedAt: serverTimestamp(),
        })
      );
    } else {
      agencyOps.push((batch) =>
        batch.set(ref, {
          ...payload,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        })
      );
    }
    agenciesCount += 1;
  }

  // 2. Directives
  for (const directive of workspace.directives.slice(0, MAX_SYNC_DOCS)) {
    const payload = toCloudDirectivePayload(directive, uid);
    const ref = doc(db, 'users', uid, 'directives', payload.id);
    if (existingDirectiveIds.has(payload.id)) {
      const { title, priority, category, rationale, sourceCitations, completed } = payload;
      directiveOps.push((batch) =>
        batch.update(ref, {
          title,
          priority,
          category,
          rationale,
          sourceCitations,
          completed,
          updatedAt: serverTimestamp(),
        })
      );
    } else {
      directiveOps.push((batch) =>
        batch.set(ref, {
          ...payload,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        })
      );
    }
    directivesCount += 1;
  }

  // 3. Agency burn notices + per-agency receipts (parent & receipts in same atomic batch so existsAfter succeeds)
  const limitedNotices = workspace.agencyNotices.slice(0, MAX_SYNC_DOCS);
  for (let i = 0; i < limitedNotices.length; i += 1) {
    const notice = limitedNotices[i];
    const payload = toCloudAgencyNoticePayload(notice, uid, i + 1);
    const existingStatus = existingNoticeStatuses.get(payload.id);

    if (existingStatus === 'RETIRED' && !isAdmin) {
      skippedRetiredCount += 1;
      continue;
    }

    const noticeRef = doc(db, 'users', uid, 'agencyBurnNotices', payload.id);
    let existingReceiptIds = new Set<string>();
    if (existingStatus) {
      try {
        const receiptSnap = await getDocs(
          query(collection(db, 'users', uid, 'agencyBurnNotices', payload.id, 'receipts'), limit(MAX_SYNC_DOCS))
        );
        existingReceiptIds = new Set(receiptSnap.docs.map((d) => d.id));
      } catch (err) {
        handleFirestoreError(err, OperationType.LIST, `users/${uid}/agencyBurnNotices/${payload.id}/receipts`);
      }
    }

    const noticeOps: BatchOp[] = [];
    if (existingStatus) {
      const {
        title,
        severity,
        status,
        targetType,
        targetRef,
        reason,
        issuerName,
        distributionChannel,
        summary,
        requiredAction,
        effectiveDate,
        reviewDueDate,
        integrityHash,
        recipientCount,
        acknowledgedCount,
      } = payload;
      noticeOps.push((batch) =>
        batch.update(noticeRef, {
          title,
          severity,
          status,
          targetType,
          targetRef,
          reason,
          issuerName,
          distributionChannel,
          summary,
          requiredAction,
          effectiveDate,
          reviewDueDate,
          integrityHash,
          recipientCount,
          acknowledgedCount,
          updatedAt: serverTimestamp(),
        })
      );
    } else {
      noticeOps.push((batch) =>
        batch.set(noticeRef, {
          ...payload,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        })
      );
    }

    for (const receipt of (notice.receipts || []).slice(0, MAX_SYNC_DOCS)) {
      const rPayload = toCloudReceiptPayload(receipt, uid);
      const receiptRef = doc(
        db,
        'users',
        uid,
        'agencyBurnNotices',
        payload.id,
        'receipts',
        rPayload.agencyId
      );
      if (existingReceiptIds.has(rPayload.agencyId)) {
        const { status, liaisonNote, agencyAcronym, agencyName } = rPayload;
        noticeOps.push((batch) =>
          batch.update(receiptRef, {
            status,
            liaisonNote,
            agencyAcronym,
            agencyName,
            updatedAt: serverTimestamp(),
          })
        );
      } else {
        noticeOps.push((batch) =>
          batch.set(receiptRef, {
            ...rPayload,
            updatedAt: serverTimestamp(),
          })
        );
      }
      receiptsCount += 1;
    }

    noticesCount += 1;
    // Keep parent notice and all of its receipts together inside the same batch chunk.
    if (noticeOps.length <= MAX_BATCH_OPS) {
      let currentBatch = writeBatch(db);
      noticeOps.forEach((op) => op(currentBatch));
      try {
        await currentBatch.commit();
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, `users/${uid}/agencyBurnNotices/${payload.id}`);
      }
    } else {
      // Fallback chunking if a notice ever exceeds batch cap (first chunk commits parent).
      for (let start = 0; start < noticeOps.length; start += MAX_BATCH_OPS) {
        const slice = noticeOps.slice(start, start + MAX_BATCH_OPS);
        const batch = writeBatch(db);
        slice.forEach((op) => op(batch));
        try {
          await batch.commit();
        } catch (err) {
          handleFirestoreError(err, OperationType.WRITE, `users/${uid}/agencyBurnNotices/${payload.id}`);
        }
      }
    }
  }

  // Commit partner agency ops in bounded batches with exact path diagnostics.
  for (let start = 0; start < agencyOps.length; start += MAX_BATCH_OPS) {
    const slice = agencyOps.slice(start, start + MAX_BATCH_OPS);
    const batch = writeBatch(db);
    slice.forEach((op) => op(batch));
    try {
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `users/${uid}/agencyPartners`);
    }
  }

  // Commit directive ops in bounded batches with exact path diagnostics.
  for (let start = 0; start < directiveOps.length; start += MAX_BATCH_OPS) {
    const slice = directiveOps.slice(start, start + MAX_BATCH_OPS);
    const batch = writeBatch(db);
    slice.forEach((op) => op(batch));
    try {
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `users/${uid}/directives`);
    }
  }

  return {
    agenciesCount,
    noticesCount,
    receiptsCount,
    directivesCount,
    skippedRetiredCount,
    syncedAtIso: new Date().toISOString(),
  };
}

export async function pullWorkspaceFromCloud(user: User): Promise<PullSyncResult> {
  const uid = user.uid;

  try {
    const [agencySnap, noticeSnap, directiveSnap] = await Promise.all([
      getDocs(query(collection(db, 'users', uid, 'agencyPartners'), limit(MAX_SYNC_DOCS))),
      getDocs(query(collection(db, 'users', uid, 'agencyBurnNotices'), limit(MAX_SYNC_DOCS))),
      getDocs(query(collection(db, 'users', uid, 'directives'), limit(MAX_SYNC_DOCS))),
    ]);

    const agencies: AgencyPartner[] = agencySnap.docs.map((d) => {
      const data = d.data();
      return {
        id: String(data.id || d.id),
        name: String(data.name || ''),
        acronym: String(data.acronym || ''),
        jurisdiction: toCloudJurisdiction(String(data.jurisdiction || 'federal')),
        division: String(data.division || ''),
        liaisonName: String(data.liaisonName || ''),
        contactChannel: String(data.contactChannel || ''),
        status: toCloudPartnerStatus(String(data.status || 'ACTIVE')),
        notes: String(data.notes || ''),
        createdAtIso: timestampToIso(data.createdAt),
      };
    });

    const agencyNotices: AgencyBurnNoticeRecord[] = await Promise.all(
      noticeSnap.docs.map(async (d) => {
        const data = d.data();
        const receiptsSnap = await getDocs(
          query(
            collection(db, 'users', uid, 'agencyBurnNotices', d.id, 'receipts'),
            limit(MAX_SYNC_DOCS)
          )
        );
        const receipts: AgencyDeliveryReceipt[] = receiptsSnap.docs.map((rd) => {
          const rData = rd.data();
          const updatedAtIso = timestampToIso(rData.updatedAt);
          const status = toCloudReceiptStatus(String(rData.status || 'PENDING'));
          return {
            agencyId: String(rData.agencyId || rd.id),
            agencyName: String(rData.agencyName || ''),
            agencyAcronym: String(rData.agencyAcronym || ''),
            status,
            sentAtIso: status !== 'PENDING' ? updatedAtIso : undefined,
            acknowledgedAtIso: status === 'ACKNOWLEDGED' ? updatedAtIso : undefined,
            updatedAtIso,
            liaisonNote: String(rData.liaisonNote || ''),
          };
        });

        const severityRaw = String(data.severity || 'HIGH');
        const severity: BurnNoticeSeverity =
          severityRaw === 'CRITICAL' || severityRaw === 'ADVISORY' ? severityRaw : 'HIGH';

        const createdAtIso = timestampToIso(data.createdAt);
        const updatedAtIso = timestampToIso(data.updatedAt);

        return {
          id: String(data.id || d.id),
          noticeCode: String(data.noticeCode || 'ABN-2026-001'),
          title: String(data.title || ''),
          severity,
          status: fromCloudNoticeStatus(data.status),
          targetType: (String(data.targetType || 'entity-notice') as BurnNoticeTargetType),
          targetRef: String(data.targetRef || ''),
          reason: (String(data.reason || 'unverified-source') as BurnNoticeReason),
          issuerId: 'cloud-sync',
          issuerName: String(data.issuerName || 'Operator Command'),
          issuerUnit: 'Cloud Workspace',
          recipientAgencyIds: receipts.map((r) => r.agencyId),
          receipts,
          distributionChannel: String(data.distributionChannel || 'Direct Liaison'),
          summary: String(data.summary || ''),
          requiredAction: String(data.requiredAction || ''),
          effectiveDate: String(data.effectiveDate || createdAtIso.slice(0, 10)),
          reviewDueDate: String(data.reviewDueDate || createdAtIso.slice(0, 10)),
          issuedAtIso: createdAtIso,
          updatedAtIso,
          integrityHash: String(data.integrityHash || ''),
          timeline: [
            {
              id: `cloud-${d.id}`,
              timestampIso: updatedAtIso,
              actor: 'Cloud Sync',
              action: 'UPDATED',
              note: 'Synchronized from jon-brammer-enterprise Firestore workspace.',
            },
          ],
        };
      })
    );

    const directives: StrategicDirective[] = directiveSnap.docs.map((d) => {
      const data = d.data();
      return {
        id: String(data.id || d.id),
        title: String(data.title || ''),
        priority: toCloudPriority(String(data.priority || 'standard')),
        category: String(data.category || 'Governance'),
        rationale: String(data.rationale || ''),
        sourceCitations: String(data.sourceCitations || ''),
        completed: Boolean(data.completed),
        createdAt: timestampToIso(data.createdAt),
      };
    });

    return {
      agencies,
      agencyNotices,
      directives,
      pulledAtIso: new Date().toISOString(),
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, `users/${uid}`);
  }
}
