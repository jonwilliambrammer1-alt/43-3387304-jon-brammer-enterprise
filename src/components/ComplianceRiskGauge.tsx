import React, { useMemo } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  FileWarning,
  MessageSquare,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import { CorpusItem, DocumentRecord, StrategicDirective } from '../types';
import { computeComplianceRiskMetrics } from '../utils/complianceMetrics';

interface ComplianceRiskGaugeProps {
  doc: DocumentRecord;
  completedIds: Record<string, boolean>;
  corpusItems: CorpusItem[];
  directives: StrategicDirective[];
  onOpenRoadmap: () => void;
  onInspectIrsNotices: () => void;
  onAskQuestion: (prompt: string) => void;
}

function polarToCartesian(cx: number, cy: number, radius: number, angleDeg: number) {
  const rad = ((angleDeg - 90) * Math.PI) / 180;
  return {
    x: cx + radius * Math.cos(rad),
    y: cy + radius * Math.sin(rad),
  };
}

function describeArc(
  cx: number,
  cy: number,
  radius: number,
  startAngle: number,
  endAngle: number
): string {
  const start = polarToCartesian(cx, cy, radius, endAngle);
  const end = polarToCartesian(cx, cy, radius, startAngle);
  const largeArcFlag = endAngle - startAngle <= 180 ? '0' : '1';
  return `M ${start.x.toFixed(2)} ${start.y.toFixed(2)} A ${radius} ${radius} 0 ${largeArcFlag} 0 ${end.x.toFixed(2)} ${end.y.toFixed(2)}`;
}

export const ComplianceRiskGauge: React.FC<ComplianceRiskGaugeProps> = ({
  doc,
  completedIds,
  corpusItems,
  directives,
  onOpenRoadmap,
  onInspectIrsNotices,
  onAskQuestion,
}) => {
  const metrics = useMemo(() => {
    const computed = computeComplianceRiskMetrics(doc, completedIds, corpusItems, directives);
    const tier =
      computed.tierLabel === 'Critical Risk'
        ? {
            label: 'Critical Risk',
            stroke: '#DC2626',
            textClass: 'text-red-700',
            Icon: ShieldAlert,
          }
        : computed.tierLabel === 'Moderate Risk'
        ? {
            label: 'Moderate Risk',
            stroke: '#D97706',
            textClass: 'text-amber-700',
            Icon: AlertTriangle,
          }
        : {
            label: 'Low Risk',
            stroke: '#16A34A',
            textClass: 'text-emerald-700',
            Icon: ShieldCheck,
          };

    return {
      ...computed,
      tier,
    };
  }, [doc, completedIds, corpusItems, directives]);

  // Gauge arc geometry: -110 deg (left) to +110 deg (right) = 220 deg total sweep
  const cx = 130;
  const cy = 114;
  const radius = 84;
  const startAngle = -110;
  const endAngle = 110;
  const totalSweep = endAngle - startAngle; // 220

  const scoreToAngle = (score: number) =>
    startAngle + (Math.max(0, Math.min(100, score)) / 100) * totalSweep;

  const lowEnd = scoreToAngle(34);
  const modStart = scoreToAngle(35);
  const modEnd = scoreToAngle(64);
  const highStart = scoreToAngle(65);

  const activeEndAngle = scoreToAngle(metrics.totalScore);
  const indicatorPoint = polarToCartesian(cx, cy, radius, activeEndAngle);
  const innerTick0 = polarToCartesian(cx, cy, radius + 12, startAngle);
  const innerTick35 = polarToCartesian(cx, cy, radius + 12, scoreToAngle(35));
  const innerTick65 = polarToCartesian(cx, cy, radius + 12, scoreToAngle(65));
  const innerTick100 = polarToCartesian(cx, cy, radius + 12, endAngle);

  const TierIcon = metrics.tier.Icon;
  const nextPendingStep = metrics.pendingSteps[0] ?? null;
  const primaryIrsNotice = metrics.activeIrsNotices[0] ?? null;

  return (
    <section
      aria-labelledby="compliance-risk-heading"
      className="overflow-hidden rounded-xl border border-slate-200 bg-white"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-3.5">
        <div className="space-y-0.5">
          <h2
            id="compliance-risk-heading"
            className="font-display text-base font-semibold text-slate-900"
          >
            Compliance Risk Score
          </h2>
          <p className="text-xs text-slate-500">
            <span>{doc.analysis.noticeCode}</span>
            <span className="mx-1.5" aria-hidden="true">
              ·
            </span>
            <span className="font-mono tabular-nums">
              {metrics.pendingSteps.length} pending deadlines
            </span>
            <span className="mx-1.5" aria-hidden="true">
              ·
            </span>
            <span className="font-mono tabular-nums">
              {metrics.activeIrsNotices.length} unresolved IRS{' '}
              {metrics.activeIrsNotices.length === 1 ? 'notice' : 'notices'}
            </span>
          </p>
        </div>

        <div className={`inline-flex items-center gap-1.5 text-xs font-semibold ${metrics.tier.textClass}`}>
          <TierIcon className="h-4 w-4" aria-hidden="true" />
          <span>{metrics.tier.label}</span>
        </div>
      </div>

      <div className="grid grid-cols-1 divide-y divide-slate-200 lg:grid-cols-12 lg:divide-x lg:divide-y-0 rtl:divide-x-reverse">
        {/* Left: Radial Risk Gauge */}
        <div className="flex flex-col items-center justify-center p-6 lg:col-span-5">
          <div
            role="meter"
            aria-valuenow={metrics.totalScore}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuetext={`${metrics.totalScore} out of 100 — ${metrics.tier.label}`}
            aria-label="Compliance risk score meter"
            className="relative w-full max-w-[260px]"
          >
            <svg viewBox="0 0 260 172" className="h-auto w-full overflow-visible">
              {/* Background risk band arcs */}
              <path
                d={describeArc(cx, cy, radius, startAngle, lowEnd)}
                fill="none"
                stroke="#16A34A"
                strokeOpacity={0.2}
                strokeWidth={14}
                strokeLinecap="round"
              />
              <path
                d={describeArc(cx, cy, radius, modStart, modEnd)}
                fill="none"
                stroke="#D97706"
                strokeOpacity={0.2}
                strokeWidth={14}
                strokeLinecap="round"
              />
              <path
                d={describeArc(cx, cy, radius, highStart, endAngle)}
                fill="none"
                stroke="#DC2626"
                strokeOpacity={0.2}
                strokeWidth={14}
                strokeLinecap="round"
              />

              {/* Active progress arc */}
              {metrics.totalScore > 0 && (
                <path
                  d={describeArc(cx, cy, radius, startAngle, activeEndAngle)}
                  fill="none"
                  stroke={metrics.tier.stroke}
                  strokeWidth={14}
                  strokeLinecap="round"
                  className="transition-all duration-300"
                />
              )}

              {/* Precision marker at current score */}
              <circle
                cx={indicatorPoint.x}
                cy={indicatorPoint.y}
                r={7}
                fill="#FFFFFF"
                stroke="#0F172A"
                strokeWidth={3}
              />

              {/* Scale numeric markers */}
              <text
                x={innerTick0.x - 4}
                y={innerTick0.y + 10}
                textAnchor="middle"
                className="fill-slate-400 font-mono text-[10px] tabular-nums"
              >
                0
              </text>
              <text
                x={innerTick35.x - 4}
                y={innerTick35.y - 2}
                textAnchor="middle"
                className="fill-slate-400 font-mono text-[10px] tabular-nums"
              >
                35
              </text>
              <text
                x={innerTick65.x + 4}
                y={innerTick65.y - 2}
                textAnchor="middle"
                className="fill-slate-400 font-mono text-[10px] tabular-nums"
              >
                65
              </text>
              <text
                x={innerTick100.x + 6}
                y={innerTick100.y + 10}
                textAnchor="middle"
                className="fill-slate-400 font-mono text-[10px] tabular-nums"
              >
                100
              </text>

              {/* Center numeric readout */}
              <text
                x={cx}
                y={cy - 2}
                textAnchor="middle"
                className="fill-slate-900 font-mono text-[38px] font-semibold tabular-nums"
              >
                {metrics.totalScore}
              </text>
              <text
                x={cx}
                y={cy + 20}
                textAnchor="middle"
                className="fill-slate-500 font-mono text-[11px] tabular-nums"
              >
                of 100 risk index
              </text>
            </svg>
          </div>

          <div className="mt-2 flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-[11px] text-slate-600">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-xs bg-emerald-600" aria-hidden="true" />
              <span className="font-mono tabular-nums">0–34</span>
              <span>Low</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-xs bg-amber-600" aria-hidden="true" />
              <span className="font-mono tabular-nums">35–64</span>
              <span>Moderate</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-xs bg-red-600" aria-hidden="true" />
              <span className="font-mono tabular-nums">65–100</span>
              <span>Critical</span>
            </span>
          </div>
        </div>

        {/* Right: Factor Breakdown */}
        <div className="divide-y divide-slate-200 lg:col-span-7">
          {/* Factor 1: Pending Deadlines */}
          <div className="space-y-3 p-5">
            <div className="flex items-center justify-between gap-3">
              <div className="text-sm font-semibold text-slate-900">
                Pending Compliance Deadlines
              </div>
              <div className="font-mono text-sm font-semibold tabular-nums text-slate-900">
                {metrics.deadlineRiskPoints}
                <span className="text-xs font-normal text-slate-500"> / 50 pts</span>
              </div>
            </div>

            <svg
              viewBox="0 0 100 4"
              preserveAspectRatio="none"
              aria-hidden="true"
              className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100"
            >
              <rect
                x={0}
                y={0}
                width={(metrics.deadlineRiskPoints / 50) * 100}
                height={4}
                rx={2}
                className={`transition-all duration-300 ${
                  metrics.deadlineRiskPoints >= 34
                    ? 'fill-red-600'
                    : metrics.deadlineRiskPoints >= 18
                    ? 'fill-amber-600'
                    : 'fill-emerald-600'
                }`}
              />
            </svg>

            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-600">
              <span className="font-mono tabular-nums font-medium text-slate-900">
                {metrics.pendingSteps.length} of {metrics.totalSteps} open
              </span>
              {metrics.pendingSteps.length > 0 ? (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums">
                    {metrics.pendingHighCount} high
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums">
                    {metrics.pendingMediumCount} scheduled
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums">
                    {metrics.pendingStandardCount} baseline
                  </span>
                </>
              ) : (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="inline-flex items-center gap-1 font-medium text-emerald-700">
                    <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                    All roadmap deadlines completed
                  </span>
                </>
              )}
            </div>

            {nextPendingStep && (
              <p className="text-xs text-slate-600">
                <span className="font-medium text-slate-800">Next due:</span>{' '}
                {nextPendingStep.title}{' '}
                <span className="font-mono text-slate-500 tabular-nums">
                  ({nextPendingStep.timingWindow})
                </span>
              </p>
            )}

            <div className="pt-0.5">
              <button
                type="button"
                onClick={onOpenRoadmap}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 hover:text-blue-700 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
              >
                <span>
                  {metrics.pendingSteps.length > 0 ? 'Resolve Deadlines' : 'Review Roadmap'}
                </span>
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          </div>

          {/* Factor 2: Unresolved IRS Notices & Regulatory Exposure */}
          <div className="space-y-3 p-5">
            <div className="flex items-center justify-between gap-3">
              <div className="text-sm font-semibold text-slate-900">
                Unresolved IRS Notices &amp; Directives
              </div>
              <div className="font-mono text-sm font-semibold tabular-nums text-slate-900">
                {metrics.irsNoticeRiskPoints}
                <span className="text-xs font-normal text-slate-500"> / 50 pts</span>
              </div>
            </div>

            <svg
              viewBox="0 0 100 4"
              preserveAspectRatio="none"
              aria-hidden="true"
              className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100"
            >
              <rect
                x={0}
                y={0}
                width={(metrics.irsNoticeRiskPoints / 50) * 100}
                height={4}
                rx={2}
                className={`transition-all duration-300 ${
                  metrics.irsNoticeRiskPoints >= 34
                    ? 'fill-red-600'
                    : metrics.irsNoticeRiskPoints >= 18
                    ? 'fill-amber-600'
                    : 'fill-emerald-600'
                }`}
              />
            </svg>

            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-600">
              <span className="inline-flex items-center gap-1 font-mono tabular-nums font-medium text-slate-900">
                <FileWarning className="h-3.5 w-3.5 text-amber-700" aria-hidden="true" />
                {metrics.activeIrsNotices.length} active IRS{' '}
                {metrics.activeIrsNotices.length === 1 ? 'notice' : 'notices'}
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">
                {metrics.unresolvedTaxDirectives.length} open tax directives
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">
                {metrics.criticalFlagCount} critical / {metrics.warningFlagCount} warning flags
              </span>
            </div>

            {primaryIrsNotice && (
              <p className="text-xs text-slate-600">
                <span className="font-medium text-slate-800">Active record:</span>{' '}
                {primaryIrsNotice.title}{' '}
                <span className="font-mono text-slate-500 tabular-nums">
                  (EIN {doc.analysis.primaryIdentifierValue} · {primaryIrsNotice.date})
                </span>
              </p>
            )}

            <div className="flex flex-wrap items-center gap-2 pt-0.5">
              <button
                type="button"
                onClick={onInspectIrsNotices}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 hover:text-blue-700 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
              >
                <span>Inspect IRS Notices</span>
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </button>

              <button
                type="button"
                onClick={() =>
                  onAskQuestion(
                    `Assess our current Compliance Risk Score of ${metrics.totalScore}/100 for ${doc.analysis.entityName} (EIN ${doc.analysis.primaryIdentifierValue}) with ${metrics.pendingSteps.length} pending deadlines and ${metrics.activeIrsNotices.length} active IRS notice(s), and recommend the fastest sequence to clear critical exposure.`
                  )
                }
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 hover:text-blue-700 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
              >
                <MessageSquare className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Mitigate with AI</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
