import assert from 'node:assert/strict';
import test from 'node:test';
import { PDFDocument, StandardFonts } from 'pdf-lib';
import { DEFAULT_DOCUMENT } from '../data/defaultDocument';
import { BUNDLED_PDF_FILES, INITIAL_CORPUS_ITEMS } from '../data/mergedCorpus';
import { INITIAL_BURN_ISSUERS, INITIAL_BURN_NOTICES } from './burnNotice';
import { buildFullUncompressedBlueprint } from './blueprintBuilder';
import {
  formatPdfExportStatus,
  generateBlueprintPdfReport,
  sanitizePdfText,
  wrapTextLines,
} from './blueprintPdfReport';

test('sanitizePdfText normalizes smart punctuation, arrows, symbols, and non-Latin glyphs', () => {
  const input = 'Entity — “DocuLedger” → Verified ✓ · §501(c)(3) العربية 中文 🚀';
  const out = sanitizePdfText(input);
  assert.ok(!out.includes('—'));
  assert.ok(!out.includes('“'));
  assert.ok(!out.includes('→'));
  assert.ok(!out.includes('✓'));
  assert.ok(!out.includes('🚀'));
  assert.match(out, /Entity -- "DocuLedger" -> Verified \[x\] \| Sec\.501\(c\)\(3\)/);
});

test('wrapTextLines wraps long sentences, preserves newlines, and splits long tokens', async () => {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);

  const lines = wrapTextLines(
    'First line with several words to wrap\n\nSecond paragraph has_a_very_long_unbroken_token_123456789012345678901234567890',
    font,
    9,
    120
  );

  assert.ok(lines.length >= 5);
  assert.ok(lines.includes(''));
  for (const line of lines) {
    assert.ok(font.widthOfTextAtSize(line, 9) <= 122);
  }
});

test('generateBlueprintPdfReport creates valid multi-page PDF report with full blueprint data', async () => {
  const firstStepId = DEFAULT_DOCUMENT.roadmap[0]?.id;
  const blueprint = buildFullUncompressedBlueprint({
    label: 'PDF Export Test — “Official” Report 🚀',
    activeDoc: DEFAULT_DOCUMENT,
    completedStepIds: firstStepId ? { [firstStepId]: true } : {},
    pdfFiles: BUNDLED_PDF_FILES,
    totalPages: 94,
    corpusItems: INITIAL_CORPUS_ITEMS,
    directives: [
      {
        id: 'd-1',
        title: 'File Form 1023-EZ Determination',
        priority: 'critical',
        category: 'Entity & Tax Compliance',
        rationale: 'EIN assignment alone does not confer federal tax-exempt recognition.',
        sourceCitations: 'CP575E p. 1',
        completed: false,
        createdAt: '2026-12-22',
      },
    ],
    decisions: [
      {
        id: 'v-1',
        scenario: 'Eligible for Form 1023-EZ streamlined filing?',
        verdict: 'CONDITIONAL',
        confidenceLevel: 'High',
        authorityBasis: 'IRS Rev. Proc. 2026-5',
        gaps: 'Gross receipts worksheet not yet signed.',
        nextStep: 'Complete Form 1023-EZ eligibility checklist.',
        evaluatedAt: '2026-12-22',
      },
    ],
    artifacts: [
      {
        id: 'a-1',
        title: 'Board Resolution — Tax Exemption العربية',
        artifactType: 'Resolution',
        content: '# Resolved\nThe board authorizes filing **Form 1023-EZ** immediately.',
        createdAt: '2026-12-22',
        language: 'ar',
      },
    ],
    dispatches: [
      {
        id: 'disp-1',
        dispatchId: 'GOV-2026-001',
        classificationBanner: 'UNCLASSIFIED',
        channel: 'FCC-PLAIN-LANG',
        targetAgency: 'IRS TE/GE',
        subject: 'Notice CP575E Verification Inquiry',
        executiveBrief: 'Requesting confirmation of entity filing calendar.',
        fullMarkdown: '## Brief\nEIN **43-3387304** notice verified and archived.',
        citedCredentialCodes: ['CP575E'],
        boundCredentialCount: 1,
        language: 'en',
        verifiedBy: 'Officer Brammer',
        createdAt: '2026-12-22',
      },
    ],
    turns: [
      {
        id: 't-1',
        role: 'user',
        content: 'Summarize compliance gaps for EIN 43-3387304.',
        timestamp: '09:00',
      },
      {
        id: 't-2',
        role: 'intelligence',
        content: 'Primary gap: establish formal 501(c)(3) exemption and calendar Form 990.',
        timestamp: '09:01',
      },
    ],
    commOverrideLogs: [
      {
        id: 'ov-1',
        timestampIso: '2026-12-22T17:00:00.000Z',
        commandText: '/override status',
        target: 'communications',
        action: 'help',
        status: 'INFO',
        summary: 'Displayed override command matrix.',
        actor: 'Officer Brammer',
      },
    ],
    burnNotices: INITIAL_BURN_NOTICES,
    burnIssuers: INITIAL_BURN_ISSUERS,
    activeLanguage: 'en',
    doctrines: {
      icTradecraft: true,
      femaDoctrine: true,
      dojCjis: true,
      fccDoctrine: true,
      unDrafting: true,
      webGrounding: false,
    },
    nowIso: '2026-12-22T17:00:00.000Z',
  });

  const result = await generateBlueprintPdfReport(blueprint);
  assert.ok(result.byteLength > 2000);
  assert.equal(result.byteLength, result.pdfBytes.byteLength);
  assert.ok(result.pageCount >= 4, `Expected multi-page report, got ${result.pageCount}`);
  assert.match(result.fileName, /^doculedger-compliance-report-bpfull-.*\.pdf$/);
  assert.equal(
    Buffer.from(result.pdfBytes.subarray(0, 5)).toString('ascii'),
    '%PDF-'
  );

  const reloaded = await PDFDocument.load(result.pdfBytes);
  assert.equal(reloaded.getPageCount(), result.pageCount);
  assert.match(reloaded.getTitle() ?? '', /Compliance Blueprint Report/);
  assert.match(reloaded.getSubject() ?? '', /43-3387304/);
  assert.equal(reloaded.getCreator(), 'DocuLedger Blueprint Packager');

  const status = formatPdfExportStatus(result);
  assert.match(status, /Exported formatted PDF report/);
  assert.match(status, /pages/);
});

test('generateBlueprintPdfReport handles empty optional collections gracefully', async () => {
  const emptyDoc = {
    ...DEFAULT_DOCUMENT,
    roadmap: [],
    analysis: {
      ...DEFAULT_DOCUMENT.analysis,
      riskFlags: [],
      keyObligations: [],
      referencedForms: [],
    },
  };

  const blueprint = buildFullUncompressedBlueprint({
    label: 'Minimal Empty Snapshot',
    activeDoc: emptyDoc,
    completedStepIds: {},
    pdfFiles: [],
    totalPages: 0,
    corpusItems: [],
    directives: [],
    decisions: [],
    artifacts: [],
    dispatches: [],
    turns: [],
    commOverrideLogs: [],
    burnNotices: [],
    burnIssuers: [],
    activeLanguage: 'en',
    doctrines: {
      icTradecraft: false,
      femaDoctrine: false,
      dojCjis: false,
      fccDoctrine: false,
      unDrafting: false,
      webGrounding: false,
    },
    nowIso: '2026-12-22T17:15:00.000Z',
  });

  const result = await generateBlueprintPdfReport(blueprint);
  assert.ok(result.pageCount >= 1);
  assert.equal(
    Buffer.from(result.pdfBytes.subarray(0, 5)).toString('ascii'),
    '%PDF-'
  );
});
