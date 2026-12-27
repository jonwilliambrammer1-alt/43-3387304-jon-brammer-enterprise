import {
  CorpusItem,
  CorpusPdfFile,
  DocumentRecord,
  ReferencedForm,
  RiskFlag,
  RoadmapStep,
  StrategicDirective,
} from '../types';

export interface ComplianceRiskMetrics {
  totalScore: number;
  deadlineRiskPoints: number;
  irsNoticeRiskPoints: number;
  totalSteps: number;
  pendingSteps: RoadmapStep[];
  pendingHighCount: number;
  pendingMediumCount: number;
  pendingStandardCount: number;
  activeIrsNotices: CorpusItem[];
  unresolvedTaxDirectives: StrategicDirective[];
  criticalFlagCount: number;
  warningFlagCount: number;
  tierLabel: 'Critical Risk' | 'Moderate Risk' | 'Low Risk';
}

export function computeComplianceRiskMetrics(
  doc: DocumentRecord,
  completedIds: Record<string, boolean>,
  corpusItems: CorpusItem[],
  directives: StrategicDirective[]
): ComplianceRiskMetrics {
  const steps = doc.roadmap;
  const priorityWeight = (p: 'high' | 'medium' | 'standard') =>
    p === 'high' ? 3 : p === 'medium' ? 2 : 1;

  const pendingSteps = steps.filter((step) => !completedIds[step.id]);
  const totalDeadlineWeight = steps.reduce(
    (sum, step) => sum + priorityWeight(step.priority),
    0
  );
  const pendingDeadlineWeight = pendingSteps.reduce(
    (sum, step) => sum + priorityWeight(step.priority),
    0
  );

  const deadlineRiskPoints =
    totalDeadlineWeight > 0
      ? Math.round((pendingDeadlineWeight / totalDeadlineWeight) * 50)
      : 0;

  const pendingHighCount = pendingSteps.filter((s) => s.priority === 'high').length;
  const pendingMediumCount = pendingSteps.filter((s) => s.priority === 'medium').length;
  const pendingStandardCount = pendingSteps.filter((s) => s.priority === 'standard').length;

  const activeIrsNotices = corpusItems.filter(
    (item) => item.issuer === 'IRS' && item.status === 'Active Notice'
  );

  const unresolvedTaxDirectives = directives.filter(
    (d) =>
      !d.completed &&
      (d.category.toLowerCase().includes('tax') ||
        d.category.toLowerCase().includes('entity') ||
        d.sourceCitations.toUpperCase().includes('CP_575') ||
        d.title.toLowerCase().includes('form 990') ||
        d.title.toLowerCase().includes('tax-exempt'))
  );

  const pendingRatio = steps.length > 0 ? pendingSteps.length / steps.length : 1;
  const criticalFlagCount = doc.analysis.riskFlags.filter(
    (f) => f.severity === 'critical'
  ).length;
  const warningFlagCount = doc.analysis.riskFlags.filter(
    (f) => f.severity === 'warning'
  ).length;

  const flagRawPoints = doc.analysis.riskFlags.reduce((sum, f) => {
    if (f.severity === 'critical') return sum + 10;
    if (f.severity === 'warning') return sum + 7;
    return sum + 2;
  }, 0);

  const scaledFlagPoints = Math.round(flagRawPoints * (0.15 + 0.85 * pendingRatio));

  const noticeBasePoints =
    activeIrsNotices.length > 0
      ? unresolvedTaxDirectives.length === 0 && pendingHighCount === 0
        ? 4
        : Math.min(18, activeIrsNotices.length * 14)
      : 0;

  const directivePoints = Math.min(12, unresolvedTaxDirectives.length * 6);

  const irsNoticeRiskPoints = Math.min(
    50,
    noticeBasePoints + directivePoints + scaledFlagPoints
  );

  const totalScore = Math.max(0, Math.min(100, deadlineRiskPoints + irsNoticeRiskPoints));
  const tierLabel =
    totalScore >= 65
      ? 'Critical Risk'
      : totalScore >= 35
      ? 'Moderate Risk'
      : 'Low Risk';

  return {
    totalScore,
    deadlineRiskPoints,
    irsNoticeRiskPoints,
    totalSteps: steps.length,
    pendingSteps,
    pendingHighCount,
    pendingMediumCount,
    pendingStandardCount,
    activeIrsNotices,
    unresolvedTaxDirectives,
    criticalFlagCount,
    warningFlagCount,
    tierLabel,
  };
}

export function filterAndSortRiskFlags(
  flags: RiskFlag[],
  filter: 'all' | 'critical-warning' | 'critical' | 'warning' | 'info',
  sort: 'severity' | 'title'
): RiskFlag[] {
  const severityOrder = { critical: 3, warning: 2, info: 1 };
  const list = flags.filter((flag) => {
    if (filter === 'critical-warning') {
      return flag.severity === 'critical' || flag.severity === 'warning';
    }
    if (filter !== 'all' && flag.severity !== filter) return false;
    return true;
  });
  return [...list].sort((a, b) => {
    if (sort === 'title') return a.title.localeCompare(b.title);
    return severityOrder[b.severity] - severityOrder[a.severity];
  });
}

export function filterAndSortReferencedForms(
  forms: ReferencedForm[],
  filter: 'all' | 'immediate' | 'annual' | 'reference',
  sort: 'urgency' | 'code'
): ReferencedForm[] {
  const urgencyOrder = { immediate: 3, annual: 2, reference: 1 };
  const list = forms.filter((form) => {
    if (filter !== 'all' && form.urgency !== filter) return false;
    return true;
  });
  return [...list].sort((a, b) => {
    if (sort === 'code') return a.code.localeCompare(b.code);
    return urgencyOrder[b.urgency] - urgencyOrder[a.urgency];
  });
}

export function computeCorpusTotals(
  pdfFiles: CorpusPdfFile[],
  corpusItems: CorpusItem[]
) {
  const totalFiles = pdfFiles.length;
  const totalPages = pdfFiles.reduce((sum, f) => sum + f.pageCount, 0);
  const certItems = corpusItems.filter((i) => i.issuer !== 'IRS');
  const passedCount = certItems.filter((i) => i.status === 'Passed').length;
  const retakeCount = certItems.filter((i) => i.status === 'Needs Improvement').length;
  const totalClockHours = corpusItems.reduce((sum, i) => sum + i.clockHours, 0);
  const totalCeus = corpusItems.reduce((sum, i) => sum + i.ceus, 0);
  return {
    totalFiles,
    totalPages,
    totalCerts: certItems.length,
    passedCount,
    retakeCount,
    totalClockHours: totalClockHours.toFixed(2),
    totalCeus: totalCeus.toFixed(2),
  };
}
