import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowUp,
  BookOpen,
  Check,
  CheckCircle2,
  Compass,
  Copy,
  Download,
  ExternalLink,
  FileText,
  Globe,
  Languages,
  Layers,
  Loader2,
  Radio,
  RefreshCw,
  RotateCcw,
  Scale,
  Shield,
  ShieldAlert,
  Wrench,
} from 'lucide-react';
import {
  ActiveCommOverrideState,
  CognitiveTurn,
  DecisionVerdict,
  IntelligenceArtifact,
  StrategicDirective,
  UnifiedApiHubSnapshot,
  UnLanguageCode,
} from '../types';
import { PUBLIC_IC_TRADECRAFT_SECTIONS } from '../data/icTradecraftDoctrine';
import {
  OpenFemaDisasterRecord,
  PUBLIC_FEMA_DOCTRINE_SECTIONS,
} from '../data/femaDoctrine';
import {
  DojPublicRelease,
  PUBLIC_DOJ_CJIS_SECTIONS,
} from '../data/dojCjisDoctrine';
import {
  FCC_TECHNIQUE_CATEGORIES,
  FccPublicRelease,
  FccTechniqueCategory,
  filterFccTechniques,
  PUBLIC_FCC_DOCTRINE_SECTIONS,
} from '../data/fccDoctrine';
import { CORPUS_STATS } from '../data/mergedCorpus';
import { getUnLanguageMeta, UiDictionary, UN_LANGUAGES } from '../data/unLocalization';
import { MarkdownRenderer } from './MarkdownRenderer';

interface CommandCoreViewProps {
  totalFiles: number;
  totalPages: number | null;
  turns: CognitiveTurn[];
  directives: StrategicDirective[];
  decisions: DecisionVerdict[];
  artifacts: IntelligenceArtifact[];
  isReasoning: boolean;
  enableSearchGrounding: boolean;
  enableIcTradecraft: boolean;
  enableFemaDoctrine: boolean;
  enableDojCjis: boolean;
  enableFccDoctrine: boolean;
  enableUnDrafting: boolean;
  activeLanguage: UnLanguageCode;
  ui: UiDictionary;
  onToggleSearchGrounding: () => void;
  onToggleIcTradecraft: () => void;
  onToggleFemaDoctrine: () => void;
  onToggleDojCjis: () => void;
  onToggleFccDoctrine: () => void;
  onToggleUnDrafting: () => void;
  onExecuteCommand: (commandText: string) => Promise<void>;
  onRunUnifiedSynthesis: (options?: {
    prompt?: string;
    state?: string;
    dojKeyword?: string;
  }) => Promise<void>;
  onResetSession: () => void;
  onToggleDirective: (id: string) => void;
  onTranslateArtifact: (artifactId: string, targetLanguage: UnLanguageCode) => Promise<void>;
  onOpenNeuralComm?: () => void;
  activeCommOverride?: ActiveCommOverrideState | null;
  onClearCommOverride?: () => void;
}

const AUTONOMOUS_OPERATIONS = [
  {
    title: 'Synthesize Unified Entity & Credential Brain',
    description:
      `Audit all ${CORPUS_STATS.totalPages} combined pages (CP575E + ${CORPUS_STATS.totalCerts} certificates), record priority directives, and summarize institutional capacity.`,
    command:
      `Analyze our entire combined ${CORPUS_STATS.totalPages}-page Master PDF (${CORPUS_STATS.totalFiles} files) across IRS Notice CP575E and all ${CORPUS_STATS.totalCerts} Edovo and CypherWorx certificates. Record the top strategic directives into working memory and summarize our unified organizational capabilities.`,
  },
  {
    title: 'Apply Public IC Tradecraft & Security Baseline',
    description:
      'Audit EIN 43-3387304, Pub 4557, and InfoSec (RAKK7UK) against unclassified ODNI ICD 203, AI Ethics, and NIST Zero Trust controls.',
    command:
      `Audit our combined ${CORPUS_STATS.totalPages}-page Master PDF using the attached unclassified public IC Tradecraft (ICD 203), ODNI AI Ethics Framework, and NIST SP 800-53 / Zero Trust security baseline. Cross-map these controls to IRS Publication 4557, Information Security Awareness (RAKK7UK), and Executive ICS (N96L8TK), record concrete security directives, and log a formal readiness verdict with an explicit confidence level.`,
  },
  {
    title: 'Research Public CIA.gov & ODNI AI Practices',
    description:
      'Query public CIA.gov and ODNI.gov sources via Web Grounding to learn how unclassified IC AI tools synthesize open-source intelligence.',
    command:
      'Using live public web search on cia.gov and odni.gov, summarize what the Central Intelligence Agency (Langley, Virginia) publicly documents about its Open Source Enterprise, unclassified AI adoption, ODNI AI Ethics Framework, and analytic tradecraft—and extract concrete practices JB-EG Core should adopt.',
  },
  {
    title: 'Query OpenFEMA & Learn FEMA NIMS Doctrine',
    description:
      'Pull live Texas (Region 6) disaster declarations via OpenFEMA v2 and align Executive ICS (N96L8TK) & ICS-100 (PKK17UK) to NIMS.',
    command:
      'Query live OpenFEMA v2 DisasterDeclarationsSummaries for Texas ("TX") and check public fema.gov NIMS, National Preparedness Goal, and Stafford Act Whole Community guidelines. Cross-map these to our Executive ICS (N96L8TK), ICS-100 (PKK17UK), Safety Program (A8PMDZK), and EIN 43-3387304, and record concrete readiness directives.',
  },
  {
    title: 'Evaluate FEMA Grant & TX Response Readiness',
    description:
      'Score JON BRAMMER ENTERPRISE GOVERNMENT eligibility for FEMA Public Assistance, BRIC, or nonprofit preparedness grants.',
    command:
      `Query live OpenFEMA declarations for TX and evaluate JON BRAMMER ENTERPRISE GOVERNMENT readiness to participate in FEMA Region 6 / Texas TDEM emergency coordination or FEMA Nonprofit / Public Assistance grant programs given our CP575E notice (EIN 43-3387304, Form 1023/1023-EZ pending) and ${CORPUS_STATS.totalHours} IACET hours. Log a formal ICD 203 Decision Verdict.`,
  },
  {
    title: 'Audit Public DOJ / FBI CJIS Security Baseline',
    description:
      'Align RAKK7UK, Pub 4557, and LDN368K with public CJIS NIST SP 800-53 controls, AI isolation boundaries, and TX DPS CSA oversight.',
    command:
      `Audit our combined ${CORPUS_STATS.totalPages}-page Master PDF against the unclassified public U.S. Department of Justice (DOJ) & FBI CJIS Security Policy baseline (NIST SP 800-53, Boundary Rule/AI isolation, IAM/MFA, FIPS 256-bit encryption, and Texas DPS CSA Security Addendum governance). Cross-map these controls to Information Security Awareness (RAKK7UK), Interviewing Skills: Federal Laws (LDN368K), Train-the-Trainer Corrections (MDP68HK), IRS Publication 4557, and the 3 incomplete Edovo criminal justice modules, and record concrete remediation directives.`,
  },
  {
    title: 'Query Live DOJ Open Data & Law Readiness',
    description:
      'Pull real-time justice.gov Open Data releases and log an ICD 203 readiness verdict for Texas justice-sector partnerships.',
    command:
      'Query live public DOJ Open Data releases via `query_doj_public_releases` (including cyber, grants, or Texas actions), evaluate JON BRAMMER ENTERPRISE GOVERNMENT readiness for corrections/law-enforcement training partnerships under TX DPS governance, and log a formal ICD 203 Decision Verdict.',
  },
  {
    title: 'Apply FCC Communication Strategy & Techniques',
    description:
      'Audit JDHDD0K, 55DLE9K, KD5KVDK, 9FR4VNK, and 22882XK against FCC plain-language, accessibility, WEA/EAS 5-element alerting, and Part 15/90/97 boundaries.',
    command:
      'Audit our communications posture and combined Master PDF against the attached unclassified public Federal Communications Commission (FCC) communication strategy and techniques (Plain Writing Act inverted-pyramid, 47 CFR Part 79/Section 508 accessibility & transcript parity, multilingual reach, 5-element WEA/EAS alerting, redundant multi-channel cascade, verified sender identity, and Part 15/90/97 spectrum boundaries). Cross-map to JDHDD0K, 55DLE9K, KD5KVDK, K72KDKK, 9FR4VNK, 22882XK, N96L8TK, PKK17UK, and RAKK7UK, and record concrete communication directives.',
  },
  {
    title: 'Query Live FCC Filings & Spectrum Brief',
    description:
      'Pull newest Federal Register FCC rules, proposed rules, and notices, separating open comment items from final mandates.',
    command:
      'Query live public FCC Federal Register filings via `query_fcc_public_releases`, separate Proposed Rules from Final Rules and Notices, and publish a plain-language executive summary highlighting emergency communications, spectrum, or accessibility impacts relevant to JON BRAMMER ENTERPRISE GOVERNMENT (EIN 43-3387304).',
  },
  {
    title: 'Author Sovereign Operating Charter & Security SOP',
    description:
      'Publish a unified institutional charter merging Robert’s Rules, Executive ICS, Safety, Pub 4557, and NIST Zero Trust safeguards.',
    command:
      'Publish an institutional artifact titled "JON BRAMMER ENTERPRISE GOVERNMENT — Unified Operating Charter & Security SOP" integrating our CP575E entity authority, Robert’s Rules of Order (EWT9VNK), Executive ICS (N96L8TK), Safety Program (A8PMDZK), Information Security Awareness (RAKK7UK), Pub 4557, and unclassified NIST/ODNI governance controls.',
  },
];

export const CommandCoreView: React.FC<CommandCoreViewProps> = ({
  totalFiles,
  totalPages,
  turns,
  directives,
  decisions,
  artifacts,
  isReasoning,
  enableSearchGrounding,
  enableIcTradecraft,
  enableFemaDoctrine,
  enableDojCjis,
  enableFccDoctrine,
  enableUnDrafting,
  activeLanguage,
  ui,
  onToggleSearchGrounding,
  onToggleIcTradecraft,
  onToggleFemaDoctrine,
  onToggleDojCjis,
  onToggleFccDoctrine,
  onToggleUnDrafting,
  onExecuteCommand,
  onRunUnifiedSynthesis,
  onResetSession,
  onToggleDirective,
  onTranslateArtifact,
  onOpenNeuralComm,
  activeCommOverride = null,
  onClearCommOverride,
}) => {
  const [input, setInput] = useState('');
  const [memoryTab, setMemoryTab] = useState<
    'directives' | 'decisions' | 'artifacts' | 'doctrine' | 'fema' | 'doj' | 'fcc' | 'apis'
  >('directives');
  const [scenarioInput, setScenarioInput] = useState('');
  const [copiedArtifactId, setCopiedArtifactId] = useState<string | null>(null);
  const [translatingArtifactId, setTranslatingArtifactId] = useState<string | null>(null);
  const [artifactTranslateTarget, setArtifactTranslateTarget] = useState<
    Record<string, UnLanguageCode>
  >({});
  const [translateError, setTranslateError] = useState<string | null>(null);
  const [femaStateFilter, setFemaStateFilter] = useState<string>('TX');
  const [femaDisasters, setFemaDisasters] = useState<OpenFemaDisasterRecord[]>([]);
  const [isLoadingFema, setIsLoadingFema] = useState<boolean>(false);
  const [femaError, setFemaError] = useState<string | null>(null);
  const [dojKeyword, setDojKeyword] = useState<string>('');
  const [dojReleases, setDojReleases] = useState<DojPublicRelease[]>([]);
  const [isLoadingDoj, setIsLoadingDoj] = useState<boolean>(false);
  const [dojError, setDojError] = useState<string | null>(null);
  const [fccKeyword, setFccKeyword] = useState<string>('');
  const [fccReleases, setFccReleases] = useState<FccPublicRelease[]>([]);
  const [isLoadingFcc, setIsLoadingFcc] = useState<boolean>(false);
  const [fccError, setFccError] = useState<string | null>(null);
  const [fccTechCategory, setFccTechCategory] = useState<FccTechniqueCategory | 'all'>('all');
  const [unifiedHub, setUnifiedHub] = useState<UnifiedApiHubSnapshot | null>(null);
  const [isLoadingHub, setIsLoadingHub] = useState<boolean>(false);
  const [hubError, setHubError] = useState<string | null>(null);
  const [unifiedPrompt, setUnifiedPrompt] = useState<string>('');
  const streamEndRef = useRef<HTMLDivElement | null>(null);

  const loadLiveFemaDisasters = async (stateCode: string) => {
    setIsLoadingFema(true);
    setFemaError(null);
    try {
      const resp = await fetch(
        `/api/fema/disasters?state=${encodeURIComponent(stateCode)}&limit=6`
      );
      const data = await resp.json();
      if (!resp.ok) {
        throw new Error(data.error || 'Failed to load OpenFEMA records.');
      }
      setFemaDisasters(Array.isArray(data.records) ? data.records : []);
    } catch (err) {
      setFemaError(err instanceof Error ? err.message : 'Unable to fetch OpenFEMA feed.');
    } finally {
      setIsLoadingFema(false);
    }
  };

  const loadLiveDojReleases = async (keywordFilter: string) => {
    setIsLoadingDoj(true);
    setDojError(null);
    try {
      const params = new URLSearchParams({ limit: '6' });
      if (keywordFilter.trim()) {
        params.set('keyword', keywordFilter.trim());
      }
      const resp = await fetch(`/api/doj/releases?${params.toString()}`);
      const data = await resp.json();
      if (!resp.ok) {
        throw new Error(data.error || 'Failed to load DOJ Open Data releases.');
      }
      setDojReleases(Array.isArray(data.records) ? data.records : []);
    } catch (err) {
      setDojError(err instanceof Error ? err.message : 'Unable to fetch public DOJ Open Data feed.');
    } finally {
      setIsLoadingDoj(false);
    }
  };

  const loadUnifiedHub = async () => {
    setIsLoadingHub(true);
    setHubError(null);
    try {
      const resp = await fetch('/api/unified/hub');
      const data = await resp.json();
      if (!resp.ok) {
        throw new Error(data.error || 'Failed to load Unified API Hub.');
      }
      setUnifiedHub(data as UnifiedApiHubSnapshot);
    } catch (err) {
      setHubError(err instanceof Error ? err.message : 'Unable to reach Unified API Hub.');
    } finally {
      setIsLoadingHub(false);
    }
  };

  const loadLiveFccReleases = async (keywordFilter: string) => {
    setIsLoadingFcc(true);
    setFccError(null);
    try {
      const params = new URLSearchParams({ limit: '6' });
      if (keywordFilter.trim()) {
        params.set('keyword', keywordFilter.trim());
      }
      const resp = await fetch(`/api/fcc/releases?${params.toString()}`);
      const data = await resp.json();
      if (!resp.ok) {
        throw new Error(data.error || 'Failed to load FCC Federal Register feed.');
      }
      setFccReleases(Array.isArray(data.records) ? data.records : []);
    } catch (err) {
      setFccError(
        err instanceof Error ? err.message : 'Unable to fetch public FCC Federal Register feed.'
      );
    } finally {
      setIsLoadingFcc(false);
    }
  };

  useEffect(() => {
    if (memoryTab === 'fema' && femaDisasters.length === 0 && !isLoadingFema && !femaError) {
      void loadLiveFemaDisasters(femaStateFilter);
    }
  }, [memoryTab, femaStateFilter, femaDisasters.length, isLoadingFema, femaError]);

  useEffect(() => {
    if (memoryTab === 'doj' && dojReleases.length === 0 && !isLoadingDoj && !dojError) {
      void loadLiveDojReleases(dojKeyword);
    }
  }, [memoryTab, dojKeyword, dojReleases.length, isLoadingDoj, dojError]);

  useEffect(() => {
    if (memoryTab === 'fcc' && fccReleases.length === 0 && !isLoadingFcc && !fccError) {
      void loadLiveFccReleases(fccKeyword);
    }
  }, [memoryTab, fccKeyword, fccReleases.length, isLoadingFcc, fccError]);

  useEffect(() => {
    if (memoryTab === 'apis' && !unifiedHub && !isLoadingHub && !hubError) {
      void loadUnifiedHub();
    }
  }, [memoryTab, unifiedHub, isLoadingHub, hubError]);

  useEffect(() => {
    streamEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [turns, isReasoning]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = input.trim();
    if (!trimmed || isReasoning) return;
    setInput('');
    await onExecuteCommand(trimmed);
  };

  const handleEvaluateScenario = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = scenarioInput.trim();
    if (!trimmed || isReasoning) return;
    setScenarioInput('');
    setMemoryTab('decisions');
    await onExecuteCommand(
      `Evaluate this operational or strategic scenario against our combined Master PDF using public ICD 203 analytic standards and log a formal decision verdict: "${trimmed}"`
    );
  };

  const handleCopyArtifact = async (artifact: IntelligenceArtifact) => {
    try {
      await navigator.clipboard.writeText(artifact.content);
      setCopiedArtifactId(artifact.id);
      setTimeout(() => setCopiedArtifactId(null), 1600);
    } catch {
      // Clipboard write may be restricted by iframe permissions
    }
  };

  const handleDownloadArtifact = (artifact: IntelligenceArtifact) => {
    const blob = new Blob([artifact.content], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${artifact.title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.md`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const handleTriggerArtifactTranslation = async (artifact: IntelligenceArtifact) => {
    const targetLang = artifactTranslateTarget[artifact.id] ?? activeLanguage;
    setTranslatingArtifactId(artifact.id);
    setTranslateError(null);
    try {
      await onTranslateArtifact(artifact.id, targetLang);
    } catch (err) {
      setTranslateError(err instanceof Error ? err.message : 'Unable to translate artifact.');
    } finally {
      setTranslatingArtifactId(null);
    }
  };

  return (
    <div className="flex min-h-full flex-col lg:h-full lg:min-h-0 lg:flex-row">
      {/* Left/Center: Cognitive Engine & Reasoning Stream */}
      <div className="flex min-w-0 flex-1 flex-col bg-slate-50 lg:min-h-0">
        {/* Core Status Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-white px-4 py-4 sm:px-6">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
              <span>JB-EG Core</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">{totalFiles} PDFs</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">
                {totalPages ? `${totalPages} pp` : 'Master PDF'}
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">EIN 43-3387304</span>
            </div>
            <h1 className="mt-0.5 font-display text-xl font-semibold tracking-tight text-slate-900">
              {ui.coreTitle}
            </h1>
          </div>

          <div className="flex min-w-0 max-w-full flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onToggleIcTradecraft}
              aria-pressed={enableIcTradecraft}
              title="Attach unclassified public CIA.gov, ODNI ICD 203, ODNI AI Ethics & NIST federal security standards"
              className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                enableIcTradecraft
                  ? 'border-blue-700 bg-blue-50 text-blue-800'
                  : 'border-slate-200 bg-white text-slate-600 hover:text-slate-900'
              }`}
            >
              <Shield className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{ui.icTradecraft}</span>
            </button>

            <button
              type="button"
              onClick={onToggleFemaDoctrine}
              aria-pressed={enableFemaDoctrine}
              title={ui.femaDoctrineTitle}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                enableFemaDoctrine
                  ? 'border-blue-700 bg-blue-50 text-blue-800'
                  : 'border-slate-200 bg-white text-slate-600 hover:text-slate-900'
              }`}
            >
              <Compass className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{ui.femaDoctrine}</span>
            </button>

            <button
              type="button"
              onClick={onToggleDojCjis}
              aria-pressed={enableDojCjis}
              title={ui.dojCjisTitle}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                enableDojCjis
                  ? 'border-blue-700 bg-blue-50 text-blue-800'
                  : 'border-slate-200 bg-white text-slate-600 hover:text-slate-900'
              }`}
            >
              <Scale className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{ui.dojCjis}</span>
            </button>

            <button
              type="button"
              onClick={onToggleFccDoctrine}
              aria-pressed={enableFccDoctrine}
              title={ui.fccDoctrineTitle}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                enableFccDoctrine
                  ? 'border-blue-700 bg-blue-50 text-blue-800'
                  : 'border-slate-200 bg-white text-slate-600 hover:text-slate-900'
              }`}
            >
              <Radio className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{ui.fccDoctrine}</span>
            </button>

            <button
              type="button"
              onClick={onToggleUnDrafting}
              aria-pressed={enableUnDrafting}
              title={ui.unDraftingTitle}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                enableUnDrafting
                  ? 'border-blue-700 bg-blue-50 text-blue-800'
                  : 'border-slate-200 bg-white text-slate-600 hover:text-slate-900'
              }`}
            >
              <BookOpen className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{ui.unDrafting}</span>
            </button>

            <button
              type="button"
              onClick={onToggleSearchGrounding}
              aria-pressed={enableSearchGrounding}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                enableSearchGrounding
                  ? 'border-blue-700 bg-blue-50 text-blue-800'
                  : 'border-slate-200 bg-white text-slate-600 hover:text-slate-900'
              }`}
            >
              <Globe className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{ui.webGrounding}</span>
            </button>

            {turns.length > 0 && (
              <button
                type="button"
                onClick={onResetSession}
                disabled={isReasoning}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50 hover:text-slate-900 disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{ui.clearFeed}</span>
              </button>
            )}
          </div>
        </div>

        {activeCommOverride?.active && (
          <div
            data-testid="core-active-override-banner"
            className="flex flex-wrap items-center justify-between gap-3 border-b border-amber-200 bg-amber-50/80 px-4 py-2.5 text-xs text-amber-950 sm:px-6"
          >
            <div className="flex min-w-0 items-center gap-2">
              <ShieldAlert className="h-4 w-4 shrink-0 text-amber-700" aria-hidden="true" />
              <span className="font-semibold whitespace-nowrap shrink-0">
                Override Active ({activeCommOverride.target}):
              </span>
              <span className="truncate">{activeCommOverride.reason}</span>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {onOpenNeuralComm && (
                <button
                  type="button"
                  onClick={onOpenNeuralComm}
                  className="rounded-md border border-amber-300 bg-white px-2.5 py-1 text-[11px] font-medium text-amber-900 hover:bg-amber-100 whitespace-nowrap shrink-0"
                >
                  Open Neural GovComm
                </button>
              )}
              {onClearCommOverride && (
                <button
                  type="button"
                  onClick={onClearCommOverride}
                  className="rounded-md border border-amber-300 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
                >
                  Return to Nominal
                </button>
              )}
            </div>
          </div>
        )}

        {/* Reasoning Feed / Operations */}
        <div className="px-4 py-5 space-y-5 sm:px-6 lg:flex-1 lg:overflow-y-auto">
          {turns.length === 0 ? (
            <div className="mx-auto max-w-3xl space-y-6 py-2">
              <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs font-medium text-blue-700">
                    <Layers className="h-4 w-4" aria-hidden="true" />
                    <span>{ui.unifiedBrainTitle}</span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={isReasoning}
                      onClick={() => onRunUnifiedSynthesis({ state: femaStateFilter, dojKeyword })}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1 text-xs font-medium text-slate-800 transition-colors hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap shrink-0"
                    >
                      <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Run Combined API Synthesis</span>
                    </button>
                    {onOpenNeuralComm && (
                      <button
                        type="button"
                        onClick={onOpenNeuralComm}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-blue-700 bg-blue-50 px-3 py-1 text-xs font-medium text-blue-800 transition-colors hover:bg-blue-100 whitespace-nowrap shrink-0"
                      >
                        <Radio className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>{ui.subNeuralComm} (Gov-Only)</span>
                      </button>
                    )}
                  </div>
                </div>
                <p className="text-sm leading-relaxed text-slate-700">
                  All <span className="font-mono font-semibold tabular-nums">{totalFiles}</span> uploaded PDFs are combined into a continuous{' '}
                  <span className="font-mono font-semibold tabular-nums">{totalPages ?? CORPUS_STATS.totalPages}-page</span> Master PDF inside Gemini 4 Hydrogen&apos;s autonomous reasoning loop.
                  {enableIcTradecraft && (
                    <>
                      {' '}Unclassified public <span className="font-medium text-slate-900">CIA.gov, ODNI ICD 203, ODNI AI Ethics, and NIST SP 800-53 / Zero Trust</span> frameworks are attached to enforce explicit confidence ratings, source separation, and security controls.
                    </>
                  )}
                  {enableFemaDoctrine && (
                    <>
                      {' '}Public <span className="font-medium text-slate-900">FEMA NIMS/ICS, National Preparedness Goal, and live OpenFEMA v2</span> data streams are connected.
                    </>
                  )}
                  {enableDojCjis && (
                    <>
                      {' '}Public <span className="font-medium text-slate-900">DOJ / FBI CJIS NIST SP 800-53 controls and live justice.gov Open Data</span> streams are attached.
                    </>
                  )}
                  {enableFccDoctrine && (
                    <>
                      {' '}Public <span className="font-medium text-slate-900">FCC communication strategy, plain-language &amp; PSHSB alerting techniques, and Federal Register FCC</span> filings are active.
                    </>
                  )}
                  {enableUnDrafting && (
                    <>
                      {' '}Public <span className="font-medium text-slate-900">UNESCO AI Ethics, Global Digital Compact, UN DPO, UNODC, and SDG</span> standards apply strictly when publishing formal documents.
                    </>
                  )}
                </p>
              </div>

              <div className="space-y-2.5">
                <h2 className="font-display text-sm font-semibold text-slate-900">
                  {ui.autonomousOpsHeading}
                </h2>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  {AUTONOMOUS_OPERATIONS.map((op) => (
                    <button
                      key={op.title}
                      type="button"
                      disabled={isReasoning}
                      onClick={() => onExecuteCommand(op.command)}
                      className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-4 text-start transition-colors hover:border-blue-600 hover:bg-blue-50/30 disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
                    >
                      <div className="space-y-1.5">
                        <h3 className="font-display text-sm font-semibold text-slate-900">
                          {op.title}
                        </h3>
                        <p className="text-xs leading-relaxed text-slate-600">{op.description}</p>
                      </div>
                      <span className="mt-3 text-xs font-medium text-blue-700">
                        {ui.executeOp}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          ) : (
            <div className="mx-auto max-w-3xl space-y-5">
              {turns.map((turn) => (
                <div
                  key={turn.id}
                  className={`flex flex-col ${
                    turn.role === 'user' ? 'items-end' : 'items-start'
                  }`}
                >
                  <div className="mb-1 flex items-center gap-2 text-[11px] text-slate-500">
                    <span>
                      {turn.role === 'user' ? ui.executiveCommand : 'JB-EG Core'}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">{turn.timestamp}</span>
                  </div>

                  {turn.role === 'user' ? (
                    <div className="max-w-[90%] rounded-xl bg-slate-900 px-4 py-2.5 text-sm leading-relaxed text-white">
                      {turn.content}
                    </div>
                  ) : turn.isError ? (
                    <div
                      role="alert"
                      className="flex w-full items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
                    >
                      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" aria-hidden="true" />
                      <span>{turn.content}</span>
                    </div>
                  ) : (
                    <div className="w-full rounded-xl border border-slate-200 bg-white p-5 space-y-4">
                      {turn.actionsExecuted && turn.actionsExecuted.length > 0 && (
                        <div className="border-b border-slate-100 pb-3 space-y-1.5">
                          <div className="flex items-center gap-1.5 text-[11px] font-medium text-slate-500">
                            <Wrench className="h-3 w-3" aria-hidden="true" />
                            <span>Autonomous State Updates</span>
                          </div>
                          <div className="space-y-1">
                            {turn.actionsExecuted.map((act, idx) => (
                              <div
                                key={idx}
                                className="flex items-center gap-2 text-xs text-slate-700"
                              >
                                <span className="font-mono font-medium text-blue-700">
                                  {act.tool}:
                                </span>
                                <span className="truncate">{act.summary}</span>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}

                      <MarkdownRenderer content={turn.content} />

                      {turn.groundingSources && turn.groundingSources.length > 0 && (
                        <div className="border-t border-slate-100 pt-3">
                          <div className="mb-1.5 text-[11px] font-medium text-slate-500">
                            External Verification Sources
                          </div>
                          <ul className="space-y-1">
                            {turn.groundingSources.slice(0, 5).map((source, idx) => (
                              <li key={idx}>
                                <a
                                  href={source.uri}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex max-w-full items-center gap-1.5 text-xs text-blue-700 hover:underline"
                                >
                                  <ExternalLink className="h-3 w-3 shrink-0" aria-hidden="true" />
                                  <span className="truncate">{source.title}</span>
                                </a>
                              </li>
                            ))}
                          </ul>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              ))}

              {isReasoning && (
                <div className="flex items-center gap-2.5 rounded-xl border border-slate-200 bg-white px-4 py-3 text-xs text-slate-600">
                  <Loader2 className="h-4 w-4 animate-spin text-blue-700" aria-hidden="true" />
                  <span>{ui.reasoningStatus}</span>
                </div>
              )}

              <div ref={streamEndRef} />
            </div>
          )}
        </div>

        {/* Command Bar */}
        <form onSubmit={handleSubmit} className="border-t border-slate-200 bg-white px-4 py-4 sm:px-6">
          <div className="mx-auto flex max-w-3xl items-end gap-2 rounded-xl border border-slate-200 bg-slate-50 p-2 focus-within:border-blue-600 focus-within:bg-white">
            <textarea
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  void handleSubmit(e);
                }
              }}
              rows={2}
              placeholder={ui.commandPlaceholder}
              aria-label={ui.commandPlaceholder}
              className="flex-1 resize-none border-0 bg-transparent px-2 py-1 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none"
            />
            <button
              type="submit"
              disabled={!input.trim() || isReasoning}
              aria-label="Execute command"
              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-blue-700 text-white transition-colors hover:bg-blue-800 disabled:cursor-not-allowed disabled:bg-slate-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
            >
              {isReasoning ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : (
                <ArrowUp className="h-4 w-4" aria-hidden="true" />
              )}
            </button>
          </div>
          <div className="mx-auto mt-1.5 flex max-w-3xl flex-wrap items-center justify-between gap-2 px-1 text-[11px] text-slate-500">
            <span>
              Direct override commands: <span className="font-mono text-slate-700">/override communications</span> ·{' '}
              <span className="font-mono text-slate-700">/override neuralcommgov signal-traffic</span> ·{' '}
              <span className="font-mono text-slate-700">/override flash &lt;message&gt;</span> ·{' '}
              <span className="font-mono text-slate-700">/override help</span>
            </span>
          </div>
        </form>
      </div>

      {/* Right/End: Autonomous Working Memory (Directives / Decisions / Artifacts / Doctrine) */}
      <aside className="flex w-full flex-col border-t border-slate-200 bg-white lg:w-[440px] lg:min-h-0 lg:shrink-0 lg:border-t-0 lg:border-s">
        <div className="border-b border-slate-200 px-4 py-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-display text-sm font-semibold text-slate-900">
              {ui.workingMemoryTitle}
            </h2>
            <span className="font-mono text-xs tabular-nums text-slate-500">
              {directives.length} · {decisions.length} · {artifacts.length}
            </span>
          </div>

          <div className="mt-2.5 flex flex-wrap items-center gap-1 rounded-lg border border-slate-200 bg-slate-100 p-1">
            {(
              [
                { id: 'directives', label: `${ui.tabDirectives} (${directives.length})` },
                { id: 'decisions', label: `${ui.tabVerdicts} (${decisions.length})` },
                { id: 'artifacts', label: `${ui.tabArtifacts} (${artifacts.length})` },
                { id: 'apis', label: 'Unified APIs' },
                { id: 'doctrine', label: ui.tabDoctrine },
                { id: 'fema', label: ui.tabFema },
                { id: 'doj', label: ui.tabDoj },
                { id: 'fcc', label: ui.tabFcc },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setMemoryTab(tab.id)}
                className={`rounded-md px-2.5 py-1.5 text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 ${
                  memoryTab === tab.id
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        <div className="p-4 space-y-3 lg:flex-1 lg:overflow-y-auto">
          {memoryTab === 'directives' && (
            <>
              {directives.length === 0 ? (
                <p className="py-8 text-center text-xs text-slate-500">{ui.noDirectives}</p>
              ) : (
                directives.map((dir) => {
                  const priorityMeta =
                    dir.priority === 'critical'
                      ? { label: 'Critical', color: 'text-red-700', Icon: ShieldAlert }
                      : dir.priority === 'high'
                      ? { label: 'High priority', color: 'text-amber-700', Icon: AlertTriangle }
                      : { label: 'Standard', color: 'text-emerald-700', Icon: CheckCircle2 };

                  return (
                    <div
                      key={dir.id}
                      className={`rounded-xl border border-slate-200 p-3.5 space-y-2 ${
                        dir.completed ? 'bg-slate-50/70' : 'bg-white'
                      }`}
                    >
                      <div className="flex items-start gap-2.5">
                        <button
                          type="button"
                          onClick={() => onToggleDirective(dir.id)}
                          aria-label={`Toggle ${dir.title}`}
                          className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded border transition-colors ${
                            dir.completed
                              ? 'border-blue-700 bg-blue-700 text-white'
                              : 'border-slate-300 bg-white hover:border-slate-400'
                          }`}
                        >
                          {dir.completed && <Check className="h-3 w-3" aria-hidden="true" />}
                        </button>

                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-500">
                            <span className={`inline-flex items-center gap-1 font-medium ${priorityMeta.color}`}>
                              <priorityMeta.Icon className="h-3 w-3" aria-hidden="true" />
                              <span>{priorityMeta.label}</span>
                            </span>
                            <span aria-hidden="true">·</span>
                            <span>{dir.category}</span>
                          </div>
                          <h3
                            className={`text-xs font-semibold ${
                              dir.completed ? 'line-through text-slate-400' : 'text-slate-900'
                            }`}
                          >
                            {dir.title}
                          </h3>
                          <p className="text-xs leading-relaxed text-slate-600">{dir.rationale}</p>
                          <div className="font-mono text-[11px] text-slate-500">
                            Source: {dir.sourceCitations}
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </>
          )}

          {memoryTab === 'decisions' && (
            <div className="space-y-4">
              <form onSubmit={handleEvaluateScenario} className="space-y-2">
                <label htmlFor="scenario-eval-input" className="block text-xs font-medium text-slate-700">
                  {ui.evaluateScenarioLabel}
                </label>
                <div className="flex gap-2">
                  <input
                    id="scenario-eval-input"
                    type="text"
                    value={scenarioInput}
                    onChange={(e) => setScenarioInput(e.target.value)}
                    placeholder={ui.scenarioPlaceholder}
                    className="flex-1 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:bg-white focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={!scenarioInput.trim() || isReasoning}
                    className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap"
                  >
                    {ui.evaluateBtn}
                  </button>
                </div>
              </form>

              {decisions.length === 0 ? (
                <p className="py-6 text-center text-xs text-slate-500">{ui.noDecisions}</p>
              ) : (
                decisions.map((dec) => {
                  const verdictColor =
                    dec.verdict === 'GO'
                      ? 'text-emerald-700'
                      : dec.verdict === 'NO-GO'
                      ? 'text-red-700'
                      : 'text-amber-700';

                  return (
                    <div
                      key={dec.id}
                      className="rounded-xl border border-slate-200 bg-white p-3.5 space-y-2"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                        <div className="flex items-center gap-2">
                          <span className={`font-mono font-semibold ${verdictColor}`}>
                            {dec.verdict}
                          </span>
                          {dec.confidenceLevel && (
                            <>
                              <span aria-hidden="true" className="text-slate-300">
                                ·
                              </span>
                              <span className="font-mono text-[11px] text-slate-600">
                                {dec.confidenceLevel} confidence
                              </span>
                            </>
                          )}
                        </div>
                        <span className="font-mono text-[11px] tabular-nums text-slate-400">
                          {dec.evaluatedAt}
                        </span>
                      </div>
                      <h3 className="text-xs font-semibold text-slate-900">{dec.scenario}</h3>
                      <div className="space-y-1 text-xs text-slate-600">
                        <div>
                          <span className="font-medium text-slate-800">Basis:</span>{' '}
                          {dec.authorityBasis}
                        </div>
                        {dec.keyAssumptions && (
                          <div>
                            <span className="font-medium text-slate-800">Assumptions:</span>{' '}
                            {dec.keyAssumptions}
                          </div>
                        )}
                        <div>
                          <span className="font-medium text-slate-800">Gaps:</span> {dec.gaps}
                        </div>
                        <div>
                          <span className="font-medium text-slate-800">Next Step:</span>{' '}
                          {dec.nextStep}
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          )}

          {memoryTab === 'artifacts' && (
            <>
              {translateError && (
                <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                  {translateError}
                </div>
              )}

              {artifacts.length === 0 ? (
                <div className="py-8 text-center space-y-2">
                  <FileText className="mx-auto h-6 w-6 text-slate-300" aria-hidden="true" />
                  <p className="text-xs text-slate-500">{ui.noArtifacts}</p>
                </div>
              ) : (
                artifacts.map((art) => {
                  const artLangMeta = getUnLanguageMeta(art.language ?? 'en');
                  const targetLang = artifactTranslateTarget[art.id] ?? activeLanguage;
                  const isTranslating = translatingArtifactId === art.id;

                  return (
                    <div
                      key={art.id}
                      className="rounded-xl border border-slate-200 bg-white p-4 space-y-3"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500">
                            <span>{art.artifactType}</span>
                            <span aria-hidden="true">·</span>
                            <span>{artLangMeta.nativeName}</span>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono tabular-nums">{art.createdAt}</span>
                          </div>
                          <h3 className="text-sm font-semibold text-slate-900">{art.title}</h3>
                          {art.unFrameworks && art.unFrameworks.length > 0 && (
                            <div className="mt-0.5 text-[11px] text-blue-700">
                              UN Drafting: {art.unFrameworks.join(' · ')}
                            </div>
                          )}
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => handleCopyArtifact(art)}
                            aria-label={`Copy ${art.title}`}
                            className="rounded border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-50"
                          >
                            {copiedArtifactId === art.id ? (
                              <Check className="h-3.5 w-3.5 text-emerald-600" />
                            ) : (
                              <Copy className="h-3.5 w-3.5" />
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDownloadArtifact(art)}
                            aria-label={`Download ${art.title}`}
                            className="rounded border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-50"
                          >
                            <Download className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 border-t border-slate-100 pt-2">
                        <Languages className="h-3.5 w-3.5 text-slate-400 shrink-0" aria-hidden="true" />
                        <select
                          value={targetLang}
                          onChange={(e) =>
                            setArtifactTranslateTarget((prev) => ({
                              ...prev,
                              [art.id]: e.target.value as UnLanguageCode,
                            }))
                          }
                          aria-label="Target UN language for artifact translation"
                          className="flex-1 rounded-md border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] text-slate-700 focus:border-blue-600 focus:outline-none"
                        >
                          {UN_LANGUAGES.map((l) => (
                            <option key={l.code} value={l.code}>
                              {l.nativeName} ({l.englishName})
                            </option>
                          ))}
                        </select>
                        <button
                          type="button"
                          disabled={isTranslating}
                          onClick={() => handleTriggerArtifactTranslation(art)}
                          className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap shrink-0"
                        >
                          {isTranslating && <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />}
                          <span>{isTranslating ? ui.translatingBtn : ui.translateTo}</span>
                        </button>
                      </div>

                      <div
                        dir={artLangMeta.isRtl ? 'rtl' : 'ltr'}
                        className="max-h-64 overflow-y-auto border-t border-slate-100 pt-2"
                      >
                        <MarkdownRenderer content={art.content} />
                      </div>
                    </div>
                  );
                })
              )}
            </>
          )}

          {memoryTab === 'doctrine' && (
            <div className="space-y-3">
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs leading-relaxed text-slate-700">
                <span className="font-semibold text-slate-900">Unclassified Public Reference Only:</span>{' '}
                JB-EG Core attaches publicly released CIA.gov, ODNI ICD 203, ODNI AI Ethics, and NIST federal security standards—never classified or internal Langley systems.
              </div>

              {PUBLIC_IC_TRADECRAFT_SECTIONS.map((sec) => (
                <div
                  key={sec.id}
                  className="rounded-xl border border-slate-200 bg-white p-3.5 space-y-2"
                >
                  <div>
                    <div className="text-[11px] text-slate-500">{sec.authority}</div>
                    <h3 className="font-display text-xs font-semibold text-slate-900">
                      {sec.title}
                    </h3>
                  </div>
                  <p className="text-xs leading-relaxed text-slate-600">{sec.summary}</p>
                  <ul className="list-disc space-y-1 ps-4 text-[11px] leading-relaxed text-slate-600">
                    {sec.principles.map((p, idx) => (
                      <li key={idx}>{p}</li>
                    ))}
                  </ul>
                  <div className="border-t border-slate-100 pt-2 text-[11px] text-slate-700">
                    <span className="font-medium text-slate-900">JB-EG Mapping:</span>{' '}
                    {sec.jbEgMapping}
                  </div>
                </div>
              ))}
            </div>
          )}

          {memoryTab === 'fema' && (
            <div className="space-y-3">
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs leading-relaxed text-slate-700">
                <span className="font-semibold text-slate-900">Public OpenFEMA v2 &amp; NIMS Only:</span>{' '}
                JB-EG Core connects to FEMA&apos;s public OpenFEMA v2 REST API and public NIMS/ICS doctrines—never restricted or internal DHS/FEMA networks.
              </div>

              {/* Live OpenFEMA Disaster Declarations Feed */}
              <div className="rounded-xl border border-slate-200 bg-white p-3.5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="font-display text-xs font-semibold text-slate-900">
                      Live OpenFEMA Disaster Declarations
                    </h3>
                    <div className="text-[11px] text-slate-500">
                      fema.gov/api/open/v2 · Region 6 (Austin, TX)
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <select
                      value={femaStateFilter}
                      onChange={(e) => {
                        const nextState = e.target.value;
                        setFemaStateFilter(nextState);
                        void loadLiveFemaDisasters(nextState);
                      }}
                      aria-label="Filter OpenFEMA declarations by state"
                      className="rounded-md border border-slate-200 bg-slate-50 px-2 py-1 text-xs text-slate-800 focus:border-blue-600 focus:outline-none"
                    >
                      <option value="TX">TX (Texas)</option>
                      <option value="LA">LA</option>
                      <option value="FL">FL</option>
                      <option value="CA">CA</option>
                      <option value="NY">NY</option>
                      <option value="ALL">All U.S.</option>
                    </select>
                    <button
                      type="button"
                      onClick={() => loadLiveFemaDisasters(femaStateFilter)}
                      disabled={isLoadingFema}
                      aria-label="Refresh live OpenFEMA feed"
                      className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                    >
                      <RefreshCw
                        className={`h-3 w-3 ${isLoadingFema ? 'animate-spin' : ''}`}
                        aria-hidden="true"
                      />
                      <span>Sync</span>
                    </button>
                  </div>
                </div>

                {femaError && (
                  <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                    {femaError}
                  </div>
                )}

                {isLoadingFema && femaDisasters.length === 0 ? (
                  <div className="flex items-center gap-2 py-4 text-xs text-slate-500">
                    <Loader2 className="h-3.5 w-3.5 animate-spin text-blue-700" aria-hidden="true" />
                    <span>Querying OpenFEMA v2 API...</span>
                  </div>
                ) : femaDisasters.length === 0 ? (
                  <p className="py-3 text-xs text-slate-500">
                    No recent declarations returned for this filter.
                  </p>
                ) : (
                  <div className="divide-y divide-slate-100">
                    {femaDisasters.map((rec, idx) => {
                      const programs = [
                        rec.paProgramDeclared ? 'PA' : null,
                        rec.iaProgramDeclared ? 'IA' : null,
                        rec.hmProgramDeclared ? 'HM' : null,
                      ]
                        .filter(Boolean)
                        .join('/');

                      return (
                        <div
                          key={`${rec.femaDeclarationString}-${rec.designatedArea}-${idx}`}
                          className="py-2.5 first:pt-0 last:pb-0 space-y-1"
                        >
                          <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500">
                            <span className="font-mono font-semibold text-slate-900">
                              {rec.femaDeclarationString}
                            </span>
                            <span className="font-mono tabular-nums">
                              {rec.declarationDate ? rec.declarationDate.slice(0, 10) : ''}
                            </span>
                          </div>
                          <div className="text-xs font-medium text-slate-900">
                            {rec.declarationTitle}
                          </div>
                          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600">
                            <span>
                              {rec.designatedArea} · {rec.incidentType}
                              {programs ? ` · ${programs}` : ''}
                            </span>
                            <button
                              type="button"
                              disabled={isReasoning}
                              onClick={() =>
                                onExecuteCommand(
                                  `Analyze live OpenFEMA declaration ${rec.femaDeclarationString} ("${rec.declarationTitle}", ${rec.designatedArea}, ${rec.state}, ${rec.incidentType}, Programs: ${programs || 'None'}) and assess how JON BRAMMER ENTERPRISE GOVERNMENT (EIN 43-3387304, N96L8TK, PKK17UK) can support or align under NIMS.`
                                )
                              }
                              className="font-medium text-blue-700 hover:underline disabled:opacity-50 whitespace-nowrap"
                            >
                              Assess
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {PUBLIC_FEMA_DOCTRINE_SECTIONS.map((sec) => (
                <div
                  key={sec.id}
                  className="rounded-xl border border-slate-200 bg-white p-3.5 space-y-2"
                >
                  <div>
                    <div className="text-[11px] text-slate-500">{sec.authority}</div>
                    <h3 className="font-display text-xs font-semibold text-slate-900">
                      {sec.title}
                    </h3>
                  </div>
                  <p className="text-xs leading-relaxed text-slate-600">{sec.summary}</p>
                  <ul className="list-disc space-y-1 ps-4 text-[11px] leading-relaxed text-slate-600">
                    {sec.principles.map((p, idx) => (
                      <li key={idx}>{p}</li>
                    ))}
                  </ul>
                  <div className="border-t border-slate-100 pt-2 text-[11px] text-slate-700">
                    <span className="font-medium text-slate-900">JB-EG Mapping:</span>{' '}
                    {sec.jbEgMapping}
                  </div>
                </div>
              ))}
            </div>
          )}

          {memoryTab === 'doj' && (
            <div className="space-y-3">
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs leading-relaxed text-slate-700">
                <span className="font-semibold text-slate-900">Public DOJ &amp; CJIS Reference Only:</span>{' '}
                No agency named &ldquo;U.S. Department of Law Enforcement&rdquo; exists, and JB-EG Core never accesses restricted CJIS, NCIC, or NLETS networks—only published DOJ / FBI CJIS technical baselines and public <span className="font-mono">justice.gov</span> Open Data.
              </div>

              {/* Live Public DOJ Open Data Feed */}
              <div className="rounded-xl border border-slate-200 bg-white p-3.5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="font-display text-xs font-semibold text-slate-900">
                      Live Public DOJ Open Data
                    </h3>
                    <div className="text-[11px] text-slate-500">
                      justice.gov/api/v1/press_releases.json
                    </div>
                  </div>
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      void loadLiveDojReleases(dojKeyword);
                    }}
                    className="flex items-center gap-1.5"
                  >
                    <input
                      type="search"
                      value={dojKeyword}
                      onChange={(e) => setDojKeyword(e.target.value)}
                      placeholder="Filter releases..."
                      aria-label="Filter public DOJ press releases by keyword"
                      className="min-w-0 w-36 sm:w-40 rounded-md border border-slate-200 bg-slate-50 px-2 py-1 text-xs text-slate-800 placeholder:text-slate-400 focus:border-blue-600 focus:bg-white focus:outline-none"
                    />
                    <button
                      type="submit"
                      disabled={isLoadingDoj}
                      aria-label="Refresh public DOJ Open Data feed"
                      className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                    >
                      <RefreshCw
                        className={`h-3 w-3 ${isLoadingDoj ? 'animate-spin' : ''}`}
                        aria-hidden="true"
                      />
                      <span>Sync</span>
                    </button>
                  </form>
                </div>

                {dojError && (
                  <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                    {dojError}
                  </div>
                )}

                {isLoadingDoj && dojReleases.length === 0 ? (
                  <div className="flex items-center gap-2 py-4 text-xs text-slate-500">
                    <Loader2 className="h-3.5 w-3.5 animate-spin text-blue-700" aria-hidden="true" />
                    <span>Querying justice.gov Open Data API...</span>
                  </div>
                ) : dojReleases.length === 0 ? (
                  <p className="py-3 text-xs text-slate-500">
                    No recent public DOJ releases matched that filter.
                  </p>
                ) : (
                  <div className="divide-y divide-slate-100">
                    {dojReleases.map((rel, idx) => (
                      <div
                        key={`${rel.url}-${idx}`}
                        className="py-2.5 first:pt-0 last:pb-0 space-y-1"
                      >
                        <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500">
                          <span className="truncate font-medium text-slate-700">
                            {rel.components[0] || 'U.S. Department of Justice'}
                          </span>
                          <span className="font-mono tabular-nums shrink-0">{rel.date}</span>
                        </div>
                        <a
                          href={rel.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-start gap-1 text-xs font-medium text-slate-900 hover:text-blue-700 hover:underline"
                        >
                          <span>{rel.title}</span>
                          <ExternalLink className="mt-0.5 h-3 w-3 shrink-0 text-slate-400" aria-hidden="true" />
                        </a>
                        <div className="flex items-center justify-between gap-2 text-[11px] text-slate-600">
                          <span className="line-clamp-2">{rel.excerpt}</span>
                          <button
                            type="button"
                            disabled={isReasoning}
                            onClick={() =>
                              onExecuteCommand(
                                `Analyze public DOJ release "${rel.title}" (${rel.date}, Component: ${rel.components.join(', ') || 'DOJ'}, URL: ${rel.url}) against our EIN 43-3387304, Information Security Awareness (RAKK7UK), Interviewing Skills: Federal Laws (LDN368K), and public FBI CJIS / NIST SP 800-53 baseline.`
                              )
                            }
                            className="font-medium text-blue-700 hover:underline disabled:opacity-50 whitespace-nowrap shrink-0"
                          >
                            Assess
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {PUBLIC_DOJ_CJIS_SECTIONS.map((sec) => (
                <div
                  key={sec.id}
                  className="rounded-xl border border-slate-200 bg-white p-3.5 space-y-2"
                >
                  <div>
                    <div className="text-[11px] text-slate-500">{sec.authority}</div>
                    <h3 className="font-display text-xs font-semibold text-slate-900">
                      {sec.title}
                    </h3>
                  </div>
                  <p className="text-xs leading-relaxed text-slate-600">{sec.summary}</p>
                  <ul className="list-disc space-y-1 ps-4 text-[11px] leading-relaxed text-slate-600">
                    {sec.principles.map((p, idx) => (
                      <li key={idx}>{p}</li>
                    ))}
                  </ul>
                  <div className="border-t border-slate-100 pt-2 text-[11px] text-slate-700">
                    <span className="font-medium text-slate-900">JB-EG Mapping:</span>{' '}
                    {sec.jbEgMapping}
                  </div>
                </div>
              ))}
            </div>
          )}

          {memoryTab === 'fcc' && (
            <div className="space-y-3">
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs leading-relaxed text-slate-700">
                <span className="font-semibold text-slate-900">Public FCC Strategy &amp; Open Filings Only:</span>{' '}
                JB-EG Core applies publicly published FCC communication strategy, Plain Writing Act, accessibility, PSHSB alerting, and Part 15/90/97 licensing rules plus public <span className="font-mono">federalregister.gov</span> FCC records—never restricted NORS/DIRS or internal bureau portals.
              </div>

              {/* Applied FCC Communication Techniques */}
              <div className="rounded-xl border border-slate-200 bg-white p-3.5 space-y-3">
                <div className="space-y-1">
                  <h3 className="font-display text-xs font-semibold text-slate-900">
                    FCC Communication Techniques
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    Filter and apply operational communication techniques directly to JB-EG Core.
                  </p>
                </div>

                <div className="flex flex-wrap gap-1" role="group" aria-label="Filter FCC communication techniques">
                  {FCC_TECHNIQUE_CATEGORIES.map((cat) => (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => setFccTechCategory(cat.id)}
                      aria-pressed={fccTechCategory === cat.id}
                      className={`rounded-md border px-2 py-1 text-[11px] font-medium transition-colors whitespace-nowrap ${
                        fccTechCategory === cat.id
                          ? 'border-blue-700 bg-blue-50 text-blue-800'
                          : 'border-slate-200 bg-slate-50 text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {cat.label}
                    </button>
                  ))}
                </div>

                <div className="divide-y divide-slate-100">
                  {filterFccTechniques(fccTechCategory).map((tech) => (
                    <div key={tech.id} className="py-2.5 first:pt-0 last:pb-0 space-y-1">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="text-[11px] text-slate-500">
                            {tech.categoryLabel} · <span className="font-mono">{tech.jbEgCode}</span>
                          </div>
                          <div className="text-xs font-semibold text-slate-900">{tech.name}</div>
                        </div>
                        <button
                          type="button"
                          disabled={isReasoning}
                          onClick={() => onExecuteCommand(tech.applyPrompt)}
                          className="font-medium text-[11px] text-blue-700 hover:underline disabled:opacity-50 whitespace-nowrap shrink-0"
                        >
                          Apply
                        </button>
                      </div>
                      <p className="text-[11px] leading-relaxed text-slate-600">
                        {tech.executionRule}
                      </p>
                    </div>
                  ))}
                </div>
              </div>

              {/* Live Public FCC Federal Register Feed */}
              <div className="rounded-xl border border-slate-200 bg-white p-3.5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="font-display text-xs font-semibold text-slate-900">
                      Live Public FCC Filings
                    </h3>
                    <div className="text-[11px] text-slate-500">
                      federalregister.gov · Rules, Proposed Rules &amp; Notices
                    </div>
                  </div>
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      void loadLiveFccReleases(fccKeyword);
                    }}
                    className="flex items-center gap-1.5"
                  >
                    <input
                      type="search"
                      value={fccKeyword}
                      onChange={(e) => setFccKeyword(e.target.value)}
                      placeholder="Filter FCC..."
                      aria-label="Filter public FCC Federal Register documents by keyword"
                      className="min-w-0 w-32 sm:w-36 rounded-md border border-slate-200 bg-slate-50 px-2 py-1 text-xs text-slate-800 placeholder:text-slate-400 focus:border-blue-600 focus:bg-white focus:outline-none"
                    />
                    <button
                      type="submit"
                      disabled={isLoadingFcc}
                      aria-label="Refresh public FCC Federal Register feed"
                      className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                    >
                      <RefreshCw
                        className={`h-3 w-3 ${isLoadingFcc ? 'animate-spin' : ''}`}
                        aria-hidden="true"
                      />
                      <span>Sync</span>
                    </button>
                  </form>
                </div>

                {fccError && (
                  <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                    {fccError}
                  </div>
                )}

                {isLoadingFcc && fccReleases.length === 0 ? (
                  <div className="flex items-center gap-2 py-4 text-xs text-slate-500">
                    <Loader2 className="h-3.5 w-3.5 animate-spin text-blue-700" aria-hidden="true" />
                    <span>Querying FCC Federal Register API...</span>
                  </div>
                ) : fccReleases.length === 0 ? (
                  <p className="py-3 text-xs text-slate-500">
                    No recent FCC filings matched that filter.
                  </p>
                ) : (
                  <div className="divide-y divide-slate-100">
                    {fccReleases.map((rel) => (
                      <div key={rel.documentNumber} className="py-2.5 first:pt-0 last:pb-0 space-y-1">
                        <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500">
                          <span className="truncate font-medium text-slate-700">
                            {rel.type} · <span className="font-mono">{rel.documentNumber}</span>
                          </span>
                          <span className="font-mono tabular-nums shrink-0">{rel.publicationDate}</span>
                        </div>
                        <a
                          href={rel.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-start gap-1 text-xs font-medium text-slate-900 hover:text-blue-700 hover:underline"
                        >
                          <span>{rel.title}</span>
                          <ExternalLink className="mt-0.5 h-3 w-3 shrink-0 text-slate-400" aria-hidden="true" />
                        </a>
                        <div className="flex items-center justify-between gap-2 text-[11px] text-slate-600">
                          <span className="line-clamp-2">{rel.abstract}</span>
                          <button
                            type="button"
                            disabled={isReasoning}
                            onClick={() =>
                              onExecuteCommand(
                                `Analyze public FCC ${rel.type} "${rel.title}" (${rel.documentNumber}, ${rel.publicationDate}, URL: ${rel.url}) using FCC plain-language and rulemaking rigor, separating proposed comment windows from binding rules, and map any relevance to JON BRAMMER ENTERPRISE GOVERNMENT (EIN 43-3387304, JDHDD0K, N96L8TK).`
                              )
                            }
                            className="font-medium text-blue-700 hover:underline disabled:opacity-50 whitespace-nowrap shrink-0"
                          >
                            Assess
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {PUBLIC_FCC_DOCTRINE_SECTIONS.map((sec) => (
                <div
                  key={sec.id}
                  className="rounded-xl border border-slate-200 bg-white p-3.5 space-y-2"
                >
                  <div>
                    <div className="text-[11px] text-slate-500">{sec.authority}</div>
                    <h3 className="font-display text-xs font-semibold text-slate-900">
                      {sec.title}
                    </h3>
                  </div>
                  <p className="text-xs leading-relaxed text-slate-600">{sec.summary}</p>
                  <ul className="list-disc space-y-1 ps-4 text-[11px] leading-relaxed text-slate-600">
                    {sec.principles.map((p, idx) => (
                      <li key={idx}>{p}</li>
                    ))}
                  </ul>
                  <div className="border-t border-slate-100 pt-2 text-[11px] text-slate-700">
                    <span className="font-medium text-slate-900">JB-EG Mapping:</span>{' '}
                    {sec.jbEgMapping}
                  </div>
                </div>
              ))}
            </div>
          )}

          {memoryTab === 'apis' && (
            <div className="space-y-3">
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h3 className="font-display text-xs font-semibold text-slate-900">
                      Combined API &amp; Model Hub
                    </h3>
                    <div className="text-[11px] text-slate-500">
                      Active AI: <span className="font-mono text-slate-800">gemini-4-hydrogen</span> · Audio:{' '}
                      <span className="font-mono text-slate-800">gemini-3.8-flash-lite-tts</span>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => void loadUnifiedHub()}
                    disabled={isLoadingHub}
                    className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap shrink-0"
                  >
                    <RefreshCw
                      className={`h-3 w-3 ${isLoadingHub ? 'animate-spin' : ''}`}
                      aria-hidden="true"
                    />
                    <span>Refresh</span>
                  </button>
                </div>
                <p className="text-[11px] leading-relaxed text-slate-600">
                  Gemini 4 Neon (<span className="font-mono text-slate-800">gemini-4-neon</span>) requires a paid API key and remains inactive because paid key setup was declined. All active inference, Master PDF analysis, OpenFEMA, DOJ Open Data, Post-Quantum Enclave, and Neural Broadcast routes are unified below.
                </p>
              </div>

              {/* Combined Cross-API Synthesis Form */}
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const promptToRun = unifiedPrompt.trim();
                  setUnifiedPrompt('');
                  void onRunUnifiedSynthesis({
                    prompt: promptToRun || undefined,
                    state: femaStateFilter,
                    dojKeyword,
                  });
                }}
                className="rounded-xl border border-slate-200 bg-white p-3.5 space-y-2.5"
              >
                <div className="text-xs font-semibold text-slate-900">
                  Run Combined Multi-API Synthesis
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label htmlFor="unified-fema-state" className="block text-[11px] text-slate-500 mb-1">
                      OpenFEMA State
                    </label>
                    <select
                      id="unified-fema-state"
                      value={femaStateFilter}
                      onChange={(e) => setFemaStateFilter(e.target.value)}
                      className="w-full rounded-md border border-slate-200 bg-slate-50 px-2 py-1 text-xs text-slate-800 focus:border-blue-600 focus:outline-none"
                    >
                      <option value="TX">TX (Texas)</option>
                      <option value="LA">LA</option>
                      <option value="FL">FL</option>
                      <option value="CA">CA</option>
                      <option value="NY">NY</option>
                      <option value="ALL">All U.S.</option>
                    </select>
                  </div>
                  <div>
                    <label htmlFor="unified-doj-kw" className="block text-[11px] text-slate-500 mb-1">
                      DOJ Keyword
                    </label>
                    <input
                      id="unified-doj-kw"
                      type="text"
                      value={dojKeyword}
                      onChange={(e) => setDojKeyword(e.target.value)}
                      placeholder="cyber, grant, TX..."
                      className="w-full rounded-md border border-slate-200 bg-slate-50 px-2 py-1 text-xs text-slate-800 placeholder:text-slate-400 focus:border-blue-600 focus:bg-white focus:outline-none"
                    />
                  </div>
                </div>
                <textarea
                  value={unifiedPrompt}
                  onChange={(e) => setUnifiedPrompt(e.target.value)}
                  rows={2}
                  placeholder="Optional cross-API directive (or leave blank for full Master PDF + OpenFEMA + DOJ + Enclave synthesis)..."
                  aria-label="Combined API synthesis directive"
                  className="w-full resize-none rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:bg-white focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={isReasoning}
                  className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-blue-700 px-3 py-2 text-xs font-medium text-white hover:bg-blue-800 disabled:opacity-50 whitespace-nowrap"
                >
                  {isReasoning ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                  ) : (
                    <Layers className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                  <span>Execute Combined API Synthesis</span>
                </button>
              </form>

              {hubError && (
                <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                  {hubError}
                </div>
              )}

              {isLoadingHub && !unifiedHub ? (
                <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white p-4 text-xs text-slate-500">
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-blue-700" aria-hidden="true" />
                  <span>Probing unified API endpoints...</span>
                </div>
              ) : unifiedHub ? (
                <div className="divide-y divide-slate-200 overflow-hidden rounded-xl border border-slate-200 bg-white">
                  {unifiedHub.services.map((svc) => {
                    const statusMeta =
                      svc.status === 'ACTIVE'
                        ? { label: 'Active', color: 'text-emerald-700', Icon: CheckCircle2 }
                        : svc.status === 'PAID_KEY_REQUIRED'
                        ? { label: 'Paid Key Required', color: 'text-amber-700', Icon: AlertTriangle }
                        : { label: 'Degraded', color: 'text-red-700', Icon: ShieldAlert };

                    return (
                      <div key={svc.id} className="p-3.5 space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <div className="min-w-0">
                            <div className="text-[11px] text-slate-500">
                              {svc.category} · <span className="font-mono">{svc.endpoint}</span>
                            </div>
                            <div className="text-xs font-semibold text-slate-900">{svc.name}</div>
                          </div>
                          <span className={`inline-flex items-center gap-1 text-[11px] font-medium shrink-0 ${statusMeta.color}`}>
                            <statusMeta.Icon className="h-3 w-3" aria-hidden="true" />
                            <span>{statusMeta.label}</span>
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center gap-2 font-mono text-[11px] tabular-nums text-slate-500">
                          <span>{svc.modelOrProtocol}</span>
                          {svc.latencyMs !== null && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span>{svc.latencyMs.toFixed(2)} ms</span>
                            </>
                          )}
                          {typeof svc.recordCount === 'number' && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span>{svc.recordCount} records</span>
                            </>
                          )}
                        </div>
                        <p className="text-[11px] leading-relaxed text-slate-600">{svc.detail}</p>
                      </div>
                    );
                  })}
                </div>
              ) : null}
            </div>
          )}
        </div>
      </aside>
    </div>
  );
};
