import {
  BurnNoticeIssuer,
  BurnNoticeRecord,
  CognitiveTurn,
  CommOverrideAuditEntry,
  CorpusItem,
  CorpusPdfFile,
  DecisionVerdict,
  DocumentAnalysis,
  DocumentRecord,
  IntelligenceArtifact,
  NeuralCommunicationDispatch,
  RoadmapStep,
  StrategicDirective,
  TelemetryOperationalMode,
  UnFrameworkId,
  UnLanguageCode,
} from '../types';
import { computeDeterministicDigest } from './burnNotice';
import {
  buildZipArchive,
  bytesToBase64,
  compressBytesGzip,
  computeCompressionRatio,
  formatBytes,
  toUtf8Bytes,
} from './zipBuilder';

export interface BlueprintModuleSpec {
  id: string;
  name: string;
  section: 'Command Core' | 'Combined PDF' | 'Knowledge Matrix' | 'Entity & Filings';
  description: string;
  status: 'Active';
}

export interface BuildBlueprint {
  schemaVersion: '1.0.0';
  appName: string;
  blueprintId: string;
  label: string;
  generatedAtIso: string;
  entity: {
    name: string;
    ein: string;
    nameControl: string;
    noticeCode: string;
    noticeDate: string;
    careOf: string;
    classification: string;
  };
  environment: {
    activeLanguage: UnLanguageCode;
    pwaReady: boolean;
    persistenceMode: string;
    offlineProgramFormat: string;
  };
  doctrines: Array<{
    key: string;
    label: string;
    enabled: boolean;
  }>;
  modules: BlueprintModuleSpec[];
  corpus: {
    totalPdfFiles: number;
    totalPages: number;
    totalIndexedItems: number;
    passedItems: number;
    flaggedItems: number;
    byDomain: Array<{ domain: string; count: number }>;
    byIssuer: Array<{ issuer: string; count: number }>;
  };
  roadmap: {
    totalSteps: number;
    completedSteps: number;
    openSteps: number;
    completionPct: number;
  };
  directives: Array<{
    id: string;
    title: string;
    priority: string;
    category: string;
    completed: boolean;
    sourceCitations: string;
  }>;
  verdicts: Array<{
    id: string;
    scenario: string;
    verdict: string;
    confidence: string;
    summary: string;
  }>;
  artifacts: Array<{
    id: string;
    title: string;
    category: string;
    language: string;
    createdAt: string;
  }>;
  dispatchesSummary: {
    totalDispatches: number;
    recent: Array<{
      dispatchId: string;
      subject: string;
      targetAgency: string;
      createdAt: string;
    }>;
  };
  burnNoticeLedger: {
    totalNotices: number;
    activeNotices: number;
    criticalOpen: number;
    issuersCount: number;
    activeIssuers: number;
    issuers: Array<{
      id: string;
      name: string;
      role: string;
      unit: string;
      status: string;
      authorityBasis: string;
    }>;
    notices: Array<{
      noticeCode: string;
      title: string;
      severity: string;
      status: string;
      targetType: string;
      targetRef: string;
      issuerName: string;
      reviewDueDate: string;
      summary: string;
      requiredAction: string;
      integrityHash: string;
    }>;
  };
  integrityDigest: string;
}

export interface BlueprintBuildInput {
  label?: string;
  activeDoc: DocumentRecord;
  completedStepIds: Record<string, boolean>;
  pdfFiles: CorpusPdfFile[];
  totalPages: number;
  corpusItems: CorpusItem[];
  directives: StrategicDirective[];
  decisions: DecisionVerdict[];
  artifacts: IntelligenceArtifact[];
  dispatches: NeuralCommunicationDispatch[];
  burnNotices: BurnNoticeRecord[];
  burnIssuers: BurnNoticeIssuer[];
  activeLanguage: UnLanguageCode;
  doctrines: {
    icTradecraft: boolean;
    femaDoctrine: boolean;
    dojCjis: boolean;
    fccDoctrine: boolean;
    unDrafting: boolean;
    webGrounding: boolean;
  };
  nowIso?: string;
  turns?: CognitiveTurn[];
  commOverrideLogs?: CommOverrideAuditEntry[];
  selectedUnFrameworks?: UnFrameworkId[];
  operationalMode?: TelemetryOperationalMode;
}

export interface SavedBlueprintRecord {
  id: string;
  blueprintId: string;
  label: string;
  createdAtIso: string;
  rawBytes: number;
  gzipBytes: number;
  zipBytes: number;
  compressionRatioPct: number;
  encoding: 'gzip' | 'plain';
  mode?: 'compressed' | 'full-uncompressed';
  digest: string;
  noticeCount: number;
  directiveCount: number;
  compressedPayloadB64: string;
}

export interface BlueprintPackageBundle {
  blueprint: BuildBlueprint;
  blueprintJson: string;
  blueprintMd: string;
  gzipBytes: Uint8Array;
  gzipEncoding: 'gzip' | 'plain';
  gzipBase64: string;
  standaloneHtml: string;
  standaloneFileName: string;
  zipBytes: Uint8Array;
  zipFileName: string;
  gzipFileName: string;
  methodSummary: 'DEFLATE' | 'STORE' | 'MIXED';
  rawTotalBytes: number;
  jsonRawBytes: number;
  compressedZipBytes: number;
  compressionRatioPct: number;
  zipRatioPct: number;
  checksumManifest: string;
  savedRecord: SavedBlueprintRecord;
}

export const DOCULEDGER_BLUEPRINT_MODULES: BlueprintModuleSpec[] = [
  {
    id: 'command-core',
    name: 'Command Core & Working Memory',
    section: 'Command Core',
    description:
      'Autonomous reasoning over merged Master PDF with directives, ICD 203 confidence verdicts, artifacts, and doctrine controls.',
    status: 'Active',
  },
  {
    id: 'combined-pdf',
    name: 'Combined Master PDF Vault',
    section: 'Combined PDF',
    description:
      'Continuous page-indexed PDF viewer uniting IRS CP575E and uploaded institutional certificates.',
    status: 'Active',
  },
  {
    id: 'knowledge-matrix',
    name: 'Knowledge Matrix & Record Ledger',
    section: 'Knowledge Matrix',
    description:
      'Competency pillar synthesis and searchable credential ledger with source citations.',
    status: 'Active',
  },
  {
    id: 'irs-dossier',
    name: 'IRS CP575E Dossier & Risk Score',
    section: 'Entity & Filings',
    description:
      'Extracted EIN metadata, risk index meter, critical regulatory findings, and referenced IRS forms.',
    status: 'Active',
  },
  {
    id: 'compliance-roadmap',
    name: 'Compliance Roadmap',
    section: 'Entity & Filings',
    description:
      'Interactive tax-exempt and Form 990 compliance checklist persisted locally.',
    status: 'Active',
  },
  {
    id: 'extensions',
    name: 'Exemptions & Extensions',
    section: 'Entity & Filings',
    description:
      'Bundled IRS exemption and filing extension forms mapped to entity status.',
    status: 'Active',
  },
  {
    id: 'artifact-studio',
    name: 'Artifact Studio',
    section: 'Entity & Filings',
    description:
      'Document drafting workspace supporting domestic governance and 6 UN official languages.',
    status: 'Active',
  },
  {
    id: 'neural-govcomm',
    name: 'Neural GovComm & FCC Strategy',
    section: 'Entity & Filings',
    description:
      'Signed inter-agency dispatch studio with FCC plain-language alerting, live Federal Register feed, and RF band boundaries.',
    status: 'Active',
  },
  {
    id: 'burn-noticeer',
    name: 'Burn Noticeer, Issuer & Tracker',
    section: 'Entity & Filings',
    description:
      'Unclassified institutional revocation and untrusted-source advisory ledger with authorized issuer registry and audit trail.',
    status: 'Active',
  },
  {
    id: 'blueprint-packager',
    name: 'Blueprint, Compressor & Phone Package',
    section: 'Entity & Filings',
    description:
      'Generates compressed .zip and .json.gz blueprints plus a self-contained offline downloadable program for phone Files and desktop.',
    status: 'Active',
  },
];

function escapeHtmlForInlineScript(value: string): string {
  return value.replace(/</g, '\\u003c').replace(/>/g, '\\u003e').replace(/&/g, '\\u0026');
}

export function buildDocuLedgerBlueprint(
  input: BlueprintBuildInput
): BuildBlueprint {
  const nowIso = input.nowIso ?? new Date().toISOString();
  const domainMap = new Map<string, number>();
  const issuerMap = new Map<string, number>();
  let passedItems = 0;
  let flaggedItems = 0;

  for (const item of input.corpusItems) {
    domainMap.set(item.domain, (domainMap.get(item.domain) ?? 0) + 1);
    issuerMap.set(item.issuer, (issuerMap.get(item.issuer) ?? 0) + 1);
    if (item.status === 'Passed') passedItems++;
    else if (item.status === 'Needs Improvement') flaggedItems++;
  }

  const totalSteps = input.activeDoc.roadmap.length;
  const completedSteps = input.activeDoc.roadmap.filter((s) =>
    Boolean(input.completedStepIds[s.id])
  ).length;
  const completionPct =
    totalSteps > 0 ? Math.round((completedSteps / totalSteps) * 100) : 0;

  const activeNotices = input.burnNotices.filter((n) => n.status === 'ACTIVE').length;
  const criticalOpen = input.burnNotices.filter(
    (n) =>
      n.severity === 'CRITICAL' &&
      (n.status === 'ACTIVE' || n.status === 'UNDER_REVIEW')
  ).length;
  const activeIssuers = input.burnIssuers.filter((i) => i.status === 'ACTIVE').length;

  const timeSlug = nowIso.slice(11, 19).replace(/:/g, '');
  const blueprintId = `BP-${nowIso.slice(0, 10).replace(/-/g, '')}-${timeSlug}`;
  const label =
    input.label?.trim() ||
    `DocuLedger Build Blueprint (${nowIso.slice(0, 10)})`;

  const draft: Omit<BuildBlueprint, 'integrityDigest'> = {
    schemaVersion: '1.0.0',
    appName: 'DocuLedger',
    blueprintId,
    label,
    generatedAtIso: nowIso,
    entity: {
      name: input.activeDoc.analysis.entityName,
      ein: input.activeDoc.analysis.primaryIdentifierValue,
      nameControl: input.activeDoc.analysis.secondaryIdentifierValue || 'JONB',
      noticeCode: input.activeDoc.analysis.noticeCode || 'CP575E',
      noticeDate: input.activeDoc.analysis.noticeDate || 'December 09, 2026',
      careOf: input.activeDoc.analysis.careOf || 'JON WILLIAM BRAMMER',
      classification:
        input.activeDoc.analysis.entityType ||
        'Non-Profit Organization (EIN Application Classification)',
    },
    environment: {
      activeLanguage: input.activeLanguage,
      pwaReady: true,
      persistenceMode: 'Browser localStorage + Offline Package Archive',
      offlineProgramFormat:
        'Single-file self-extracting HTML5 program (GZIP Base64 embedded payload)',
    },
    doctrines: [
      { key: 'icTradecraft', label: 'IC Tradecraft (ICD 203 / NIST)', enabled: input.doctrines.icTradecraft },
      { key: 'femaDoctrine', label: 'FEMA / NIMS & ICS', enabled: input.doctrines.femaDoctrine },
      { key: 'dojCjis', label: 'DOJ / FBI CJIS Baseline', enabled: input.doctrines.dojCjis },
      { key: 'fccDoctrine', label: 'FCC Communication Strategy', enabled: input.doctrines.fccDoctrine },
      { key: 'unDrafting', label: 'UN Drafting Frameworks', enabled: input.doctrines.unDrafting },
      { key: 'webGrounding', label: 'Live Web Grounding', enabled: input.doctrines.webGrounding },
    ],
    modules: DOCULEDGER_BLUEPRINT_MODULES,
    corpus: {
      totalPdfFiles: input.pdfFiles.length,
      totalPages: input.totalPages,
      totalIndexedItems: input.corpusItems.length,
      passedItems,
      flaggedItems,
      byDomain: Array.from(domainMap.entries())
        .map(([domain, count]) => ({ domain, count }))
        .sort((a, b) => b.count - a.count),
      byIssuer: Array.from(issuerMap.entries())
        .map(([issuer, count]) => ({ issuer, count }))
        .sort((a, b) => b.count - a.count),
    },
    roadmap: {
      totalSteps,
      completedSteps,
      openSteps: Math.max(0, totalSteps - completedSteps),
      completionPct,
    },
    directives: input.directives.slice(0, 30).map((d) => ({
      id: d.id,
      title: d.title,
      priority: d.priority,
      category: d.category,
      completed: d.completed,
      sourceCitations: d.sourceCitations,
    })),
    verdicts: input.decisions.slice(0, 20).map((v) => ({
      id: v.id,
      scenario: v.scenario,
      verdict: v.verdict,
      confidence: v.confidenceLevel ?? 'Moderate',
      summary: v.nextStep || v.authorityBasis,
    })),
    artifacts: input.artifacts.slice(0, 20).map((a) => ({
      id: a.id,
      title: a.title,
      category: a.artifactType,
      language: a.language ?? input.activeLanguage,
      createdAt: a.createdAt,
    })),
    dispatchesSummary: {
      totalDispatches: input.dispatches.length,
      recent: input.dispatches.slice(0, 12).map((d) => ({
        dispatchId: d.dispatchId,
        subject: d.subject,
        targetAgency: d.targetAgency,
        createdAt: d.createdAt,
      })),
    },
    burnNoticeLedger: {
      totalNotices: input.burnNotices.length,
      activeNotices,
      criticalOpen,
      issuersCount: input.burnIssuers.length,
      activeIssuers,
      issuers: input.burnIssuers.map((i) => ({
        id: i.id,
        name: i.name,
        role: i.role,
        unit: i.unit,
        status: i.status,
        authorityBasis: i.authorityBasis,
      })),
      notices: input.burnNotices.map((n) => ({
        noticeCode: n.noticeCode,
        title: n.title,
        severity: n.severity,
        status: n.status,
        targetType: n.targetType,
        targetRef: n.targetRef,
        issuerName: n.issuerName,
        reviewDueDate: n.reviewDueDate,
        summary: n.summary,
        requiredAction: n.requiredAction,
        integrityHash: n.integrityHash,
      })),
    },
  };

  const integrityDigest = computeDeterministicDigest(JSON.stringify(draft));
  return {
    ...draft,
    integrityDigest,
  };
}

export function formatBlueprintMarkdown(bp: BuildBlueprint): string {
  return [
    `# ${bp.label}`,
    '',
    `- **Blueprint ID:** \`${bp.blueprintId}\``,
    `- **Generated:** \`${bp.generatedAtIso}\``,
    `- **Integrity Digest:** \`${bp.integrityDigest}\``,
    `- **Schema Version:** \`${bp.schemaVersion}\``,
    '',
    '## Entity & Compliance Profile',
    `- **Entity:** ${bp.entity.name}`,
    `- **EIN:** ${bp.entity.ein} · **Name Control:** ${bp.entity.nameControl}`,
    `- **Notice:** ${bp.entity.noticeCode} (${bp.entity.noticeDate})`,
    `- **Care-Of:** ${bp.entity.careOf}`,
    `- **Classification:** ${bp.entity.classification}`,
    '',
    '## Master PDF Corpus & Progress',
    `- **PDF Files:** ${bp.corpus.totalPdfFiles} · **Total Pages:** ${bp.corpus.totalPages}`,
    `- **Indexed Items:** ${bp.corpus.totalIndexedItems} (${bp.corpus.passedItems} Passed, ${bp.corpus.flaggedItems} Needs Improvement)`,
    `- **Compliance Roadmap:** ${bp.roadmap.completedSteps}/${bp.roadmap.totalSteps} completed (${bp.roadmap.completionPct}%)`,
    '',
    '## Active Doctrines',
    ...bp.doctrines.map(
      (d) => `- [${d.enabled ? 'x' : ' '}] ${d.label}`
    ),
    '',
    '## Architecture Modules',
    ...bp.modules.map(
      (m) => `- **${m.name}** (*${m.section}*): ${m.description}`
    ),
    '',
    `## Burn Noticeer & Issuer Registry (${bp.burnNoticeLedger.totalNotices} notices, ${bp.burnNoticeLedger.activeIssuers} active issuers)`,
    ...bp.burnNoticeLedger.notices.map(
      (n) =>
        `- **${n.noticeCode}** [${n.severity} / ${n.status}] ${n.title} — Target: \`${n.targetRef}\` · Issuer: ${n.issuerName} · Due: ${n.reviewDueDate}`
    ),
    '',
    `## Priority Directives (${bp.directives.length})`,
    ...bp.directives.map(
      (d) => `- [${d.completed ? 'x' : ' '}] **${d.priority.toUpperCase()}** — ${d.title}`
    ),
    '',
    '## Offline & Phone Notes',
    '- Open `DocuLedger-Offline-App.html` in any browser on your phone or computer to launch the interactive blueprint program directly from its compressed embedded payload.',
    '- On iPhone or Android, extract or save the `.zip` into your **Files** app for long-term backup.',
  ].join('\n');
}

export function generateStandaloneOfflineAppHtml(params: {
  blueprint: BuildBlueprint;
  payloadBase64: string;
  encoding: 'gzip' | 'plain';
  rawBytes: number;
  compressedBytes: number;
  compressionRatioPct: number;
}): string {
  const {
    blueprint,
    payloadBase64,
    encoding,
    rawBytes,
    compressedBytes,
    compressionRatioPct,
  } = params;

  const safeTitle = blueprint.label.replace(/[<>]/g, '');
  const metaJson = escapeHtmlForInlineScript(
    JSON.stringify({
      blueprintId: blueprint.blueprintId,
      label: blueprint.label,
      generatedAtIso: blueprint.generatedAtIso,
      encoding,
      rawBytes,
      compressedBytes,
      compressionRatioPct,
      digest: blueprint.integrityDigest,
    })
  );

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<title>${safeTitle} — Offline Blueprint Program</title>
<style>
  :root { color-scheme: light; }
  * { box-sizing: border-box; }
  body { margin: 0; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; background: #f8fafc; color: #0f172a; line-height: 1.45; }
  .wrap { max-width: 980px; margin: 0 auto; padding: 20px 16px 48px; }
  header { background: #0f172a; color: #f8fafc; padding: 18px 20px; border-bottom: 3px solid #1d4ed8; }
  header h1 { margin: 0; font-size: 18px; }
  header p { margin: 4px 0 0; font-size: 12px; color: #cbd5e1; }
  .bar { display: flex; flex-wrap: wrap; gap: 8px; margin: 14px 0 18px; align-items: center; }
  input[type="search"] { flex: 1; min-width: 200px; padding: 9px 12px; border: 1px solid #cbd5e1; border-radius: 8px; font-size: 13px; background: #fff; }
  button { padding: 9px 13px; border: 1px solid #cbd5e1; border-radius: 8px; background: #fff; color: #0f172a; font-size: 12px; font-weight: 600; cursor: pointer; }
  button.primary { background: #1d4ed8; color: #fff; border-color: #1d4ed8; }
  button:hover { opacity: 0.92; }
  .grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 10px; margin-bottom: 18px; }
  .kpi { background: #fff; border: 1px solid #e2e8f0; border-radius: 10px; padding: 12px; }
  .kpi .k { font-size: 11px; color: #64748b; }
  .kpi .v { font-size: 20px; font-weight: 700; margin-top: 4px; font-variant-numeric: tabular-nums; }
  .card { background: #fff; border: 1px solid #e2e8f0; border-radius: 12px; padding: 16px; margin-bottom: 14px; }
  .card h2 { margin: 0 0 10px; font-size: 14px; color: #0f172a; border-bottom: 1px solid #f1f5f9; padding-bottom: 8px; }
  .item { padding: 9px 0; border-bottom: 1px solid #f1f5f9; font-size: 12.5px; }
  .item:last-child { border-bottom: none; }
  .mono { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 11px; color: #475569; word-break: break-all; }
  .badge { display: inline-block; padding: 2px 7px; border-radius: 4px; font-size: 10px; font-weight: 700; border: 1px solid #cbd5e1; background: #f1f5f9; margin-right: 6px; text-transform: uppercase; }
  .badge.crit { background: #fef2f2; color: #991b1b; border-color: #fecaca; }
  .badge.high { background: #fffbeb; color: #92400e; border-color: #fde68a; }
  .badge.ok { background: #ecfdf5; color: #065f46; border-color: #a7f3d0; }
  .notice { background: #eff6ff; border: 1px solid #bfdbfe; color: #1e3a8a; border-radius: 8px; padding: 10px 12px; font-size: 12px; margin-bottom: 14px; }
  @media print { .bar { display: none; } body { background: #fff; } }
</style>
</head>
<body>
<header>
  <h1>${safeTitle}</h1>
  <p>Self-contained offline blueprint program · Boots from embedded ${encoding.toUpperCase()} compressed payload · EIN ${blueprint.entity.ein} · ${blueprint.entity.nameControl}</p>
</header>
<div class="wrap">
  <div id="status" class="notice">Decompressing embedded blueprint payload...</div>
  <div class="bar">
    <input id="search" type="search" placeholder="Filter modules, directives, burn notices, or issuers..." />
    <button class="primary" id="dlJson">Download JSON</button>
    <button id="dlRaw">Download Compressed</button>
    <button id="printBtn">Print / Save PDF</button>
  </div>
  <div id="app"></div>
</div>
<script id="bp-meta" type="application/json">${metaJson}</script>
<script id="bp-payload" type="text/plain">${payloadBase64}</script>
<script>
(async function() {
  const statusEl = document.getElementById('status');
  const appEl = document.getElementById('app');
  const searchEl = document.getElementById('search');
  const meta = JSON.parse(document.getElementById('bp-meta').textContent);
  const b64 = document.getElementById('bp-payload').textContent.trim();

  function b64ToBytes(str) {
    const bin = atob(str);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }

  async function unpack(bytes, enc) {
    if (enc === 'gzip') {
      if (typeof DecompressionStream === 'undefined') {
        throw new Error('This browser does not support DecompressionStream gzip unpacking. Use a modern browser or open blueprint.json from the ZIP archive.');
      }
      const ds = new DecompressionStream('gzip');
      const writer = ds.writable.getWriter();
      writer.write(bytes);
      writer.close();
      const reader = ds.readable.getReader();
      const parts = [];
      let total = 0;
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        parts.push(value);
        total += value.byteLength;
      }
      const merged = new Uint8Array(total);
      let off = 0;
      for (const p of parts) { merged.set(p, off); off += p.byteLength; }
      return new TextDecoder().decode(merged);
    }
    return new TextDecoder().decode(bytes);
  }

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  function fmtBytes(n) {
    if (n < 1024) return n + ' B';
    if (n < 1048576) return (n / 1024).toFixed(1) + ' KB';
    return (n / 1048576).toFixed(2) + ' MB';
  }

  try {
    const packedBytes = b64ToBytes(b64);
    const jsonText = await unpack(packedBytes, meta.encoding);
    const bp = JSON.parse(jsonText);
    statusEl.textContent =
      'Loaded offline from ' + meta.encoding.toUpperCase() + ' payload (' +
      fmtBytes(meta.compressedBytes) + ' compressed / ' + fmtBytes(meta.rawBytes) +
      ' raw · ' + meta.compressionRatioPct + '% smaller) · Digest: ' + bp.integrityDigest;

    document.getElementById('dlJson').onclick = function() {
      const blob = new Blob([JSON.stringify(bp, null, 2)], { type: 'application/json' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = bp.blueprintId.toLowerCase() + '.json';
      a.click();
    };
    document.getElementById('dlRaw').onclick = function() {
      const ext = meta.encoding === 'gzip' ? '.json.gz' : '.json';
      const blob = new Blob([packedBytes], { type: meta.encoding === 'gzip' ? 'application/gzip' : 'application/json' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = bp.blueprintId.toLowerCase() + ext;
      a.click();
    };
    document.getElementById('printBtn').onclick = function() { window.print(); };

    function render(query) {
      const q = (query || '').trim().toLowerCase();
      const match = (obj) => !q || JSON.stringify(obj).toLowerCase().includes(q);
      const modules = bp.modules.filter(match);
      const notices = bp.burnNoticeLedger.notices.filter(match);
      const issuers = bp.burnNoticeLedger.issuers.filter(match);
      const dirs = bp.directives.filter(match);

      appEl.innerHTML =
        '<div class="grid">' +
          '<div class="kpi"><div class="k">PDF Files / Pages</div><div class="v">' + bp.corpus.totalPdfFiles + ' / ' + bp.corpus.totalPages + '</div></div>' +
          '<div class="kpi"><div class="k">Indexed Records</div><div class="v">' + bp.corpus.totalIndexedItems + '</div></div>' +
          '<div class="kpi"><div class="k">Roadmap Progress</div><div class="v">' + bp.roadmap.completionPct + '%</div></div>' +
          '<div class="kpi"><div class="k">Burn Notices</div><div class="v">' + bp.burnNoticeLedger.totalNotices + '</div></div>' +
          '<div class="kpi"><div class="k">Active Issuers</div><div class="v">' + bp.burnNoticeLedger.activeIssuers + '</div></div>' +
        '</div>' +
        '<div class="card"><h2>Entity &amp; Compliance Summary</h2>' +
          '<div class="item"><strong>' + esc(bp.entity.name) + '</strong></div>' +
          '<div class="item">EIN: <span class="mono">' + esc(bp.entity.ein) + '</span> · Name Control: <span class="mono">' + esc(bp.entity.nameControl) + '</span> · Notice: ' + esc(bp.entity.noticeCode) + ' (' + esc(bp.entity.noticeDate) + ')</div>' +
          '<div class="item">Care-Of: ' + esc(bp.entity.careOf) + ' · Classification: ' + esc(bp.entity.classification) + '</div>' +
        '</div>' +
        '<div class="card"><h2>Active Doctrines</h2>' +
          bp.doctrines.map((d) => '<span class="badge ' + (d.enabled ? 'ok' : '') + '">' + (d.enabled ? 'ON' : 'OFF') + ' ' + esc(d.label) + '</span>').join(' ') +
        '</div>' +
        '<div class="card"><h2>Architecture Modules (' + modules.length + ')</h2>' +
          (modules.map((m) => '<div class="item"><strong>' + esc(m.name) + '</strong> <span class="badge">' + esc(m.section) + '</span><br/>' + esc(m.description) + '</div>').join('') || '<div class="item">No matches.</div>') +
        '</div>' +
        '<div class="card"><h2>Burn Notices (' + notices.length + ')</h2>' +
          (notices.map((n) => '<div class="item"><span class="badge ' + (n.severity === 'CRITICAL' ? 'crit' : n.severity === 'HIGH' ? 'high' : '') + '">' + esc(n.severity) + '</span><span class="badge">' + esc(n.status) + '</span><strong>' + esc(n.noticeCode + ': ' + n.title) + '</strong><br/>' + esc(n.summary) + '<br/><em>Action:</em> ' + esc(n.requiredAction) + '<div class="mono">Target: ' + esc(n.targetRef) + ' · Issuer: ' + esc(n.issuerName) + ' · Review Due: ' + esc(n.reviewDueDate) + '</div></div>').join('') || '<div class="item">No matches.</div>') +
        '</div>' +
        '<div class="card"><h2>Authorized Issuers (' + issuers.length + ')</h2>' +
          (issuers.map((i) => '<div class="item"><span class="badge ' + (i.status === 'ACTIVE' ? 'ok' : '') + '">' + esc(i.status) + '</span><strong>' + esc(i.name) + '</strong> — ' + esc(i.role) + ' (' + esc(i.unit) + ')<div class="mono">Authority: ' + esc(i.authorityBasis) + '</div></div>').join('') || '<div class="item">No matches.</div>') +
        '</div>' +
        '<div class="card"><h2>Priority Directives (' + dirs.length + ')</h2>' +
          (dirs.map((d) => '<div class="item"><span class="badge ' + (d.priority === 'critical' ? 'crit' : d.priority === 'high' ? 'high' : '') + '">' + esc(d.priority) + '</span>' + (d.completed ? '[DONE] ' : '') + '<strong>' + esc(d.title) + '</strong><div class="mono">' + esc(d.sourceCitations) + '</div></div>').join('') || '<div class="item">No matches.</div>') +
        '</div>';
    }

    render('');
    searchEl.addEventListener('input', function() { render(searchEl.value); });
  } catch (err) {
    statusEl.style.background = '#fef2f2';
    statusEl.style.borderColor = '#fecaca';
    statusEl.style.color = '#991b1b';
    statusEl.textContent = 'Failed to unpack embedded blueprint: ' + (err && err.message ? err.message : String(err));
  }
})();
</script>
</body>
</html>`;
}

export async function buildBlueprintPackageBundle(
  bp: BuildBlueprint
): Promise<BlueprintPackageBundle> {
  const blueprintJson = JSON.stringify(bp, null, 2);
  const blueprintMd = formatBlueprintMarkdown(bp);
  const jsonBytes = toUtf8Bytes(blueprintJson);
  const gzipResult = await compressBytesGzip(jsonBytes);
  const gzipBase64 = bytesToBase64(gzipResult.bytes);
  const compressionRatioPct = computeCompressionRatio(
    jsonBytes.byteLength,
    gzipResult.bytes.byteLength
  );

  const standaloneHtml = generateStandaloneOfflineAppHtml({
    blueprint: bp,
    payloadBase64: gzipBase64,
    encoding: gzipResult.encoding,
    rawBytes: jsonBytes.byteLength,
    compressedBytes: gzipResult.bytes.byteLength,
    compressionRatioPct,
  });

  const slug = bp.blueprintId.toLowerCase();
  const standaloneFileName = `doculedger-offline-program-${slug}.html`;
  const zipFileName = `doculedger-blueprint-package-${slug}.zip`;
  const gzipFileName =
    gzipResult.encoding === 'gzip'
      ? `doculedger-blueprint-${slug}.json.gz`
      : `doculedger-blueprint-${slug}.json`;

  const readmeInstall = [
    `DocuLedger Build Blueprint Package (${bp.blueprintId})`,
    `Generated: ${bp.generatedAtIso}`,
    `Integrity Digest: ${bp.integrityDigest}`,
    '',
    'CONTENTS:',
    `1. ${standaloneFileName} — Self-contained offline downloadable program built from the compressed blueprint payload. Open directly in any phone or desktop browser (no server or internet required).`,
    `2. ${gzipFileName} — Compressed binary blueprint JSON (${gzipResult.encoding.toUpperCase()}).`,
    '3. blueprint.json — Human-readable structured blueprint JSON.',
    '4. BLUEPRINT.md — Complete Markdown architectural & compliance summary.',
    '5. manifest-checksums.txt — File sizes and integrity digest verification.',
    '',
    'HOW TO SAVE ON YOUR PHONE:',
    '- iPhone / iPad: Tap "Save ZIP to Phone Files" or download the file in Safari, then choose "Save to Files" -> "On My iPhone" -> "Downloads" or "DocuLedger". Tap the .zip inside Files to extract and open the offline program.',
    '- Android: Tap "Download ZIP Package" or "Download Offline Program" in Chrome. Open the Files app -> Downloads to launch or extract.',
    '- Install Live App (PWA): In Safari (iPhone) tap Share -> Add to Home Screen. In Chrome (Android) tap menu -> Install app.',
  ].join('\n');

  const mdBytes = toUtf8Bytes(blueprintMd);
  const htmlBytes = toUtf8Bytes(standaloneHtml);
  const readmeBytes = toUtf8Bytes(readmeInstall);

  const checksumManifest = [
    `DocuLedger Package Manifest — ${bp.blueprintId}`,
    `Blueprint Digest: ${bp.integrityDigest}`,
    `Generated: ${bp.generatedAtIso}`,
    '',
    `BLUEPRINT.md | ${formatBytes(mdBytes.byteLength)} | ${computeDeterministicDigest(blueprintMd)}`,
    `blueprint.json | ${formatBytes(jsonBytes.byteLength)} | ${computeDeterministicDigest(blueprintJson)}`,
    `${gzipFileName} | ${formatBytes(gzipResult.bytes.byteLength)} | encoding=${gzipResult.encoding}`,
    `${standaloneFileName} | ${formatBytes(htmlBytes.byteLength)} | ${computeDeterministicDigest(standaloneHtml)}`,
    `README-INSTALL.txt | ${formatBytes(readmeBytes.byteLength)} | ${computeDeterministicDigest(readmeInstall)}`,
  ].join('\n');

  const zipResult = await buildZipArchive(
    [
      { name: 'BLUEPRINT.md', data: mdBytes },
      { name: 'blueprint.json', data: jsonBytes },
      { name: gzipFileName, data: gzipResult.bytes },
      { name: standaloneFileName, data: htmlBytes },
      { name: 'README-INSTALL.txt', data: readmeBytes },
      { name: 'manifest-checksums.txt', data: toUtf8Bytes(checksumManifest) },
    ],
    { useDeflate: true, timestamp: new Date(bp.generatedAtIso) }
  );

  const zipRatioPct = computeCompressionRatio(
    zipResult.rawTotalBytes,
    zipResult.compressedTotalBytes
  );

  const savedRecord: SavedBlueprintRecord = {
    id: `saved-${bp.blueprintId}-${Date.now()}`,
    blueprintId: bp.blueprintId,
    label: bp.label,
    createdAtIso: bp.generatedAtIso,
    rawBytes: jsonBytes.byteLength,
    gzipBytes: gzipResult.bytes.byteLength,
    zipBytes: zipResult.compressedTotalBytes,
    compressionRatioPct,
    encoding: gzipResult.encoding,
    digest: bp.integrityDigest,
    noticeCount: bp.burnNoticeLedger.totalNotices,
    directiveCount: bp.directives.length,
    // Store compressed payload so saved vault items stay tiny in localStorage
    compressedPayloadB64: gzipBase64,
  };

  return {
    blueprint: bp,
    blueprintJson,
    blueprintMd,
    gzipBytes: gzipResult.bytes,
    gzipEncoding: gzipResult.encoding,
    gzipBase64,
    standaloneHtml,
    standaloneFileName,
    zipBytes: zipResult.zipBytes,
    zipFileName,
    gzipFileName,
    methodSummary: zipResult.methodSummary,
    rawTotalBytes: zipResult.rawTotalBytes,
    jsonRawBytes: jsonBytes.byteLength,
    compressedZipBytes: zipResult.compressedTotalBytes,
    compressionRatioPct,
    zipRatioPct,
    checksumManifest,
    savedRecord,
  };
}

export interface FullUncompressedBlueprint {
  schemaVersion: '2.0.0-full-uncompressed';
  mode: 'full-uncompressed';
  compression: 'none';
  appName: 'DocuLedger';
  blueprintId: string;
  label: string;
  generatedAtIso: string;
  entity: {
    name: string;
    ein: string;
    nameControl: string;
    noticeCode: string;
    noticeDate: string;
    careOf: string;
    mailingAddress: string;
    classification: string;
    issuingAuthority: string;
  };
  environment: {
    activeLanguage: UnLanguageCode;
    operationalMode: TelemetryOperationalMode;
    selectedUnFrameworks: UnFrameworkId[];
    pwaReady: boolean;
    persistenceMode: string;
    offlineProgramFormat: string;
  };
  doctrines: Array<{ key: string; label: string; enabled: boolean }>;
  modules: BlueprintModuleSpec[];
  fullDocumentAnalysis: DocumentAnalysis;
  roadmap: Array<RoadmapStep & { completed: boolean }>;
  pdfFiles: CorpusPdfFile[];
  corpusItems: CorpusItem[];
  directives: StrategicDirective[];
  verdicts: DecisionVerdict[];
  artifacts: IntelligenceArtifact[];
  turns: CognitiveTurn[];
  dispatches: NeuralCommunicationDispatch[];
  commOverrideLogs: CommOverrideAuditEntry[];
  burnNoticeLedger: {
    totalNotices: number;
    activeNotices: number;
    criticalOpen: number;
    issuersCount: number;
    activeIssuers: number;
    issuers: BurnNoticeIssuer[];
    notices: BurnNoticeRecord[];
  };
  counts: {
    totalPdfFiles: number;
    totalPages: number;
    totalCorpusItems: number;
    totalRoadmapSteps: number;
    completedRoadmapSteps: number;
    totalDirectives: number;
    totalVerdicts: number;
    totalArtifacts: number;
    totalTurns: number;
    totalDispatches: number;
    totalOverrideLogs: number;
    totalBurnNotices: number;
    totalBurnIssuers: number;
  };
  integrityDigest: string;
}

export interface FullUncompressedPackageBundle {
  blueprint: FullUncompressedBlueprint;
  blueprintJson: string;
  blueprintMd: string;
  corpusLedgerJson: string;
  burnNoticeLedgerJson: string;
  standaloneHtml: string;
  standaloneFileName: string;
  zipBytes: Uint8Array;
  zipFileName: string;
  jsonFileName: string;
  mdFileName: string;
  methodSummary: 'STORE' | 'DEFLATE' | 'MIXED';
  rawTotalBytes: number;
  jsonRawBytes: number;
  archiveBytes: number;
  checksumManifest: string;
  savedRecord: SavedBlueprintRecord;
}

export function buildFullUncompressedBlueprint(
  input: BlueprintBuildInput
): FullUncompressedBlueprint {
  const nowIso = input.nowIso ?? new Date().toISOString();
  const timeSlug = nowIso.slice(11, 19).replace(/:/g, '');
  const blueprintId = `BPFULL-${nowIso.slice(0, 10).replace(/-/g, '')}-${timeSlug}`;
  const label =
    input.label?.trim() ||
    `DocuLedger Full Uncompressed Blueprint (${nowIso.slice(0, 10)})`;

  const roadmapWithCompletion = input.activeDoc.roadmap.map((step) => ({
    ...step,
    completed: Boolean(input.completedStepIds[step.id]),
  }));
  const completedRoadmapSteps = roadmapWithCompletion.filter((s) => s.completed).length;

  const turns = input.turns ?? [];
  const commOverrideLogs = input.commOverrideLogs ?? [];
  const activeNotices = input.burnNotices.filter((n) => n.status === 'ACTIVE').length;
  const criticalOpen = input.burnNotices.filter(
    (n) =>
      n.severity === 'CRITICAL' &&
      (n.status === 'ACTIVE' || n.status === 'UNDER_REVIEW')
  ).length;
  const activeIssuers = input.burnIssuers.filter((i) => i.status === 'ACTIVE').length;

  const draft: Omit<FullUncompressedBlueprint, 'integrityDigest'> = {
    schemaVersion: '2.0.0-full-uncompressed',
    mode: 'full-uncompressed',
    compression: 'none',
    appName: 'DocuLedger',
    blueprintId,
    label,
    generatedAtIso: nowIso,
    entity: {
      name: input.activeDoc.analysis.entityName,
      ein: input.activeDoc.analysis.primaryIdentifierValue,
      nameControl: input.activeDoc.analysis.secondaryIdentifierValue || 'JONB',
      noticeCode: input.activeDoc.analysis.noticeCode || 'CP575E',
      noticeDate: input.activeDoc.analysis.noticeDate || 'December 09, 2026',
      careOf: input.activeDoc.analysis.careOf || 'JON WILLIAM BRAMMER',
      mailingAddress: input.activeDoc.analysis.mailingAddress || '',
      classification:
        input.activeDoc.analysis.entityType ||
        'Non-Profit Organization (EIN Application Classification)',
      issuingAuthority: input.activeDoc.analysis.issuingAuthority || '',
    },
    environment: {
      activeLanguage: input.activeLanguage,
      operationalMode: input.operationalMode ?? 'non-simulation',
      selectedUnFrameworks: input.selectedUnFrameworks ?? [],
      pwaReady: true,
      persistenceMode: 'Full uncompressed snapshot (nothing removed or truncated)',
      offlineProgramFormat:
        'Single-file HTML5 offline program with raw uncompressed JSON embedded directly',
    },
    doctrines: [
      { key: 'icTradecraft', label: 'IC Tradecraft (ICD 203 / NIST)', enabled: input.doctrines.icTradecraft },
      { key: 'femaDoctrine', label: 'FEMA / NIMS & ICS', enabled: input.doctrines.femaDoctrine },
      { key: 'dojCjis', label: 'DOJ / FBI CJIS Baseline', enabled: input.doctrines.dojCjis },
      { key: 'fccDoctrine', label: 'FCC Communication Strategy', enabled: input.doctrines.fccDoctrine },
      { key: 'unDrafting', label: 'UN Drafting Frameworks', enabled: input.doctrines.unDrafting },
      { key: 'webGrounding', label: 'Live Web Grounding', enabled: input.doctrines.webGrounding },
    ],
    modules: DOCULEDGER_BLUEPRINT_MODULES,
    fullDocumentAnalysis: input.activeDoc.analysis,
    roadmap: roadmapWithCompletion,
    pdfFiles: input.pdfFiles,
    corpusItems: input.corpusItems,
    directives: input.directives,
    verdicts: input.decisions,
    artifacts: input.artifacts,
    turns,
    dispatches: input.dispatches,
    commOverrideLogs,
    burnNoticeLedger: {
      totalNotices: input.burnNotices.length,
      activeNotices,
      criticalOpen,
      issuersCount: input.burnIssuers.length,
      activeIssuers,
      issuers: input.burnIssuers,
      notices: input.burnNotices,
    },
    counts: {
      totalPdfFiles: input.pdfFiles.length,
      totalPages: input.totalPages,
      totalCorpusItems: input.corpusItems.length,
      totalRoadmapSteps: roadmapWithCompletion.length,
      completedRoadmapSteps,
      totalDirectives: input.directives.length,
      totalVerdicts: input.decisions.length,
      totalArtifacts: input.artifacts.length,
      totalTurns: turns.length,
      totalDispatches: input.dispatches.length,
      totalOverrideLogs: commOverrideLogs.length,
      totalBurnNotices: input.burnNotices.length,
      totalBurnIssuers: input.burnIssuers.length,
    },
  };

  return {
    ...draft,
    integrityDigest: computeDeterministicDigest(JSON.stringify(draft)),
  };
}

export function formatFullBlueprintMarkdown(bp: FullUncompressedBlueprint): string {
  return [
    `# ${bp.label} (FULL UNCOMPRESSED)`,
    '',
    `- **Blueprint ID:** \`${bp.blueprintId}\``,
    `- **Mode:** \`${bp.mode}\` | **Compression:** \`${bp.compression}\` (Nothing removed or truncated)`,
    `- **Generated:** \`${bp.generatedAtIso}\``,
    `- **Integrity Digest:** \`${bp.integrityDigest}\``,
    `- **Schema Version:** \`${bp.schemaVersion}\``,
    '',
    '## Entity & Full Notice Metadata',
    `- **Legal Entity:** ${bp.entity.name}`,
    `- **EIN:** ${bp.entity.ein} · **Name Control:** ${bp.entity.nameControl}`,
    `- **Notice:** ${bp.entity.noticeCode} (${bp.entity.noticeDate})`,
    `- **Care-Of:** ${bp.entity.careOf}`,
    `- **Mailing Address:** ${bp.entity.mailingAddress}`,
    `- **Issuing Authority:** ${bp.entity.issuingAuthority}`,
    `- **Classification:** ${bp.entity.classification}`,
    '',
    '### Executive Summary',
    bp.fullDocumentAnalysis.executiveSummary,
    '',
    `## Complete Counts`,
    `- PDF Files: ${bp.counts.totalPdfFiles} (${bp.counts.totalPages} pages)`,
    `- Indexed Corpus Records: ${bp.counts.totalCorpusItems}`,
    `- Roadmap Steps: ${bp.counts.completedRoadmapSteps}/${bp.counts.totalRoadmapSteps} completed`,
    `- Directives: ${bp.counts.totalDirectives} | Verdicts: ${bp.counts.totalVerdicts} | Artifacts: ${bp.counts.totalArtifacts}`,
    `- Command Core Turns: ${bp.counts.totalTurns} | GovComm Dispatches: ${bp.counts.totalDispatches} | Override Logs: ${bp.counts.totalOverrideLogs}`,
    `- Burn Notices: ${bp.counts.totalBurnNotices} | Authorized Issuers: ${bp.counts.totalBurnIssuers}`,
    '',
    '## Active Doctrines',
    ...bp.doctrines.map((d) => `- [${d.enabled ? 'x' : ' '}] ${d.label}`),
    '',
    '## Architecture Modules',
    ...bp.modules.map((m) => `- **${m.name}** (*${m.section}*): ${m.description}`),
    '',
    `## Compliance Roadmap (${bp.roadmap.length} steps)`,
    ...bp.roadmap.map(
      (s) =>
        `- [${s.completed ? 'x' : ' '}] **Step ${s.stepNumber}: ${s.title}** (${s.priority}, ${s.timingWindow}, Ref: ${s.formOrReference}) — ${s.actionSummary}`
    ),
    '',
    `## Risk Flags (${bp.fullDocumentAnalysis.riskFlags.length})`,
    ...bp.fullDocumentAnalysis.riskFlags.map(
      (r) => `- **[${r.severity.toUpperCase()}] ${r.title}:** ${r.detail}`
    ),
    '',
    `## All Priority Directives (${bp.directives.length})`,
    ...bp.directives.map(
      (d) =>
        `- [${d.completed ? 'x' : ' '}] **${d.priority.toUpperCase()}** · *${d.category}* — ${d.title} (Source: ${d.sourceCitations}) — ${d.rationale}`
    ),
    '',
    `## All Decision Verdicts (${bp.verdicts.length})`,
    ...bp.verdicts.map(
      (v) =>
        `- **${v.verdict}** (${v.confidenceLevel ?? 'Unrated'}) — *${v.scenario}*: Basis: ${v.authorityBasis} | Gaps: ${v.gaps} | Next Step: ${v.nextStep}`
    ),
    '',
    `## All Burn Notices (${bp.burnNoticeLedger.notices.length})`,
    ...bp.burnNoticeLedger.notices.flatMap((n) => [
      `### ${n.noticeCode} — ${n.title}`,
      `- Severity: ${n.severity} | Status: ${n.status} | Target (${n.targetType}): \`${n.targetRef}\``,
      `- Issuer: ${n.issuerName} (${n.issuerUnit}) | Review Due: ${n.reviewDueDate} | Digest: \`${n.integrityHash}\``,
      `- Summary: ${n.summary}`,
      `- Required Action: ${n.requiredAction}`,
      `- Acknowledged By: ${n.acknowledgedBy.join(', ') || 'None'}`,
      ...n.timeline.map(
        (t) =>
          `  - \`${t.timestampIso}\` **${t.action}** (${t.actor}): ${t.note}`
      ),
      '',
    ]),
    `## All Authorized Issuers (${bp.burnNoticeLedger.issuers.length})`,
    ...bp.burnNoticeLedger.issuers.map(
      (i) =>
        `- **${i.name}** [${i.status}] — ${i.role} (${i.unit}) · Authority: ${i.authorityBasis} · Contact: ${i.contactRef}`
    ),
    '',
    `## All PDF Files (${bp.pdfFiles.length})`,
    ...bp.pdfFiles.map(
      (p) => `- \`${p.fileName}\` (${p.pageCount} pp, ${p.issuer}, ${p.category}) — ${p.summary}`
    ),
    '',
    `## All Indexed Corpus Records (${bp.corpusItems.length})`,
    ...bp.corpusItems.map(
      (c) =>
        `- [${c.status}] **${c.title}** — ${c.issuer} · ${c.date} · ${c.domain} · \`${c.fileName}\`${
          c.pageNumber ? ` p.${c.pageNumber}` : ''
        } — ${c.summary}`
    ),
    '',
    `## All Artifacts (${bp.artifacts.length})`,
    ...bp.artifacts.flatMap((a) => [
      `### ${a.title} (${a.artifactType})`,
      `Created: ${a.createdAt}${a.language ? ` · Language: ${a.language}` : ''}`,
      '',
      a.content,
      '',
    ]),
    `## All Neural GovComm Dispatches (${bp.dispatches.length})`,
    ...bp.dispatches.flatMap((d) => [
      `### ${d.dispatchId} — ${d.subject}`,
      `To: ${d.targetAgency} · Channel: ${d.channel} · Verified: ${d.verifiedBy} · Created: ${d.createdAt}`,
      '',
      d.fullMarkdown || d.executiveBrief,
      '',
    ]),
  ].join('\n');
}

export function generateFullUncompressedOfflineAppHtml(
  bp: FullUncompressedBlueprint
): string {
  const safeTitle = bp.label.replace(/[<>]/g, '');
  const rawJsonEscaped = escapeHtmlForInlineScript(JSON.stringify(bp, null, 2));

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<title>${safeTitle} — Full Uncompressed Offline Program</title>
<style>
  :root { color-scheme: light; }
  * { box-sizing: border-box; }
  body { margin: 0; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; background: #f8fafc; color: #0f172a; line-height: 1.45; }
  .wrap { max-width: 1080px; margin: 0 auto; padding: 20px 16px 56px; }
  header { background: #0f172a; color: #f8fafc; padding: 18px 20px; border-bottom: 3px solid #1d4ed8; }
  header h1 { margin: 0; font-size: 18px; }
  header p { margin: 4px 0 0; font-size: 12px; color: #cbd5e1; }
  .bar { display: flex; flex-wrap: wrap; gap: 8px; margin: 14px 0 18px; align-items: center; }
  input[type="search"] { flex: 1; min-width: 220px; padding: 9px 12px; border: 1px solid #cbd5e1; border-radius: 8px; font-size: 13px; background: #fff; }
  button { padding: 9px 13px; border: 1px solid #cbd5e1; border-radius: 8px; background: #fff; color: #0f172a; font-size: 12px; font-weight: 600; cursor: pointer; }
  button.primary { background: #1d4ed8; color: #fff; border-color: #1d4ed8; }
  .grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(140px, 1fr)); gap: 10px; margin-bottom: 18px; }
  .kpi { background: #fff; border: 1px solid #e2e8f0; border-radius: 10px; padding: 12px; }
  .kpi .k { font-size: 11px; color: #64748b; }
  .kpi .v { font-size: 19px; font-weight: 700; margin-top: 4px; font-variant-numeric: tabular-nums; }
  .card { background: #fff; border: 1px solid #e2e8f0; border-radius: 12px; padding: 16px; margin-bottom: 14px; }
  .card h2 { margin: 0 0 10px; font-size: 14px; color: #0f172a; border-bottom: 1px solid #f1f5f9; padding-bottom: 8px; }
  .item { padding: 9px 0; border-bottom: 1px solid #f1f5f9; font-size: 12.5px; }
  .item:last-child { border-bottom: none; }
  .mono { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 11px; color: #475569; word-break: break-word; }
  .badge { display: inline-block; padding: 2px 7px; border-radius: 4px; font-size: 10px; font-weight: 700; border: 1px solid #cbd5e1; background: #f1f5f9; margin-right: 6px; text-transform: uppercase; }
  .badge.crit { background: #fef2f2; color: #991b1b; border-color: #fecaca; }
  .badge.high { background: #fffbeb; color: #92400e; border-color: #fde68a; }
  .badge.ok { background: #ecfdf5; color: #065f46; border-color: #a7f3d0; }
  .notice { background: #ecfdf5; border: 1px solid #a7f3d0; color: #065f46; border-radius: 8px; padding: 10px 12px; font-size: 12px; margin-bottom: 14px; }
  details { margin-top: 6px; }
  summary { cursor: pointer; font-size: 12px; font-weight: 600; color: #1d4ed8; }
  pre { background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 10px; overflow-x: auto; white-space: pre-wrap; font-size: 11px; }
  @media print { .bar { display: none; } body { background: #fff; } }
</style>
</head>
<body>
<header>
  <h1>${safeTitle}</h1>
  <p>Full uncompressed offline program · ZERO compression · Nothing removed or truncated · EIN ${bp.entity.ein} · ${bp.entity.nameControl}</p>
</header>
<div class="wrap">
  <div id="status" class="notice"></div>
  <div class="bar">
    <input id="search" type="search" placeholder="Search all PDFs, corpus items, directives, artifacts, dispatches, burn notices, or roadmap..." />
    <button class="primary" id="dlJson">Download Full Raw JSON</button>
    <button id="printBtn">Print / Save PDF</button>
  </div>
  <div id="app"></div>
</div>
<script id="bp-full-raw" type="application/json">${rawJsonEscaped}</script>
<script>
(function() {
  const bp = JSON.parse(document.getElementById('bp-full-raw').textContent);
  const statusEl = document.getElementById('status');
  const appEl = document.getElementById('app');
  const searchEl = document.getElementById('search');

  const rawText = JSON.stringify(bp, null, 2);
  const rawBytes = new TextEncoder().encode(rawText).byteLength;
  const fmt = (n) => n < 1024 ? n + ' B' : n < 1048576 ? (n / 1024).toFixed(1) + ' KB' : (n / 1048576).toFixed(2) + ' MB';

  statusEl.textContent =
    'Loaded FULL UNCOMPRESSED blueprint directly (0% compressed, ' + fmt(rawBytes) + ' raw JSON, nothing omitted) · ID: ' +
    bp.blueprintId + ' · Digest: ' + bp.integrityDigest;

  document.getElementById('dlJson').onclick = function() {
    const blob = new Blob([rawText], { type: 'application/json;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = bp.blueprintId.toLowerCase() + '.json';
    a.click();
  };
  document.getElementById('printBtn').onclick = function() { window.print(); };

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  function render(query) {
    const q = (query || '').trim().toLowerCase();
    const match = (obj) => !q || JSON.stringify(obj).toLowerCase().includes(q);
    const roadmap = bp.roadmap.filter(match);
    const directives = bp.directives.filter(match);
    const verdicts = bp.verdicts.filter(match);
    const artifacts = bp.artifacts.filter(match);
    const dispatches = bp.dispatches.filter(match);
    const notices = bp.burnNoticeLedger.notices.filter(match);
    const issuers = bp.burnNoticeLedger.issuers.filter(match);
    const pdfs = bp.pdfFiles.filter(match);
    const items = bp.corpusItems.filter(match);
    const turns = (bp.turns || []).filter(match);

    appEl.innerHTML =
      '<div class="grid">' +
        '<div class="kpi"><div class="k">PDFs / Pages</div><div class="v">' + bp.counts.totalPdfFiles + ' / ' + bp.counts.totalPages + '</div></div>' +
        '<div class="kpi"><div class="k">Corpus Records</div><div class="v">' + bp.counts.totalCorpusItems + '</div></div>' +
        '<div class="kpi"><div class="k">Roadmap</div><div class="v">' + bp.counts.completedRoadmapSteps + '/' + bp.counts.totalRoadmapSteps + '</div></div>' +
        '<div class="kpi"><div class="k">Directives</div><div class="v">' + bp.counts.totalDirectives + '</div></div>' +
        '<div class="kpi"><div class="k">Burn Notices</div><div class="v">' + bp.counts.totalBurnNotices + '</div></div>' +
        '<div class="kpi"><div class="k">Issuers</div><div class="v">' + bp.counts.totalBurnIssuers + '</div></div>' +
        '<div class="kpi"><div class="k">Artifacts</div><div class="v">' + bp.counts.totalArtifacts + '</div></div>' +
        '<div class="kpi"><div class="k">Dispatches</div><div class="v">' + bp.counts.totalDispatches + '</div></div>' +
      '</div>' +
      '<div class="card"><h2>Full Entity &amp; CP575E Analysis</h2>' +
        '<div class="item"><strong>' + esc(bp.entity.name) + '</strong> · EIN <span class="mono">' + esc(bp.entity.ein) + '</span> · Name Control <span class="mono">' + esc(bp.entity.nameControl) + '</span></div>' +
        '<div class="item">' + esc(bp.entity.mailingAddress) + ' · Care-Of: ' + esc(bp.entity.careOf) + ' · ' + esc(bp.entity.noticeCode) + ' (' + esc(bp.entity.noticeDate) + ')</div>' +
        '<div class="item">' + esc(bp.fullDocumentAnalysis.executiveSummary) + '</div>' +
        '<div class="item"><strong>Extracted Fields (' + bp.fullDocumentAnalysis.extractedFields.length + '):</strong> ' +
          bp.fullDocumentAnalysis.extractedFields.map((f) => esc(f.label + ': ' + f.value)).join(' · ') + '</div>' +
      '</div>' +
      '<div class="card"><h2>Compliance Roadmap (' + roadmap.length + ')</h2>' +
        (roadmap.map((s) => '<div class="item"><span class="badge ' + (s.completed ? 'ok' : s.priority === 'high' ? 'high' : '') + '">' + (s.completed ? 'DONE' : esc(s.priority)) + '</span><strong>Step ' + s.stepNumber + ': ' + esc(s.title) + '</strong> (' + esc(s.timingWindow) + ')<br/>' + esc(s.actionSummary) + '<div class="mono">Ref: ' + esc(s.formOrReference) + '</div></div>').join('') || '<div class="item">No matches.</div>') +
      '</div>' +
      '<div class="card"><h2>All Burn Notices &amp; Audit Timelines (' + notices.length + ')</h2>' +
        (notices.map((n) => '<div class="item"><span class="badge ' + (n.severity === 'CRITICAL' ? 'crit' : n.severity === 'HIGH' ? 'high' : '') + '">' + esc(n.severity) + '</span><span class="badge">' + esc(n.status) + '</span><strong>' + esc(n.noticeCode + ': ' + n.title) + '</strong><br/>' + esc(n.summary) + '<br/><em>Action:</em> ' + esc(n.requiredAction) + '<div class="mono">Target: ' + esc(n.targetRef) + ' · Issuer: ' + esc(n.issuerName) + ' · Due: ' + esc(n.reviewDueDate) + ' · Digest: ' + esc(n.integrityHash) + '</div><details><summary>Audit Timeline (' + n.timeline.length + ' events)</summary><pre>' + esc(n.timeline.map((t) => t.timestampIso + ' | ' + t.action + ' | ' + t.actor + ' | ' + t.note).join('\\n')) + '</pre></details></div>').join('') || '<div class="item">No matches.</div>') +
      '</div>' +
      '<div class="card"><h2>All Authorized Issuers (' + issuers.length + ')</h2>' +
        (issuers.map((i) => '<div class="item"><span class="badge ' + (i.status === 'ACTIVE' ? 'ok' : '') + '">' + esc(i.status) + '</span><strong>' + esc(i.name) + '</strong> — ' + esc(i.role) + ' (' + esc(i.unit) + ')<div class="mono">Authority: ' + esc(i.authorityBasis) + ' · Contact: ' + esc(i.contactRef) + '</div></div>').join('') || '<div class="item">No matches.</div>') +
      '</div>' +
      '<div class="card"><h2>All Priority Directives (' + directives.length + ')</h2>' +
        (directives.map((d) => '<div class="item"><span class="badge ' + (d.priority === 'critical' ? 'crit' : d.priority === 'high' ? 'high' : '') + '">' + esc(d.priority) + '</span>' + (d.completed ? '[DONE] ' : '') + '<strong>' + esc(d.title) + '</strong><br/>' + esc(d.rationale) + '<div class="mono">' + esc(d.sourceCitations) + '</div></div>').join('') || '<div class="item">No matches.</div>') +
      '</div>' +
      '<div class="card"><h2>All Decision Verdicts (' + verdicts.length + ')</h2>' +
        (verdicts.map((v) => '<div class="item"><span class="badge">' + esc(v.verdict) + '</span><strong>' + esc(v.scenario) + '</strong><br/>Basis: ' + esc(v.authorityBasis) + '<br/>Next Step: ' + esc(v.nextStep) + '</div>').join('') || '<div class="item">No matches.</div>') +
      '</div>' +
      '<div class="card"><h2>All Published Artifacts (' + artifacts.length + ')</h2>' +
        (artifacts.map((a) => '<div class="item"><strong>' + esc(a.title) + '</strong> <span class="badge">' + esc(a.artifactType) + '</span><details><summary>Read full artifact</summary><pre>' + esc(a.content) + '</pre></details></div>').join('') || '<div class="item">No matches.</div>') +
      '</div>' +
      '<div class="card"><h2>All Neural GovComm Dispatches (' + dispatches.length + ')</h2>' +
        (dispatches.map((d) => '<div class="item"><strong>' + esc(d.dispatchId + ': ' + d.subject) + '</strong> — To: ' + esc(d.targetAgency) + '<details><summary>Read full dispatch</summary><pre>' + esc(d.fullMarkdown || d.executiveBrief) + '</pre></details></div>').join('') || '<div class="item">No matches.</div>') +
      '</div>' +
      '<div class="card"><h2>All PDF Files (' + pdfs.length + ')</h2>' +
        (pdfs.map((p) => '<div class="item"><span class="mono">' + esc(p.fileName) + '</span> (' + p.pageCount + ' pp · ' + esc(p.issuer) + ') — ' + esc(p.summary) + '</div>').join('') || '<div class="item">No matches.</div>') +
      '</div>' +
      '<div class="card"><h2>All Indexed Corpus Records (' + items.length + ')</h2>' +
        (items.map((c) => '<div class="item"><span class="badge ' + (c.status === 'Passed' ? 'ok' : c.status === 'Needs Improvement' ? 'high' : '') + '">' + esc(c.status) + '</span><strong>' + esc(c.title) + '</strong> — ' + esc(c.issuer) + ' (' + esc(c.date) + ')<br/>' + esc(c.summary) + '<div class="mono">' + esc(c.fileName) + (c.pageNumber ? ' p.' + c.pageNumber : '') + ' · ' + esc(c.domain) + '</div></div>').join('') || '<div class="item">No matches.</div>') +
      '</div>' +
      (turns.length ? '<div class="card"><h2>Command Core Transcript (' + turns.length + ')</h2>' +
        turns.map((t) => '<div class="item"><span class="badge">' + esc(t.role) + '</span><span class="mono">' + esc(t.timestamp) + '</span><pre>' + esc(t.content) + '</pre></div>').join('') + '</div>' : '');
  }

  render('');
  searchEl.addEventListener('input', function() { render(searchEl.value); });
})();
</script>
</body>
</html>`;
}

export async function buildFullUncompressedPackageBundle(
  bp: FullUncompressedBlueprint
): Promise<FullUncompressedPackageBundle> {
  const blueprintJson = JSON.stringify(bp, null, 2);
  const blueprintMd = formatFullBlueprintMarkdown(bp);
  const corpusLedgerJson = JSON.stringify(
    { pdfFiles: bp.pdfFiles, corpusItems: bp.corpusItems },
    null,
    2
  );
  const burnNoticeLedgerJson = JSON.stringify(bp.burnNoticeLedger, null, 2);
  const standaloneHtml = generateFullUncompressedOfflineAppHtml(bp);

  const slug = bp.blueprintId.toLowerCase();
  const standaloneFileName = `doculedger-full-uncompressed-program-${slug}.html`;
  const zipFileName = `doculedger-full-uncompressed-package-${slug}.zip`;
  const jsonFileName = `doculedger-full-blueprint-${slug}.json`;
  const mdFileName = `doculedger-full-blueprint-${slug}.md`;

  const readmeInstall = [
    `DocuLedger FULL UNCOMPRESSED Package (${bp.blueprintId})`,
    `Mode: Full / Non-Compressed (PKZIP STORE method 0 — zero compression, nothing removed)`,
    `Generated: ${bp.generatedAtIso}`,
    `Integrity Digest: ${bp.integrityDigest}`,
    '',
    'CONTENTS:',
    `1. ${standaloneFileName} — Complete offline HTML5 program embedding raw uncompressed JSON (instant load, no DecompressionStream needed).`,
    `2. ${jsonFileName} — Full raw pretty-printed JSON blueprint (every PDF, corpus record, roadmap step, directive, verdict, artifact, dispatch, transcript turn, burn notice + timeline, and issuer).`,
    `3. ${mdFileName} — Full human-readable Markdown blueprint report.`,
    '4. corpus-ledger.json — Complete PDF file list and all indexed corpus records.',
    '5. burn-notice-ledger.json — Complete burn notice ledger with full audit timelines and authorized issuers.',
    '6. manifest-checksums.txt — Exact uncompressed byte sizes and digests.',
  ].join('\n');

  const jsonBytes = toUtf8Bytes(blueprintJson);
  const mdBytes = toUtf8Bytes(blueprintMd);
  const corpusBytes = toUtf8Bytes(corpusLedgerJson);
  const burnBytes = toUtf8Bytes(burnNoticeLedgerJson);
  const htmlBytes = toUtf8Bytes(standaloneHtml);
  const readmeBytes = toUtf8Bytes(readmeInstall);

  const checksumManifest = [
    `DocuLedger FULL UNCOMPRESSED Manifest — ${bp.blueprintId}`,
    `Compression: NONE (STORE method 0)`,
    `Blueprint Digest: ${bp.integrityDigest}`,
    `Generated: ${bp.generatedAtIso}`,
    '',
    `${mdFileName} | ${formatBytes(mdBytes.byteLength)} | ${computeDeterministicDigest(blueprintMd)}`,
    `${jsonFileName} | ${formatBytes(jsonBytes.byteLength)} | ${computeDeterministicDigest(blueprintJson)}`,
    `corpus-ledger.json | ${formatBytes(corpusBytes.byteLength)} | ${computeDeterministicDigest(corpusLedgerJson)}`,
    `burn-notice-ledger.json | ${formatBytes(burnBytes.byteLength)} | ${computeDeterministicDigest(burnNoticeLedgerJson)}`,
    `${standaloneFileName} | ${formatBytes(htmlBytes.byteLength)} | ${computeDeterministicDigest(standaloneHtml)}`,
    `README-INSTALL.txt | ${formatBytes(readmeBytes.byteLength)} | ${computeDeterministicDigest(readmeInstall)}`,
  ].join('\n');

  // useDeflate: false guarantees true STORE (method 0 — zero compression)
  const zipResult = await buildZipArchive(
    [
      { name: mdFileName, data: mdBytes },
      { name: jsonFileName, data: jsonBytes },
      { name: 'corpus-ledger.json', data: corpusBytes },
      { name: 'burn-notice-ledger.json', data: burnBytes },
      { name: standaloneFileName, data: htmlBytes },
      { name: 'README-INSTALL.txt', data: readmeBytes },
      { name: 'manifest-checksums.txt', data: toUtf8Bytes(checksumManifest) },
    ],
    { useDeflate: false, timestamp: new Date(bp.generatedAtIso) }
  );

  const savedRecord: SavedBlueprintRecord = {
    id: `saved-${bp.blueprintId}-${Date.now()}`,
    blueprintId: bp.blueprintId,
    label: bp.label,
    createdAtIso: bp.generatedAtIso,
    rawBytes: jsonBytes.byteLength,
    gzipBytes: jsonBytes.byteLength,
    zipBytes: zipResult.compressedTotalBytes,
    compressionRatioPct: 0,
    encoding: 'plain',
    mode: 'full-uncompressed',
    digest: bp.integrityDigest,
    noticeCount: bp.burnNoticeLedger.totalNotices,
    directiveCount: bp.directives.length,
    compressedPayloadB64: bytesToBase64(jsonBytes),
  };

  return {
    blueprint: bp,
    blueprintJson,
    blueprintMd,
    corpusLedgerJson,
    burnNoticeLedgerJson,
    standaloneHtml,
    standaloneFileName,
    zipBytes: zipResult.zipBytes,
    zipFileName,
    jsonFileName,
    mdFileName,
    methodSummary: zipResult.methodSummary,
    rawTotalBytes: zipResult.rawTotalBytes,
    jsonRawBytes: jsonBytes.byteLength,
    archiveBytes: zipResult.compressedTotalBytes,
    checksumManifest,
    savedRecord,
  };
}

