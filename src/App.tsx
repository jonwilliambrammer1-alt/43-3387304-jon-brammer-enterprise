/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Loader2,
  Upload,
  X,
} from 'lucide-react';
import { DEFAULT_DOCUMENT, DEFAULT_DOCUMENT_ID } from './data/defaultDocument';
import { BUNDLED_PDF_FILES, CORPUS_STATS, INITIAL_CORPUS_ITEMS } from './data/mergedCorpus';
import {
  ActiveCommOverrideState,
  AgentActionLog,
  AgencyBurnNoticeRecord,
  AgencyPartner,
  AgencyPartnerStatus,
  BurnNoticeIssuer,
  BurnNoticeIssuerStatus,
  BurnNoticeRecord,
  CognitiveTurn,
  CommOverrideAuditEntry,
  CorpusDomain,
  CorpusItem,
  CorpusPdfFile,
  DecisionVerdict,
  DocumentAnalysis,
  DocumentRecord,
  GroundingSource,
  IntelligenceArtifact,
  NeuralAccessVerification,
  NeuralCommunicationDispatch,
  RoadmapStep,
  StrategicDirective,
  TelemetryOperationalMode,
  UnFrameworkId,
  UnLanguageCode,
} from './types';
import {
  appendOverrideAuditEntry,
  buildActiveOverrideState,
  createOverrideAuditEntry,
  detectCommOverrideIntent,
  NEURAL_CHANNEL_IDS,
  parseCommOverrideCommand,
} from './utils/commOverride';
import { ALL_UN_FRAMEWORK_IDS } from './data/unGovernanceStandards';
import {
  getUnLanguageMeta,
  UI_TRANSLATIONS,
  UN_LANGUAGES,
} from './data/unLocalization';
import { CommandCoreView } from './components/CommandCoreView';
import { CombinedPdfView } from './components/CombinedPdfView';
import { MergedIntelligenceView } from './components/MergedIntelligenceView';
import { CredentialLedgerView } from './components/CredentialLedgerView';
import { OverviewView } from './components/OverviewView';
import { CompliancePlanView } from './components/CompliancePlanView';
import { DraftStudioView } from './components/DraftStudioView';
import { NeuralCommView } from './components/NeuralCommView';
import { TaxExtensionsView } from './components/TaxExtensionsView';
import { BurnNoticePrefill, BurnNoticeView } from './components/BurnNoticeView';
import { AgencyBurnNoticeView } from './components/AgencyBurnNoticeView';
import {
  activateAllBurnIssuers,
  activateAllBurnNotices,
  INITIAL_BURN_ISSUERS,
  INITIAL_BURN_NOTICES,
} from './utils/burnNotice';
import {
  activateAllAgencyBurnNotices,
  activateAllAgencyPartners,
  ensureAllAgenciesActiveNotice,
  INITIAL_AGENCY_BURN_NOTICES,
  INITIAL_AGENCY_PARTNERS,
  mergeMissingDefaultAgencies,
} from './utils/agencyBurnNotice';
import { BlueprintPackageView } from './components/BlueprintPackageView';
import { MlIntelligenceLabView } from './components/MlIntelligenceLabView';
import { SavedBlueprintRecord } from './utils/blueprintBuilder';
import { PWAInstallButton } from './components/PWAInstallButton';
import { OfflineIndicator } from './components/OfflineIndicator';
import { GitHubIntegrationView } from './components/GitHubIntegrationView';
import { CloudSyncButton } from './components/CloudSyncButton';

type NavTab = 'core' | 'combined' | 'knowledge' | 'compliance';
type KnowledgeSubTab = 'synthesis' | 'ledger' | 'ml-lab';
type ComplianceSubTab =
  | 'dossier'
  | 'roadmap'
  | 'extensions'
  | 'drafts'
  | 'neural'
  | 'burn-notices'
  | 'agency-burn-notices'
  | 'github'
  | 'blueprint';

const STORAGE_COMPLETED_KEY = 'doculedger_completed_steps_v1';
const STORAGE_DIRECTIVES_KEY = 'doculedger_ai_directives_v1';
const STORAGE_DECISIONS_KEY = 'doculedger_ai_decisions_v1';
const STORAGE_ARTIFACTS_KEY = 'doculedger_ai_artifacts_v1';
const STORAGE_TURNS_KEY = 'doculedger_ai_turns_v1';
const STORAGE_UN_LANG_KEY = 'doculedger_un_language_v1';
const STORAGE_NEURAL_DISPATCHES_KEY = 'doculedger_neural_dispatches_v1';
const STORAGE_OP_MODE_KEY = 'doculedger_neural_op_mode_v1';
const STORAGE_NEURAL_CHANNEL_KEY = 'doculedger_neural_channel_v1';
const STORAGE_COMM_OVERRIDE_ACTIVE_KEY = 'doculedger_comm_override_active_v1';
const STORAGE_COMM_OVERRIDE_LOGS_KEY = 'doculedger_comm_override_logs_v1';
const STORAGE_BURN_NOTICES_KEY = 'doculedger_burn_notices_v1';
const STORAGE_BURN_ISSUERS_KEY = 'doculedger_burn_issuers_v1';
const STORAGE_AGENCY_BURN_NOTICES_KEY = 'doculedger_agency_burn_notices_v1';
const STORAGE_AGENCY_PARTNERS_KEY = 'doculedger_agency_partners_v1';
const STORAGE_BLUEPRINTS_KEY = 'doculedger_saved_blueprints_v1';

const INITIAL_DIRECTIVES: StrategicDirective[] = [
  {
    id: 'init-dir-1',
    title: 'Establish Federal Tax-Exempt Determination (Form 1023 / 1023-EZ / 1024-A or Sec. 115)',
    priority: 'critical',
    category: 'Entity & Tax Compliance',
    rationale:
      'EIN 43-3387304 assignment on Notice CP575E does not automatically grant tax-exempt recognition.',
    sourceCitations: 'CP_575_E__1__2fbcd836.pdf (p. 1)',
    completed: false,
    createdAt: 'Initial Corpus',
  },
  {
    id: 'init-dir-2',
    title: 'Calendar Annual Form 990 Series Filing Starting 2026 Tax Year',
    priority: 'high',
    category: 'Entity & Tax Compliance',
    rationale:
      'Three consecutive missed annual returns starting Dec 09, 2026 triggers automatic revocation of tax-exempt status.',
    sourceCitations: 'CP_575_E__1__2fbcd836.pdf (p. 1)',
    completed: false,
    createdAt: 'Initial Corpus',
  },
  {
    id: 'init-dir-3',
    title: 'Complete 3 Incomplete Edovo Criminal Justice Modules',
    priority: 'high',
    category: 'Legal & Law',
    rationale:
      'Criminal Process: The Basics, In the Courtroom, and Blackstone’s Criminal Procedure currently record "Needs Improvement".',
    sourceCitations: '_certificates6975734814639240309__1__183f8149.pdf (pp. 9, 10, 12)',
    completed: false,
    createdAt: 'Initial Corpus',
  },
];

function formatTime(): string {
  return new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

function readFileAsBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const base64 = result.includes(',') ? result.split(',')[1] : result;
      resolve(base64);
    };
    reader.onerror = () => reject(new Error('Failed to read selected PDF file.'));
    reader.readAsDataURL(file);
  });
}

export default function App() {
  const [documents, setDocuments] = useState<DocumentRecord[]>([DEFAULT_DOCUMENT]);
  const [activeDocId, setActiveDocId] = useState<string>(DEFAULT_DOCUMENT_ID);

  const [pdfFiles, setPdfFiles] = useState<CorpusPdfFile[]>(BUNDLED_PDF_FILES);
  const [corpusItems, setCorpusItems] = useState<CorpusItem[]>(INITIAL_CORPUS_ITEMS);

  const [combinedMeta, setCombinedMeta] = useState<{
    totalFiles: number;
    totalPages: number;
    byteLength: number;
  } | null>(null);

  const [activeTab, setActiveTab] = useState<NavTab>('core');
  const [knowledgeSubTab, setKnowledgeSubTab] = useState<KnowledgeSubTab>('synthesis');
  const [complianceSubTab, setComplianceSubTab] = useState<ComplianceSubTab>('dossier');

  const [ledgerFilterPreset, setLedgerFilterPreset] = useState<{
    issuer?: string;
    status?: string;
    domain?: CorpusDomain;
    key: number;
  }>({ key: 0 });

  const [vaultFileName, setVaultFileName] = useState<string>('CP_575_E__1__2fbcd836.pdf');
  const [vaultPage, setVaultPage] = useState<number | undefined>(1);
  const [sourceRequestKey, setSourceRequestKey] = useState<number>(0);

  const [completedByDoc, setCompletedByDoc] = useState<Record<string, Record<string, boolean>>>(() => {
    try {
      const raw = localStorage.getItem(STORAGE_COMPLETED_KEY);
      return raw ? JSON.parse(raw) : {};
    } catch {
      return {};
    }
  });

  const [directives, setDirectives] = useState<StrategicDirective[]>(() => {
    try {
      const raw = localStorage.getItem(STORAGE_DIRECTIVES_KEY);
      return raw ? JSON.parse(raw) : INITIAL_DIRECTIVES;
    } catch {
      return INITIAL_DIRECTIVES;
    }
  });

  const [decisions, setDecisions] = useState<DecisionVerdict[]>(() => {
    try {
      const raw = localStorage.getItem(STORAGE_DECISIONS_KEY);
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  });

  const [artifacts, setArtifacts] = useState<IntelligenceArtifact[]>(() => {
    try {
      const raw = localStorage.getItem(STORAGE_ARTIFACTS_KEY);
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  });

  const [turns, setTurns] = useState<CognitiveTurn[]>(() => {
    try {
      const raw = localStorage.getItem(STORAGE_TURNS_KEY);
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  });

  const [enableSearchGrounding, setEnableSearchGrounding] = useState<boolean>(true);
  const [enableIcTradecraft, setEnableIcTradecraft] = useState<boolean>(true);
  const [enableFemaDoctrine, setEnableFemaDoctrine] = useState<boolean>(true);
  const [enableDojCjis, setEnableDojCjis] = useState<boolean>(true);
  const [enableFccDoctrine, setEnableFccDoctrine] = useState<boolean>(true);
  const [enableUnDrafting, setEnableUnDrafting] = useState<boolean>(true);
  const [selectedUnFrameworks, setSelectedUnFrameworks] =
    useState<UnFrameworkId[]>(ALL_UN_FRAMEWORK_IDS);
  const [activeLanguage, setActiveLanguage] = useState<UnLanguageCode>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_UN_LANG_KEY) as UnLanguageCode | null;
      return saved && UN_LANGUAGES.some((l) => l.code === saved) ? saved : 'en';
    } catch {
      return 'en';
    }
  });
  const [neuralVerification, setNeuralVerification] =
    useState<NeuralAccessVerification | null>(null);
  const [neuralDispatches, setNeuralDispatches] = useState<
    NeuralCommunicationDispatch[]
  >(() => {
    try {
      const raw = localStorage.getItem(STORAGE_NEURAL_DISPATCHES_KEY);
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  });
  const [operationalMode, setOperationalMode] = useState<TelemetryOperationalMode>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_OP_MODE_KEY);
      if (saved === 'simulation' || saved === 'non-simulation' || saved === 'inactive') {
        return saved;
      }
    } catch {
      // Ignore storage read failures
    }
    return 'non-simulation';
  });
  const [selectedNeuralChannel, setSelectedNeuralChannel] = useState<string>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_NEURAL_CHANNEL_KEY);
      if (saved && (NEURAL_CHANNEL_IDS as readonly string[]).includes(saved)) {
        return saved;
      }
    } catch {
      // Ignore storage read failures
    }
    return NEURAL_CHANNEL_IDS[0];
  });
  const [selectedAgencyPreset, setSelectedAgencyPreset] = useState<string>(
    'Texas Department of Public Safety (TX DPS / CSA)'
  );
  const [activeCommOverride, setActiveCommOverride] =
    useState<ActiveCommOverrideState | null>(() => {
      try {
        const raw = localStorage.getItem(STORAGE_COMM_OVERRIDE_ACTIVE_KEY);
        return raw ? (JSON.parse(raw) as ActiveCommOverrideState) : null;
      } catch {
        return null;
      }
    });
  const [commOverrideLogs, setCommOverrideLogs] = useState<CommOverrideAuditEntry[]>(() => {
    try {
      const raw = localStorage.getItem(STORAGE_COMM_OVERRIDE_LOGS_KEY);
      return raw ? (JSON.parse(raw) as CommOverrideAuditEntry[]) : [];
    } catch {
      return [];
    }
  });
  const [burnNotices, setBurnNotices] = useState<BurnNoticeRecord[]>(() => {
    try {
      const raw = localStorage.getItem(STORAGE_BURN_NOTICES_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) return parsed as BurnNoticeRecord[];
      }
    } catch {
      // Ignore storage read failures
    }
    return INITIAL_BURN_NOTICES;
  });
  const [burnIssuers, setBurnIssuers] = useState<BurnNoticeIssuer[]>(() => {
    try {
      const raw = localStorage.getItem(STORAGE_BURN_ISSUERS_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length > 0) {
          return parsed as BurnNoticeIssuer[];
        }
      }
    } catch {
      // Ignore storage read failures
    }
    return INITIAL_BURN_ISSUERS;
  });
  const [burnNoticePrefill, setBurnNoticePrefill] =
    useState<BurnNoticePrefill | null>(null);
  const [agencyBurnNotices, setAgencyBurnNotices] = useState<AgencyBurnNoticeRecord[]>(() => {
    try {
      const raw = localStorage.getItem(STORAGE_AGENCY_BURN_NOTICES_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) return parsed as AgencyBurnNoticeRecord[];
      }
    } catch {
      // Ignore storage read failures
    }
    return INITIAL_AGENCY_BURN_NOTICES;
  });
  const [agencyPartners, setAgencyPartners] = useState<AgencyPartner[]>(() => {
    try {
      const raw = localStorage.getItem(STORAGE_AGENCY_PARTNERS_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length > 0) {
          return mergeMissingDefaultAgencies(parsed as AgencyPartner[]).next;
        }
      }
    } catch {
      // Ignore storage read failures
    }
    return INITIAL_AGENCY_PARTNERS;
  });
  const [savedBlueprints, setSavedBlueprints] = useState<SavedBlueprintRecord[]>(() => {
    try {
      const raw = localStorage.getItem(STORAGE_BLUEPRINTS_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) return parsed as SavedBlueprintRecord[];
      }
    } catch {
      // Ignore storage read failures
    }
    return [];
  });
  const [forceBindAllKey, setForceBindAllKey] = useState(0);
  const [streamUnpauseKey, setStreamUnpauseKey] = useState(0);
  const [broadcastSyncKey, setBroadcastSyncKey] = useState(0);
  const [enclaveRefreshKey, setEnclaveRefreshKey] = useState(0);
  const [isReasoning, setIsReasoning] = useState<boolean>(false);
  const [isAnalyzing, setIsAnalyzing] = useState<boolean>(false);
  const [analyzeError, setAnalyzeError] = useState<string | null>(null);
  const [isRegeneratingRoadmap, setIsRegeneratingRoadmap] = useState<boolean>(false);
  const [roadmapError, setRoadmapError] = useState<string | null>(null);
  const [uploadStatus, setUploadStatus] = useState<string | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const activeDoc = documents.find((d) => d.id === activeDocId) ?? documents[0];
  const activeCompleted = completedByDoc[activeDoc.id] ?? {};
  const activeLangMeta = getUnLanguageMeta(activeLanguage);
  const ui = UI_TRANSLATIONS[activeLanguage];

  const extraCorpusDocs = documents
    .filter((d) => !d.isDefault)
    .map((d) => ({
      name: d.name,
      entityName: d.analysis.entityName,
      summary: d.analysis.executiveSummary,
    }));

  const extraPdfsBase64 = documents
    .filter((d) => !d.isDefault && Boolean(d.pdfBase64))
    .map((d) => d.pdfBase64 as string);

  useEffect(() => {
    fetch('/api/combined-pdf/meta')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data && typeof data.totalPages === 'number') {
          setCombinedMeta(data);
        }
      })
      .catch(() => {
        // Ignore non-blocking metadata fetch failures
      });
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_COMPLETED_KEY, JSON.stringify(completedByDoc));
    } catch {
      // Ignore storage quota errors
    }
  }, [completedByDoc]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_DIRECTIVES_KEY, JSON.stringify(directives));
      localStorage.setItem(STORAGE_DECISIONS_KEY, JSON.stringify(decisions));
      localStorage.setItem(STORAGE_ARTIFACTS_KEY, JSON.stringify(artifacts));
      localStorage.setItem(STORAGE_TURNS_KEY, JSON.stringify(turns));
      localStorage.setItem(
        STORAGE_NEURAL_DISPATCHES_KEY,
        JSON.stringify(neuralDispatches)
      );
      localStorage.setItem(STORAGE_OP_MODE_KEY, operationalMode);
      localStorage.setItem(STORAGE_NEURAL_CHANNEL_KEY, selectedNeuralChannel);
      if (activeCommOverride) {
        localStorage.setItem(STORAGE_COMM_OVERRIDE_ACTIVE_KEY, JSON.stringify(activeCommOverride));
      } else {
        localStorage.removeItem(STORAGE_COMM_OVERRIDE_ACTIVE_KEY);
      }
      localStorage.setItem(STORAGE_COMM_OVERRIDE_LOGS_KEY, JSON.stringify(commOverrideLogs));
      localStorage.setItem(STORAGE_BURN_NOTICES_KEY, JSON.stringify(burnNotices));
      localStorage.setItem(STORAGE_BURN_ISSUERS_KEY, JSON.stringify(burnIssuers));
      localStorage.setItem(
        STORAGE_AGENCY_BURN_NOTICES_KEY,
        JSON.stringify(agencyBurnNotices)
      );
      localStorage.setItem(
        STORAGE_AGENCY_PARTNERS_KEY,
        JSON.stringify(agencyPartners)
      );
      localStorage.setItem(STORAGE_BLUEPRINTS_KEY, JSON.stringify(savedBlueprints));
    } catch {
      // Ignore storage quota errors
    }
  }, [
    directives,
    decisions,
    artifacts,
    turns,
    neuralDispatches,
    operationalMode,
    selectedNeuralChannel,
    activeCommOverride,
    commOverrideLogs,
    burnNotices,
    burnIssuers,
    agencyBurnNotices,
    agencyPartners,
    savedBlueprints,
  ]);

  useEffect(() => {
    document.documentElement.lang = activeLangMeta.code;
    document.documentElement.dir = activeLangMeta.isRtl ? 'rtl' : 'ltr';
    try {
      localStorage.setItem(STORAGE_UN_LANG_KEY, activeLanguage);
    } catch {
      // Ignore storage quota errors
    }
  }, [activeLanguage, activeLangMeta.code, activeLangMeta.isRtl]);

  const handleToggleStep = (stepId: string) => {
    setCompletedByDoc((prev) => {
      const current = prev[activeDoc.id] ?? {};
      return {
        ...prev,
        [activeDoc.id]: {
          ...current,
          [stepId]: !current[stepId],
        },
      };
    });
  };

  const handleToggleDirective = (id: string) => {
    setDirectives((prev) =>
      prev.map((d) => (d.id === id ? { ...d, completed: !d.completed } : d))
    );
  };

  const handleToggleUnFramework = (id: UnFrameworkId) => {
    setSelectedUnFrameworks((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleTranslateArtifact = async (
    artifactId: string,
    targetLanguage: UnLanguageCode
  ) => {
    const target = artifacts.find((a) => a.id === artifactId);
    if (!target) return;

    const response = await fetch('/api/translate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        content: target.content,
        targetLanguage,
      }),
    });
    const data = await response.json();
    if (!response.ok) {
      throw new Error(data.error || 'Failed to translate artifact.');
    }
    setArtifacts((prev) =>
      prev.map((art) =>
        art.id === artifactId
          ? {
              ...art,
              content: data.translatedContent || art.content,
              language: targetLanguage,
            }
          : art
      )
    );
  };

  const handleExecuteCommOverride = async (
    rawCommandText: string,
    source: 'core' | 'neural',
    sessionTokenOverride?: string,
    actorOverride?: string
  ): Promise<{
    status: CommOverrideAuditEntry['status'];
    summary: string;
    action: string;
  }> => {
    const parsed = parseCommOverrideCommand(rawCommandText, {
      assumeOverrideContext: source === 'neural',
    });
    const actor =
      actorOverride ||
      neuralVerification?.verifiedLabel ||
      'Operator Command (EIN 43-3387304 / JONB)';
    const token = sessionTokenOverride || neuralVerification?.sessionToken;

    const appendCoreTurn = (summaryText: string, actions: AgentActionLog[]) => {
      if (source !== 'core') return;
      const userTurn: CognitiveTurn = {
        id: `u-${Date.now()}`,
        role: 'user',
        content: rawCommandText.trim(),
        timestamp: formatTime(),
      };
      const aiTurn: CognitiveTurn = {
        id: `ai-${Date.now() + 1}`,
        role: 'intelligence',
        content: summaryText,
        actionsExecuted: actions,
        timestamp: formatTime(),
      };
      setTurns((prev) => [...prev, userTurn, aiTurn]);
    };

    if (parsed.action === 'help') {
      const helpBody = [
        '### Communications & Neural GovComm Override Commands',
        '- `/override neuralcommgov signal-traffic` — Reroute Neural GovComm to Signal Traffic & Encrypted Dispatch Operations, bind all credentials, and force live telemetry.',
        '- `/override channel fema` (or `doj`, `corrections`, `executive`) — Override active channel & recipient agency.',
        '- `/override telemetry live | simulation | standby` — Override signal telemetry stream mode and unpause capture.',
        '- `/override flash <message>` — Transmit an IMMEDIATE priority override broadcast bulletin (requires verified Government-Only Access).',
        '- `/override rotate <reason>` — Force a post-quantum enclave key epoch rotation (requires verified Government-Only Access).',
        '- `/override nominal` — Disengage active override posture and return to nominal operation.',
      ].join('\n');
      const entry = createOverrideAuditEntry({
        commandText: parsed.rawCommand,
        target: parsed.target,
        action: parsed.action,
        status: 'INFO',
        summary: 'Displayed override command syntax reference.',
        actor,
      });
      setCommOverrideLogs((prev) => appendOverrideAuditEntry(prev, entry));
      appendCoreTurn(helpBody, [{ tool: 'comm_override', summary: 'Displayed command syntax' }]);
      return { status: 'INFO', summary: entry.summary, action: parsed.action };
    }

    if (parsed.action === 'clear-override') {
      setActiveCommOverride(null);
      const entry = createOverrideAuditEntry({
        commandText: parsed.rawCommand,
        target: parsed.target,
        action: parsed.action,
        status: 'CLEARED',
        summary: 'Override disengaged; communications & Neural GovComm returned to nominal posture.',
        actor,
      });
      setCommOverrideLogs((prev) => appendOverrideAuditEntry(prev, entry));
      appendCoreTurn(
        '**Communications Override Disengaged.** Communications and Neural GovComm have returned to nominal posture.',
        [{ tool: 'comm_override', summary: 'Cleared active override state' }]
      );
      return { status: 'CLEARED', summary: entry.summary, action: parsed.action };
    }

    // Apply immediate client communications/Neural GovComm posture changes
    const appliedDetails: string[] = [];
    if (parsed.channel) {
      setSelectedNeuralChannel(parsed.channel);
      appliedDetails.push(`Channel -> ${parsed.channel}`);
    }
    if (parsed.agency) {
      setSelectedAgencyPreset(parsed.agency);
      appliedDetails.push(`Agency -> ${parsed.agency}`);
    }
    if (parsed.telemetryMode) {
      setOperationalMode(parsed.telemetryMode);
      appliedDetails.push(`Telemetry -> ${parsed.telemetryMode}`);
    }
    if (parsed.unpauseStream) {
      setStreamUnpauseKey((k) => k + 1);
    }
    if (parsed.bindAllCredentials) {
      setForceBindAllKey((k) => k + 1);
      appliedDetails.push('All system credentials bound');
    }

    if (parsed.action === 'flash-broadcast') {
      if (!token) {
        const nextOverride = buildActiveOverrideState(parsed, actor);
        setActiveCommOverride(nextOverride);
        const msg =
          'Local posture updated, but Government-Only Access verification is required before sealing an IMMEDIATE override broadcast.';
        const entry = createOverrideAuditEntry({
          commandText: parsed.rawCommand,
          target: parsed.target,
          action: parsed.action,
          status: 'AUTH_REQUIRED',
          summary: msg,
          actor,
        });
        setCommOverrideLogs((prev) => appendOverrideAuditEntry(prev, entry));
        appendCoreTurn(
          `**Override Queued (Verification Required):** ${msg} Open **Neural GovComm** to verify Officer credentials and transmit the broadcast.`,
          [{ tool: 'comm_override', summary: msg }]
        );
        return { status: 'AUTH_REQUIRED', summary: msg, action: parsed.action };
      }

      const resp = await fetch('/api/neural-comm/broadcasts', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          title: parsed.broadcastTitle,
          channel: parsed.channel ?? selectedNeuralChannel,
          targetAgency: parsed.agency ?? selectedAgencyPreset,
          classificationBanner:
            'OFFICIAL GOVERNMENT ACCESS ONLY — COMMAND OVERRIDE IMMEDIATE PRECEDENCE',
          precedence: parsed.broadcastPrecedence ?? 'IMMEDIATE',
          scriptText: parsed.broadcastScript,
          boundCredentialCount: corpusItems.filter((i) => i.issuer !== 'IRS').length,
        }),
      });
      const data = await resp.json();
      if (resp.status === 401) {
        setNeuralVerification(null);
        throw new Error(data.error || 'Session expired. Re-verify Government-Only Access.');
      }
      if (!resp.ok) {
        throw new Error(data.error || 'Failed to seal override broadcast.');
      }
      setBroadcastSyncKey((k) => k + 1);
      setEnclaveRefreshKey((k) => k + 1);
      const summary = `Sealed & posted ${parsed.broadcastPrecedence ?? 'IMMEDIATE'} override broadcast (${data.broadcast?.broadcastId ?? 'JBEG-BC'}) and synchronized ${appliedDetails.join(', ')}.`;
      setActiveCommOverride(buildActiveOverrideState(parsed, actor));
      setCommOverrideLogs((prev) =>
        appendOverrideAuditEntry(
          prev,
          createOverrideAuditEntry({
            commandText: parsed.rawCommand,
            target: parsed.target,
            action: parsed.action,
            status: 'EXECUTED',
            summary,
            actor,
          })
        )
      );
      appendCoreTurn(`**Communications Override Executed:** ${summary}`, [
        { tool: 'comm_override', summary },
      ]);
      return { status: 'EXECUTED', summary, action: parsed.action };
    }

    if (parsed.action === 'key-rotate') {
      if (!token) {
        setActiveCommOverride(buildActiveOverrideState(parsed, actor));
        const msg =
          'Government-Only Access verification is required before executing an emergency enclave key epoch rotation.';
        setCommOverrideLogs((prev) =>
          appendOverrideAuditEntry(
            prev,
            createOverrideAuditEntry({
              commandText: parsed.rawCommand,
              target: parsed.target,
              action: parsed.action,
              status: 'AUTH_REQUIRED',
              summary: msg,
              actor,
            })
          )
        );
        appendCoreTurn(`**Override Blocked (Verification Required):** ${msg}`, [
          { tool: 'comm_override', summary: msg },
        ]);
        return { status: 'AUTH_REQUIRED', summary: msg, action: parsed.action };
      }

      const resp = await fetch('/api/enclave/rotate', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          reason: parsed.rotationReason || 'COMMAND OVERRIDE: Emergency enclave key epoch rotation',
        }),
      });
      const data = await resp.json();
      if (resp.status === 401) {
        setNeuralVerification(null);
        throw new Error(data.error || 'Session expired. Re-verify Government-Only Access.');
      }
      if (!resp.ok) {
        throw new Error(data.error || 'Emergency key epoch rotation failed.');
      }
      setEnclaveRefreshKey((k) => k + 1);
      const summary = `Emergency enclave key rotation executed -> Epoch #${data.status?.activeEpoch ?? '?'} (${data.status?.activeKeyId ?? 'active'}).`;
      setActiveCommOverride(buildActiveOverrideState(parsed, actor));
      setCommOverrideLogs((prev) =>
        appendOverrideAuditEntry(
          prev,
          createOverrideAuditEntry({
            commandText: parsed.rawCommand,
            target: parsed.target,
            action: parsed.action,
            status: 'EXECUTED',
            summary,
            actor,
          })
        )
      );
      appendCoreTurn(`**Neural GovComm Override Executed:** ${summary}`, [
        { tool: 'comm_override', summary },
      ]);
      return { status: 'EXECUTED', summary, action: parsed.action };
    }

    const summary =
      appliedDetails.length > 0
        ? `Override engaged (${parsed.target}): ${appliedDetails.join(' · ')}.`
        : parsed.summaryLabel;
    setActiveCommOverride(buildActiveOverrideState(parsed, actor));
    setCommOverrideLogs((prev) =>
      appendOverrideAuditEntry(
        prev,
        createOverrideAuditEntry({
          commandText: parsed.rawCommand,
          target: parsed.target,
          action: parsed.action,
          status: 'EXECUTED',
          summary,
          actor,
        })
      )
    );
    appendCoreTurn(`**Communications & Neural GovComm Override Executed:** ${summary}`, [
      { tool: 'comm_override', summary },
    ]);
    return { status: 'EXECUTED', summary, action: parsed.action };
  };

  const handleClearCommOverride = () => {
    void handleExecuteCommOverride('/override nominal', 'neural');
  };

  const handleExecuteCommand = async (commandText: string) => {
    const trimmed = commandText.trim();
    if (!trimmed || isReasoning) return;

    if (detectCommOverrideIntent(trimmed)) {
      try {
        await handleExecuteCommOverride(trimmed, 'core');
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Override command failed.';
        setTurns((prev) => [
          ...prev,
          { id: `u-${Date.now()}`, role: 'user', content: trimmed, timestamp: formatTime() },
          {
            id: `err-${Date.now() + 1}`,
            role: 'intelligence',
            content: msg,
            timestamp: formatTime(),
            isError: true,
          },
        ]);
      }
      return;
    }

    const userTurn: CognitiveTurn = {
      id: `u-${Date.now()}`,
      role: 'user',
      content: trimmed,
      timestamp: formatTime(),
    };

    const nextHistory = [...turns, userTurn];
    setTurns(nextHistory);
    setActiveTab('core');
    setIsReasoning(true);

    try {
      const payloadMessages = nextHistory
        .filter((t) => !t.isError)
        .map((t) => ({ role: t.role, content: t.content }));

      const response = await fetch('/api/intelligence/reason', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          messages: payloadMessages,
          extraCorpusDocs,
          extraPdfsBase64,
          activeDirectives: directives,
          enableSearchGrounding,
          enableIcTradecraft,
          enableFemaDoctrine,
          enableDojCjis,
          enableFccDoctrine,
          enableUnDrafting,
          selectedUnFrameworks,
          outputLanguage: activeLanguage,
        }),
      });

      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || `Server error (${response.status})`);
      }

      if (Array.isArray(data.newDirectives) && data.newDirectives.length > 0) {
        setDirectives((prev) => [...data.newDirectives, ...prev]);
      }
      if (Array.isArray(data.newDecisions) && data.newDecisions.length > 0) {
        setDecisions((prev) => [...data.newDecisions, ...prev]);
      }
      if (Array.isArray(data.newArtifacts) && data.newArtifacts.length > 0) {
        setArtifacts((prev) => [...data.newArtifacts, ...prev]);
      }

      const aiTurn: CognitiveTurn = {
        id: `ai-${Date.now()}`,
        role: 'intelligence',
        content: data.reply || 'Cognitive operation complete.',
        actionsExecuted: (data.actionsExecuted as AgentActionLog[]) || [],
        groundingSources: (data.groundingSources as GroundingSource[]) || [],
        timestamp: formatTime(),
      };
      setTurns((prev) => [...prev, aiTurn]);
    } catch (err) {
      const errorText = err instanceof Error ? err.message : 'Unable to execute cognitive operation.';
      const errTurn: CognitiveTurn = {
        id: `err-${Date.now()}`,
        role: 'intelligence',
        content: errorText,
        timestamp: formatTime(),
        isError: true,
      };
      setTurns((prev) => [...prev, errTurn]);
    } finally {
      setIsReasoning(false);
    }
  };

  const handleRunUnifiedSynthesis = async (options?: {
    prompt?: string;
    state?: string;
    dojKeyword?: string;
  }) => {
    if (isReasoning) return;
    const targetState = options?.state || 'TX';
    const kw = options?.dojKeyword?.trim() || '';
    const customPrompt = options?.prompt?.trim() || '';

    const userLabel =
      customPrompt ||
      `Run Unified Multi-API Synthesis (Combined Master PDF + OpenFEMA ${targetState} + DOJ Open Data${
        kw ? ` "${kw}"` : ''
      } + Post-Quantum Enclave + Gemini 4 Hydrogen)`;

    const userTurn: CognitiveTurn = {
      id: `u-${Date.now()}`,
      role: 'user',
      content: userLabel,
      timestamp: formatTime(),
    };
    setTurns((prev) => [...prev, userTurn]);
    setActiveTab('core');
    setIsReasoning(true);

    try {
      const response = await fetch('/api/unified/synthesize', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt: customPrompt || undefined,
          state: targetState,
          dojKeyword: kw || undefined,
          extraCorpusDocs,
          extraPdfsBase64,
          outputLanguage: activeLanguage,
        }),
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || `Server error (${response.status})`);
      }

      const aiTurn: CognitiveTurn = {
        id: `ai-${Date.now()}`,
        role: 'intelligence',
        content: data.reply || 'Unified Multi-API synthesis completed.',
        actionsExecuted: (data.actionsExecuted as AgentActionLog[]) || [],
        groundingSources: (data.groundingSources as GroundingSource[]) || [],
        timestamp: formatTime(),
      };
      setTurns((prev) => [...prev, aiTurn]);
    } catch (err) {
      const errorText = err instanceof Error ? err.message : 'Unable to complete unified API synthesis.';
      const errTurn: CognitiveTurn = {
        id: `err-${Date.now()}`,
        role: 'intelligence',
        content: errorText,
        timestamp: formatTime(),
        isError: true,
      };
      setTurns((prev) => [...prev, errTurn]);
    } finally {
      setIsReasoning(false);
    }
  };

  const handleResetSession = () => {
    setTurns([]);
  };

  const handleReanalyze = async () => {
    setIsAnalyzing(true);
    setAnalyzeError(null);
    try {
      const response = await fetch('/api/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          useDefaultPdf: activeDoc.isDefault,
          activeFileName: activeDoc.isDefault ? activeDoc.name : undefined,
          pdfBase64: activeDoc.pdfBase64,
          fileName: activeDoc.name,
        }),
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || 'Failed to analyze PDF.');
      }
      const freshAnalysis = data.analysis as DocumentAnalysis;
      setDocuments((prev) =>
        prev.map((d) => (d.id === activeDoc.id ? { ...d, analysis: freshAnalysis } : d))
      );
    } catch (err) {
      setAnalyzeError(err instanceof Error ? err.message : 'PDF analysis failed.');
    } finally {
      setIsAnalyzing(false);
    }
  };

  const handleRegenerateRoadmap = async (focusArea: string) => {
    setIsRegeneratingRoadmap(true);
    setRoadmapError(null);
    try {
      const response = await fetch('/api/roadmap', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          useDefaultPdf: activeDoc.isDefault,
          activeFileName: activeDoc.isDefault ? activeDoc.name : undefined,
          pdfBase64: activeDoc.pdfBase64,
          extraCorpusDocs,
          focusArea,
        }),
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || 'Failed to regenerate compliance plan.');
      }
      const steps = data.steps as RoadmapStep[];
      setDocuments((prev) =>
        prev.map((d) => (d.id === activeDoc.id ? { ...d, roadmap: steps } : d))
      );
    } catch (err) {
      setRoadmapError(err instanceof Error ? err.message : 'Unable to regenerate plan.');
    } finally {
      setIsRegeneratingRoadmap(false);
    }
  };

  const handleFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    if (file.type !== 'application/pdf' && !file.name.toLowerCase().endsWith('.pdf')) {
      setUploadError('Please select a valid PDF document (.pdf).');
      return;
    }
    if (file.size > 14 * 1024 * 1024) {
      setUploadError('PDF exceeds the 14 MB upload limit. Please select a smaller file.');
      return;
    }

    setUploadError(null);
    setUploadStatus(`Combining ${file.name} into Master PDF & AI brain...`);

    try {
      const base64 = await readFileAsBase64(file);
      const blobUrl = URL.createObjectURL(file);

      const [analyzeRes, roadmapRes] = await Promise.all([
        fetch('/api/analyze', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            useDefaultPdf: false,
            pdfBase64: base64,
            fileName: file.name,
          }),
        }),
        fetch('/api/roadmap', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            useDefaultPdf: false,
            pdfBase64: base64,
            extraCorpusDocs,
          }),
        }),
      ]);

      const analyzeData = await analyzeRes.json();
      if (!analyzeRes.ok) {
        throw new Error(analyzeData.error || 'PDF extraction failed.');
      }
      const roadmapData = await roadmapRes.json();
      if (!roadmapRes.ok) {
        throw new Error(roadmapData.error || 'Roadmap generation failed.');
      }

      const parsedAnalysis = analyzeData.analysis as DocumentAnalysis;
      const newDoc: DocumentRecord = {
        id: `doc-${Date.now()}`,
        name: file.name,
        fileUrl: blobUrl,
        isDefault: false,
        pdfBase64: base64,
        pageCountLabel: `${Math.max(1, Math.round(file.size / 1024))} KB PDF`,
        uploadedAt: new Date().toLocaleDateString('en-US', {
          month: 'long',
          day: '2-digit',
          year: 'numeric',
        }),
        analysis: parsedAnalysis,
        roadmap: (roadmapData.steps as RoadmapStep[]) || [],
      };

      const newVaultFile: CorpusPdfFile = {
        id: `vault-${Date.now()}`,
        fileName: file.name,
        fileUrl: blobUrl,
        issuer: 'Uploaded',
        pageCount: 1,
        category: parsedAnalysis.noticeCode || 'Uploaded PDF',
        summary: parsedAnalysis.executiveSummary,
        isUploaded: true,
        pdfBase64: base64,
      };

      const newLedgerItem: CorpusItem = {
        id: `item-up-${Date.now()}`,
        fileName: file.name,
        fileUrl: blobUrl,
        title: parsedAnalysis.documentTitle || file.name,
        issuer: 'Uploaded',
        recipient: parsedAnalysis.entityName || 'JON WILLIAM BRAMMER',
        date: parsedAnalysis.noticeDate || newDoc.uploadedAt,
        sortDate: new Date().toISOString().slice(0, 10),
        status: 'Indexed',
        domain: 'Entity & Tax Compliance',
        clockHours: 0,
        ceus: 0,
        code: parsedAnalysis.primaryIdentifierValue || undefined,
        summary: parsedAnalysis.executiveSummary,
      };

      setDocuments((prev) => [newDoc, ...prev]);
      setPdfFiles((prev) => [newVaultFile, ...prev]);
      setCorpusItems((prev) => [newLedgerItem, ...prev]);
      setActiveDocId(newDoc.id);
      setVaultFileName(file.name);
      setVaultPage(undefined);
      setActiveTab('core');
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Unable to process uploaded PDF.');
    } finally {
      setUploadStatus(null);
    }
  };

  const openSourceInCombinedView = (fileName: string, page?: number) => {
    setVaultFileName(fileName);
    setVaultPage(page);
    setSourceRequestKey((prev) => prev + 1);
    setActiveTab('combined');
  };

  const navItems: Array<{ id: NavTab; label: string }> = [
    { id: 'core', label: ui.navCore },
    { id: 'combined', label: ui.navCombined },
    { id: 'knowledge', label: ui.navKnowledge },
    { id: 'compliance', label: ui.navCompliance },
  ];

  return (
    <div
      dir={activeLangMeta.isRtl ? 'rtl' : 'ltr'}
      lang={activeLangMeta.code}
      className="flex h-screen flex-col overflow-hidden bg-slate-50 text-slate-900"
    >
      <input
        ref={fileInputRef}
        type="file"
        accept="application/pdf"
        onChange={handleFileSelected}
        className="hidden"
      />

      {/* Strict 3-Zone Top Bar Contract */}
      <header className="flex items-center justify-between gap-8 border-b border-slate-200 bg-white px-6 py-3.5 shrink-0">
        <button
          type="button"
          onClick={() => setActiveTab('core')}
          title="Burn Noticer Gov — Jon Brammer Enterprise"
          className="font-display text-base font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 rounded"
        >
          Burn Noticer Gov
        </button>

        <nav className="hidden md:flex items-center gap-6" aria-label="Primary sections">
          {navItems.map((item) => {
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`border-b-2 py-1 text-sm font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                  active
                    ? 'border-blue-700 text-slate-900'
                    : 'border-transparent text-slate-600 hover:text-slate-900'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </nav>

        <div className="flex items-center gap-2 shrink-0">
          <PWAInstallButton />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            disabled={Boolean(uploadStatus)}
            className="inline-flex items-center gap-2 rounded-lg bg-blue-700 px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-blue-800 disabled:opacity-60 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
          >
            {uploadStatus ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <Upload className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            <span>{ui.mergePdf}</span>
          </button>
        </div>
      </header>

      {/* Global Access Utility Bar: 6 UN Official Languages */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-slate-50 px-4 py-2 shrink-0 sm:px-6">
        <div className="flex flex-wrap items-center gap-2 min-w-0">
          <span className="text-xs font-medium text-slate-600 whitespace-nowrap shrink-0">
            {ui.globalAccessLabel}
          </span>
          <div
            role="group"
            aria-label={ui.globalAccessLabel}
            className="flex flex-wrap items-center gap-1 rounded-lg border border-slate-200 bg-white p-0.5"
          >
            {UN_LANGUAGES.map((lang) => {
              const active = activeLanguage === lang.code;
              return (
                <button
                  key={lang.code}
                  type="button"
                  onClick={() => setActiveLanguage(lang.code)}
                  aria-pressed={active}
                  className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                    active
                      ? 'bg-slate-900 text-white'
                      : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                  }`}
                >
                  {lang.nativeName}
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex items-center gap-3 whitespace-nowrap shrink-0">
          <div className="hidden sm:flex items-center gap-2 text-xs text-slate-500">
            <span className="font-mono tabular-nums">EIN 43-3387304</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono">JONB</span>
          </div>
          <CloudSyncButton
            agencies={agencyPartners}
            agencyNotices={agencyBurnNotices}
            directives={directives}
            onApplyPulledWorkspace={(pulled) => {
              if (pulled.agencies.length > 0) {
                setAgencyPartners(pulled.agencies);
              }
              if (pulled.agencyNotices.length > 0) {
                setAgencyBurnNotices(pulled.agencyNotices);
              }
              if (pulled.directives.length > 0) {
                setDirectives(pulled.directives);
              }
            }}
          />
        </div>
      </div>

      {/* Compact Mobile Nav Strip */}
      <div className="flex flex-wrap items-center gap-1.5 border-b border-slate-200 bg-white px-4 py-2 md:hidden shrink-0">
        {navItems.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setActiveTab(item.id)}
            className={`rounded-md px-2.5 py-1 text-xs font-medium whitespace-nowrap shrink-0 ${
              activeTab === item.id
                ? 'bg-slate-900 text-white'
                : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {/* Upload Progress or Error Banner */}
      {(uploadStatus || uploadError) && (
        <div className="border-b border-slate-200 bg-white px-6 py-2.5 shrink-0">
          {uploadStatus && (
            <div className="flex items-center gap-2 text-xs font-medium text-blue-800">
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              <span>{uploadStatus}</span>
            </div>
          )}
          {uploadError && (
            <div role="alert" className="flex items-center justify-between gap-3 text-xs text-red-700">
              <div className="flex items-center gap-2">
                <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>{uploadError}</span>
              </div>
              <button
                type="button"
                onClick={() => setUploadError(null)}
                aria-label="Dismiss error"
                className="rounded p-1 hover:bg-red-50"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}
        </div>
      )}

      {/* Main Content Area */}
      <main className="min-h-0 flex-1 overflow-y-auto">
        {activeTab === 'core' && (
          <CommandCoreView
            totalFiles={pdfFiles.length}
            totalPages={combinedMeta?.totalPages ?? null}
            turns={turns}
            directives={directives}
            decisions={decisions}
            artifacts={artifacts}
            isReasoning={isReasoning}
            enableSearchGrounding={enableSearchGrounding}
            enableIcTradecraft={enableIcTradecraft}
            enableFemaDoctrine={enableFemaDoctrine}
            enableDojCjis={enableDojCjis}
            enableFccDoctrine={enableFccDoctrine}
            enableUnDrafting={enableUnDrafting}
            activeLanguage={activeLanguage}
            ui={ui}
            onToggleSearchGrounding={() => setEnableSearchGrounding((prev) => !prev)}
            onToggleIcTradecraft={() => setEnableIcTradecraft((prev) => !prev)}
            onToggleFemaDoctrine={() => setEnableFemaDoctrine((prev) => !prev)}
            onToggleDojCjis={() => setEnableDojCjis((prev) => !prev)}
            onToggleFccDoctrine={() => setEnableFccDoctrine((prev) => !prev)}
            onToggleUnDrafting={() => setEnableUnDrafting((prev) => !prev)}
            onExecuteCommand={handleExecuteCommand}
            onRunUnifiedSynthesis={handleRunUnifiedSynthesis}
            onResetSession={handleResetSession}
            onToggleDirective={handleToggleDirective}
            onTranslateArtifact={handleTranslateArtifact}
            onOpenNeuralComm={() => {
              setComplianceSubTab('neural');
              setActiveTab('compliance');
            }}
            activeCommOverride={activeCommOverride}
            onClearCommOverride={handleClearCommOverride}
          />
        )}

        {activeTab === 'combined' && (
          <CombinedPdfView
            pdfFiles={pdfFiles}
            combinedMeta={combinedMeta}
            extraPdfsBase64={extraPdfsBase64}
            selectedSourceFile={vaultFileName}
            selectedSourcePage={vaultPage}
            sourceRequestKey={sourceRequestKey}
            onSelectSourceFile={(fileName, page) => {
              setVaultFileName(fileName);
              setVaultPage(page);
            }}
          />
        )}

        {activeTab === 'knowledge' && (
          <div>
            <div className="border-b border-slate-200 bg-white px-4 py-3 sm:px-6">
              <div className="mx-auto flex max-w-5xl flex-wrap items-center gap-1">
                <button
                  type="button"
                  onClick={() => setKnowledgeSubTab('synthesis')}
                  className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    knowledgeSubTab === 'synthesis'
                      ? 'bg-slate-900 text-white'
                      : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                  }`}
                >
                  {ui.subSynthesis}
                </button>
                <button
                  type="button"
                  onClick={() => setKnowledgeSubTab('ledger')}
                  className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    knowledgeSubTab === 'ledger'
                      ? 'bg-slate-900 text-white'
                      : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                  }`}
                >
                  {ui.subLedger} ({corpusItems.length})
                </button>
                <button
                  type="button"
                  onClick={() => setKnowledgeSubTab('ml-lab')}
                  className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    knowledgeSubTab === 'ml-lab'
                      ? 'bg-slate-900 text-white'
                      : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                  }`}
                >
                  {ui.subMlLab}
                </button>
              </div>
            </div>

            {knowledgeSubTab === 'synthesis' ? (
              <MergedIntelligenceView
                pdfFiles={pdfFiles}
                corpusItems={corpusItems}
                onAskMergedAi={(prompt) => handleExecuteCommand(prompt)}
                onNavigateLedger={(preset) => {
                  setLedgerFilterPreset({ ...preset, key: Date.now() });
                  setKnowledgeSubTab('ledger');
                }}
                onOpenPdfFile={openSourceInCombinedView}
                onNavigateCompliance={() => {
                  setComplianceSubTab('roadmap');
                  setActiveTab('compliance');
                }}
              />
            ) : knowledgeSubTab === 'ledger' ? (
              <CredentialLedgerView
                key={ledgerFilterPreset.key}
                items={corpusItems}
                initialIssuerFilter={ledgerFilterPreset.issuer ?? 'all'}
                initialStatusFilter={ledgerFilterPreset.status ?? 'all'}
                initialDomainFilter={ledgerFilterPreset.domain ?? 'all'}
                onOpenPdf={openSourceInCombinedView}
                onAskAboutItem={(item) =>
                  handleExecuteCommand(
                    `Analyze "${item.title}" (${item.issuer}, ${item.date}, Status: ${item.status}) within our combined ${combinedMeta?.totalPages ?? CORPUS_STATS.totalPages}-page Master PDF and state how it strengthens JON BRAMMER ENTERPRISE GOVERNMENT or what action is required.`
                  )
                }
              />
            ) : (
              <MlIntelligenceLabView
                activeDoc={activeDoc}
                completedStepIds={activeCompleted}
                corpusItems={corpusItems}
                pdfFiles={pdfFiles}
                directives={directives}
                burnNotices={burnNotices}
                enabledDoctrineCount={
                  [
                    enableIcTradecraft,
                    enableFemaDoctrine,
                    enableDojCjis,
                    enableFccDoctrine,
                    enableUnDrafting,
                    enableSearchGrounding,
                  ].filter(Boolean).length
                }
                totalDoctrineCount={6}
                onOpenPdf={openSourceInCombinedView}
                onSendToCore={(prompt) => handleExecuteCommand(prompt)}
              />
            )}
          </div>
        )}

        {activeTab === 'compliance' && (
          <div>
            <div className="border-b border-slate-200 bg-white px-4 py-3 sm:px-6">
              <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-start gap-1 lg:justify-center">
                {(
                  [
                    { id: 'dossier', label: ui.subDossier },
                    { id: 'roadmap', label: ui.subRoadmap },
                    { id: 'extensions', label: ui.subExtensions },
                    { id: 'drafts', label: ui.subDrafts },
                    { id: 'neural', label: ui.subNeuralComm },
                    {
                      id: 'burn-notices',
                      label: `${ui.subBurnNotice} (${burnNotices.filter((n) => n.status === 'ACTIVE').length}/${burnNotices.length})`,
                    },
                    {
                      id: 'agency-burn-notices',
                      label: `${ui.subAgencyBurnNotice} (${agencyBurnNotices.filter((n) => n.status === 'ACTIVE').length}/${agencyBurnNotices.length})`,
                    },
                    { id: 'github', label: ui.subGitHub },
                    { id: 'blueprint', label: ui.subBlueprint },
                  ] as const
                ).map((sub) => (
                  <button
                    key={sub.id}
                    type="button"
                    onClick={() => setComplianceSubTab(sub.id)}
                    className={`rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                      complianceSubTab === sub.id
                        ? 'bg-slate-900 text-white'
                        : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                    }`}
                  >
                    {sub.label}
                  </button>
                ))}
              </div>
            </div>

            {complianceSubTab === 'dossier' && (
              <OverviewView
                doc={activeDoc}
                completedIds={activeCompleted}
                corpusItems={corpusItems}
                directives={directives}
                onOpenRoadmap={() => setComplianceSubTab('roadmap')}
                onInspectIrsNotices={() => {
                  setLedgerFilterPreset({ issuer: 'IRS', key: Date.now() });
                  setKnowledgeSubTab('ledger');
                  setActiveTab('knowledge');
                }}
                onAskQuestion={(q) => handleExecuteCommand(q)}
                onReanalyze={handleReanalyze}
                isAnalyzing={isAnalyzing}
                analyzeError={analyzeError}
              />
            )}

            {complianceSubTab === 'roadmap' && (
              <CompliancePlanView
                doc={activeDoc}
                completedIds={activeCompleted}
                onToggleStep={handleToggleStep}
                onRegenerateRoadmap={handleRegenerateRoadmap}
                isRegenerating={isRegeneratingRoadmap}
                roadmapError={roadmapError}
                onAskAboutStep={(step) =>
                  handleExecuteCommand(
                    `Execute compliance step ${step.stepNumber} ("${step.title}", reference ${step.formOrReference}) for ${activeDoc.analysis.entityName} and record any required directives.`
                  )
                }
              />
            )}

            {complianceSubTab === 'extensions' && (
              <TaxExtensionsView
                entityName={activeDoc.analysis.entityName}
                ein={activeDoc.analysis.primaryIdentifierValue}
                careOf={activeDoc.analysis.careOf}
                onOpenInCombined={openSourceInCombinedView}
                onAskQuestion={(q) => handleExecuteCommand(q)}
              />
            )}

            {complianceSubTab === 'drafts' && (
              <DraftStudioView
                doc={activeDoc}
                extraCorpusDocs={extraCorpusDocs}
                extraPdfsBase64={extraPdfsBase64}
                activeLanguage={activeLanguage}
                ui={ui}
                selectedUnFrameworks={selectedUnFrameworks}
                onToggleUnFramework={handleToggleUnFramework}
              />
            )}

            {complianceSubTab === 'neural' && (
              <NeuralCommView
                corpusItems={corpusItems}
                extraCorpusDocs={extraCorpusDocs}
                extraPdfsBase64={extraPdfsBase64}
                activeLanguage={activeLanguage}
                ui={ui}
                verification={neuralVerification}
                dispatches={neuralDispatches}
                operationalMode={operationalMode}
                selectedChannel={selectedNeuralChannel}
                agencyPreset={selectedAgencyPreset}
                activeCommOverride={activeCommOverride}
                commOverrideLogs={commOverrideLogs}
                forceBindAllKey={forceBindAllKey}
                streamUnpauseKey={streamUnpauseKey}
                broadcastSyncKey={broadcastSyncKey}
                enclaveRefreshKey={enclaveRefreshKey}
                onOperationalModeChange={setOperationalMode}
                onSelectedChannelChange={setSelectedNeuralChannel}
                onAgencyPresetChange={setSelectedAgencyPreset}
                onExecuteCommOverride={(cmd, tokenOverride, actorOverride) =>
                  handleExecuteCommOverride(cmd, 'neural', tokenOverride, actorOverride)
                }
                onClearCommOverrideLogs={() => setCommOverrideLogs([])}
                onVerifyAccess={setNeuralVerification}
                onDispatchCreated={(dispatch) =>
                  setNeuralDispatches((prev) => [dispatch, ...prev])
                }
                onDispatchUpdated={(updated) =>
                  setNeuralDispatches((prev) =>
                    prev.map((d) => (d.id === updated.id ? updated : d))
                  )
                }
                onClearDispatches={() => setNeuralDispatches([])}
                onOpenPdf={openSourceInCombinedView}
                onOpenBurnNoticeForTarget={(prefill) => {
                  setBurnNoticePrefill({ ...prefill, key: Date.now() });
                  setComplianceSubTab('burn-notices');
                  setActiveTab('compliance');
                }}
              />
            )}

            {complianceSubTab === 'burn-notices' && (
              <BurnNoticeView
                notices={burnNotices}
                issuers={burnIssuers}
                corpusItems={corpusItems}
                dispatches={neuralDispatches}
                prefill={burnNoticePrefill}
                activeActorLabel={
                  neuralVerification
                    ? `${neuralVerification.verifiedLabel} (${neuralVerification.mode})`
                    : 'Office of the Executive Director (EIN 43-3387304)'
                }
                onIssueNotice={(notice) =>
                  setBurnNotices((prev) => [notice, ...prev])
                }
                onUpdateNotice={(updated) =>
                  setBurnNotices((prev) =>
                    prev.map((n) => (n.id === updated.id ? updated : n))
                  )
                }
                onAddIssuer={(issuer) =>
                  setBurnIssuers((prev) => [...prev, issuer])
                }
                onUpdateIssuerStatus={(issuerId: string, status: BurnNoticeIssuerStatus) =>
                  setBurnIssuers((prev) =>
                    prev.map((iss) => (iss.id === issuerId ? { ...iss, status } : iss))
                  )
                }
                onBriefCore={(prompt) => handleExecuteCommand(prompt)}
                onActivateAllNotices={() => {
                  const actor = neuralVerification
                    ? `${neuralVerification.verifiedLabel} (${neuralVerification.mode})`
                    : 'Office of the Executive Director (EIN 43-3387304)';
                  const nextNotices = activateAllBurnNotices(burnNotices, actor);
                  const nextIssuers = activateAllBurnIssuers(burnIssuers);
                  if (nextNotices.activatedCount > 0) setBurnNotices(nextNotices.next);
                  if (nextIssuers.activatedCount > 0) setBurnIssuers(nextIssuers.next);
                  return {
                    activatedNotices: nextNotices.activatedCount,
                    activatedIssuers: nextIssuers.activatedCount,
                  };
                }}
                onResetDemoData={() => {
                  setBurnNotices(INITIAL_BURN_NOTICES);
                  setBurnIssuers(INITIAL_BURN_ISSUERS);
                  setBurnNoticePrefill(null);
                }}
              />
            )}

            {complianceSubTab === 'agency-burn-notices' && (
              <AgencyBurnNoticeView
                agencyNotices={agencyBurnNotices}
                agencies={agencyPartners}
                internalNotices={burnNotices}
                issuers={burnIssuers}
                dispatches={neuralDispatches}
                activeActorLabel={
                  neuralVerification
                    ? `${neuralVerification.verifiedLabel} (${neuralVerification.mode})`
                    : 'Office of the Executive Director (EIN 43-3387304)'
                }
                onIssueAgencyNotice={(notice) =>
                  setAgencyBurnNotices((prev) => [notice, ...prev])
                }
                onUpdateAgencyNotice={(updated) =>
                  setAgencyBurnNotices((prev) =>
                    prev.map((n) => (n.id === updated.id ? updated : n))
                  )
                }
                onAddAgency={(agency) =>
                  setAgencyPartners((prev) => [agency, ...prev])
                }
                onUpdateAgencyStatus={(agencyId: string, status: AgencyPartnerStatus) =>
                  setAgencyPartners((prev) =>
                    prev.map((ag) => (ag.id === agencyId ? { ...ag, status } : ag))
                  )
                }
                onCrossLogInternal={(notice) =>
                  setBurnNotices((prev) => [notice, ...prev])
                }
                onBriefCore={(prompt) => handleExecuteCommand(prompt)}
                onSyncDefaultAgencies={() => {
                  const res = mergeMissingDefaultAgencies(agencyPartners);
                  if (res.addedCount > 0) setAgencyPartners(res.next);
                  return res.addedCount;
                }}
                onActivateAllAgenciesAndNotices={() => {
                  const actor = neuralVerification
                    ? `${neuralVerification.verifiedLabel} (${neuralVerification.mode})`
                    : 'Office of the Executive Director (EIN 43-3387304)';
                  const nextAgencies = activateAllAgencyPartners(agencyPartners);
                  const nextNotices = activateAllAgencyBurnNotices(agencyBurnNotices, actor);
                  if (nextAgencies.addedCount > 0 || nextAgencies.reactivatedCount > 0) {
                    setAgencyPartners(nextAgencies.next);
                  }
                  if (nextNotices.activatedCount > 0) {
                    setAgencyBurnNotices(nextNotices.next);
                  }
                  return {
                    activatedNotices: nextNotices.activatedCount,
                    addedAgencies: nextAgencies.addedCount,
                    reactivatedAgencies: nextAgencies.reactivatedCount,
                  };
                }}
                onEnsureAllAgenciesActiveCoverage={() => {
                  const actor = neuralVerification
                    ? `${neuralVerification.verifiedLabel} (${neuralVerification.mode})`
                    : 'Office of the Executive Director (EIN 43-3387304)';
                  const nextAgencies = activateAllAgencyPartners(agencyPartners);
                  const nextIssuers = activateAllBurnIssuers(burnIssuers);
                  const activeIssuer =
                    nextIssuers.next.find((iss) => iss.status === 'ACTIVE') ??
                    INITIAL_BURN_ISSUERS[0];
                  const coverage = ensureAllAgenciesActiveNotice(
                    agencyBurnNotices,
                    nextAgencies.next,
                    activeIssuer,
                    actor
                  );
                  if (nextAgencies.addedCount > 0 || nextAgencies.reactivatedCount > 0) {
                    setAgencyPartners(nextAgencies.next);
                  }
                  if (nextIssuers.activatedCount > 0) {
                    setBurnIssuers(nextIssuers.next);
                  }
                  if (coverage.activatedNoticeCount > 0 || coverage.createdNotice) {
                    setAgencyBurnNotices(coverage.nextNotices);
                  }
                  return {
                    createdNoticeCode: coverage.createdNotice?.noticeCode ?? null,
                    activatedNotices: coverage.activatedNoticeCount,
                    coveredCount: coverage.uncoveredCount,
                  };
                }}
                onResetSeedData={() => {
                  setAgencyBurnNotices(INITIAL_AGENCY_BURN_NOTICES);
                  setAgencyPartners(INITIAL_AGENCY_PARTNERS);
                }}
              />
            )}

            {complianceSubTab === 'github' && (
              <GitHubIntegrationView
                agencyNotices={agencyBurnNotices}
                agencies={agencyPartners}
                issuers={burnIssuers}
                directives={directives}
              />
            )}

            {complianceSubTab === 'blueprint' && (
              <BlueprintPackageView
                activeDoc={activeDoc}
                completedStepIds={activeCompleted}
                pdfFiles={pdfFiles}
                totalPages={combinedMeta?.totalPages ?? CORPUS_STATS.totalPages}
                corpusItems={corpusItems}
                directives={directives}
                decisions={decisions}
                artifacts={artifacts}
                dispatches={neuralDispatches}
                turns={turns}
                commOverrideLogs={commOverrideLogs}
                selectedUnFrameworks={selectedUnFrameworks}
                operationalMode={operationalMode}
                burnNotices={burnNotices}
                burnIssuers={burnIssuers}
                activeLanguage={activeLanguage}
                doctrines={{
                  icTradecraft: enableIcTradecraft,
                  femaDoctrine: enableFemaDoctrine,
                  dojCjis: enableDojCjis,
                  fccDoctrine: enableFccDoctrine,
                  unDrafting: enableUnDrafting,
                  webGrounding: enableSearchGrounding,
                }}
                savedBlueprints={savedBlueprints}
                onSaveBlueprint={(record) =>
                  setSavedBlueprints((prev) => [record, ...prev].slice(0, 10))
                }
                onDeleteBlueprint={(id) =>
                  setSavedBlueprints((prev) => prev.filter((item) => item.id !== id))
                }
              />
            )}
          </div>
        )}
      </main>
      <OfflineIndicator />
    </div>
  );
}
