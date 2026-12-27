import {
  BurnNoticeRecord,
  CorpusItem,
  CorpusPdfFile,
  DocumentRecord,
  StrategicDirective,
} from '../types';

export type IndexedSourceKind = 'corpus' | 'directive' | 'burn-notice';

export interface VectorizedDocument {
  id: string;
  kind: IndexedSourceKind;
  title: string;
  subtitle: string;
  category: string;
  status: string;
  fileName?: string;
  pageNumber?: number;
  summary: string;
  tokens: string[];
  vector: Map<string, number>;
}

export interface SemanticSearchIndex {
  documents: VectorizedDocument[];
  idf: Map<string, number>;
  vocabularySize: number;
  averageTokenCount: number;
}

export interface SemanticSearchHit {
  document: VectorizedDocument;
  score: number;
  scorePct: number;
  matchedTerms: string[];
}

export interface CorpusCluster {
  id: string;
  index: number;
  label: string;
  topTerms: string[];
  cohesion: number;
  passRatePct: number;
  memberCount: number;
  members: VectorizedDocument[];
}

export interface RubricDimensionScore {
  id: string;
  label: string;
  score: number;
  weight: number;
  weightedPoints: number;
  status: 'Strong' | 'Developing' | 'At Risk' | 'Critical';
  evidence: string;
}

export interface LocalRubricEvaluation {
  overallScore: number;
  band: 'Audit-Ready' | 'Strong' | 'Developing' | 'Critical Exposure';
  dimensions: RubricDimensionScore[];
  computedAtIso: string;
}

export type AnomalySeverity = 'critical' | 'high' | 'medium';

export interface ComplianceAnomaly {
  id: string;
  severity: AnomalySeverity;
  category:
    | 'Incomplete Credential'
    | 'Unresolved Tax Gap'
    | 'Active Advisory'
    | 'Stale Review'
    | 'Duplicate Record'
    | 'Missing Source';
  title: string;
  detail: string;
  citation: string;
  remediation: string;
  suggestedPrompt: string;
}

export interface ForecastMilestone {
  id: string;
  dateIso: string;
  monthKey: string;
  title: string;
  type: 'roadmap' | 'tax-filing' | 'burn-review' | 'revocation-horizon';
  weight: number;
  priority: 'critical' | 'high' | 'standard';
  reference: string;
}

export interface MonthlyWorkloadPoint {
  monthKey: string;
  label: string;
  workloadScore: number;
  milestoneCount: number;
  roadmapCount: number;
  taxCount: number;
  reviewCount: number;
  loadBand: 'low' | 'moderate' | 'high' | 'peak';
  milestones: ForecastMilestone[];
}

export interface DeadlineForecast {
  referenceDateIso: string;
  monthlyPoints: MonthlyWorkloadPoint[];
  upcomingMilestones: ForecastMilestone[];
  revocationHorizon: Array<{
    taxYear: number;
    filingDeadlineIso: string;
    label: string;
    status: string;
  }>;
  peakMonthLabel: string;
  totalOpenMilestones: number;
}

export interface MlEngineInput {
  activeDoc: DocumentRecord;
  completedStepIds: Record<string, boolean>;
  corpusItems: CorpusItem[];
  pdfFiles: CorpusPdfFile[];
  directives: StrategicDirective[];
  burnNotices: BurnNoticeRecord[];
  enabledDoctrineCount: number;
  totalDoctrineCount: number;
  referenceDate?: Date;
}

const STOP_WORDS = new Set([
  'a', 'an', 'the', 'and', 'or', 'for', 'of', 'to', 'in', 'on', 'at', 'by',
  'with', 'from', 'as', 'is', 'are', 'be', 'was', 'were', 'it', 'this', 'that',
  'these', 'those', 'not', 'no', 'can', 'will', 'may', 'must', 'if', 'into',
  'under', 'over', 'per', 'all', 'any', 'has', 'have', 'had', 'its', 'their',
  'our', 'your', 'about', 'after', 'before', 'also', 'than', 'then', 'only',
  'pdf', 'doc', 'file', 'page', 'pp', 'use', 'using', 'used', 'via',
]);

export function tokenizeText(text: string): string[] {
  if (!text) return [];
  const rawTokens = text
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, ' ')
    .split(/\s+/);

  const out: string[] = [];
  for (const raw of rawTokens) {
    const cleaned = raw.replace(/^-+|-+$/g, '');
    if (!cleaned || cleaned.length < 2) continue;
    if (STOP_WORDS.has(cleaned)) continue;
    // Light suffix normalization so "filings"/"filing" and "exemptions"/"exempt" cluster better
    let stemmed = cleaned;
    if (cleaned.length > 5 && cleaned.endsWith('tions')) {
      stemmed = cleaned.slice(0, -1);
    } else if (cleaned.length > 4 && cleaned.endsWith('ing')) {
      stemmed = cleaned.slice(0, -3);
    } else if (cleaned.length > 4 && cleaned.endsWith('ies')) {
      stemmed = cleaned.slice(0, -3) + 'y';
    } else if (cleaned.length > 4 && cleaned.endsWith('es')) {
      stemmed = cleaned.slice(0, -2);
    } else if (cleaned.length > 3 && cleaned.endsWith('s') && !cleaned.endsWith('ss') && !cleaned.endsWith('us') && !cleaned.endsWith('is')) {
      stemmed = cleaned.slice(0, -1);
    }
    if (stemmed.length >= 2 && !STOP_WORDS.has(stemmed)) {
      out.push(stemmed);
    }
  }
  return out;
}

function buildNormalizedTfIdfVector(
  tokens: string[],
  idf: Map<string, number>
): Map<string, number> {
  const tf = new Map<string, number>();
  for (const t of tokens) {
    tf.set(t, (tf.get(t) ?? 0) + 1);
  }
  const vec = new Map<string, number>();
  let sumSq = 0;
  for (const [term, count] of tf.entries()) {
    const weight = (1 + Math.log(count)) * (idf.get(term) ?? 1);
    vec.set(term, weight);
    sumSq += weight * weight;
  }
  const norm = Math.sqrt(sumSq);
  if (norm > 0) {
    for (const [term, w] of vec.entries()) {
      vec.set(term, w / norm);
    }
  }
  return vec;
}

export function cosineSimilarity(
  a: Map<string, number>,
  b: Map<string, number>
): number {
  if (a.size === 0 || b.size === 0) return 0;
  const [smaller, larger] = a.size <= b.size ? [a, b] : [b, a];
  let dot = 0;
  for (const [term, weight] of smaller.entries()) {
    const other = larger.get(term);
    if (other !== undefined) {
      dot += weight * other;
    }
  }
  return Math.max(0, Math.min(1, dot));
}

export function buildSemanticSearchIndex(input: {
  corpusItems: CorpusItem[];
  directives: StrategicDirective[];
  burnNotices: BurnNoticeRecord[];
}): SemanticSearchIndex {
  const rawDocs: Array<{
    id: string;
    kind: IndexedSourceKind;
    title: string;
    subtitle: string;
    category: string;
    status: string;
    fileName?: string;
    pageNumber?: number;
    summary: string;
    tokens: string[];
  }> = [];

  for (const item of input.corpusItems) {
    const text = [
      item.title,
      item.title,
      item.domain,
      item.issuer,
      item.code ?? '',
      item.status,
      item.summary,
      item.fileName.replace(/[_-]+/g, ' '),
    ].join(' ');
    rawDocs.push({
      id: `corpus:${item.id}`,
      kind: 'corpus',
      title: item.title,
      subtitle: `${item.issuer} · ${item.date}`,
      category: item.domain,
      status: item.status,
      fileName: item.fileName,
      pageNumber: item.pageNumber,
      summary: item.summary,
      tokens: tokenizeText(text),
    });
  }

  for (const dir of input.directives) {
    const text = [
      dir.title,
      dir.title,
      dir.category,
      dir.priority,
      dir.rationale,
      dir.sourceCitations,
    ].join(' ');
    rawDocs.push({
      id: `dir:${dir.id}`,
      kind: 'directive',
      title: dir.title,
      subtitle: `${dir.priority.toUpperCase()} directive · ${dir.createdAt}`,
      category: dir.category,
      status: dir.completed ? 'Completed' : 'Open',
      summary: dir.rationale,
      tokens: tokenizeText(text),
    });
  }

  for (const notice of input.burnNotices) {
    const text = [
      notice.noticeCode,
      notice.title,
      notice.title,
      notice.severity,
      notice.status,
      notice.targetType,
      notice.targetRef,
      notice.reason,
      notice.summary,
      notice.requiredAction,
    ].join(' ');
    rawDocs.push({
      id: `bn:${notice.id}`,
      kind: 'burn-notice',
      title: `${notice.noticeCode} — ${notice.title}`,
      subtitle: `${notice.severity} · ${notice.issuerName}`,
      category: 'Burn Notice Advisory',
      status: notice.status,
      summary: notice.summary,
      tokens: tokenizeText(text),
    });
  }

  const df = new Map<string, number>();
  let totalTokens = 0;
  for (const d of rawDocs) {
    totalTokens += d.tokens.length;
    const seen = new Set(d.tokens);
    for (const term of seen) {
      df.set(term, (df.get(term) ?? 0) + 1);
    }
  }

  const nDocs = rawDocs.length || 1;
  const idf = new Map<string, number>();
  for (const [term, docFreq] of df.entries()) {
    idf.set(term, Math.log((nDocs + 1) / (docFreq + 1)) + 1);
  }

  const documents: VectorizedDocument[] = rawDocs.map((d) => ({
    ...d,
    vector: buildNormalizedTfIdfVector(d.tokens, idf),
  }));

  return {
    documents,
    idf,
    vocabularySize: idf.size,
    averageTokenCount:
      rawDocs.length > 0 ? Math.round((totalTokens / rawDocs.length) * 10) / 10 : 0,
  };
}

export function semanticSearchCorpus(
  query: string,
  index: SemanticSearchIndex,
  options: { topK?: number; kindFilter?: IndexedSourceKind | 'all' } = {}
): SemanticSearchHit[] {
  const topK = options.topK ?? 12;
  const kindFilter = options.kindFilter ?? 'all';
  const queryTokens = tokenizeText(query);
  if (queryTokens.length === 0) return [];

  const queryVec = buildNormalizedTfIdfVector(queryTokens, index.idf);
  const queryTokenSet = new Set(queryTokens);

  const hits: SemanticSearchHit[] = [];
  for (const doc of index.documents) {
    if (kindFilter !== 'all' && doc.kind !== kindFilter) continue;
    const score = cosineSimilarity(queryVec, doc.vector);
    if (score <= 0.01) continue;
    const matchedTerms = Array.from(queryTokenSet).filter((t) => doc.vector.has(t));
    hits.push({
      document: doc,
      score,
      scorePct: Math.round(score * 100),
      matchedTerms,
    });
  }

  hits.sort((a, b) => b.score - a.score || a.document.title.localeCompare(b.document.title));
  return hits.slice(0, topK);
}

function normalizeCentroid(sum: Map<string, number>): Map<string, number> {
  let sumSq = 0;
  for (const w of sum.values()) sumSq += w * w;
  const norm = Math.sqrt(sumSq);
  const out = new Map<string, number>();
  if (norm > 0) {
    for (const [t, w] of sum.entries()) out.set(t, w / norm);
  }
  return out;
}

/**
 * Deterministic k-means++ style cosine clustering over vectorized corpus documents.
 */
export function clusterCorpusDocuments(
  index: SemanticSearchIndex,
  requestedK = 5
): CorpusCluster[] {
  const docs = index.documents.filter((d) => d.kind === 'corpus' && d.vector.size > 0);
  if (docs.length === 0) return [];

  const k = Math.max(1, Math.min(requestedK, docs.length));

  // Deterministic farthest-first centroid seeding starting from highest-norm-token-diversity doc
  const sortedSeedPool = [...docs].sort(
    (a, b) => b.vector.size - a.vector.size || a.id.localeCompare(b.id)
  );
  const centroids: Map<string, number>[] = [new Map(sortedSeedPool[0].vector)];

  while (centroids.length < k) {
    let bestDoc = docs[0];
    let bestMinDist = -1;
    for (const doc of docs) {
      let minDist = Infinity;
      for (const c of centroids) {
        const dist = 1 - cosineSimilarity(doc.vector, c);
        if (dist < minDist) minDist = dist;
      }
      if (minDist > bestMinDist + 1e-9 || (Math.abs(minDist - bestMinDist) <= 1e-9 && doc.id < bestDoc.id)) {
        bestMinDist = minDist;
        bestDoc = doc;
      }
    }
    centroids.push(new Map(bestDoc.vector));
  }

  let assignments = new Array<number>(docs.length).fill(0);

  for (let iter = 0; iter < 12; iter++) {
    let changed = false;
    for (let i = 0; i < docs.length; i++) {
      let bestCluster = 0;
      let bestSim = -1;
      for (let c = 0; c < centroids.length; c++) {
        const sim = cosineSimilarity(docs[i].vector, centroids[c]);
        if (sim > bestSim) {
          bestSim = sim;
          bestCluster = c;
        }
      }
      if (assignments[i] !== bestCluster) {
        assignments[i] = bestCluster;
        changed = true;
      }
    }

    if (!changed && iter > 0) break;

    const sums: Map<string, number>[] = Array.from({ length: k }, () => new Map());
    const counts = new Array<number>(k).fill(0);
    for (let i = 0; i < docs.length; i++) {
      const c = assignments[i];
      counts[c]++;
      for (const [term, w] of docs[i].vector.entries()) {
        sums[c].set(term, (sums[c].get(term) ?? 0) + w);
      }
    }
    for (let c = 0; c < k; c++) {
      if (counts[c] > 0) {
        centroids[c] = normalizeCentroid(sums[c]);
      }
    }
  }

  const buckets: VectorizedDocument[][] = Array.from({ length: k }, () => []);
  assignments.forEach((cIdx, docIdx) => buckets[cIdx].push(docs[docIdx]));

  const clusters: CorpusCluster[] = [];
  buckets.forEach((members, idx) => {
    if (members.length === 0) return;
    const termWeights = new Map<string, number>();
    const domainCounts = new Map<string, number>();
    let passedCount = 0;
    let simTotal = 0;

    for (const m of members) {
      if (m.status === 'Passed' || m.status === 'Indexed' || m.status === 'Active Notice') {
        passedCount++;
      }
      domainCounts.set(m.category, (domainCounts.get(m.category) ?? 0) + 1);
      simTotal += cosineSimilarity(m.vector, centroids[idx]);
      for (const [term, w] of m.vector.entries()) {
        termWeights.set(term, (termWeights.get(term) ?? 0) + w);
      }
    }

    const topTerms = Array.from(termWeights.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5)
      .map(([t]) => t);

    const dominantDomain =
      Array.from(domainCounts.entries()).sort((a, b) => b[1] - a[1])[0]?.[0] ?? 'General';

    const cohesion = Math.round((simTotal / members.length) * 100);
    const passRatePct = Math.round((passedCount / members.length) * 100);

    clusters.push({
      id: `cluster-${idx + 1}`,
      index: idx + 1,
      label: dominantDomain,
      topTerms,
      cohesion,
      passRatePct,
      memberCount: members.length,
      members,
    });
  });

  clusters.sort((a, b) => b.memberCount - a.memberCount || a.label.localeCompare(b.label));
  return clusters.map((c, idx) => ({ ...c, index: idx + 1 }));
}

function scoreStatus(score: number): RubricDimensionScore['status'] {
  if (score >= 80) return 'Strong';
  if (score >= 55) return 'Developing';
  if (score >= 30) return 'At Risk';
  return 'Critical';
}

export function computeLocalRubricScore(input: MlEngineInput): LocalRubricEvaluation {
  const nowIso = (input.referenceDate ?? new Date()).toISOString();

  // 1. Entity & Tax Determination (weight 25%)
  const totalSteps = input.activeDoc.roadmap.length || 1;
  const completedRoadmap = input.activeDoc.roadmap.filter((s) =>
    Boolean(input.completedStepIds[s.id])
  ).length;
  const roadmapPct = Math.round((completedRoadmap / totalSteps) * 100);
  const taxDirectiveOpen = input.directives.filter(
    (d) => !d.completed && /1023|1024|exempt|cp575|990/i.test(`${d.title} ${d.category}`)
  ).length;
  const hasEin = Boolean(input.activeDoc.analysis.primaryIdentifierValue);
  const entityScore = Math.max(
    0,
    Math.min(100, (hasEin ? 40 : 0) + Math.round(roadmapPct * 0.6) - taxDirectiveOpen * 12)
  );

  // 2. Annual Filing Readiness (weight 20%)
  const form990Step = input.activeDoc.roadmap.find((s) => /990/i.test(s.title + s.formOrReference));
  const form990Done = form990Step ? Boolean(input.completedStepIds[form990Step.id]) : false;
  const criticalFlags = input.activeDoc.analysis.riskFlags.filter((f) => f.severity === 'critical').length;
  const filingScore = Math.max(
    0,
    Math.min(100, (form990Done ? 85 : 30) - criticalFlags * 10 + Math.round(roadmapPct * 0.25))
  );

  // 3. Credential Verification Rate (weight 20%)
  const certItems = input.corpusItems.filter(
    (i) => i.status === 'Passed' || i.status === 'Needs Improvement'
  );
  const passedCerts = certItems.filter((i) => i.status === 'Passed').length;
  const credScore =
    certItems.length > 0 ? Math.round((passedCerts / certItems.length) * 100) : 50;

  // 4. Security & Advisory Containment (weight 20%)
  const openCriticalBn = input.burnNotices.filter(
    (n) => n.severity === 'CRITICAL' && (n.status === 'ACTIVE' || n.status === 'UNDER_REVIEW')
  ).length;
  const openHighBn = input.burnNotices.filter(
    (n) => n.severity === 'HIGH' && (n.status === 'ACTIVE' || n.status === 'UNDER_REVIEW')
  ).length;
  const containedBn = input.burnNotices.filter(
    (n) => n.status === 'CONTAINED' || n.status === 'RESCINDED' || n.status === 'ARCHIVED'
  ).length;
  const secScore = Math.max(
    0,
    Math.min(
      100,
      78 - openCriticalBn * 28 - openHighBn * 14 + Math.min(22, containedBn * 8)
    )
  );

  // 5. Governance & Doctrine Coverage (weight 15%)
  const doctrineRatio =
    input.totalDoctrineCount > 0
      ? input.enabledDoctrineCount / input.totalDoctrineCount
      : 0;
  const openNonTaxDirectives = input.directives.filter(
    (d) => !d.completed && !/1023|1024|exempt|cp575|990/i.test(`${d.title} ${d.category}`)
  ).length;
  const govScore = Math.max(
    0,
    Math.min(100, Math.round(doctrineRatio * 85) + 15 - openNonTaxDirectives * 8)
  );

  const dimensions: RubricDimensionScore[] = [
    {
      id: 'entity-tax',
      label: 'Entity & Tax Recognition',
      score: entityScore,
      weight: 0.25,
      weightedPoints: Math.round(entityScore * 0.25 * 10) / 10,
      status: scoreStatus(entityScore),
      evidence: `${hasEin ? 'EIN verified' : 'EIN missing'} · ${completedRoadmap}/${input.activeDoc.roadmap.length} roadmap steps done · ${taxDirectiveOpen} open tax directive(s)`,
    },
    {
      id: 'annual-filing',
      label: 'Annual Form 990 Readiness',
      score: filingScore,
      weight: 0.2,
      weightedPoints: Math.round(filingScore * 0.2 * 10) / 10,
      status: scoreStatus(filingScore),
      evidence: `${form990Done ? 'Form 990 step completed' : 'Form 990 calendar pending'} · ${criticalFlags} critical risk flag(s)`,
    },
    {
      id: 'credentials',
      label: 'Credential Verification Rate',
      score: credScore,
      weight: 0.2,
      weightedPoints: Math.round(credScore * 0.2 * 10) / 10,
      status: scoreStatus(credScore),
      evidence: `${passedCerts}/${certItems.length} graded credentials Passed (${certItems.length - passedCerts} flagged)`,
    },
    {
      id: 'security',
      label: 'Security & Advisory Containment',
      score: secScore,
      weight: 0.2,
      weightedPoints: Math.round(secScore * 0.2 * 10) / 10,
      status: scoreStatus(secScore),
      evidence: `${openCriticalBn} critical open · ${openHighBn} high open · ${containedBn} contained/archived`,
    },
    {
      id: 'governance',
      label: 'Governance & Doctrine Coverage',
      score: govScore,
      weight: 0.15,
      weightedPoints: Math.round(govScore * 0.15 * 10) / 10,
      status: scoreStatus(govScore),
      evidence: `${input.enabledDoctrineCount}/${input.totalDoctrineCount} doctrine frameworks enabled · ${openNonTaxDirectives} open non-tax directive(s)`,
    },
  ];

  const overallScore = Math.round(
    dimensions.reduce((sum, d) => sum + d.weightedPoints, 0)
  );
  const band: LocalRubricEvaluation['band'] =
    overallScore >= 82
      ? 'Audit-Ready'
      : overallScore >= 64
        ? 'Strong'
        : overallScore >= 42
          ? 'Developing'
          : 'Critical Exposure';

  return {
    overallScore,
    band,
    dimensions,
    computedAtIso: nowIso,
  };
}

export function detectComplianceAnomalies(input: MlEngineInput): ComplianceAnomaly[] {
  const anomalies: ComplianceAnomaly[] = [];
  const todayIso = (input.referenceDate ?? new Date()).toISOString().slice(0, 10);

  // 1. Critical unresolved tax/exemption directives
  for (const dir of input.directives) {
    if (!dir.completed && dir.priority === 'critical') {
      anomalies.push({
        id: `anom-dir-${dir.id}`,
        severity: 'critical',
        category: 'Unresolved Tax Gap',
        title: dir.title,
        detail: dir.rationale,
        citation: dir.sourceCitations || 'Working Memory Directives',
        remediation: 'Evaluate eligibility and complete the referenced IRS determination filing.',
        suggestedPrompt: `Draft an execution checklist and authority basis to close critical directive: "${dir.title}".`,
      });
    }
  }

  // 2. Needs Improvement credentials
  const flaggedCreds = input.corpusItems.filter((i) => i.status === 'Needs Improvement');
  for (const cred of flaggedCreds) {
    anomalies.push({
      id: `anom-cred-${cred.id}`,
      severity: 'high',
      category: 'Incomplete Credential',
      title: `Flagged Credential: ${cred.title}`,
      detail: `Recorded status is "Needs Improvement" (${cred.issuer}, ${cred.date}). Do not cite as a completed credential until retaken and verified.`,
      citation: `${cred.fileName}${cred.pageNumber ? ` (p. ${cred.pageNumber})` : ''}`,
      remediation: 'Retake the module and replace the source certificate inside the Master PDF Vault.',
      suggestedPrompt: `Summarize remediation requirements for flagged credential "${cred.title}" (${cred.fileName}${cred.pageNumber ? ` p. ${cred.pageNumber}` : ''}).`,
    });
  }

  // 3. Active or overdue Burn Notices
  for (const bn of input.burnNotices) {
    if (bn.status === 'ACTIVE' || bn.status === 'UNDER_REVIEW') {
      anomalies.push({
        id: `anom-bn-${bn.id}`,
        severity: bn.severity === 'CRITICAL' ? 'critical' : bn.severity === 'HIGH' ? 'high' : 'medium',
        category: 'Active Advisory',
        title: `${bn.noticeCode}: ${bn.title}`,
        detail: `${bn.summary} Required: ${bn.requiredAction}`,
        citation: `Target: ${bn.targetRef} · Issuer: ${bn.issuerName}`,
        remediation: bn.requiredAction,
        suggestedPrompt: `Create a containment action plan for burn notice ${bn.noticeCode} (${bn.title}) targeting "${bn.targetRef}".`,
      });
    }
    if (
      bn.reviewDueDate &&
      bn.reviewDueDate < todayIso &&
      bn.status !== 'ARCHIVED' &&
      bn.status !== 'RESCINDED'
    ) {
      anomalies.push({
        id: `anom-stale-${bn.id}`,
        severity: 'high',
        category: 'Stale Review',
        title: `Overdue Advisory Review: ${bn.noticeCode}`,
        detail: `Review due date ${bn.reviewDueDate} has passed while notice status remains ${bn.status}.`,
        citation: `${bn.noticeCode} · Due ${bn.reviewDueDate}`,
        remediation: 'Complete officer re-verification and update status or extend review due date.',
        suggestedPrompt: `Review overdue burn notice ${bn.noticeCode} (due ${bn.reviewDueDate}) and recommend status transition.`,
      });
    }
  }

  // 4. Duplicate titles across corpus ledger
  const seenTitles = new Map<string, CorpusItem[]>();
  for (const item of input.corpusItems) {
    const key = item.title.trim().toLowerCase();
    const list = seenTitles.get(key) ?? [];
    list.push(item);
    seenTitles.set(key, list);
  }
  for (const [, list] of seenTitles.entries()) {
    if (list.length > 1) {
      anomalies.push({
        id: `anom-dup-${list[0].id}`,
        severity: 'medium',
        category: 'Duplicate Record',
        title: `Duplicate Corpus Title: ${list[0].title}`,
        detail: `${list.length} records share the same normalized title across the ledger.`,
        citation: list.map((l) => l.fileName).join(', '),
        remediation: 'Confirm whether these are distinct editions or supersede older records.',
        suggestedPrompt: `Compare duplicate ledger records titled "${list[0].title}" and confirm which source is authoritative.`,
      });
    }
  }

  // 5. Missing PDF backing files
  const knownFiles = new Set(input.pdfFiles.map((f) => f.fileName));
  const missingBacked = input.corpusItems.filter((i) => !knownFiles.has(i.fileName));
  if (missingBacked.length > 0) {
    anomalies.push({
      id: 'anom-missing-pdf-files',
      severity: 'medium',
      category: 'Missing Source',
      title: `${missingBacked.length} Indexed Item(s) Missing Source PDF Entry`,
      detail: `Items reference PDFs not currently listed in the Master PDF catalog: ${missingBacked
        .slice(0, 3)
        .map((m) => m.fileName)
        .join(', ')}.`,
      citation: missingBacked.map((m) => m.fileName).join(', '),
      remediation: 'Upload or re-link the backing PDF files to preserve full citation integrity.',
      suggestedPrompt: `Audit missing PDF source links for ${missingBacked.length} corpus item(s).`,
    });
  }

  const order: Record<AnomalySeverity, number> = { critical: 0, high: 1, medium: 2 };
  anomalies.sort((a, b) => order[a.severity] - order[b.severity] || a.title.localeCompare(b.title));
  return anomalies;
}

function addMonths(base: Date, offset: number): Date {
  return new Date(Date.UTC(base.getUTCFullYear(), base.getUTCMonth() + offset, 1));
}

function toMonthKey(date: Date): string {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

function formatMonthLabel(monthKey: string): string {
  const [y, m] = monthKey.split('-').map(Number);
  const dt = new Date(Date.UTC(y, (m || 1) - 1, 1));
  return dt.toLocaleDateString('en-US', { month: 'short', year: '2-digit', timeZone: 'UTC' });
}

export function forecastDeadlinesAndWorkload(input: MlEngineInput): DeadlineForecast {
  const ref = input.referenceDate ?? new Date();
  const referenceDateIso = ref.toISOString();

  // Build 12-month horizon buckets
  const buckets = new Map<string, MonthlyWorkloadPoint>();
  for (let i = 0; i < 12; i++) {
    const dt = addMonths(ref, i);
    const key = toMonthKey(dt);
    buckets.set(key, {
      monthKey: key,
      label: formatMonthLabel(key),
      workloadScore: 0,
      milestoneCount: 0,
      roadmapCount: 0,
      taxCount: 0,
      reviewCount: 0,
      loadBand: 'low',
      milestones: [],
    });
  }

  const allMilestones: ForecastMilestone[] = [];
  const monthKeys = Array.from(buckets.keys());

  // Map open roadmap steps across upcoming months based on timingWindow keywords
  for (const step of input.activeDoc.roadmap) {
    if (input.completedStepIds[step.id]) continue;
    const wText = `${step.timingWindow} ${step.title}`.toLowerCase();
    let offset = 1;
    if (/immediate|7 day|first week|day 1/.test(wText)) offset = 0;
    else if (/30 day|days 1-30|within 30/.test(wText)) offset = 1;
    else if (/60 day|2 month|days 31-60/.test(wText)) offset = 2;
    else if (/90 day|quarter|3 month/.test(wText)) offset = 3;
    else if (/27 month|retroactive|annual|5th month|15th day/.test(wText)) offset = 4;

    const targetMonth = monthKeys[Math.min(offset, monthKeys.length - 1)];
    const priority =
      step.priority === 'high' ? 'high' : step.priority === 'medium' ? 'standard' : 'standard';
    allMilestones.push({
      id: `rm-${step.id}`,
      dateIso: `${targetMonth}-15`,
      monthKey: targetMonth,
      title: `Step ${step.stepNumber}: ${step.title}`,
      type: /990|1023|1024|tax/.test(wText) ? 'tax-filing' : 'roadmap',
      weight: step.priority === 'high' ? 28 : step.priority === 'medium' ? 18 : 12,
      priority,
      reference: step.formOrReference || step.timingWindow,
    });
  }

  // Annual Form 990 calendar deadline (May 15 for calendar-year entities)
  const currentYear = ref.getUTCFullYear();
  const mayCandidates = [currentYear, currentYear + 1];
  for (const yr of mayCandidates) {
    const key = `${yr}-05`;
    if (buckets.has(key)) {
      allMilestones.push({
        id: `tax-990-${yr}`,
        dateIso: `${yr}-05-15`,
        monthKey: key,
        title: `Form 990 Series Annual Filing Deadline (${yr - 1} Tax Year)`,
        type: 'tax-filing',
        weight: 34,
        priority: 'critical',
        reference: 'IRS Form 990 / 990-EZ / 990-N',
      });
    }
    const extKey = `${yr}-11`;
    if (buckets.has(extKey)) {
      allMilestones.push({
        id: `tax-8868-${yr}`,
        dateIso: `${yr}-11-15`,
        monthKey: extKey,
        title: `Form 8868 Extended Return Checkpoint (${yr - 1} Tax Year)`,
        type: 'tax-filing',
        weight: 22,
        priority: 'high',
        reference: 'IRS Form 8868 (6-month automatic extension)',
      });
    }
  }

  // Burn notice review dates
  for (const bn of input.burnNotices) {
    if (bn.status === 'ARCHIVED' || bn.status === 'RESCINDED') continue;
    if (!bn.reviewDueDate || bn.reviewDueDate.length < 7) continue;
    const key = bn.reviewDueDate.slice(0, 7);
    const targetKey = buckets.has(key) ? key : monthKeys[0];
    allMilestones.push({
      id: `bn-rev-${bn.id}`,
      dateIso: bn.reviewDueDate,
      monthKey: targetKey,
      title: `Advisory Review: ${bn.noticeCode} — ${bn.title}`,
      type: 'burn-review',
      weight: bn.severity === 'CRITICAL' ? 26 : bn.severity === 'HIGH' ? 18 : 10,
      priority: bn.severity === 'CRITICAL' ? 'critical' : bn.severity === 'HIGH' ? 'high' : 'standard',
      reference: bn.targetRef,
    });
  }

  // Distribute milestones into monthly buckets
  for (const ms of allMilestones) {
    const pt = buckets.get(ms.monthKey);
    if (!pt) continue;
    pt.workloadScore += ms.weight;
    pt.milestoneCount += 1;
    if (ms.type === 'roadmap') pt.roadmapCount += 1;
    else if (ms.type === 'tax-filing') pt.taxCount += 1;
    else if (ms.type === 'burn-review') pt.reviewCount += 1;
    pt.milestones.push(ms);
  }

  const monthlyPoints = Array.from(buckets.values()).map((pt) => {
    const capped = Math.min(100, pt.workloadScore);
    const loadBand: MonthlyWorkloadPoint['loadBand'] =
      capped >= 70 ? 'peak' : capped >= 45 ? 'high' : capped >= 20 ? 'moderate' : 'low';
    return { ...pt, workloadScore: capped, loadBand };
  });

  const peakPt = monthlyPoints.reduce(
    (best, curr) => (curr.workloadScore > best.workloadScore ? curr : best),
    monthlyPoints[0]
  );

  // 3-year Form 990 auto-revocation horizon anchored on notice date (2026 start)
  const noticeYearMatch = input.activeDoc.analysis.noticeDate.match(/\b(20\d{2})\b/);
  const baseYear = noticeYearMatch ? Number(noticeYearMatch[1]) : currentYear;
  const revocationHorizon = [
    {
      taxYear: baseYear,
      filingDeadlineIso: `${baseYear + 1}-05-15`,
      label: `Year 1 Return (${baseYear} tax year)`,
      status: 'Mandatory — prevents Strike 1',
    },
    {
      taxYear: baseYear + 1,
      filingDeadlineIso: `${baseYear + 2}-05-15`,
      label: `Year 2 Return (${baseYear + 1} tax year)`,
      status: 'Mandatory — prevents Strike 2',
    },
    {
      taxYear: baseYear + 2,
      filingDeadlineIso: `${baseYear + 3}-05-15`,
      label: `Year 3 Return (${baseYear + 2} tax year)`,
      status: 'Auto-revocation threshold if 3 consecutive years missed',
    },
  ];

  allMilestones.sort((a, b) => a.dateIso.localeCompare(b.dateIso));

  return {
    referenceDateIso,
    monthlyPoints,
    upcomingMilestones: allMilestones,
    revocationHorizon,
    peakMonthLabel: peakPt ? `${peakPt.label} (${peakPt.workloadScore} load pts)` : 'None',
    totalOpenMilestones: allMilestones.length,
  };
}
