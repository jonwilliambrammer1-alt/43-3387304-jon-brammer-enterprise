import React from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  FileText,
  Layers,
  MessageSquare,
  ShieldAlert,
} from 'lucide-react';
import { CorpusDomain, CorpusItem, CorpusPdfFile } from '../types';

interface MergedIntelligenceViewProps {
  pdfFiles: CorpusPdfFile[];
  corpusItems: CorpusItem[];
  onAskMergedAi: (prompt: string) => void;
  onNavigateLedger: (filter?: { issuer?: string; status?: string; domain?: CorpusDomain }) => void;
  onOpenPdfFile: (fileName: string, page?: number) => void;
  onNavigateCompliance: () => void;
}

const DOMAIN_ORDER: CorpusDomain[] = [
  'Entity & Tax Compliance',
  'Technology & AI',
  'Emergency & Command',
  'Leadership & Governance',
  'Safety & Corrections',
  'Legal & Law',
  'Communication & Media',
];

export const MergedIntelligenceView: React.FC<MergedIntelligenceViewProps> = ({
  pdfFiles,
  corpusItems,
  onAskMergedAi,
  onNavigateLedger,
  onOpenPdfFile,
  onNavigateCompliance,
}) => {
  const totalPages = pdfFiles.reduce((sum, f) => sum + f.pageCount, 0);
  const certItems = corpusItems.filter((i) => i.issuer !== 'IRS');
  const passedCount = certItems.filter((i) => i.status === 'Passed').length;
  const retakeItems = certItems.filter((i) => i.status === 'Needs Improvement');
  const totalHours = corpusItems.reduce((sum, i) => sum + i.clockHours, 0);
  const totalCeus = corpusItems.reduce((sum, i) => sum + i.ceus, 0);

  const domainSummaries = DOMAIN_ORDER.map((domain) => {
    const items = corpusItems.filter((i) => i.domain === domain);
    const hrs = items.reduce((s, i) => s + i.clockHours, 0);
    const ceus = items.reduce((s, i) => s + i.ceus, 0);
    const passed = items.filter((i) => i.status === 'Passed' || i.status === 'Active Notice').length;
    return { domain, count: items.length, hrs, ceus, passed, items };
  }).filter((d) => d.count > 0);

  const quickSyntheses = [
    {
      title: 'Synthesize Full Organizational & Credential Profile',
      description:
        'Combine EIN 43-3387304 (JON BRAMMER ENTERPRISE GOVERNMENT) with all 39 Edovo and CypherWorx certificates into one executive summary.',
      prompt:
        `Synthesize all ${pdfFiles.length} merged PDFs (${totalPages} pages) into a comprehensive executive profile for JON BRAMMER ENTERPRISE GOVERNMENT (EIN 43-3387304) and Jon William Brammer, grouping strengths, governance readiness, technical skills, and compliance gaps.`,
    },
    {
      title: 'Audit Cybersecurity & Data Safeguard Readiness',
      description:
        'Cross-reference IRS Publication 4557 EIN protection rules with Information Security Awareness (RAKK7UK) and Tech Savvy credentials.',
      prompt:
        'Cross-reference the IRS Publication 4557 EIN safeguarding requirements from CP575E with the Information Security Awareness (RAKK7UK), Beyond Email, and Computer Science certificates. What concrete data governance controls should we put in place?',
    },
    {
      title: 'Evaluate Emergency & Corrections Leadership Credentials',
      description:
        'Connect Executive ICS (N96L8TK), ICS-100 (PKK17UK), Robert’s Rules (EWT9VNK), and 5 Virtual Teams modules for institutional roles.',
      prompt:
        'Analyze how the Incident Command System (ICS-100 & Executive ICS), Robert’s Rules of Order, Train-the-Trainer, and Virtual Teams credentials position JON BRAMMER ENTERPRISE GOVERNMENT for public-sector or corrections consulting.',
    },
  ];

  return (
    <div className="mx-auto max-w-4xl px-4 py-6 space-y-8 sm:px-6">
      {/* Header */}
      <section className="space-y-4 border-b border-slate-200 pb-6">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
            <span>Unified Knowledge Base</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">{pdfFiles.length} PDFs merged</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">{totalPages} total pages</span>
            <span aria-hidden="true">·</span>
            <span>JON BRAMMER ENTERPRISE GOVERNMENT</span>
          </div>
          <h1 className="font-display text-2xl font-semibold tracking-tight text-slate-900">
            Merged Document &amp; Credential Intelligence
          </h1>
          <p className="text-sm leading-relaxed text-slate-600">
            All {pdfFiles.length} uploaded PDFs — IRS Notice CP575E, 12 Edovo course certificates, and 27 IACET-accredited CypherWorx training records — are indexed and active inside the running assistant.
          </p>
        </div>

        {/* 4-Column Tabular Metrics Strip */}
        <div className="grid grid-cols-1 divide-y divide-slate-200 overflow-hidden rounded-xl border border-slate-200 bg-white sm:grid-cols-2 sm:divide-y-0 sm:divide-x rtl:divide-x-reverse lg:grid-cols-4">
          <div className="p-4">
            <div className="text-xs text-slate-500">Merged PDF Corpus</div>
            <div className="mt-1 flex items-baseline gap-2">
              <span className="font-mono text-xl font-semibold tabular-nums text-slate-900">
                {pdfFiles.length}
              </span>
              <span className="text-xs text-slate-500">files · {totalPages} pages</span>
            </div>
          </div>

          <div className="p-4">
            <div className="text-xs text-slate-500">Training Credentials</div>
            <div className="mt-1 flex items-baseline gap-2">
              <span className="font-mono text-xl font-semibold tabular-nums text-slate-900">
                {passedCount}/{certItems.length}
              </span>
              <span className="text-xs text-slate-500">passed</span>
            </div>
          </div>

          <div className="p-4">
            <div className="text-xs text-slate-500">Accredited Hours &amp; CEUs</div>
            <div className="mt-1 flex items-baseline gap-2">
              <span className="font-mono text-xl font-semibold tabular-nums text-slate-900">
                {totalHours.toFixed(2)}
              </span>
              <span className="font-mono text-xs tabular-nums text-slate-500">
                hrs · {totalCeus.toFixed(2)} CEUs
              </span>
            </div>
          </div>

          <div className="p-4">
            <div className="text-xs text-slate-500">Federal EIN / Control</div>
            <div className="mt-1 flex items-baseline gap-2">
              <span className="font-mono text-base font-semibold tabular-nums text-slate-900">
                43-3387304
              </span>
              <span className="font-mono text-xs text-slate-500">JONB</span>
            </div>
          </div>
        </div>
      </section>

      {/* Cross-Document Action Alerts */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-base font-semibold text-slate-900">
            Cross-Document Priority Actions
          </h2>
          <span className="text-xs text-slate-500">Synthesized across IRS &amp; Edovo files</span>
        </div>

        <div className="divide-y divide-slate-200 overflow-hidden rounded-xl border border-slate-200 bg-white">
          <div className="flex flex-col gap-3 p-4 sm:flex-row sm:items-start sm:justify-between">
            <div className="space-y-1">
              <div className="inline-flex items-center gap-1.5 text-xs font-medium text-red-700">
                <ShieldAlert className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Entity tax status required</span>
              </div>
              <h3 className="font-display text-sm font-semibold text-slate-900">
                EIN 43-3387304 Requires Separate Tax-Exempt Filing (CP575E)
              </h3>
              <p className="text-xs leading-relaxed text-slate-600">
                JON BRAMMER ENTERPRISE GOVERNMENT must submit Form 1023, 1023-EZ, 1024, or 1024-A (or verify Section 115 government status) and file annual Form 990 series returns beginning Dec 09, 2026.
              </p>
            </div>
            <button
              type="button"
              onClick={onNavigateCompliance}
              className="inline-flex items-center gap-1.5 self-start rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 hover:text-blue-700 whitespace-nowrap shrink-0"
            >
              <span>View Roadmap</span>
              <ArrowRight className="h-3.5 w-3.5 rtl:rotate-180" aria-hidden="true" />
            </button>
          </div>

          <div className="flex flex-col gap-3 p-4 sm:flex-row sm:items-start sm:justify-between">
            <div className="space-y-1">
              <div className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-700">
                <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{retakeItems.length} courses incomplete</span>
              </div>
              <h3 className="font-display text-sm font-semibold text-slate-900">
                3 Edovo Legal Modules Marked &ldquo;Needs Improvement&rdquo;
              </h3>
              <p className="text-xs leading-relaxed text-slate-600">
                {retakeItems.map((i) => i.title).join(' · ')} (Jan 31, 2026). Completing these upgrades your Legal &amp; Law track to 100% Passed alongside Introduction to Legal Studies.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigateLedger({ status: 'Needs Improvement' })}
              className="inline-flex items-center gap-1.5 self-start rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 hover:text-blue-700 whitespace-nowrap shrink-0"
            >
              <span>Inspect Modules</span>
              <ArrowRight className="h-3.5 w-3.5 rtl:rotate-180" aria-hidden="true" />
            </button>
          </div>

          <div className="flex flex-col gap-3 p-4 sm:flex-row sm:items-start sm:justify-between">
            <div className="space-y-1">
              <div className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700">
                <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Verified credential base</span>
              </div>
              <h3 className="font-display text-sm font-semibold text-slate-900">
                {passedCount} Passed Certificates Across Tech, Safety, Command &amp; Governance
              </h3>
              <p className="text-xs leading-relaxed text-slate-600">
                Includes Python (Code Your Dreams), Intro to AI, CS Principles, ICS-100, Executive ICS, Robert&apos;s Rules of Order, Information Security Awareness, and 5 Virtual Teams modules.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigateLedger({ status: 'Passed' })}
              className="inline-flex items-center gap-1.5 self-start rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 hover:text-blue-700 whitespace-nowrap shrink-0"
            >
              <span>Browse Ledger</span>
              <ArrowRight className="h-3.5 w-3.5 rtl:rotate-180" aria-hidden="true" />
            </button>
          </div>
        </div>
      </section>

      {/* 7 Competency Pillars */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-base font-semibold text-slate-900">
            Competency Pillars Across Merged PDFs
          </h2>
          <button
            type="button"
            onClick={() => onNavigateLedger()}
            className="text-xs font-medium text-blue-700 hover:underline"
          >
            Open full {corpusItems.length}-record ledger
          </button>
        </div>

        <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
          <table className="w-full min-w-[540px] border-collapse text-start text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                <th className="px-4 py-2.5">Domain Pillar</th>
                <th className="px-4 py-2.5 text-end">Records</th>
                <th className="px-4 py-2.5 text-end">Clock Hrs</th>
                <th className="px-4 py-2.5 text-end">CEUs</th>
                <th className="px-4 py-2.5 text-end">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {domainSummaries.map((row) => (
                <tr key={row.domain} className="hover:bg-slate-50/80 transition-colors">
                  <td className="px-4 py-3">
                    <div className="font-medium text-slate-900">{row.domain}</div>
                    <div className="mt-0.5 truncate max-w-xs sm:max-w-md text-xs text-slate-500">
                      {row.items.slice(0, 3).map((i) => i.title).join(' · ')}
                      {row.items.length > 3 ? ` · +${row.items.length - 3} more` : ''}
                    </div>
                  </td>
                  <td className="px-4 py-3 text-end font-mono text-xs tabular-nums text-slate-700">
                    {row.count}
                  </td>
                  <td className="px-4 py-3 text-end font-mono text-xs tabular-nums text-slate-700">
                    {row.hrs > 0 ? row.hrs.toFixed(2) : '—'}
                  </td>
                  <td className="px-4 py-3 text-end font-mono text-xs tabular-nums text-slate-700">
                    {row.ceus > 0 ? row.ceus.toFixed(2) : '—'}
                  </td>
                  <td className="px-4 py-3 text-end">
                    <button
                      type="button"
                      onClick={() =>
                        onAskMergedAi(
                          `Summarize all records in the "${row.domain}" pillar across our merged PDFs and explain how they support JON BRAMMER ENTERPRISE GOVERNMENT.`
                        )
                      }
                      className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 hover:text-blue-700 whitespace-nowrap"
                    >
                      <Layers className="h-3 w-3" aria-hidden="true" />
                      <span>Synthesize</span>
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Quick Multi-PDF Intelligence Briefings */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-base font-semibold text-slate-900">
            Run Cross-Document Intelligence
          </h2>
          <button
            type="button"
            onClick={() => onOpenPdfFile('CP_575_E__1__2fbcd836.pdf', 1)}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-900"
          >
            <FileText className="h-3.5 w-3.5" aria-hidden="true" />
            <span>View IRS CP575E</span>
          </button>
        </div>

        <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
          {quickSyntheses.map((item) => (
            <button
              key={item.title}
              type="button"
              onClick={() => onAskMergedAi(item.prompt)}
              className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-4 text-start transition-colors hover:border-blue-600 hover:bg-blue-50/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
            >
              <div className="space-y-1.5">
                <h3 className="font-display text-sm font-semibold text-slate-900">
                  {item.title}
                </h3>
                <p className="text-xs leading-relaxed text-slate-600">{item.description}</p>
              </div>
              <div className="mt-4 inline-flex items-center gap-1.5 text-xs font-medium text-blue-700">
                <MessageSquare className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Ask Merged AI</span>
              </div>
            </button>
          ))}
        </div>
      </section>
    </div>
  );
};
