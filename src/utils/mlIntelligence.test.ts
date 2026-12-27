import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildSemanticSearchIndex,
  clusterCorpusDocuments,
  computeLocalRubricScore,
  cosineSimilarity,
  detectComplianceAnomalies,
  forecastDeadlinesAndWorkload,
  MlEngineInput,
  semanticSearchCorpus,
  tokenizeText,
} from './mlIntelligence';
import type {
  BurnNoticeRecord,
  CorpusItem,
  CorpusPdfFile,
  DocumentRecord,
  StrategicDirective,
} from '../types';

function makeFixture(): MlEngineInput {
  const activeDoc: DocumentRecord = {
    id: 'doc-1',
    name: 'CP_575_E.pdf',
    fileUrl: '/assets/aistudio/CP_575_E.pdf',
    isDefault: true,
    pageCountLabel: '2 pages',
    uploadedAt: '2026-12-09T00:00:00Z',
    analysis: {
      documentTitle: 'IRS CP575E EIN Assignment Notice',
      issuingAuthority: 'Internal Revenue Service',
      noticeCode: 'CP575E',
      noticeDate: 'December 09, 2026',
      entityName: 'JON BRAMMER ENTERPRISE GOVERNMENT',
      entityType: 'Nonprofit Corporation',
      careOf: 'Jon Brammer',
      mailingAddress: '3801 South First St, Austin, TX 78704',
      primaryIdentifierLabel: 'EIN',
      primaryIdentifierValue: '43-3387304',
      secondaryIdentifierLabel: 'Control',
      secondaryIdentifierValue: 'CP575E-2026',
      executiveSummary: 'Assigns EIN only; does not confer tax-exempt status.',
      extractedFields: [],
      keyObligations: [],
      referencedForms: [],
      riskFlags: [
        {
          severity: 'critical',
          title: 'Tax-exempt determination pending',
          detail: 'Form 1023/1023-EZ/1024-A has not been filed.',
        },
      ],
      suggestedQuestions: [],
    },
    roadmap: [
      {
        id: 'step-1',
        stepNumber: 1,
        title: 'File Form 1023-EZ Tax Exemption',
        category: 'Tax',
        priority: 'high',
        timingWindow: 'Days 1-30',
        formOrReference: 'IRS Form 1023-EZ',
        actionSummary: 'Determine eligibility and file.',
        verificationCriteria: 'Determination letter issued.',
      },
      {
        id: 'step-2',
        stepNumber: 2,
        title: 'Configure Form 990 Annual Filing Calendar',
        category: 'Tax',
        priority: 'medium',
        timingWindow: 'Annual 5th month',
        formOrReference: 'Form 990-N / 990-EZ',
        actionSummary: 'Set recurring May 15 deadline reminders.',
        verificationCriteria: 'Calendar active.',
      },
    ],
  };

  const corpusItems: CorpusItem[] = [
    {
      id: 'c-1',
      fileName: 'CP_575_E.pdf',
      fileUrl: '/assets/aistudio/CP_575_E.pdf',
      pageNumber: 1,
      title: 'IRS CP575E EIN Assignment Notice',
      issuer: 'IRS',
      recipient: 'JON BRAMMER ENTERPRISE GOVERNMENT',
      date: '2026-12-09',
      sortDate: '2026-12-09',
      status: 'Active Notice',
      domain: 'Entity & Tax Compliance',
      clockHours: 0,
      ceus: 0,
      summary: 'Federal EIN notice 43-3387304 assigning employer identification number.',
    },
    {
      id: 'c-2',
      fileName: 'ICS_100.pdf',
      fileUrl: '/assets/aistudio/ICS_100.pdf',
      pageNumber: 1,
      title: 'Executive Incident Command System ICS-100',
      issuer: 'CypherWorx',
      recipient: 'Jon Brammer',
      date: '2026-08-01',
      sortDate: '2026-08-01',
      status: 'Passed',
      domain: 'Emergency & Command',
      clockHours: 2,
      ceus: 0.2,
      summary: 'Emergency response command protocols and disaster coordination training.',
    },
    {
      id: 'c-3',
      fileName: 'CJ_Security.pdf',
      fileUrl: '/assets/aistudio/CJ_Security.pdf',
      pageNumber: 1,
      title: 'Criminal Justice Security Awareness',
      issuer: 'Edovo',
      recipient: 'Jon Brammer',
      date: '2026-07-15',
      sortDate: '2026-07-15',
      status: 'Needs Improvement',
      domain: 'Safety & Corrections',
      clockHours: 1,
      ceus: 0.1,
      summary: 'Access control, encryption, and CJIS data protection fundamentals.',
    },
    {
      id: 'c-4',
      fileName: 'Biz_Comm.pdf',
      fileUrl: '/assets/aistudio/Biz_Comm.pdf',
      pageNumber: 1,
      title: 'Business Communication & Plain Language',
      issuer: 'CypherWorx',
      recipient: 'Jon Brammer',
      date: '2026-06-10',
      sortDate: '2026-06-10',
      status: 'Passed',
      domain: 'Communication & Media',
      clockHours: 1.5,
      ceus: 0.15,
      summary: 'Clear executive communication, memo writing, and audience strategy.',
    },
  ];

  const pdfFiles: CorpusPdfFile[] = [
    {
      id: 'p-1',
      fileName: 'CP_575_E.pdf',
      fileUrl: '/assets/aistudio/CP_575_E.pdf',
      issuer: 'IRS',
      pageCount: 2,
      category: 'Tax',
      summary: 'EIN notice',
    },
    {
      id: 'p-2',
      fileName: 'ICS_100.pdf',
      fileUrl: '/assets/aistudio/ICS_100.pdf',
      issuer: 'CypherWorx',
      pageCount: 1,
      category: 'Safety',
      summary: 'ICS',
    },
    {
      id: 'p-3',
      fileName: 'Biz_Comm.pdf',
      fileUrl: '/assets/aistudio/Biz_Comm.pdf',
      issuer: 'CypherWorx',
      pageCount: 1,
      category: 'Comms',
      summary: 'Comms',
    },
  ];

  const directives: StrategicDirective[] = [
    {
      id: 'd-1',
      title: 'Establish Federal Tax-Exempt Determination (Form 1023-EZ)',
      priority: 'critical',
      category: 'Entity & Tax Compliance',
      rationale: 'EIN alone does not confer exempt recognition.',
      sourceCitations: 'CP_575_E.pdf (p. 1)',
      completed: false,
      createdAt: '2026-12-09',
    },
  ];

  const burnNotices: BurnNoticeRecord[] = [
    {
      id: 'bn-1',
      noticeCode: 'BN-2026-001',
      title: 'Unverified Partner Portal Credential',
      severity: 'CRITICAL',
      status: 'ACTIVE',
      targetType: 'credential',
      targetRef: 'Legacy Portal',
      reason: 'unverified-source',
      issuerId: 'iss-1',
      issuerName: 'Compliance Officer',
      issuerUnit: 'Security Desk',
      affectedScope: 'External portal access',
      summary: 'Active advisory restricting portal access pending MFA.',
      requiredAction: 'Enable MFA and rotate credentials.',
      issuedAtIso: '2026-11-01T00:00:00Z',
      reviewDueDate: '2026-12-01',
      updatedAtIso: '2026-11-01T00:00:00Z',
      acknowledgedBy: [],
      integrityHash: 'abc123',
      timeline: [],
    },
  ];

  return {
    activeDoc,
    completedStepIds: {},
    corpusItems,
    pdfFiles,
    directives,
    burnNotices,
    enabledDoctrineCount: 3,
    totalDoctrineCount: 6,
    referenceDate: new Date('2026-12-23T00:00:00Z'),
  };
}

test('tokenizeText strips stopwords and normalizes light suffixes', () => {
  const tokens = tokenizeText('The annual tax filings and exemptions are pending review.');
  assert.ok(!tokens.includes('the'));
  assert.ok(!tokens.includes('and'));
  assert.ok(tokens.includes('annual'));
  assert.ok(tokens.includes('tax'));
  assert.ok(tokens.includes('filing'));
  assert.ok(tokens.includes('exemption') || tokens.includes('exemp'));
});

test('cosineSimilarity returns 1 for identical normalized vectors and 0 for disjoint', () => {
  const a = new Map([
    ['tax', 0.6],
    ['ein', 0.8],
  ]);
  const b = new Map([['safety', 1.0]]);
  assert.ok(Math.abs(cosineSimilarity(a, a) - 1) < 1e-6);
  assert.equal(cosineSimilarity(a, b), 0);
  assert.equal(cosineSimilarity(new Map(), a), 0);
});

test('buildSemanticSearchIndex and semanticSearchCorpus rank matching records and respect kindFilter', () => {
  const fx = makeFixture();
  const index = buildSemanticSearchIndex(fx);
  assert.equal(index.documents.length, 6);

  const hits = semanticSearchCorpus('emergency incident command ICS', index);
  assert.ok(hits.length > 0);
  assert.equal(hits[0].document.id, 'corpus:c-2');

  const dirHits = semanticSearchCorpus('tax exempt 1023', index, { kindFilter: 'directive' });
  assert.ok(dirHits.length > 0);
  assert.ok(dirHits.every((h) => h.document.kind === 'directive'));

  assert.deepEqual(semanticSearchCorpus('   ', index), []);
});

test('clusterCorpusDocuments is deterministic and conserves all corpus members', () => {
  const fx = makeFixture();
  const index = buildSemanticSearchIndex(fx);
  const c1 = clusterCorpusDocuments(index, 3);
  const c2 = clusterCorpusDocuments(index, 3);

  assert.ok(c1.length >= 1 && c1.length <= 3);
  assert.equal(
    c1.reduce((sum, c) => sum + c.memberCount, 0),
    fx.corpusItems.length
  );
  assert.deepEqual(
    c1.map((c) => c.members.map((m) => m.id).sort()),
    c2.map((c) => c.members.map((m) => m.id).sort())
  );

  // requestedK larger than corpus size clamps safely
  const clamped = clusterCorpusDocuments(index, 25);
  assert.equal(
    clamped.reduce((sum, c) => sum + c.memberCount, 0),
    fx.corpusItems.length
  );
});

test('computeLocalRubricScore weights sum to 1.0 and responds to remediation progress', () => {
  const fx = makeFixture();
  const baseline = computeLocalRubricScore(fx);
  const weightSum = baseline.dimensions.reduce((sum, d) => sum + d.weight, 0);
  assert.ok(Math.abs(weightSum - 1) < 1e-6);
  assert.ok(baseline.overallScore >= 0 && baseline.overallScore <= 100);

  const improved = computeLocalRubricScore({
    ...fx,
    completedStepIds: { 'step-1': true, 'step-2': true },
    directives: fx.directives.map((d) => ({ ...d, completed: true })),
    burnNotices: fx.burnNotices.map((b) => ({ ...b, status: 'CONTAINED' })),
  });
  assert.ok(improved.overallScore > baseline.overallScore);
});

test('detectComplianceAnomalies catches tax gaps, flagged creds, active/overdue notices, duplicates, and missing PDFs', () => {
  const fx = makeFixture();
  fx.corpusItems.push({ ...fx.corpusItems[1], id: 'c-dup' });
  const anomalies = detectComplianceAnomalies(fx);

  const categories = new Set(anomalies.map((a) => a.category));
  assert.ok(categories.has('Unresolved Tax Gap'));
  assert.ok(categories.has('Incomplete Credential'));
  assert.ok(categories.has('Active Advisory'));
  assert.ok(categories.has('Stale Review'));
  assert.ok(categories.has('Duplicate Record'));
  assert.ok(categories.has('Missing Source'));
  // Critical sorted first
  assert.equal(anomalies[0].severity, 'critical');
});

test('forecastDeadlinesAndWorkload produces 12 buckets, May 15 Form 990 deadline, and 3-year revocation horizon', () => {
  const fx = makeFixture();
  const forecast = forecastDeadlinesAndWorkload(fx);

  assert.equal(forecast.monthlyPoints.length, 12);
  assert.equal(forecast.revocationHorizon.length, 3);
  assert.ok(forecast.upcomingMilestones.some((m) => m.dateIso === '2027-05-15'));
  assert.ok(forecast.totalOpenMilestones > 0);
  assert.equal(forecast.revocationHorizon[0].taxYear, 2026);
  assert.equal(forecast.revocationHorizon[2].filingDeadlineIso, '2029-05-15');
});
