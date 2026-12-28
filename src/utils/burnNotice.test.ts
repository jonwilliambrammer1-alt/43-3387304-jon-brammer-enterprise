import test from 'node:test';
import assert from 'node:assert/strict';
import {
  acknowledgeBurnNotice,
  activateAllBurnIssuers,
  activateAllBurnNotices,
  computeBurnNoticeMetrics,
  createBurnNoticeIssuer,
  createBurnNoticeRecord,
  filterBurnNotices,
  formatBurnNoticeMarkdown,
  generateNextNoticeCode,
  INITIAL_BURN_ISSUERS,
  INITIAL_BURN_NOTICES,
  isReviewOverdue,
  transitionBurnNoticeStatus,
  validateBurnNoticeInput,
  validateIssuerInput,
} from './burnNotice';

test('generateNextNoticeCode increments sequentially within the given year', () => {
  assert.equal(generateNextNoticeCode(INITIAL_BURN_NOTICES, 2026), 'BN-2026-004');
  assert.equal(generateNextNoticeCode(INITIAL_BURN_NOTICES, 2027), 'BN-2027-001');
  assert.equal(generateNextNoticeCode([], 2026), 'BN-2026-001');
});

test('validateIssuerInput rejects incomplete fields and duplicate name+unit pairs', () => {
  assert.match(
    validateIssuerInput(
      { name: 'A', role: 'Lead', unit: 'Ops', authorityBasis: 'CP575E', contactRef: '' },
      INITIAL_BURN_ISSUERS
    ) || '',
    /at least 2/
  );

  assert.match(
    validateIssuerInput(
      {
        name: 'JON WILLIAM BRAMMER',
        role: 'Executive Director',
        unit: 'Office of the Executive Director',
        authorityBasis: 'EIN 43-3387304',
        contactRef: '',
      },
      INITIAL_BURN_ISSUERS
    ) || '',
    /already exists/
  );

  assert.equal(
    validateIssuerInput(
      {
        name: 'Compliance Audit Lead',
        role: 'Filing Reviewer',
        unit: 'Tax Exemption Office',
        authorityBasis: 'Form 1023-EZ Review Desk',
        contactRef: 'Austin, TX',
      },
      INITIAL_BURN_ISSUERS
    ),
    null
  );
});

test('validateBurnNoticeInput blocks suspended or retired issuers', () => {
  const suspendedIssuer = {
    ...createBurnNoticeIssuer({
      name: 'Temp Desk',
      role: 'Interim Issuer',
      unit: 'QA Unit',
      authorityBasis: 'QA-01',
      contactRef: '',
    }),
    status: 'SUSPENDED' as const,
  };

  const err = validateBurnNoticeInput(
    {
      title: 'Retract Draft Notice',
      severity: 'HIGH',
      targetType: 'document',
      targetRef: 'Draft-001.pdf',
      reason: 'superseded',
      issuerId: suspendedIssuer.id,
      affectedScope: 'Internal',
      summary: 'This draft document contains outdated filing dates.',
      requiredAction: 'Stop using Draft-001 and adopt the revised notice.',
      reviewDueDate: '2027-02-01',
    },
    [suspendedIssuer]
  );

  assert.match(err || '', /suspended/i);
});

test('create, transition, and acknowledge update timeline and integrity metadata', () => {
  const issuer = INITIAL_BURN_ISSUERS[0];
  const created = createBurnNoticeRecord(
    {
      title: 'Quarantine Compromised External Bulletin',
      severity: 'CRITICAL',
      targetType: 'dispatch',
      targetRef: 'JBEG-GOV-884102',
      reason: 'spoofed',
      issuerId: issuer.id,
      affectedScope: 'TX Agency Partners',
      summary: 'External copy failed signature verification against active enclave epoch.',
      requiredAction: 'Reject unsigned bulletin and verify epoch signature before action.',
      reviewDueDate: '2026-12-20',
      note: 'Detected during audit review.',
    },
    issuer,
    INITIAL_BURN_NOTICES,
    '2026-12-21T18:00:00.000Z'
  );

  assert.equal(created.noticeCode, 'BN-2026-004');
  assert.equal(created.status, 'ACTIVE');
  assert.match(created.integrityHash, /^bn-sig-[0-9a-f]{32}$/);
  assert.equal(created.timeline.length, 1);

  assert.equal(isReviewOverdue(created, '2026-12-21'), true);

  const acked = acknowledgeBurnNotice(created, 'TX DPS Liaison', 'Quarantined local copy.');
  assert.equal(acked.acknowledgedBy.includes('TX DPS Liaison'), true);
  assert.equal(acked.timeline[0].action, 'ACKNOWLEDGED');

  const contained = transitionBurnNoticeStatus(
    acked,
    'CONTAINED',
    'Security Desk',
    'Confirmed spoofed copy removed from partner inbox.'
  );
  assert.equal(contained.status, 'CONTAINED');
  assert.equal(isReviewOverdue(contained, '2026-12-25'), false);
  assert.equal(contained.timeline.length, 3);

  const md = formatBurnNoticeMarkdown(contained, issuer);
  assert.match(md, /BN-2026-004/);
  assert.match(md, /5-Element Plain-Language Alert/);
  assert.match(md, /EIN 43-3387304/);
});

test('filterBurnNotices and computeBurnNoticeMetrics stay consistent', () => {
  const activeOnly = filterBurnNotices(INITIAL_BURN_NOTICES, { status: 'ACTIVE' });
  assert.equal(activeOnly.length, 1);
  assert.equal(activeOnly[0].noticeCode, 'BN-2026-001');

  const searchHit = filterBurnNotices(INITIAL_BURN_NOTICES, { query: 'Pub 4557' });
  assert.equal(searchHit.length, 1);
  assert.equal(searchHit[0].noticeCode, 'BN-2026-002');

  const metrics = computeBurnNoticeMetrics(
    INITIAL_BURN_NOTICES,
    INITIAL_BURN_ISSUERS,
    '2027-01-20'
  );
  assert.equal(metrics.total, 3);
  assert.equal(metrics.active, 1);
  assert.equal(metrics.underReview, 1);
  assert.equal(metrics.criticalOpen, 1);
  assert.equal(metrics.containedOrRescinded, 1);
  assert.equal(metrics.overdueReview, 1);
  assert.equal(metrics.activeIssuers, 3);
});

test('activateAllBurnNotices and activateAllBurnIssuers restore all records to ACTIVE idempotently', () => {
  const result = activateAllBurnNotices(
    INITIAL_BURN_NOTICES,
    'Office of the Executive Director',
    '2026-12-28T12:00:00.000Z'
  );
  assert.equal(result.activatedCount, 2);
  assert.ok(result.next.every((n) => n.status === 'ACTIVE'));
  assert.equal(result.next[0], INITIAL_BURN_NOTICES[0]);
  assert.equal(result.next[1].timeline[0].action, 'STATUS_CHANGED');
  assert.equal(result.next[1].timeline[0].toStatus, 'ACTIVE');
  assert.equal(result.next[2].timeline[0].fromStatus, 'CONTAINED');

  const secondPass = activateAllBurnNotices(result.next, 'Office of the Executive Director');
  assert.equal(secondPass.activatedCount, 0);
  assert.equal(secondPass.next, result.next);

  const mixedIssuers = INITIAL_BURN_ISSUERS.map((iss, idx) =>
    idx === 1 ? { ...iss, status: 'SUSPENDED' as const } : idx === 2 ? { ...iss, status: 'RETIRED' as const } : iss
  );
  const reactivated = activateAllBurnIssuers(mixedIssuers);
  assert.equal(reactivated.activatedCount, 2);
  assert.ok(reactivated.next.every((iss) => iss.status === 'ACTIVE'));

  const issuersSecondPass = activateAllBurnIssuers(reactivated.next);
  assert.equal(issuersSecondPass.activatedCount, 0);
});

