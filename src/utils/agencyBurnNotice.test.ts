import assert from 'node:assert/strict';
import test from 'node:test';
import { PDFDocument } from 'pdf-lib';
import {
  activateAllAgencyBurnNotices,
  activateAllAgencyPartners,
  buildAgencyTrackingMatrix,
  collectAgencyNoticeTagCounts,
  computeAgencyBurnNoticeMetrics,
  createAgencyBurnNotice,
  createAgencyPartner,
  crossLogToInternalBurnNotice,
  deriveAgencyNoticeTags,
  ensureAllAgenciesActiveNotice,
  filterAgencyBurnNotices,
  formatAgencyBurnNoticeMarkdown,
  formatAllAgencyTrackerCsv,
  generateAgencyBurnNoticePdf,
  generateNextAgencyNoticeCode,
  getUncoveredActiveAgencies,
  INITIAL_AGENCY_BURN_NOTICES,
  INITIAL_AGENCY_PARTNERS,
  isAgencyNoticeOverdue,
  markAllReceiptsSent,
  mergeMissingDefaultAgencies,
  normalizeAgencyNoticeTag,
  parseAgencyNoticeTags,
  transitionAgencyNoticeStatus,
  updateAgencyReceiptStatus,
  validateAgencyBurnNoticeInput,
  validateAgencyPartnerInput,
} from './agencyBurnNotice';
import { INITIAL_BURN_ISSUERS, INITIAL_BURN_NOTICES } from './burnNotice';

test('generateNextAgencyNoticeCode increments ABN codes sequentially per year', () => {
  assert.equal(generateNextAgencyNoticeCode(INITIAL_AGENCY_BURN_NOTICES, 2026), 'ABN-2026-003');
  assert.equal(generateNextAgencyNoticeCode(INITIAL_AGENCY_BURN_NOTICES, 2027), 'ABN-2027-001');
  assert.equal(generateNextAgencyNoticeCode([], 2026), 'ABN-2026-001');
});

test('validateAgencyPartnerInput enforces required fields and blocks duplicates', () => {
  assert.match(
    validateAgencyPartnerInput(
      {
        name: 'AB',
        acronym: 'TX',
        jurisdiction: 'state',
        division: 'Ops',
        liaisonName: '',
        contactChannel: '',
      },
      INITIAL_AGENCY_PARTNERS
    ) || '',
    /at least 3/i
  );

  assert.match(
    validateAgencyPartnerInput(
      {
        name: 'Texas Department of Public Safety (TX DPS / CSA)',
        acronym: 'TX DPS',
        jurisdiction: 'state',
        division: 'New Desk',
        liaisonName: '',
        contactChannel: '',
      },
      INITIAL_AGENCY_PARTNERS
    ) || '',
    /already registered/i
  );

  assert.equal(
    validateAgencyPartnerInput(
      {
        name: 'Austin Office of Homeland Security',
        acronym: 'AOHS',
        jurisdiction: 'local',
        division: 'Emergency Alerts Desk',
        liaisonName: 'Duty Officer',
        contactChannel: 'Plain-Language Email',
      },
      INITIAL_AGENCY_PARTNERS
    ),
    null
  );
});

test('validateAgencyBurnNoticeInput rejects missing recipients, paused agencies, and invalid dates', () => {
  const paused = {
    ...createAgencyPartner({
      name: 'County QA Desk',
      acronym: 'CQA',
      jurisdiction: 'local',
      division: 'QA',
      liaisonName: 'Lead',
      contactChannel: 'Email',
    }),
    status: 'PAUSED' as const,
  };

  const base = {
    title: 'Spoofed Bulletin Warning',
    severity: 'CRITICAL' as const,
    targetType: 'dispatch' as const,
    targetRef: 'DSP-999',
    reason: 'spoofed' as const,
    issuerId: INITIAL_BURN_ISSUERS[0].id,
    recipientAgencyIds: [] as string[],
    distributionChannel: 'Plain-Language Email + Verified Transcript',
    summary: 'External message impersonated our official office and must be quarantined.',
    requiredAction: 'Quarantine message and confirm authenticity with our office.',
    effectiveDate: '2026-12-26',
    reviewDueDate: '2027-01-15',
  };

  assert.match(
    validateAgencyBurnNoticeInput(base, INITIAL_BURN_ISSUERS, [paused]) || '',
    /at least one/i
  );
  assert.match(
    validateAgencyBurnNoticeInput(
      { ...base, recipientAgencyIds: [paused.id] },
      INITIAL_BURN_ISSUERS,
      [paused]
    ) || '',
    /paused/i
  );
  assert.match(
    validateAgencyBurnNoticeInput(
      {
        ...base,
        recipientAgencyIds: [INITIAL_AGENCY_PARTNERS[0].id],
        reviewDueDate: '2026-12-01',
      },
      INITIAL_BURN_ISSUERS,
      INITIAL_AGENCY_PARTNERS
    ) || '',
    /cannot be earlier/i
  );
});

test('create, mark sent, acknowledge, escalate, transition, and cross-log agency notices', () => {
  const issuer = INITIAL_BURN_ISSUERS[0];
  const created = createAgencyBurnNotice(
    {
      title: 'Hold Reliance on Unverified Partner Email',
      severity: 'CRITICAL',
      targetType: 'channel',
      targetRef: 'spoof@example-relay.test',
      reason: 'spoofed',
      issuerId: issuer.id,
      recipientAgencyIds: [INITIAL_AGENCY_PARTNERS[0].id, INITIAL_AGENCY_PARTNERS[1].id],
      distributionChannel: 'ICS-205 Redundant Multi-Channel Alert',
      summary: 'A third-party relay sent unsigned bulletins claiming JB-EG authorization.',
      requiredAction: 'Block sender relay and verify signatures before processing requests.',
      effectiveDate: '2026-12-26',
      reviewDueDate: '2026-12-28',
    },
    issuer,
    INITIAL_AGENCY_PARTNERS,
    INITIAL_AGENCY_BURN_NOTICES,
    '2026-12-26T20:00:00.000Z'
  );

  assert.equal(created.noticeCode, 'ABN-2026-003');
  assert.equal(created.receipts.length, 2);
  assert.ok(created.receipts.every((r) => r.status === 'PENDING'));
  assert.match(created.integrityHash, /^bn-sig-[0-9a-f]{32}$/);

  const sent = markAllReceiptsSent(created, 'Exec Director', '2026-12-26T20:05:00.000Z');
  assert.ok(sent.receipts.every((r) => r.status === 'SENT'));

  const acked = updateAgencyReceiptStatus(
    sent,
    INITIAL_AGENCY_PARTNERS[0].id,
    'ACKNOWLEDGED',
    'TX DPS Liaison',
    'Confirmed sender relay blocked.',
    '2026-12-26T21:00:00.000Z'
  );
  assert.equal(acked.receipts[0].status, 'ACKNOWLEDGED');
  assert.equal(acked.receipts[1].status, 'SENT');

  const escalated = updateAgencyReceiptStatus(
    acked,
    INITIAL_AGENCY_PARTNERS[1].id,
    'ESCALATED',
    'TDCJ Liaison',
    'Needs executive callback.',
    '2026-12-26T22:00:00.000Z'
  );
  assert.equal(escalated.receipts[1].status, 'ESCALATED');
  assert.equal(isAgencyNoticeOverdue(escalated, '2026-12-29'), true);

  const contained = transitionAgencyNoticeStatus(
    escalated,
    'CONTAINED',
    'InfoSec Desk',
    'All partner liaisons confirmed block.'
  );
  assert.equal(contained.status, 'CONTAINED');
  assert.equal(isAgencyNoticeOverdue(contained, '2026-12-29'), false);

  const crossLogged = crossLogToInternalBurnNotice(
    contained,
    issuer,
    INITIAL_BURN_NOTICES,
    '2026-12-26T23:00:00.000Z'
  );
  assert.match(crossLogged.title, /\[Agency Cross-Log\]/);
  assert.equal(crossLogged.noticeCode, 'BN-2026-004');
});

test('filterAgencyBurnNotices and computeAgencyBurnNoticeMetrics stay consistent', () => {
  const byAgency = filterAgencyBurnNotices(INITIAL_AGENCY_BURN_NOTICES, {
    agencyId: 'ag-irs-tege',
  });
  assert.equal(byAgency.length, 1);
  assert.equal(byAgency[0].noticeCode, 'ABN-2026-002');

  const pendingOnly = filterAgencyBurnNotices(INITIAL_AGENCY_BURN_NOTICES, {
    onlyPendingReceipts: true,
  });
  assert.equal(pendingOnly.length, 2);

  const metrics = computeAgencyBurnNoticeMetrics(
    INITIAL_AGENCY_BURN_NOTICES,
    INITIAL_AGENCY_PARTNERS,
    '2027-01-20'
  );
  assert.equal(metrics.totalNotices, 2);
  assert.equal(metrics.activeNotices, 2);
  assert.equal(metrics.criticalOpen, 1);
  assert.equal(metrics.overdueReviews, 1);
  assert.equal(metrics.activeAgencies, 18);
  assert.equal(metrics.totalReceipts, 5);
  assert.equal(metrics.acknowledgedReceipts, 2);
  assert.equal(metrics.acknowledgmentRatePct, 40);
});

test('mergeMissingDefaultAgencies preserves custom agencies and adds missing defaults once', () => {
  const custom = createAgencyPartner({
    name: 'Custom Oversight Board',
    acronym: 'COB',
    jurisdiction: 'local',
    division: 'Compliance',
    liaisonName: 'Chair',
    contactChannel: 'Email',
  });
  const initialSubset = [INITIAL_AGENCY_PARTNERS[0], custom];
  const merged = mergeMissingDefaultAgencies(initialSubset);
  assert.equal(merged.addedCount, INITIAL_AGENCY_PARTNERS.length - 1);
  assert.equal(merged.next.length, INITIAL_AGENCY_PARTNERS.length + 1);
  assert.ok(merged.next.some((a) => a.id === custom.id));

  const secondPass = mergeMissingDefaultAgencies(merged.next);
  assert.equal(secondPass.addedCount, 0);
});

test('buildAgencyTrackingMatrix summarizes every agency and exports valid CSV', () => {
  const matrix = buildAgencyTrackingMatrix(
    INITIAL_AGENCY_PARTNERS,
    INITIAL_AGENCY_BURN_NOTICES,
    '2027-01-20'
  );
  assert.equal(matrix.length, INITIAL_AGENCY_PARTNERS.length);

  const irs = matrix.find((r) => r.agency.id === 'ag-irs-tege');
  assert.ok(irs);
  assert.equal(irs.pendingCount, 1);
  assert.equal(irs.overdueNotices, 1);
  assert.equal(irs.health, 'escalated');

  const txDps = matrix.find((r) => r.agency.id === 'ag-tx-dps');
  assert.ok(txDps);
  assert.equal(txDps.acknowledgedCount, 1);
  assert.equal(txDps.acknowledgmentRatePct, 100);

  const cisa = matrix.find((r) => r.agency.id === 'ag-dhs-cisa');
  assert.ok(cisa);
  assert.equal(cisa.totalNotices, 0);
  assert.equal(cisa.health, 'no-notices');

  const csv = formatAllAgencyTrackerCsv(matrix);
  const lines = csv.split('\n');
  assert.equal(lines.length, matrix.length + 1);
  assert.match(lines[0], /^Acronym,Agency Name,Jurisdiction/);
});

test('Markdown and PDF bulletin exports succeed with complete partner receipt ledger', async () => {
  const notice = INITIAL_AGENCY_BURN_NOTICES[0];
  const md = formatAgencyBurnNoticeMarkdown(notice, INITIAL_BURN_ISSUERS[0]);
  assert.match(md, /ABN-2026-001/);
  assert.match(md, /TDCJ/);
  assert.match(md, /DOJ\/OJP/);
  assert.match(md, /EIN 43-3387304/);

  const pdfResult = await generateAgencyBurnNoticePdf(notice, INITIAL_BURN_ISSUERS[0]);
  assert.ok(pdfResult.pdfBytes.byteLength > 1000);
  assert.equal(pdfResult.fileName, 'abn-2026-001-agency-burn-notice.pdf');
  const parsed = await PDFDocument.load(pdfResult.pdfBytes);
  assert.equal(parsed.getPageCount(), pdfResult.pageCount);
});

test('activateAllAgencyBurnNotices, activateAllAgencyPartners, and ensureAllAgenciesActiveNotice cover all active agencies idempotently', () => {
  const pausedSubset = INITIAL_AGENCY_PARTNERS.slice(0, 5).map((ag, idx) =>
    idx === 0 ? { ...ag, status: 'PAUSED' as const } : idx === 1 ? { ...ag, status: 'OFFBOARDED' as const } : ag
  );
  const activatedPartners = activateAllAgencyPartners(pausedSubset);
  assert.equal(activatedPartners.addedCount, INITIAL_AGENCY_PARTNERS.length - 5);
  assert.equal(activatedPartners.reactivatedCount, 2);
  assert.ok(activatedPartners.next.every((ag) => ag.status === 'ACTIVE'));

  const mixedNotices = INITIAL_AGENCY_BURN_NOTICES.map((n, idx) =>
    idx === 0 ? { ...n, status: 'CONTAINED' as const } : n
  );
  const activatedNotices = activateAllAgencyBurnNotices(
    mixedNotices,
    'Executive Director',
    '2026-12-28T12:00:00.000Z'
  );
  assert.equal(activatedNotices.activatedCount, 1);
  assert.ok(activatedNotices.next.every((n) => n.status === 'ACTIVE'));
  assert.equal(activatedNotices.next[0].timeline[0].action, 'STATUS_CHANGED');

  const uncoveredBefore = getUncoveredActiveAgencies(activatedPartners.next, mixedNotices);
  assert.equal(uncoveredBefore.length, INITIAL_AGENCY_PARTNERS.length - 3);

  const coverage = ensureAllAgenciesActiveNotice(
    mixedNotices,
    activatedPartners.next,
    INITIAL_BURN_ISSUERS[0],
    'Executive Director',
    '2026-12-28T12:05:00.000Z'
  );
  assert.equal(coverage.activatedNoticeCount, 1);
  assert.ok(coverage.createdNotice);
  assert.equal(coverage.createdNotice?.noticeCode, 'ABN-2026-003');
  assert.equal(coverage.createdNotice?.status, 'ACTIVE');
  assert.equal(coverage.uncoveredCount, INITIAL_AGENCY_PARTNERS.length - 5);
  assert.equal(getUncoveredActiveAgencies(activatedPartners.next, coverage.nextNotices).length, 0);

  const secondCoverage = ensureAllAgenciesActiveNotice(
    coverage.nextNotices,
    activatedPartners.next,
    INITIAL_BURN_ISSUERS[0],
    'Executive Director',
    '2026-12-28T12:10:00.000Z'
  );
  assert.equal(secondCoverage.createdNotice, null);
  assert.equal(secondCoverage.activatedNoticeCount, 0);
  assert.equal(secondCoverage.uncoveredCount, 0);
});

test('tag helpers normalize, derive, prioritize, and persist custom compliance tags', () => {
  assert.equal(normalizeAgencyNoticeTag(' #Pub 4557_Audit! '), 'pub-4557-audit');
  assert.deepEqual(
    parseAgencyNoticeTags('#CJIS, pub 4557; cjis, , Grant Review, #audit_2026'),
    ['cjis', 'pub-4557', 'grant-review', 'audit-2026']
  );

  const firstTags = deriveAgencyNoticeTags(INITIAL_AGENCY_BURN_NOTICES[0], '2026-12-28');
  assert.ok(firstTags.includes('high'));
  assert.ok(firstTags.includes('credential'));
  assert.ok(firstTags.includes('edovo'));
  assert.ok(firstTags.includes('grant-packet'));
  assert.ok(firstTags.includes('linked-bn'));

  const secondTagsOverdue = deriveAgencyNoticeTags(INITIAL_AGENCY_BURN_NOTICES[1], '2027-01-20');
  assert.ok(secondTagsOverdue.includes('critical'));
  assert.ok(secondTagsOverdue.includes('overdue'));
  assert.ok(secondTagsOverdue.includes('pub-4557'));
  assert.ok(secondTagsOverdue.includes('cjis'));
  assert.ok(secondTagsOverdue.includes('ai-boundary'));

  const counts = collectAgencyNoticeTagCounts(INITIAL_AGENCY_BURN_NOTICES, '2027-01-20');
  assert.ok(counts.length > 0);
  // Priority tags appear before non-priority tags
  assert.equal(counts[0].isPriority, true);
  assert.equal(counts.find((c) => c.tag === 'linked-bn')?.count, 2);

  const customNotice = createAgencyBurnNotice(
    {
      title: 'Verify Audit Seal on Export Packet',
      severity: 'ADVISORY',
      targetType: 'document',
      targetRef: 'AUDIT-SEAL-2026',
      reason: 'superseded',
      issuerId: INITIAL_BURN_ISSUERS[0].id,
      recipientAgencyIds: [INITIAL_AGENCY_PARTNERS[0].id],
      distributionChannel: 'Plain-Language Signed Bulletin (Markdown/PDF)',
      summary: 'Use the updated audit seal packet when sharing compliance records.',
      requiredAction: 'Replace archived seal file before external submission.',
      effectiveDate: '2026-12-28',
      reviewDueDate: '2027-02-01',
      tags: ['#Custom Seal', 'q1_audit', 'custom-seal'],
    },
    INITIAL_BURN_ISSUERS[0],
    INITIAL_AGENCY_PARTNERS,
    INITIAL_AGENCY_BURN_NOTICES,
    '2026-12-28T16:00:00.000Z'
  );
  assert.deepEqual(customNotice.tags, ['custom-seal', 'q1-audit']);
  const md = formatAgencyBurnNoticeMarkdown(customNotice, INITIAL_BURN_ISSUERS[0]);
  assert.match(md, /Compliance Tags:.*#custom-seal.*#q1-audit/);
});

test('filterAgencyBurnNotices supports multi-token keyword search and multi-tag narrowing', () => {
  // Multi-token across title/targetRef/channel/action
  const byPubCjis = filterAgencyBurnNotices(INITIAL_AGENCY_BURN_NOTICES, {
    query: 'pub 4557 cjis',
  });
  assert.equal(byPubCjis.length, 1);
  assert.equal(byPubCjis[0].noticeCode, 'ABN-2026-002');

  // Matches requiredAction field not previously searched
  const byAction = filterAgencyBurnNotices(INITIAL_AGENCY_BURN_NOTICES, {
    query: 'cypherworx scoring',
  });
  assert.equal(byAction.length, 1);
  assert.equal(byAction[0].noticeCode, 'ABN-2026-001');

  // Matches linked internal notice code and #tag syntax
  const byHashTag = filterAgencyBurnNotices(INITIAL_AGENCY_BURN_NOTICES, {
    query: '#bn-2026-002 #critical',
  });
  assert.equal(byHashTag.length, 1);
  assert.equal(byHashTag[0].noticeCode, 'ABN-2026-002');

  // Matches multi-tag AND selection
  const byTags = filterAgencyBurnNotices(INITIAL_AGENCY_BURN_NOTICES, {
    tags: ['linked-bn', 'edovo'],
  });
  assert.equal(byTags.length, 1);
  assert.equal(byTags[0].noticeCode, 'ABN-2026-001');

  // Combining contradictory tag + keyword isolates zero notices
  const none = filterAgencyBurnNotices(INITIAL_AGENCY_BURN_NOTICES, {
    query: 'edovo',
    tags: ['critical'],
  });
  assert.equal(none.length, 0);
});

