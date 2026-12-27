import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { PDFDocument } from 'pdf-lib';
import {
  BUNDLED_PDF_FILES,
  CORPUS_STATS,
  INITIAL_CORPUS_ITEMS,
  buildMergedCorpusPromptContext,
  searchCorpusRecords,
} from '../data/mergedCorpus';
import {
  computeComplianceRiskMetrics,
  computeCorpusTotals,
  filterAndSortReferencedForms,
  filterAndSortRiskFlags,
} from './complianceMetrics';
import { DEFAULT_DOCUMENT } from '../data/defaultDocument';
import { quantumEnclave, verifyGovGateCredentials } from '../server/quantumEnclave';
import { loadDecryptedPdfDocument } from '../server/pdfDecrypt';

test('CORPUS_STATS and computeCorpusTotals match actual merged corpus items and PDFs', () => {
  const computed = computeCorpusTotals(BUNDLED_PDF_FILES, INITIAL_CORPUS_ITEMS);

  assert.equal(CORPUS_STATS.totalFiles, 46);
  assert.equal(CORPUS_STATS.totalPages, 94);
  assert.equal(CORPUS_STATS.totalRecords, 57);
  assert.equal(CORPUS_STATS.totalCerts, 39);
  assert.equal(CORPUS_STATS.passedCerts, 36);
  assert.equal(CORPUS_STATS.retakeCerts, 3);
  assert.equal(CORPUS_STATS.totalHours, '23.51');
  assert.equal(CORPUS_STATS.totalCeus, '2.34');

  assert.equal(computed.totalFiles, CORPUS_STATS.totalFiles);
  assert.equal(computed.totalPages, CORPUS_STATS.totalPages);
  assert.equal(computed.totalClockHours, CORPUS_STATS.totalHours);
  assert.equal(computed.totalCeus, CORPUS_STATS.totalCeus);

  const promptContext = buildMergedCorpusPromptContext();
  assert.match(promptContext, /46-PDF \(94-PAGE\) KNOWLEDGE CORPUS/);
  assert.match(promptContext, /23\.51 Clock Hours/);
  assert.match(promptContext, /2\.34 IACET CEUs/);
});

test('searchCorpusRecords locates IRS, Edovo, and CypherWorx records accurately', () => {
  const einMatches = searchCorpusRecords('CP575E');
  assert.ok(einMatches.some((item) => item.id === 'item-irs-cp575e'));

  const retakeMatches = searchCorpusRecords('Needs Improvement');
  assert.equal(retakeMatches.length, 3);

  const codeMatches = searchCorpusRecords('RAKK7UK');
  assert.equal(codeMatches.length, 1);
  assert.equal(codeMatches[0].issuer, 'CypherWorx');
});

test('computeComplianceRiskMetrics reduces total score as roadmap items are completed', () => {
  const baseline = computeComplianceRiskMetrics(DEFAULT_DOCUMENT, {}, INITIAL_CORPUS_ITEMS, []);
  assert.ok(baseline.totalScore >= 65);
  assert.equal(baseline.tierLabel, 'Critical Risk');
  assert.equal(baseline.pendingSteps.length, DEFAULT_DOCUMENT.roadmap.length);

  const allCompleted = Object.fromEntries(DEFAULT_DOCUMENT.roadmap.map((step) => [step.id, true]));
  const completed = computeComplianceRiskMetrics(
    DEFAULT_DOCUMENT,
    allCompleted,
    INITIAL_CORPUS_ITEMS,
    []
  );
  assert.equal(completed.deadlineRiskPoints, 0);
  assert.ok(completed.totalScore < baseline.totalScore);
  assert.equal(completed.tierLabel, 'Low Risk');
});

test('filterAndSortRiskFlags and filterAndSortReferencedForms filter & order deterministically', () => {
  const criticalOnly = filterAndSortRiskFlags(
    DEFAULT_DOCUMENT.analysis.riskFlags,
    'critical',
    'severity'
  );
  assert.ok(criticalOnly.every((f) => f.severity === 'critical'));

  const sortedByTitle = filterAndSortRiskFlags(DEFAULT_DOCUMENT.analysis.riskFlags, 'all', 'title');
  for (let i = 1; i < sortedByTitle.length; i++) {
    assert.ok(sortedByTitle[i - 1].title.localeCompare(sortedByTitle[i].title) <= 0);
  }

  const immediateForms = filterAndSortReferencedForms(
    DEFAULT_DOCUMENT.analysis.referencedForms,
    'immediate',
    'code'
  );
  assert.ok(immediateForms.every((f) => f.urgency === 'immediate'));
});

test('quantumEnclave gate, PQC seal, validate, and stress test succeed end-to-end', () => {
  const okGate = verifyGovGateCredentials({
    mode: 'entity-officer',
    einInput: '43-3387304',
    nameControlInput: 'jonb',
  });
  assert.equal(okGate.authorized, true);

  const badGate = verifyGovGateCredentials({
    mode: 'entity-officer',
    einInput: '00-0000000',
    nameControlInput: 'JONB',
  });
  assert.equal(badGate.authorized, false);

  const payload = {
    dispatchId: 'JBEG-TEST-001',
    classificationBanner: 'OFFICIAL GOVERNMENT ACCESS ONLY',
    targetAgency: 'Texas Department of Emergency Management',
    subject: 'Unit Test Verification Envelope',
    executiveBrief: 'Brief executive verification summary.',
    fullMarkdown: '# Test Dispatch\n\nVerified payload.',
  };

  const envelope = quantumEnclave.sealDispatch(payload);
  assert.equal(
    envelope.suite,
    'ML-KEM-1024+X25519/HKDF-SHA-512/AES-256-GCM/ML-DSA-65+Ed25519'
  );
  assert.ok(envelope.ciphertextB64.length > 0);

  const { receipt } = quantumEnclave.validateEnvelope({
    dispatchId: payload.dispatchId,
    classificationBanner: payload.classificationBanner,
    targetAgency: payload.targetAgency,
    subject: payload.subject,
    envelope,
  });

  assert.equal(receipt.valid, true);
  assert.equal(receipt.checks.mlDsa65SignatureValid, true);
  assert.equal(receipt.checks.ed25519SignatureValid, true);
  assert.equal(receipt.checks.hybridKemAndAeadValid, true);

  const stress = quantumEnclave.runCryptographicStressTest({
    actor: 'Unit Test Runner',
    roundsPerNode: 1,
    save: false,
    active: false,
  });
  assert.equal(stress.overallStatus, 'PASSED');
  assert.equal(stress.allHashesVerified, true);
  assert.equal(stress.allSignaturesVerified, true);
  assert.ok(stress.totalNodesTested >= 1);
  assert.equal(stress.totalOperationsExecuted, stress.totalNodesTested);
});

test('loadDecryptedPdfDocument decrypts IRS CP575E so merged pages preserve readable text', async () => {
  const cpPath = path.resolve(process.cwd(), 'public/assets/aistudio/CP_575_E__1__2fbcd836.pdf');
  const raw = fs.readFileSync(cpPath);
  const decryptedDoc = await loadDecryptedPdfDocument(raw);
  assert.equal(decryptedDoc.isEncrypted, false);
  assert.equal(decryptedDoc.getPageCount(), 2);

  const merged = await PDFDocument.create();
  const pages = await merged.copyPages(decryptedDoc, decryptedDoc.getPageIndices());
  pages.forEach((p) => merged.addPage(p));
  const mergedBytes = await merged.save();

  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const parsed = await pdfjs.getDocument({ data: new Uint8Array(mergedBytes) }).promise;
  assert.equal(parsed.numPages, 2);

  const page1 = await parsed.getPage(1);
  const text1 = (await page1.getTextContent()).items
    .map((item) => ('str' in item ? item.str : ''))
    .join(' ');
  assert.match(text1, /Notice CP575E/);
  assert.match(text1, /43-3387304/);

  const page2 = await parsed.getPage(2);
  const text2 = (await page2.getTextContent()).items
    .map((item) => ('str' in item ? item.str : ''))
    .join(' ');
  assert.match(text2, /Notice CP575E/);
});
