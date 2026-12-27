import assert from 'node:assert/strict';
import test from 'node:test';
import zlib from 'node:zlib';
import { DEFAULT_DOCUMENT } from '../data/defaultDocument';
import { BUNDLED_PDF_FILES, INITIAL_CORPUS_ITEMS } from '../data/mergedCorpus';
import { INITIAL_BURN_ISSUERS, INITIAL_BURN_NOTICES } from './burnNotice';
import {
  buildBlueprintPackageBundle,
  buildDocuLedgerBlueprint,
  buildFullUncompressedBlueprint,
  buildFullUncompressedPackageBundle,
  formatBlueprintMarkdown,
} from './blueprintBuilder';
import { buildZipArchive, computeCrc32, toUtf8Bytes } from './zipBuilder';

test('computeCrc32 matches standard IEEE 802.3 vector', () => {
  const crc = computeCrc32(toUtf8Bytes('123456789'));
  assert.equal(crc, 0xcbf43926);
});

test('buildZipArchive produces valid PKZIP headers and decompressible DEFLATE payload', async () => {
  const payload = 'DocuLedger compressed archive payload! '.repeat(20);
  const res = await buildZipArchive(
    [
      { name: 'hello.txt', data: payload },
      { name: 'tiny.bin', data: new Uint8Array([1, 2, 3, 4]) },
    ],
    { useDeflate: true, timestamp: new Date('2026-12-22T16:00:00.000Z') }
  );

  const view = new DataView(res.zipBytes.buffer, res.zipBytes.byteOffset, res.zipBytes.byteLength);
  // Local file header signature PK\x03\x04
  assert.equal(view.getUint32(0, true), 0x04034b50);
  const method = view.getUint16(8, true);
  const compSize = view.getUint32(18, true);
  const rawSize = view.getUint32(22, true);
  const nameLen = view.getUint16(26, true);
  const extraLen = view.getUint16(28, true);

  const entryBytes = res.zipBytes.subarray(
    30 + nameLen + extraLen,
    30 + nameLen + extraLen + compSize
  );
  assert.equal(rawSize, toUtf8Bytes(payload).byteLength);

  if (method === 8) {
    const inflated = zlib.inflateRawSync(entryBytes).toString('utf8');
    assert.equal(inflated, payload);
  } else {
    assert.equal(Buffer.from(entryBytes).toString('utf8'), payload);
  }

  // Verify End of Central Directory record at end of buffer
  const eocdOffset = res.zipBytes.byteLength - 22;
  assert.equal(view.getUint32(eocdOffset, true), 0x06054b50);
  assert.equal(view.getUint16(eocdOffset + 10, true), 2);
});

test('buildDocuLedgerBlueprint captures entity, corpus, roadmap, and burn notice metrics', () => {
  const firstStepId = DEFAULT_DOCUMENT.roadmap[0]?.id;
  const bp = buildDocuLedgerBlueprint({
    label: 'Unit Test Blueprint',
    activeDoc: DEFAULT_DOCUMENT,
    completedStepIds: firstStepId ? { [firstStepId]: true } : {},
    pdfFiles: BUNDLED_PDF_FILES,
    totalPages: 94,
    corpusItems: INITIAL_CORPUS_ITEMS,
    directives: [],
    decisions: [],
    artifacts: [],
    dispatches: [],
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
    nowIso: '2026-12-22T16:30:00.000Z',
  });

  assert.equal(bp.entity.ein, '43-3387304');
  assert.equal(bp.corpus.totalPages, 94);
  assert.equal(bp.burnNoticeLedger.totalNotices, INITIAL_BURN_NOTICES.length);
  assert.equal(bp.burnNoticeLedger.activeIssuers, INITIAL_BURN_ISSUERS.length);
  assert.equal(bp.roadmap.completedSteps, firstStepId ? 1 : 0);
  assert.match(bp.integrityDigest, /^bn-sig-[0-9a-f]{32}$/);

  const md = formatBlueprintMarkdown(bp);
  assert.match(md, /# Unit Test Blueprint/);
  assert.match(md, /EIN.*43-3387304/);
});

test('buildBlueprintPackageBundle compresses JSON with gzip and embeds it into standalone offline HTML', async () => {
  const bp = buildDocuLedgerBlueprint({
    label: 'Mobile Package Test',
    activeDoc: DEFAULT_DOCUMENT,
    completedStepIds: {},
    pdfFiles: BUNDLED_PDF_FILES,
    totalPages: 94,
    corpusItems: INITIAL_CORPUS_ITEMS,
    directives: [],
    decisions: [],
    artifacts: [],
    dispatches: [],
    burnNotices: INITIAL_BURN_NOTICES,
    burnIssuers: INITIAL_BURN_ISSUERS,
    activeLanguage: 'en',
    doctrines: {
      icTradecraft: true,
      femaDoctrine: true,
      dojCjis: true,
      fccDoctrine: true,
      unDrafting: true,
      webGrounding: true,
    },
    nowIso: '2026-12-22T16:40:00.000Z',
  });

  const bundle = await buildBlueprintPackageBundle(bp);
  assert.equal(bundle.gzipEncoding, 'gzip');
  assert.ok(bundle.gzipBytes.byteLength < bundle.jsonRawBytes);
  assert.ok(bundle.compressionRatioPct > 0);
  assert.match(bundle.standaloneHtml, /DecompressionStream\('gzip'\)/);
  assert.ok(bundle.standaloneHtml.includes(bundle.gzipBase64));

  // Verify embedded gzipped payload round-trips to identical JSON
  const roundTripJson = zlib.gunzipSync(Buffer.from(bundle.gzipBase64, 'base64')).toString('utf8');
  assert.equal(JSON.parse(roundTripJson).blueprintId, bp.blueprintId);

  // Verify zip has 6 entries
  const view = new DataView(
    bundle.zipBytes.buffer,
    bundle.zipBytes.byteOffset,
    bundle.zipBytes.byteLength
  );
  const eocdOffset = bundle.zipBytes.byteLength - 22;
  assert.equal(view.getUint32(eocdOffset, true), 0x06054b50);
  assert.equal(view.getUint16(eocdOffset + 10, true), 6);
});

test('buildFullUncompressedPackageBundle keeps every record intact and uses STORE mode (method 0)', async () => {
  const manyDirectives = Array.from({ length: 35 }, (_, idx) => ({
    id: `dir-${idx}`,
    title: `Directive #${idx + 1}`,
    priority: 'high' as const,
    category: 'Compliance',
    rationale: `Full rationale preserved for directive ${idx + 1}`,
    sourceCitations: 'CP575E p.1',
    completed: idx % 2 === 0,
    createdAt: '2026-12-22',
  }));
  const manyArtifacts = Array.from({ length: 24 }, (_, idx) => ({
    id: `art-${idx}`,
    title: `Artifact #${idx + 1}`,
    artifactType: 'Brief',
    content: `Complete verbatim content for artifact ${idx + 1}.`,
    createdAt: '2026-12-22',
    language: 'en' as const,
  }));

  const fullBp = buildFullUncompressedBlueprint({
    label: 'Full Uncompressed Test',
    activeDoc: DEFAULT_DOCUMENT,
    completedStepIds: {},
    pdfFiles: BUNDLED_PDF_FILES,
    totalPages: 94,
    corpusItems: INITIAL_CORPUS_ITEMS,
    directives: manyDirectives,
    decisions: [],
    artifacts: manyArtifacts,
    dispatches: [],
    burnNotices: INITIAL_BURN_NOTICES,
    burnIssuers: INITIAL_BURN_ISSUERS,
    activeLanguage: 'en',
    doctrines: {
      icTradecraft: true,
      femaDoctrine: true,
      dojCjis: true,
      fccDoctrine: true,
      unDrafting: true,
      webGrounding: true,
    },
    nowIso: '2026-12-22T16:50:00.000Z',
  });

  // Zero truncation or omission
  assert.equal(fullBp.compression, 'none');
  assert.equal(fullBp.directives.length, 35);
  assert.equal(fullBp.artifacts.length, 24);
  assert.equal(fullBp.artifacts[23].content, 'Complete verbatim content for artifact 24.');
  assert.equal(fullBp.pdfFiles.length, BUNDLED_PDF_FILES.length);
  assert.equal(fullBp.corpusItems.length, INITIAL_CORPUS_ITEMS.length);
  assert.equal(fullBp.burnNoticeLedger.notices.length, INITIAL_BURN_NOTICES.length);
  assert.equal(
    fullBp.burnNoticeLedger.notices[0].timeline.length,
    INITIAL_BURN_NOTICES[0].timeline.length
  );

  const bundle = await buildFullUncompressedPackageBundle(fullBp);
  assert.equal(bundle.methodSummary, 'STORE');
  assert.equal(bundle.savedRecord.compressionRatioPct, 0);
  assert.equal(bundle.savedRecord.mode, 'full-uncompressed');
  assert.match(bundle.standaloneHtml, /type="application\/json"/);
  assert.ok(!bundle.standaloneHtml.includes('DecompressionStream'));
  assert.ok(bundle.standaloneHtml.includes('Complete verbatim content for artifact 24.'));

  const view = new DataView(
    bundle.zipBytes.buffer,
    bundle.zipBytes.byteOffset,
    bundle.zipBytes.byteLength
  );
  // First entry must be STORE (compression method 0)
  assert.equal(view.getUint16(8, true), 0);
  const eocdOffset = bundle.zipBytes.byteLength - 22;
  assert.equal(view.getUint32(eocdOffset, true), 0x06054b50);
  assert.equal(view.getUint16(eocdOffset + 10, true), 7);
});
