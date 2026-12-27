import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as d3 from 'd3';
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  Brain,
  CalendarClock,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  FileText,
  Gauge,
  Layers,
  Loader2,
  Network,
  Search,
  ShieldAlert,
  Sparkles,
  TrendingUp,
} from 'lucide-react';
import {
  BurnNoticeRecord,
  CorpusItem,
  CorpusPdfFile,
  DocumentRecord,
  StrategicDirective,
} from '../types';
import {
  AnomalySeverity,
  buildSemanticSearchIndex,
  clusterCorpusDocuments,
  computeLocalRubricScore,
  detectComplianceAnomalies,
  forecastDeadlinesAndWorkload,
  IndexedSourceKind,
  MonthlyWorkloadPoint,
  semanticSearchCorpus,
} from '../utils/mlIntelligence';

interface MlIntelligenceLabViewProps {
  activeDoc: DocumentRecord;
  completedStepIds: Record<string, boolean>;
  corpusItems: CorpusItem[];
  pdfFiles: CorpusPdfFile[];
  directives: StrategicDirective[];
  burnNotices: BurnNoticeRecord[];
  enabledDoctrineCount: number;
  totalDoctrineCount: number;
  onOpenPdf: (fileName: string, page?: number) => void;
  onSendToCore: (prompt: string) => void;
}

type LabSection = 'search' | 'scoring' | 'anomalies' | 'forecast';

interface DecisionApiResponse {
  model: string;
  latencyMs: number;
  evaluatedAtIso: string;
  usage: {
    total_input_tokens?: number;
    total_output_tokens?: number;
  } | null;
  answers: {
    exemptionFiled: { probability: number; confidence: number } | null;
    autoRevocationRisk: { probability: number; confidence: number } | null;
    auditReadiness: {
      score: number;
      maxScore: number;
      normalizedPct: number;
      confidence: number;
      legend: Record<string, string>;
      probabilities: Record<string, number>;
    } | null;
    primaryBottleneck: {
      choice: string;
      confidence: number;
      probabilities: Record<string, number>;
    } | null;
  };
}

interface GeminiAuditResponse {
  model: string;
  latencyMs: number;
  evaluatedAtIso: string;
  audit: {
    executiveSummary: string;
    expandedSearchTerms: string[];
    priorityActions: Array<{
      title: string;
      severity: 'critical' | 'high' | 'medium';
      rationale: string;
      targetArea: string;
    }>;
    forecastNote: string;
  };
}

const BOTTLENECK_LABELS: Record<string, string> = {
  tax_exemption: 'Tax Exemption Determination',
  annual_filing: 'Annual Form 990 Calendar',
  credential_gaps: 'Credential & Source Gaps',
  security_advisories: 'Active Burn Notice Advisories',
  other: 'Other / Unclassified',
};

const QUICK_SEARCH_SEEDS = [
  'tax exempt 501c3 determination',
  'incident command emergency ICS',
  'cybersecurity CJIS access control',
  'Form 990 annual filing deadline',
  'communication safety plain language',
];

function formatPct(val: number): string {
  return `${Math.round(val * 100)}%`;
}

function severityBadgeClass(severity: AnomalySeverity): string {
  if (severity === 'critical') return 'bg-rose-50 text-rose-700 border-rose-200';
  if (severity === 'high') return 'bg-amber-50 text-amber-800 border-amber-200';
  return 'bg-sky-50 text-sky-700 border-sky-200';
}

function statusScoreColor(score: number): string {
  if (score >= 80) return 'bg-emerald-600';
  if (score >= 55) return 'bg-sky-600';
  if (score >= 30) return 'bg-amber-500';
  return 'bg-rose-600';
}

function loadBandColor(band: MonthlyWorkloadPoint['loadBand']): string {
  if (band === 'peak') return '#be123c';
  if (band === 'high') return '#d97706';
  if (band === 'moderate') return '#0369a1';
  return '#475569';
}

interface WorkloadForecastChartProps {
  points: MonthlyWorkloadPoint[];
  selectedMonthKey: string | null;
  onSelectMonth: (monthKey: string) => void;
}

const WorkloadForecastChart: React.FC<WorkloadForecastChartProps> = ({
  points,
  selectedMonthKey,
  onSelectMonth,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const [width, setWidth] = useState(760);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const measure = () => {
      const next = Math.max(300, Math.floor(el.getBoundingClientRect().width));
      setWidth(next);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const svgEl = svgRef.current;
    if (!svgEl || points.length === 0) return;

    const compactLabels = width < 500;
    const height = compactLabels ? 264 : 250;
    const margin = { top: 20, right: 16, bottom: compactLabels ? 56 : 42, left: 42 };
    const innerWidth = Math.max(120, width - margin.left - margin.right);
    const innerHeight = height - margin.top - margin.bottom;

    const svg = d3.select(svgEl);
    svg.selectAll('*').remove();
    svg.attr('viewBox', `0 0 ${width} ${height}`).attr('width', width).attr('height', height);

    const g = svg.append('g').attr('transform', `translate(${margin.left},${margin.top})`);

    const x = d3
      .scaleBand<string>()
      .domain(points.map((p) => p.monthKey))
      .range([0, innerWidth])
      .padding(0.24);

    const y = d3.scaleLinear().domain([0, 100]).nice().range([innerHeight, 0]);

    // Horizontal gridlines
    g.append('g')
      .selectAll('line')
      .data([0, 25, 50, 75, 100])
      .join('line')
      .attr('x1', 0)
      .attr('x2', innerWidth)
      .attr('y1', (d) => y(d))
      .attr('y2', (d) => y(d))
      .attr('stroke', (d) => (d === 70 ? '#fecdd3' : '#e2e8f0'))
      .attr('stroke-dasharray', (d) => (d === 0 ? 'none' : '3,3'));

    // Peak load threshold line at 70
    g.append('line')
      .attr('x1', 0)
      .attr('x2', innerWidth)
      .attr('y1', y(70))
      .attr('y2', y(70))
      .attr('stroke', '#be123c')
      .attr('stroke-width', 1)
      .attr('stroke-dasharray', '4,4')
      .attr('opacity', 0.55);

    g.append('text')
      .attr('x', innerWidth - 2)
      .attr('y', y(70) - 5)
      .attr('text-anchor', 'end')
      .attr('font-size', 9.5)
      .attr('fill', '#be123c')
      .attr('font-weight', 600)
      .text('Peak threshold (70)');

    // Y axis
    g.append('g')
      .call(d3.axisLeft(y).ticks(4).tickSize(0))
      .call((axis) => axis.select('.domain').remove())
      .selectAll('text')
      .attr('fill', '#64748b')
      .attr('font-size', 10);

    // X axis labels
    const xAxis = g
      .append('g')
      .attr('transform', `translate(0,${innerHeight})`)
      .call(
        d3
          .axisBottom(x)
          .tickSize(0)
          .tickFormat((key) => {
            const pt = points.find((p) => p.monthKey === key);
            if (!pt) return key;
            return compactLabels ? pt.label.split(' ')[0] : pt.label;
          })
      );
    xAxis.select('.domain').attr('stroke', '#cbd5e1');
    xAxis
      .selectAll('text')
      .attr('fill', (key) => (key === selectedMonthKey ? '#0f172a' : '#64748b'))
      .attr('font-size', compactLabels ? 9 : 10)
      .attr('font-weight', (key) => (key === selectedMonthKey ? 700 : 500))
      .attr('dy', '1.15em')
      .attr('transform', compactLabels ? 'rotate(-28)' : 'none')
      .style('text-anchor', compactLabels ? 'end' : 'middle');

    // Interactive bars
    g.selectAll<SVGRectElement, MonthlyWorkloadPoint>('rect.bar')
      .data(points)
      .join('rect')
      .attr('class', 'bar')
      .attr('x', (d) => x(d.monthKey) ?? 0)
      .attr('width', x.bandwidth())
      .attr('y', (d) => y(Math.max(d.workloadScore, 3)))
      .attr('height', (d) => innerHeight - y(Math.max(d.workloadScore, 3)))
      .attr('rx', 4)
      .attr('fill', (d) => loadBandColor(d.loadBand))
      .attr('opacity', (d) => (selectedMonthKey && d.monthKey !== selectedMonthKey ? 0.45 : 0.92))
      .attr('stroke', (d) => (d.monthKey === selectedMonthKey ? '#0f172a' : 'none'))
      .attr('stroke-width', (d) => (d.monthKey === selectedMonthKey ? 1.5 : 0))
      .style('cursor', 'pointer')
      .on('click', (_event, d) => onSelectMonth(d.monthKey));

    // Value labels above non-zero bars
    g.selectAll('text.val')
      .data(points.filter((p) => p.workloadScore > 0))
      .join('text')
      .attr('class', 'val')
      .attr('x', (d) => (x(d.monthKey) ?? 0) + x.bandwidth() / 2)
      .attr('y', (d) => y(d.workloadScore) - 5)
      .attr('text-anchor', 'middle')
      .attr('font-size', compactLabels ? 8.5 : 10)
      .attr('font-weight', 600)
      .attr('fill', '#334155')
      .text((d) => String(d.workloadScore));
  }, [points, selectedMonthKey, width, onSelectMonth]);

  return (
    <div ref={containerRef} className="w-full overflow-x-auto">
      <svg
        ref={svgRef}
        role="img"
        aria-label="12-month projected compliance workload chart"
        className="block w-full select-none"
      />
    </div>
  );
};

export const MlIntelligenceLabView: React.FC<MlIntelligenceLabViewProps> = ({
  activeDoc,
  completedStepIds,
  corpusItems,
  pdfFiles,
  directives,
  burnNotices,
  enabledDoctrineCount,
  totalDoctrineCount,
  onOpenPdf,
  onSendToCore,
}) => {
  const [section, setSection] = useState<LabSection>('search');
  const [query, setQuery] = useState('');
  const [kindFilter, setKindFilter] = useState<IndexedSourceKind | 'all'>('all');
  const [clusterK, setClusterK] = useState<number>(4);
  const [expandedClusterId, setExpandedClusterId] = useState<string | null>(null);
  const [anomalyFilter, setAnomalyFilter] = useState<'all' | AnomalySeverity>('all');
  const [selectedMonthKey, setSelectedMonthKey] = useState<string | null>(null);

  const [decisionLoading, setDecisionLoading] = useState(false);
  const [decisionError, setDecisionError] = useState<string | null>(null);
  const [decisionResult, setDecisionResult] = useState<DecisionApiResponse | null>(null);

  const [auditLoading, setAuditLoading] = useState(false);
  const [auditError, setAuditError] = useState<string | null>(null);
  const [auditResult, setAuditResult] = useState<GeminiAuditResponse | null>(null);

  const searchIndex = useMemo(
    () => buildSemanticSearchIndex({ corpusItems, directives, burnNotices }),
    [corpusItems, directives, burnNotices]
  );

  const clusters = useMemo(
    () => clusterCorpusDocuments(searchIndex, clusterK),
    [searchIndex, clusterK]
  );

  const searchHits = useMemo(
    () => semanticSearchCorpus(query, searchIndex, { topK: 15, kindFilter }),
    [query, searchIndex, kindFilter]
  );

  const engineInput = useMemo(
    () => ({
      activeDoc,
      completedStepIds,
      corpusItems,
      pdfFiles,
      directives,
      burnNotices,
      enabledDoctrineCount,
      totalDoctrineCount,
    }),
    [
      activeDoc,
      completedStepIds,
      corpusItems,
      pdfFiles,
      directives,
      burnNotices,
      enabledDoctrineCount,
      totalDoctrineCount,
    ]
  );

  const localRubric = useMemo(() => computeLocalRubricScore(engineInput), [engineInput]);
  const anomalies = useMemo(() => detectComplianceAnomalies(engineInput), [engineInput]);
  const forecast = useMemo(() => forecastDeadlinesAndWorkload(engineInput), [engineInput]);

  useEffect(() => {
    if (!selectedMonthKey && forecast.monthlyPoints.length > 0) {
      const peak = forecast.monthlyPoints.reduce((best, curr) =>
        curr.workloadScore > best.workloadScore ? curr : best
      );
      setSelectedMonthKey(peak.monthKey);
    }
  }, [forecast.monthlyPoints, selectedMonthKey]);

  const filteredAnomalies = useMemo(() => {
    if (anomalyFilter === 'all') return anomalies;
    return anomalies.filter((a) => a.severity === anomalyFilter);
  }, [anomalies, anomalyFilter]);

  const activeMonth = useMemo(
    () =>
      forecast.monthlyPoints.find((p) => p.monthKey === selectedMonthKey) ??
      forecast.monthlyPoints[0] ??
      null,
    [forecast.monthlyPoints, selectedMonthKey]
  );

  const buildSnapshotPayload = () => ({
    entityName: activeDoc.analysis.entityName,
    einPresent: Boolean(activeDoc.analysis.primaryIdentifierValue),
    noticeDate: activeDoc.analysis.noticeDate,
    noticeType: activeDoc.analysis.noticeCode || activeDoc.analysis.documentTitle,
    roadmap: {
      total: activeDoc.roadmap.length,
      completed: activeDoc.roadmap.filter((s) => Boolean(completedStepIds[s.id])).length,
      openHighPriority: activeDoc.roadmap
        .filter((s) => !completedStepIds[s.id] && s.priority === 'high')
        .map((s) => ({ title: s.title, window: s.timingWindow, ref: s.formOrReference })),
    },
    corpus: {
      totalItems: corpusItems.length,
      passedCount: corpusItems.filter((i) => i.status === 'Passed').length,
      needsImprovementCount: corpusItems.filter((i) => i.status === 'Needs Improvement').length,
      pdfFileCount: pdfFiles.length,
    },
    directives: {
      total: directives.length,
      openCritical: directives
        .filter((d) => !d.completed && d.priority === 'critical')
        .map((d) => d.title),
      openCount: directives.filter((d) => !d.completed).length,
    },
    burnNotices: {
      total: burnNotices.length,
      activeOrReview: burnNotices
        .filter((b) => b.status === 'ACTIVE' || b.status === 'UNDER_REVIEW')
        .map((b) => ({
          code: b.noticeCode,
          severity: b.severity,
          status: b.status,
          targetRef: b.targetRef,
          reviewDueDate: b.reviewDueDate,
        })),
      containedCount: burnNotices.filter(
        (b) => b.status === 'CONTAINED' || b.status === 'RESCINDED' || b.status === 'ARCHIVED'
      ).length,
    },
    doctrinesEnabled: `${enabledDoctrineCount}/${totalDoctrineCount}`,
    localRubricScore: localRubric.overallScore,
    anomalyCounts: {
      critical: anomalies.filter((a) => a.severity === 'critical').length,
      high: anomalies.filter((a) => a.severity === 'high').length,
      medium: anomalies.filter((a) => a.severity === 'medium').length,
    },
    peakForecastMonth: forecast.peakMonthLabel,
  });

  const parseJsonSafely = async (resp: Response) => {
    const raw = await resp.text();
    try {
      return raw ? JSON.parse(raw) : {};
    } catch {
      throw new Error(
        `Server returned non-JSON response (HTTP ${resp.status}). If the server was just updated, restart the preview server and retry.`
      );
    }
  };

  const handleRunDecisions = async () => {
    setDecisionLoading(true);
    setDecisionError(null);
    try {
      const resp = await fetch('/api/ml/decision-score', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ snapshot: buildSnapshotPayload() }),
      });
      const data = await parseJsonSafely(resp);
      if (!resp.ok) {
        throw new Error(data?.error || `Decisions API returned HTTP ${resp.status}.`);
      }
      setDecisionResult(data as DecisionApiResponse);
      setSection('scoring');
    } catch (err) {
      setDecisionError(
        err instanceof Error ? err.message : 'Unable to reach Gemini Decisions API.'
      );
    } finally {
      setDecisionLoading(false);
    }
  };

  const handleRunAudit = async () => {
    setAuditLoading(true);
    setAuditError(null);
    try {
      const resp = await fetch('/api/ml/gemini-audit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          snapshot: buildSnapshotPayload(),
          anomalies: anomalies.slice(0, 12).map((a) => ({
            severity: a.severity,
            category: a.category,
            title: a.title,
            citation: a.citation,
          })),
          clusters: clusters.map((c) => ({
            label: c.label,
            memberCount: c.memberCount,
            passRatePct: c.passRatePct,
            cohesion: c.cohesion,
            topTerms: c.topTerms,
          })),
          focusQuery: query.trim(),
        }),
      });
      const data = await parseJsonSafely(resp);
      if (!resp.ok) {
        throw new Error(data?.error || `Gemini AI Audit returned HTTP ${resp.status}.`);
      }
      setAuditResult(data as GeminiAuditResponse);
      setSection('anomalies');
    } catch (err) {
      setAuditError(err instanceof Error ? err.message : 'Unable to run Gemini AI Audit.');
    } finally {
      setAuditLoading(false);
    }
  };

  const criticalAnomalyCount = anomalies.filter((a) => a.severity === 'critical').length;
  const searchChips =
    auditResult?.audit?.expandedSearchTerms && auditResult.audit.expandedSearchTerms.length > 0
      ? auditResult.audit.expandedSearchTerms.slice(0, 6)
      : QUICK_SEARCH_SEEDS;

  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-6 sm:px-6">
      {/* Header & Live Triggers */}
      <div className="rounded-xl border border-slate-200 bg-white p-5 sm:p-6">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
          <div className="max-w-2xl">
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-indigo-700">
              <Brain className="h-3.5 w-3.5" />
              <span>AI &amp; Machine Learning Intelligence Lab</span>
            </div>
            <h1 className="mt-1.5 text-xl font-semibold tracking-tight text-slate-900 sm:text-2xl">
              Semantic Search, Calibrated Scoring, Anomaly Detection &amp; Forecasting
            </h1>
            <p className="mt-1.5 text-sm leading-relaxed text-slate-600">
              Combines deterministic on-device machine learning (TF-IDF cosine vectors, k-means
              clustering, anomaly scans, and 12-month workload projections) with live server-side
              Gemini Decisions scoring and Gemini AI executive audits.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={handleRunDecisions}
              disabled={decisionLoading}
              className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-medium text-white transition-colors hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {decisionLoading ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Gauge className="h-3.5 w-3.5" />
              )}
              <span>{decisionLoading ? 'Scoring...' : 'Run Gemini Decisions'}</span>
            </button>
            <button
              type="button"
              onClick={handleRunAudit}
              disabled={auditLoading}
              className="inline-flex items-center gap-2 rounded-lg border border-indigo-200 bg-indigo-50 px-3.5 py-2 text-xs font-medium text-indigo-900 transition-colors hover:bg-indigo-100 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {auditLoading ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Sparkles className="h-3.5 w-3.5" />
              )}
              <span>{auditLoading ? 'Auditing...' : 'Run Gemini AI Audit'}</span>
            </button>
          </div>
        </div>

        {(decisionError || auditError) && (
          <div className="mt-4 space-y-2">
            {decisionError && (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800"
              >
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                <span>
                  <strong className="font-semibold">Gemini Decisions API error:</strong>{' '}
                  {decisionError}
                </span>
              </div>
            )}
            {auditError && (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800"
              >
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                <span>
                  <strong className="font-semibold">Gemini AI Audit error:</strong> {auditError}
                </span>
              </div>
            )}
          </div>
        )}

        {/* KPI Strip */}
        <div className="mt-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
          <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3.5">
            <div className="flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wide text-slate-500">
              <Search className="h-3.5 w-3.5" />
              Indexed Vectors
            </div>
            <div className="mt-1 flex items-baseline gap-2">
              <span className="text-2xl font-semibold tabular-nums text-slate-900">
                {searchIndex.documents.length}
              </span>
              <span className="text-xs text-slate-500">{searchIndex.vocabularySize} terms</span>
            </div>
          </div>
          <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3.5">
            <div className="flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wide text-slate-500">
              <Network className="h-3.5 w-3.5" />
              Topic Clusters
            </div>
            <div className="mt-1 flex items-baseline gap-2">
              <span className="text-2xl font-semibold tabular-nums text-slate-900">
                {clusters.length}
              </span>
              <span className="text-xs text-slate-500">k-means cosine</span>
            </div>
          </div>
          <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3.5">
            <div className="flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wide text-slate-500">
              <ShieldAlert className="h-3.5 w-3.5" />
              Flagged Anomalies
            </div>
            <div className="mt-1 flex items-baseline gap-2">
              <span className="text-2xl font-semibold tabular-nums text-slate-900">
                {anomalies.length}
              </span>
              <span
                className={`text-xs font-medium ${
                  criticalAnomalyCount > 0 ? 'text-rose-700' : 'text-emerald-700'
                }`}
              >
                {criticalAnomalyCount} critical
              </span>
            </div>
          </div>
          <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3.5">
            <div className="flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wide text-slate-500">
              <Activity className="h-3.5 w-3.5" />
              Local Rubric Score
            </div>
            <div className="mt-1 flex items-baseline gap-2">
              <span className="text-2xl font-semibold tabular-nums text-slate-900">
                {localRubric.overallScore}
              </span>
              <span className="text-xs font-medium text-slate-600">/ 100 · {localRubric.band}</span>
            </div>
          </div>
        </div>
      </div>

      {/* Section Tabs */}
      <div className="flex flex-wrap items-center gap-1.5 border-b border-slate-200 pb-2.5">
        {(
          [
            { id: 'search', label: 'Semantic Search & Clusters', icon: Layers },
            { id: 'scoring', label: 'Calibrated Scoring', icon: Gauge },
            {
              id: 'anomalies',
              label: `Anomaly & Gap Detector (${anomalies.length})`,
              icon: AlertTriangle,
            },
            { id: 'forecast', label: 'Deadline & Workload Forecast', icon: CalendarClock },
          ] as const
        ).map((tab) => {
          const Icon = tab.icon;
          const active = section === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setSection(tab.id)}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                active
                  ? 'bg-slate-900 text-white'
                  : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* Section 1: Semantic Search & Clustering */}
      {section === 'search' && (
        <div className="space-y-6">
          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h2 className="text-sm font-semibold text-slate-900">
                  TF-IDF Cosine Similarity Search
                </h2>
                <p className="text-xs text-slate-500">
                  Local vector ranking across corpus certificates, strategic directives, and Burn
                  Notices.
                </p>
              </div>
              <span className="text-[11px] font-medium text-slate-500">
                Engine: Local deterministic TF-IDF
              </span>
            </div>

            <div className="mt-4 flex flex-col gap-2.5 sm:flex-row">
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search semantically across records, filings, and advisories..."
                  aria-label="Semantic corpus search"
                  className="w-full rounded-lg border border-slate-300 bg-white py-2 pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:outline-none"
                />
              </div>
              <select
                value={kindFilter}
                onChange={(e) => setKindFilter(e.target.value as IndexedSourceKind | 'all')}
                aria-label="Filter source kind"
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 focus:border-slate-900 focus:outline-none"
              >
                <option value="all">All Sources ({searchIndex.documents.length})</option>
                <option value="corpus">Corpus Items ({corpusItems.length})</option>
                <option value="directive">Directives ({directives.length})</option>
                <option value="burn-notice">Burn Notices ({burnNotices.length})</option>
              </select>
            </div>

            <div className="mt-3 flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] font-medium text-slate-500">
                {auditResult?.audit?.expandedSearchTerms?.length
                  ? 'Gemini expanded queries:'
                  : 'Try:'}
              </span>
              {searchChips.map((chip) => (
                <button
                  key={chip}
                  type="button"
                  onClick={() => setQuery(chip)}
                  className="rounded-md border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] text-slate-700 transition-colors hover:border-slate-300 hover:bg-slate-100"
                >
                  {chip}
                </button>
              ))}
              {query && (
                <button
                  type="button"
                  onClick={() => setQuery('')}
                  className="px-2 py-1 text-[11px] font-medium text-slate-500 hover:text-slate-900"
                >
                  Clear
                </button>
              )}
            </div>

            {query.trim().length > 0 && (
              <div className="mt-4 divide-y divide-slate-100 rounded-lg border border-slate-200">
                {searchHits.length === 0 ? (
                  <div className="px-4 py-6 text-center text-xs text-slate-500">
                    No matching vectors exceeded the similarity threshold for &ldquo;{query}&rdquo;.
                  </div>
                ) : (
                  searchHits.map((hit) => (
                    <div
                      key={hit.document.id}
                      className="flex flex-col gap-3 p-4 sm:flex-row sm:items-start sm:justify-between"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-slate-600">
                            {hit.document.kind}
                          </span>
                          <span className="text-xs font-medium text-slate-500">
                            {hit.document.category}
                          </span>
                          <span className="text-[11px] text-slate-400">·</span>
                          <span className="text-[11px] font-medium text-slate-600">
                            {hit.document.status}
                          </span>
                        </div>
                        <h3 className="mt-1 text-sm font-semibold text-slate-900">
                          {hit.document.title}
                        </h3>
                        <p className="mt-0.5 line-clamp-2 text-xs text-slate-600">
                          {hit.document.summary}
                        </p>
                        {hit.matchedTerms.length > 0 && (
                          <p className="mt-1.5 text-[11px] text-slate-500">
                            Matched terms:{' '}
                            <span className="font-mono text-slate-700">
                              {hit.matchedTerms.slice(0, 6).join(', ')}
                            </span>
                          </p>
                        )}
                      </div>
                      <div className="flex shrink-0 flex-row items-center gap-3 sm:flex-col sm:items-end">
                        <div className="w-24 text-right">
                          <div className="text-xs font-semibold tabular-nums text-slate-900">
                            {hit.scorePct}% match
                          </div>
                          <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                            <div
                              className="h-full rounded-full bg-indigo-600"
                              style={{ width: `${Math.min(100, Math.max(8, hit.scorePct))}%` }}
                            />
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5">
                          {hit.document.fileName && (
                            <button
                              type="button"
                              onClick={() =>
                                onOpenPdf(hit.document.fileName!, hit.document.pageNumber)
                              }
                              className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
                            >
                              <FileText className="h-3 w-3" />
                              PDF
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() =>
                              onSendToCore(
                                `Analyze "${hit.document.title}" (${hit.document.subtitle}) in context of our query "${query}" and recommend concrete next actions.`
                              )
                            }
                            className="inline-flex items-center gap-1 rounded-md bg-slate-900 px-2 py-1 text-[11px] font-medium text-white hover:bg-slate-800"
                          >
                            Core
                            <ArrowRight className="h-3 w-3" />
                          </button>
                        </div>
                      </div>
                    </div>
                  ))
                )}
              </div>
            )}
          </div>

          {/* K-Means Clusters */}
          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h2 className="text-sm font-semibold text-slate-900">
                  Unsupervised Corpus Topic Clusters (k-Means Cosine)
                </h2>
                <p className="text-xs text-slate-500">
                  Deterministic farthest-first seeding groups all {corpusItems.length} corpus
                  records into thematic clusters.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <span className="text-xs font-medium text-slate-600">Clusters (k):</span>
                <div
                  role="group"
                  aria-label="Number of topic clusters"
                  className="flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 p-0.5"
                >
                  {[3, 4, 5, 6].map((k) => (
                    <button
                      key={k}
                      type="button"
                      aria-pressed={clusterK === k}
                      onClick={() => setClusterK(k)}
                      className={`rounded-md px-2.5 py-1 text-xs font-semibold tabular-nums transition-colors ${
                        clusterK === k
                          ? 'bg-slate-900 text-white'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {k}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-2">
              {clusters.map((cluster) => {
                const isExpanded = expandedClusterId === cluster.id;
                return (
                  <div
                    key={cluster.id}
                    className="flex flex-col rounded-lg border border-slate-200 bg-slate-50/40 p-4"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <span className="text-[10px] font-semibold uppercase tracking-wider text-indigo-700">
                          Cluster {cluster.index} · {cluster.memberCount} records
                        </span>
                        <h3 className="mt-0.5 text-sm font-semibold text-slate-900">
                          {cluster.label}
                        </h3>
                      </div>
                      <button
                        type="button"
                        onClick={() => setExpandedClusterId(isExpanded ? null : cluster.id)}
                        className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
                      >
                        {isExpanded ? 'Hide' : 'View'}
                        {isExpanded ? (
                          <ChevronUp className="h-3 w-3" />
                        ) : (
                          <ChevronDown className="h-3 w-3" />
                        )}
                      </button>
                    </div>

                    <div className="mt-3 grid grid-cols-2 gap-3">
                      <div>
                        <div className="flex items-center justify-between text-[11px] text-slate-500">
                          <span>Cohesion</span>
                          <span className="font-semibold tabular-nums text-slate-800">
                            {cluster.cohesion}%
                          </span>
                        </div>
                        <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-slate-200">
                          <div
                            className="h-full rounded-full bg-indigo-600"
                            style={{ width: `${cluster.cohesion}%` }}
                          />
                        </div>
                      </div>
                      <div>
                        <div className="flex items-center justify-between text-[11px] text-slate-500">
                          <span>Active / Passed</span>
                          <span className="font-semibold tabular-nums text-slate-800">
                            {cluster.passRatePct}%
                          </span>
                        </div>
                        <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-slate-200">
                          <div
                            className={`h-full rounded-full ${
                              cluster.passRatePct >= 80 ? 'bg-emerald-600' : 'bg-amber-500'
                            }`}
                            style={{ width: `${cluster.passRatePct}%` }}
                          />
                        </div>
                      </div>
                    </div>

                    <div className="mt-3 text-[11px] text-slate-600">
                      <span className="font-medium text-slate-500">Centroid terms:</span>{' '}
                      <span className="font-mono text-slate-800">
                        {cluster.topTerms.join(', ')}
                      </span>
                    </div>

                    {isExpanded && (
                      <ul className="mt-3 max-h-48 space-y-1.5 overflow-y-auto border-t border-slate-200 pt-3">
                        {cluster.members.map((m) => (
                          <li
                            key={m.id}
                            className="flex items-center justify-between gap-2 text-xs text-slate-700"
                          >
                            <span className="truncate">{m.title}</span>
                            {m.fileName ? (
                              <button
                                type="button"
                                onClick={() => onOpenPdf(m.fileName!, m.pageNumber)}
                                className="shrink-0 text-[11px] font-medium text-indigo-700 hover:underline"
                              >
                                PDF
                              </button>
                            ) : (
                              <span className="shrink-0 text-[10px] text-slate-400">
                                {m.status}
                              </span>
                            )}
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Section 2: Calibrated Scoring */}
      {section === 'scoring' && (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
          {/* Local Deterministic ML Rubric */}
          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                  Local Deterministic Model
                </span>
                <h2 className="mt-0.5 text-base font-semibold text-slate-900">
                  Weighted 5-Dimension Readiness Rubric
                </h2>
              </div>
              <div className="text-right">
                <div className="text-2xl font-semibold tabular-nums text-slate-900">
                  {localRubric.overallScore}
                  <span className="text-sm font-normal text-slate-400">/100</span>
                </div>
                <div className="text-[11px] font-medium text-slate-600">{localRubric.band}</div>
              </div>
            </div>

            <div className="mt-5 space-y-4">
              {localRubric.dimensions.map((dim) => (
                <div key={dim.id} className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-semibold text-slate-800">
                      {dim.label}{' '}
                      <span className="font-normal text-slate-400">
                        ({Math.round(dim.weight * 100)}%)
                      </span>
                    </span>
                    <span className="tabular-nums font-semibold text-slate-900">
                      {dim.score}/100 · {dim.status}
                    </span>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
                    <div
                      className={`h-full rounded-full transition-all ${statusScoreColor(dim.score)}`}
                      style={{ width: `${dim.score}%` }}
                    />
                  </div>
                  <p className="text-[11px] text-slate-500">{dim.evidence}</p>
                </div>
              ))}
            </div>
          </div>

          {/* Live Gemini Decisions API Panel */}
          <div className="rounded-xl border border-indigo-200 bg-white p-5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <span className="text-[10px] font-semibold uppercase tracking-wider text-indigo-700">
                  Live Server API · Calibrated Probabilities
                </span>
                <h2 className="mt-0.5 text-base font-semibold text-slate-900">
                  Gemini Decisions Scoring
                </h2>
              </div>
              <button
                type="button"
                onClick={handleRunDecisions}
                disabled={decisionLoading}
                className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-60"
              >
                {decisionLoading ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Gauge className="h-3.5 w-3.5" />
                )}
                <span>{decisionResult ? 'Re-Score' : 'Score Now'}</span>
              </button>
            </div>

            {!decisionResult ? (
              <div className="mt-6 rounded-lg border border-dashed border-slate-200 bg-slate-50/70 px-4 py-10 text-center">
                <Gauge className="mx-auto h-7 w-7 text-slate-400" />
                <p className="mt-2 text-xs font-medium text-slate-700">
                  No live Decisions API evaluation run yet
                </p>
                <p className="mx-auto mt-1 max-w-xs text-[11px] text-slate-500">
                  Sends the serialized compliance snapshot to the server-side Gemini Decisions
                  endpoint to compute calibrated yes/no probabilities, rubric expectation, and
                  primary bottleneck classification.
                </p>
              </div>
            ) : (
              <div className="mt-5 space-y-4">
                <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-500">
                  <span>
                    Latency:{' '}
                    <strong className="font-mono text-slate-800">
                      {decisionResult.latencyMs} ms
                    </strong>
                  </span>
                  {typeof decisionResult.usage?.total_output_tokens === 'number' && (
                    <span>
                      Output tokens:{' '}
                      <strong className="font-mono text-slate-800">
                        {decisionResult.usage.total_output_tokens}
                      </strong>
                    </span>
                  )}
                </div>

                {/* Yes/No Noul Cards */}
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  {decisionResult.answers.exemptionFiled && (
                    <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3.5">
                      <div className="text-[11px] font-medium text-slate-600">
                        P(Tax Exemption Filed)
                      </div>
                      <div className="mt-1 text-xl font-semibold tabular-nums text-slate-900">
                        {formatPct(decisionResult.answers.exemptionFiled.probability)}
                      </div>
                      <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-200">
                        <div
                          className="h-full rounded-full bg-emerald-600"
                          style={{
                            width: formatPct(decisionResult.answers.exemptionFiled.probability),
                          }}
                        />
                      </div>
                      <div className="mt-1 text-[10px] text-slate-500">
                        Confidence: {formatPct(decisionResult.answers.exemptionFiled.confidence)}
                      </div>
                    </div>
                  )}

                  {decisionResult.answers.autoRevocationRisk && (
                    <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3.5">
                      <div className="text-[11px] font-medium text-slate-600">
                        P(Form 990 Oversight Risk)
                      </div>
                      <div className="mt-1 text-xl font-semibold tabular-nums text-slate-900">
                        {formatPct(decisionResult.answers.autoRevocationRisk.probability)}
                      </div>
                      <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-200">
                        <div
                          className="h-full rounded-full bg-rose-600"
                          style={{
                            width: formatPct(decisionResult.answers.autoRevocationRisk.probability),
                          }}
                        />
                      </div>
                      <div className="mt-1 text-[10px] text-slate-500">
                        Confidence:{' '}
                        {formatPct(decisionResult.answers.autoRevocationRisk.confidence)}
                      </div>
                    </div>
                  )}
                </div>

                {/* Ordered Rubric Score */}
                {decisionResult.answers.auditReadiness && (
                  <div className="rounded-lg border border-slate-200 p-3.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-slate-800">
                        Calibrated Audit Readiness Expectation
                      </span>
                      <span className="font-mono font-semibold text-indigo-700">
                        {decisionResult.answers.auditReadiness.score.toFixed(2)} /{' '}
                        {decisionResult.answers.auditReadiness.maxScore} (
                        {decisionResult.answers.auditReadiness.normalizedPct}%)
                      </span>
                    </div>
                    <div className="mt-2.5 space-y-1.5">
                      {Object.entries(decisionResult.answers.auditReadiness.probabilities).map(
                        ([idx, prob]) => (
                          <div key={idx} className="flex items-center gap-2 text-[11px]">
                            <span className="w-12 shrink-0 font-mono text-slate-500">
                              Level {idx}
                            </span>
                            <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-100">
                              <div
                                className="h-full rounded-full bg-indigo-600"
                                style={{ width: formatPct(prob) }}
                              />
                            </div>
                            <span className="w-10 shrink-0 text-right tabular-nums text-slate-700">
                              {formatPct(prob)}
                            </span>
                          </div>
                        )
                      )}
                    </div>
                    <p className="mt-2 text-[10px] text-slate-500">
                      Clustering confidence:{' '}
                      {formatPct(decisionResult.answers.auditReadiness.confidence)}
                    </p>
                  </div>
                )}

                {/* Primary Bottleneck Choice */}
                {decisionResult.answers.primaryBottleneck && (
                  <div className="rounded-lg border border-slate-200 p-3.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-slate-800">
                        Primary Bottleneck Classification
                      </span>
                      <span className="font-semibold text-slate-900">
                        {BOTTLENECK_LABELS[decisionResult.answers.primaryBottleneck.choice] ??
                          decisionResult.answers.primaryBottleneck.choice}
                      </span>
                    </div>
                    <div className="mt-2.5 space-y-1.5">
                      {Object.entries(decisionResult.answers.primaryBottleneck.probabilities)
                        .sort(([, a], [, b]) => b - a)
                        .map(([key, prob]) => (
                          <div key={key} className="flex items-center gap-2 text-[11px]">
                            <span className="w-40 shrink-0 truncate text-slate-600">
                              {BOTTLENECK_LABELS[key] ?? key}
                            </span>
                            <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-100">
                              <div
                                className={`h-full rounded-full ${
                                  key === decisionResult.answers.primaryBottleneck?.choice
                                    ? 'bg-slate-900'
                                    : 'bg-slate-400'
                                }`}
                                style={{ width: formatPct(prob) }}
                              />
                            </div>
                            <span className="w-10 shrink-0 text-right tabular-nums text-slate-700">
                              {formatPct(prob)}
                            </span>
                          </div>
                        ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Section 3: Anomaly & Gap Detector */}
      {section === 'anomalies' && (
        <div className="space-y-5">
          {auditResult && (
            <div className="rounded-xl border border-indigo-200 bg-indigo-50/40 p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-indigo-800">
                  <Sparkles className="h-3.5 w-3.5" />
                  <span>Live Gemini AI Deep Audit</span>
                </div>
                <span className="font-mono text-[11px] text-indigo-700">
                  {auditResult.latencyMs} ms
                </span>
              </div>
              <p className="mt-2 text-sm leading-relaxed text-slate-800">
                {auditResult.audit.executiveSummary}
              </p>

              {auditResult.audit.priorityActions.length > 0 && (
                <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-2">
                  {auditResult.audit.priorityActions.map((act, idx) => (
                    <div
                      key={`${act.title}-${idx}`}
                      className="rounded-lg border border-indigo-100 bg-white p-3.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className={`rounded border px-1.5 py-0.5 text-[10px] font-semibold uppercase ${severityBadgeClass(
                            act.severity
                          )}`}
                        >
                          {act.severity}
                        </span>
                        <span className="text-[11px] text-slate-500">{act.targetArea}</span>
                      </div>
                      <h3 className="mt-1.5 text-xs font-semibold text-slate-900">{act.title}</h3>
                      <p className="mt-1 text-[11px] leading-relaxed text-slate-600">
                        {act.rationale}
                      </p>
                    </div>
                  ))}
                </div>
              )}

              {auditResult.audit.forecastNote && (
                <p className="mt-3 border-t border-indigo-100 pt-2.5 text-xs text-slate-700">
                  <strong className="font-semibold text-indigo-900">Forecast insight:</strong>{' '}
                  {auditResult.audit.forecastNote}
                </p>
              )}
            </div>
          )}

          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h2 className="text-sm font-semibold text-slate-900">
                  Cross-Ledger Anomaly Scanner
                </h2>
                <p className="text-xs text-slate-500">
                  Deterministic scan for unresolved critical tax gaps, flagged credentials, active
                  or overdue Burn Notices, duplicate titles, and missing PDF links.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 p-0.5">
                {(['all', 'critical', 'high', 'medium'] as const).map((sev) => (
                  <button
                    key={sev}
                    type="button"
                    onClick={() => setAnomalyFilter(sev)}
                    className={`rounded-md px-2.5 py-1 text-[11px] font-medium capitalize transition-colors ${
                      anomalyFilter === sev
                        ? 'bg-slate-900 text-white'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {sev}
                  </button>
                ))}
              </div>
            </div>

            {filteredAnomalies.length === 0 ? (
              <div className="mt-5 flex items-center justify-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-6 text-xs font-medium text-emerald-800">
                <CheckCircle2 className="h-4 w-4" />
                <span>No anomalies detected for this severity filter.</span>
              </div>
            ) : (
              <div className="mt-4 divide-y divide-slate-100 rounded-lg border border-slate-200">
                {filteredAnomalies.map((anom) => (
                  <div
                    key={anom.id}
                    className="flex flex-col gap-3 p-4 sm:flex-row sm:items-start sm:justify-between"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`rounded border px-1.5 py-0.5 text-[10px] font-semibold uppercase ${severityBadgeClass(
                            anom.severity
                          )}`}
                        >
                          {anom.severity}
                        </span>
                        <span className="text-[11px] font-medium text-slate-600">
                          {anom.category}
                        </span>
                      </div>
                      <h3 className="mt-1 text-sm font-semibold text-slate-900">{anom.title}</h3>
                      <p className="mt-0.5 text-xs leading-relaxed text-slate-600">{anom.detail}</p>
                      <div className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-slate-500">
                        <span>
                          <strong className="font-medium text-slate-700">Citation:</strong>{' '}
                          {anom.citation}
                        </span>
                        <span>
                          <strong className="font-medium text-slate-700">Action:</strong>{' '}
                          {anom.remediation}
                        </span>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => onSendToCore(anom.suggestedPrompt)}
                      className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800"
                    >
                      <span>Send to Core</span>
                      <ArrowRight className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Section 4: Predictive Deadline & Workload Forecast */}
      {section === 'forecast' && (
        <div className="space-y-5">
          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
              <div>
                <h2 className="text-sm font-semibold text-slate-900">
                  12-Month Compliance Workload Projection
                </h2>
                <p className="text-xs text-slate-500">
                  Projects open roadmap actions, Form 990 / Form 8868 checkpoints, and active Burn
                  Notice reviews. Click any bar to inspect that month&apos;s queue.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600">
                <span className="inline-flex items-center gap-1.5">
                  <TrendingUp className="h-3.5 w-3.5 text-rose-700" />
                  Peak: <strong className="text-slate-900">{forecast.peakMonthLabel}</strong>
                </span>
                <span>
                  Open milestones:{' '}
                  <strong className="text-slate-900">{forecast.totalOpenMilestones}</strong>
                </span>
              </div>
            </div>

            <div className="mt-4">
              <WorkloadForecastChart
                points={forecast.monthlyPoints}
                selectedMonthKey={activeMonth?.monthKey ?? null}
                onSelectMonth={setSelectedMonthKey}
              />
            </div>

            <div className="mt-3 flex flex-wrap items-center gap-4 border-t border-slate-100 pt-3 text-[11px] text-slate-500">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-sm bg-rose-700" /> Peak (&ge;70)
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-sm bg-amber-600" /> High (45–69)
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-sm bg-sky-700" /> Moderate (20–44)
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-sm bg-slate-600" /> Low (&lt;20)
              </span>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
            {/* Selected Month Drilldown */}
            <div className="rounded-xl border border-slate-200 bg-white p-5">
              <h3 className="text-sm font-semibold text-slate-900">
                {activeMonth ? `${activeMonth.label} Milestone Queue` : 'Monthly Milestone Queue'}
              </h3>
              <p className="mt-0.5 text-xs text-slate-500">
                {activeMonth
                  ? `${activeMonth.milestoneCount} scheduled item(s) · Load score ${activeMonth.workloadScore}/100`
                  : 'Select a bar above to inspect scheduled milestones.'}
              </p>

              {activeMonth && activeMonth.milestones.length > 0 ? (
                <ul className="mt-4 divide-y divide-slate-100 rounded-lg border border-slate-200">
                  {activeMonth.milestones.map((ms) => (
                    <li key={ms.id} className="p-3">
                      <div className="flex items-center justify-between gap-2 text-[11px]">
                        <span className="font-mono text-slate-500">{ms.dateIso}</span>
                        <span className="rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-slate-600">
                          {ms.type}
                        </span>
                      </div>
                      <div className="mt-1 text-xs font-semibold text-slate-900">{ms.title}</div>
                      <div className="mt-0.5 text-[11px] text-slate-500">{ms.reference}</div>
                    </li>
                  ))}
                </ul>
              ) : (
                <div className="mt-4 rounded-lg border border-dashed border-slate-200 bg-slate-50/70 px-4 py-8 text-center text-xs text-slate-500">
                  No milestones scheduled in this month.
                </div>
              )}
            </div>

            {/* 3-Year Form 990 Auto-Revocation Horizon */}
            <div className="rounded-xl border border-slate-200 bg-white p-5">
              <h3 className="text-sm font-semibold text-slate-900">
                3-Year Form 990 Auto-Revocation Horizon
              </h3>
              <p className="mt-0.5 text-xs text-slate-500">
                Under IRC Sec. 6033(j), tax-exempt organizations automatically lose exempt status
                after three consecutive years of non-filing.
              </p>
              <div className="mt-4 overflow-x-auto rounded-lg border border-slate-200">
                <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
                  <thead className="bg-slate-50 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                    <tr>
                      <th className="px-3 py-2.5">Filing Year</th>
                      <th className="px-3 py-2.5">Deadline</th>
                      <th className="px-3 py-2.5">Exposure Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 bg-white">
                    {forecast.revocationHorizon.map((row) => (
                      <tr key={row.taxYear}>
                        <td className="px-3 py-2.5 font-medium text-slate-900">{row.label}</td>
                        <td className="px-3 py-2.5 font-mono text-slate-600">
                          {row.filingDeadlineIso}
                        </td>
                        <td className="px-3 py-2.5 text-slate-600">{row.status}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
