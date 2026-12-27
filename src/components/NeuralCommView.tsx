import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  BadgeCheck,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  Cpu,
  Download,
  FileCheck2,
  FileText,
  FlaskConical,
  KeyRound,
  Loader2,
  Lock,
  Power,
  Radio,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Terminal,
  Trash2,
  Unlock,
  Upload,
  Volume2,
  X,
} from 'lucide-react';
import { AnimatePresence, MotionConfig, motion } from 'motion/react';
import {
  ActiveCommOverrideState,
  BadgeReportVerificationResult,
  CommOverrideAuditEntry,
  CorpusDomain,
  CorpusItem,
  CryptographicStressTestReport,
  EnclaveStatusSummary,
  EnclaveTelemetryMetadata,
  EnclaveTelemetrySample,
  NeuralAccessVerification,
  NeuralCommunicationDispatch,
  RotationReportVerificationResult,
  SignedBadgeConfirmationReport,
  SignedRotationReport,
  TelemetryOperationalMode,
  UnLanguageCode,
} from '../types';
import { CORPUS_STATS } from '../data/mergedCorpus';
import { getFccTechniqueById, PUBLIC_FCC_TECHNIQUES } from '../data/fccDoctrine';
import { getUnLanguageMeta, UiDictionary, UN_LANGUAGES } from '../data/unLocalization';
import { MarkdownRenderer } from './MarkdownRenderer';
import { SignalTelemetryChart } from './SignalTelemetryChart';
import { NeuralBroadcastAndBackups } from './NeuralBroadcastAndBackups';
import { RfTransceiverView } from './RfTransceiverView';
import {
  deriveDispatchStatus,
  DispatchStatusBadgeMeta,
  getDispatchStatusClasses,
  summarizeStoredDispatches,
} from '../utils/dispatchStatus';

const STORAGE_BADGE_CONFIRM_KEY = 'doculedger_badge_clarification_v1';
const STORAGE_STRESS_TEST_KEY = 'doculedger_stress_test_latest_v1';

interface BadgeClarificationState {
  confirmed: boolean;
  confirmedAt: string | null;
  confirmedBy: string | null;
}

interface NeuralCommViewProps {
  corpusItems: CorpusItem[];
  extraCorpusDocs?: Array<{ name: string; summary: string; entityName?: string }>;
  extraPdfsBase64?: string[];
  activeLanguage: UnLanguageCode;
  ui: UiDictionary;
  verification: NeuralAccessVerification | null;
  dispatches: NeuralCommunicationDispatch[];
  operationalMode: TelemetryOperationalMode;
  selectedChannel: string;
  agencyPreset: string;
  activeCommOverride: ActiveCommOverrideState | null;
  commOverrideLogs: CommOverrideAuditEntry[];
  forceBindAllKey: number;
  streamUnpauseKey: number;
  broadcastSyncKey: number;
  enclaveRefreshKey: number;
  onOperationalModeChange: (mode: TelemetryOperationalMode) => void;
  onSelectedChannelChange: (channel: string) => void;
  onAgencyPresetChange: (agency: string) => void;
  onExecuteCommOverride: (
    commandText: string,
    sessionTokenOverride?: string,
    actorOverride?: string
  ) => Promise<{
    status: CommOverrideAuditEntry['status'];
    summary: string;
    action: string;
  }>;
  onClearCommOverrideLogs: () => void;
  onVerifyAccess: (verification: NeuralAccessVerification | null) => void;
  onDispatchCreated: (dispatch: NeuralCommunicationDispatch) => void;
  onDispatchUpdated: (dispatch: NeuralCommunicationDispatch) => void;
  onClearDispatches: () => void;
  onOpenPdf: (fileName: string, pageNumber?: number) => void;
  onOpenBurnNoticeForTarget?: (prefill: {
    targetType: 'dispatch';
    targetRef: string;
    title: string;
    summary: string;
  }) => void;
}

const NEURAL_CHANNELS = [
  {
    id: 'Inter-Agency Executive Dispatch',
    title: 'Inter-Agency Executive Dispatch',
    anchorCode: 'JDHDD0K · 55DLE9K · KD5KVDK',
    description:
      'Formal neural brief uniting Business Communication, Organizational Communication, and Virtual Teams protocols for federal/state partners.',
  },
  {
    id: 'Corrections & Law Enforcement Training Directive',
    title: 'Corrections & Law Enforcement Training Directive',
    anchorCode: 'MDP68HK · RAKK7UK · LDN368K',
    description:
      'Instructional and policy dispatch grounded in Train-the-Trainer (Corrections), Federal Employment Laws, and CJIS-aligned safeguards.',
  },
  {
    id: 'FEMA / NIMS Emergency Command Briefing',
    title: 'FEMA / NIMS Emergency Command Briefing',
    anchorCode: 'N96L8TK · PKK17UK · A8PMDZK',
    description:
      'Multi-agency incident command readiness brief integrating Executive ICS, ICS-100, and Safety Program oversight.',
  },
  {
    id: 'AI & Cyber Governance Transmittal',
    title: 'AI & Cyber Governance Transmittal',
    anchorCode: 'Intro to AI · Python · RAKK7UK',
    description:
      'Technical capability dispatch combining AI, Python, Computer Science, and IRS Publication 4557 data boundary controls.',
  },
  {
    id: 'Signal Traffic & Encrypted Dispatch Operations',
    title: 'Signal Traffic & Encrypted Dispatch Operations',
    anchorCode: 'N96L8TK · PKK17UK · RAKK7UK · 55DLE9K',
    description:
      'Authorized digital network signal traffic, ICS-205 emergency radio/data precedence, and post-quantum encrypted dispatch telemetry.',
  },
  {
    id: 'FCC Strategic & Public Safety Communications',
    title: 'FCC Strategic & Public Safety Communications',
    anchorCode: 'JDHDD0K · 9FR4VNK · 22882XK · N96L8TK',
    description:
      'FCC plain-language inverted pyramid, 5-element WEA/EAS alerting, Section 508 transcript parity, and 47 CFR Part 15/90/97 licensing boundaries.',
  },
];

function b64ByteLength(b64: string): number {
  const clean = b64.trim();
  if (!clean) return 0;
  const padding = clean.endsWith('==') ? 2 : clean.endsWith('=') ? 1 : 0;
  return Math.max(0, Math.floor((clean.length * 3) / 4) - padding);
}

const TARGET_AGENCIES = [
  'Texas Department of Public Safety (TX DPS / CSA)',
  'Texas Department of Criminal Justice (TDCJ)',
  'U.S. Department of Justice (DOJ / OJP)',
  'FEMA Region 6 / Texas Division of Emergency Management (TDEM)',
  'Federal Communications Commission (FCC / PSHSB)',
  'IRS Tax Exempt & Government Entities (TE/GE)',
  'Custom Federal / State / Municipal Agency',
];

const TTS_VOICES = ['Kore', 'Charon', 'Fenrir', 'Puck', 'Zephyr'] as const;

const DOMAIN_ORDER: CorpusDomain[] = [
  'Communication & Media',
  'Safety & Corrections',
  'Emergency & Command',
  'Technology & AI',
  'Leadership & Governance',
  'Legal & Law',
];

const SLIDE_TRANSITION = {
  duration: 0.28,
  ease: [0.16, 1, 0.3, 1] as const,
};

const BADGE_TRANSITION = {
  duration: 0.18,
  ease: [0.16, 1, 0.3, 1] as const,
};

const DispatchStatusBadge: React.FC<{
  status: DispatchStatusBadgeMeta;
  compact?: boolean;
  testId?: string;
}> = ({ status, compact = false, testId }) => {
  const renderIcon = () => {
    if (status.isSpinning) {
      return <Loader2 className="h-3 w-3 animate-spin shrink-0" aria-hidden="true" />;
    }
    if (status.code === 'action-required') {
      return <AlertTriangle className="h-3 w-3 shrink-0" aria-hidden="true" />;
    }
    if (status.code === 'retired-epoch') {
      return <ShieldAlert className="h-3 w-3 shrink-0" aria-hidden="true" />;
    }
    if (status.code === 'newly-dispatched' || status.code === 'verified-active') {
      return <CheckCircle2 className="h-3 w-3 shrink-0" aria-hidden="true" />;
    }
    return <ShieldCheck className="h-3 w-3 shrink-0" aria-hidden="true" />;
  };

  return (
    <div
      data-testid={testId}
      data-status-code={status.code}
      className="inline-flex items-center overflow-hidden"
    >
      <AnimatePresence mode="wait" initial={false}>
        <motion.span
          key={status.code}
          initial={{ opacity: 0, y: -5, scale: 0.96 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 5, scale: 0.96 }}
          transition={BADGE_TRANSITION}
          className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 text-[11px] font-medium whitespace-nowrap transition-colors duration-200 ${getDispatchStatusClasses(
            status.tone
          )}`}
        >
          {renderIcon()}
          <span>{compact ? status.shortLabel : status.label}</span>
        </motion.span>
      </AnimatePresence>
    </div>
  );
};

export const NeuralCommView: React.FC<NeuralCommViewProps> = ({
  corpusItems,
  extraCorpusDocs = [],
  extraPdfsBase64 = [],
  activeLanguage,
  ui,
  verification,
  dispatches,
  operationalMode,
  selectedChannel,
  agencyPreset,
  activeCommOverride,
  commOverrideLogs,
  forceBindAllKey,
  streamUnpauseKey,
  broadcastSyncKey,
  enclaveRefreshKey,
  onOperationalModeChange,
  onSelectedChannelChange,
  onAgencyPresetChange,
  onExecuteCommOverride,
  onClearCommOverrideLogs,
  onVerifyAccess,
  onDispatchCreated,
  onDispatchUpdated,
  onClearDispatches,
  onOpenPdf,
  onOpenBurnNoticeForTarget,
}) => {
  const certItems = useMemo(
    () => corpusItems.filter((item) => item.issuer !== 'IRS'),
    [corpusItems]
  );

  // Default: Bind ALL certifications in the system
  const [selectedCertIds, setSelectedCertIds] = useState<string[]>(() =>
    certItems.map((c) => c.id)
  );
  const [showCertMatrix, setShowCertMatrix] = useState<boolean>(false);

  // Verification form state (sessionToken lives strictly in React memory)
  const [gateMode, setGateMode] = useState<'entity-officer' | 'agency-email'>('entity-officer');
  const [einInput, setEinInput] = useState('43-3387304');
  const [nameControlInput, setNameControlInput] = useState('JONB');
  const [agencyEmail, setAgencyEmail] = useState('');
  const [isVerifyingGate, setIsVerifyingGate] = useState(false);
  const [gateError, setGateError] = useState<string | null>(null);

  // Override Command Console state
  const [overrideInput, setOverrideInput] = useState('');
  const [isExecutingOverride, setIsExecutingOverride] = useState(false);
  const [overrideError, setOverrideError] = useState<string | null>(null);
  const [overrideFeedback, setOverrideFeedback] = useState<{
    status: CommOverrideAuditEntry['status'];
    summary: string;
    pendingCommand?: string;
    isHelp?: boolean;
  } | null>(null);
  const [showOverrideLogs, setShowOverrideLogs] = useState(false);

  // Post-quantum enclave & key rotation state
  const [enclaveStatus, setEnclaveStatus] = useState<EnclaveStatusSummary | null>(null);
  const [enclaveLoading, setEnclaveLoading] = useState(false);
  const [telemetrySamples, setTelemetrySamples] = useState<EnclaveTelemetrySample[]>([]);
  const [isStreamPaused, setIsStreamPaused] = useState(false);
  const [telemetryError, setTelemetryError] = useState<string | null>(null);
  const [badgeClarification, setBadgeClarification] = useState<BadgeClarificationState>(() => {
    try {
      const raw = localStorage.getItem(STORAGE_BADGE_CONFIRM_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<BadgeClarificationState>;
        return {
          confirmed: Boolean(parsed.confirmed),
          confirmedAt: typeof parsed.confirmedAt === 'string' ? parsed.confirmedAt : null,
          confirmedBy: typeof parsed.confirmedBy === 'string' ? parsed.confirmedBy : null,
        };
      }
    } catch {
      // Ignore storage read failures
    }
    return { confirmed: false, confirmedAt: null, confirmedBy: null };
  });
  const [badgeAckChecked, setBadgeAckChecked] = useState<boolean>(() => {
    try {
      const raw = localStorage.getItem(STORAGE_BADGE_CONFIRM_KEY);
      if (raw) {
        return Boolean((JSON.parse(raw) as Partial<BadgeClarificationState>).confirmed);
      }
    } catch {
      // Ignore storage read failures
    }
    return false;
  });
  const [rotationReason, setRotationReason] = useState('');
  const [isRotatingKeys, setIsRotatingKeys] = useState(false);
  const [enclaveError, setEnclaveError] = useState<string | null>(null);
  const [showRotationLedger, setShowRotationLedger] = useState(false);
  const [isExportingReport, setIsExportingReport] = useState(false);
  const [isVerifyingReport, setIsVerifyingReport] = useState(false);
  const [lastExportedReport, setLastExportedReport] = useState<SignedRotationReport | null>(null);
  const [reportVerification, setReportVerification] =
    useState<RotationReportVerificationResult | null>(null);
  const reportFileInputRef = useRef<HTMLInputElement | null>(null);
  const [isExportingBadgeReport, setIsExportingBadgeReport] = useState(false);
  const [isVerifyingBadgeReport, setIsVerifyingBadgeReport] = useState(false);
  const [badgeReportError, setBadgeReportError] = useState<string | null>(null);
  const [lastExportedBadgeReport, setLastExportedBadgeReport] =
    useState<SignedBadgeConfirmationReport | null>(null);
  const [badgeReportVerification, setBadgeReportVerification] =
    useState<BadgeReportVerificationResult | null>(null);
  const badgeReportFileInputRef = useRef<HTMLInputElement | null>(null);
  const [isValidatingDispatch, setIsValidatingDispatch] = useState(false);
  const [isResealingDispatch, setIsResealingDispatch] = useState(false);
  const [validationError, setValidationError] = useState<string | null>(null);

  // Cryptographic Stress Test Simulation state
  const [stressTestReport, setStressTestReport] =
    useState<CryptographicStressTestReport | null>(() => {
      try {
        const raw = localStorage.getItem(STORAGE_STRESS_TEST_KEY);
        return raw ? (JSON.parse(raw) as CryptographicStressTestReport) : null;
      } catch {
        return null;
      }
    });
  const [stressRounds, setStressRounds] = useState<number>(3);
  const [isRunningStressTest, setIsRunningStressTest] = useState(false);
  const [isTogglingStressActive, setIsTogglingStressActive] = useState(false);
  const [stressTestError, setStressTestError] = useState<string | null>(null);

  // Neural Communication Composer state
  const [customAgency, setCustomAgency] = useState('');
  const [directivePrompt, setDirectivePrompt] = useState('');
  const [fccTechniqueId, setFccTechniqueId] = useState<string>(PUBLIC_FCC_TECHNIQUES[0].id);
  const [outputLanguage, setOutputLanguage] = useState<UnLanguageCode>(activeLanguage);
  const [isSending, setIsSending] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);

  // Active dispatch & Neural Audio TTS state
  const [activeDispatchId, setActiveDispatchId] = useState<string | null>(
    dispatches[0]?.id ?? null
  );
  const [recentDispatchIds, setRecentDispatchIds] = useState<string[]>([]);
  const recentDispatchTimersRef = useRef<Record<string, ReturnType<typeof setTimeout>>>({});
  const activeDispatchSectionRef = useRef<HTMLElement | null>(null);
  const [voiceName, setVoiceName] = useState<(typeof TTS_VOICES)[number]>('Kore');
  const [isSynthesizingAudio, setIsSynthesizingAudio] = useState(false);
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [audioError, setAudioError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [showClearDispatchesModal, setShowClearDispatchesModal] = useState(false);
  const cancelClearBtnRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    const timers = recentDispatchTimersRef.current;
    return () => {
      Object.values(timers).forEach((timer) => clearTimeout(timer));
    };
  }, []);

  useEffect(() => {
    if (!showClearDispatchesModal) return;
    const raf = requestAnimationFrame(() => {
      cancelClearBtnRef.current?.focus();
    });
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setShowClearDispatchesModal(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [showClearDispatchesModal]);

  const handleConfirmClearAllDispatches = useCallback(() => {
    Object.values(recentDispatchTimersRef.current).forEach((timer) => clearTimeout(timer));
    recentDispatchTimersRef.current = {};
    setRecentDispatchIds([]);
    setActiveDispatchId(null);
    if (audioUrl) {
      URL.revokeObjectURL(audioUrl);
      setAudioUrl(null);
    }
    setValidationError(null);
    setAudioError(null);
    setSendError(null);
    setShowClearDispatchesModal(false);
    onClearDispatches();
  }, [audioUrl, onClearDispatches]);

  const markDispatchAsRecent = useCallback((dispatchId: string) => {
    const existing = recentDispatchTimersRef.current[dispatchId];
    if (existing) {
      clearTimeout(existing);
    }
    setRecentDispatchIds((prev) => [
      dispatchId,
      ...prev.filter((id) => id !== dispatchId),
    ]);
    recentDispatchTimersRef.current[dispatchId] = setTimeout(() => {
      setRecentDispatchIds((prev) => prev.filter((id) => id !== dispatchId));
      delete recentDispatchTimersRef.current[dispatchId];
    }, 3500);
  }, []);

  const appendTelemetrySample = useCallback(
    (
      meta: EnclaveTelemetryMetadata | undefined,
      clientRttMs?: number,
      detail?: string,
      mode: 'non-simulation' | 'simulation' = 'non-simulation'
    ) => {
      if (!meta) return;
      setTelemetrySamples((prev) => {
        const nextSample: EnclaveTelemetrySample = {
          ...meta,
          id: `tel-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          timestampMs: Date.now(),
          clientRttMs:
            typeof clientRttMs === 'number'
              ? Math.round(clientRttMs * 10) / 10
              : undefined,
          detail,
          mode,
        };
        const next = [...prev, nextSample];
        return next.length > 40 ? next.slice(next.length - 40) : next;
      });
    },
    []
  );

  const fetchEnclaveStatus = useCallback(async () => {
    setEnclaveLoading(true);
    const t0 = performance.now();
    try {
      const resp = await fetch('/api/enclave/status');
      const clientRttMs = performance.now() - t0;
      if (resp.ok) {
        const data = (await resp.json()) as EnclaveStatusSummary & {
          telemetry?: EnclaveTelemetryMetadata;
        };
        setEnclaveStatus(data);
        setTelemetryError(null);
        appendTelemetrySample(data.telemetry, clientRttMs, undefined, 'non-simulation');
      } else {
        setTelemetryError(`Enclave telemetry probe returned status ${resp.status}.`);
      }
    } catch {
      setTelemetryError('Unable to reach server enclave telemetry endpoint.');
    } finally {
      setEnclaveLoading(false);
    }
  }, [appendTelemetrySample]);

  const runSimulationDiagnosticTick = useCallback(async () => {
    const t0 = performance.now();
    const payload = JSON.stringify({
      scope: 'BROWSER_DIAGNOSTIC_SIMULATION',
      entityEin: '43-3387304',
      boundCredentials: selectedCertIds.length,
      epochRef: enclaveStatus?.activeEpoch ?? 1,
      ts: Date.now(),
    });
    const encoded = new TextEncoder().encode(payload);
    let sealedBytes = encoded.byteLength + 1280;

    try {
      if (typeof window !== 'undefined' && window.crypto?.subtle) {
        await window.crypto.subtle.digest('SHA-512', encoded);
        const key = await window.crypto.subtle.generateKey(
          { name: 'AES-GCM', length: 256 },
          false,
          ['encrypt']
        );
        const iv = window.crypto.getRandomValues(new Uint8Array(12));
        const cipher = await window.crypto.subtle.encrypt(
          { name: 'AES-GCM', iv },
          key,
          encoded
        );
        sealedBytes = cipher.byteLength + 1568 + 64;
      }
    } catch {
      // Ignore WebCrypto restrictions in sandboxed environments
    }

    const elapsedMs = Math.max(0.05, Math.round((performance.now() - t0) * 100) / 100);
    appendTelemetrySample(
      {
        operation: 'validate',
        packetBytes: sealedBytes,
        enclaveLatencyMs: elapsedMs,
        keyEpoch: enclaveStatus?.activeEpoch ?? 1,
        valid: true,
        recordedAtMs: Date.now(),
      },
      undefined,
      'In-browser WebCrypto diagnostic simulation',
      'simulation'
    );
    setTelemetryError(null);
  }, [appendTelemetrySample, enclaveStatus?.activeEpoch, selectedCertIds.length]);

  useEffect(() => {
    if (forceBindAllKey > 0) {
      setSelectedCertIds(certItems.map((c) => c.id));
    }
  }, [certItems, forceBindAllKey]);

  useEffect(() => {
    if (streamUnpauseKey > 0) {
      setIsStreamPaused(false);
    }
  }, [streamUnpauseKey]);

  useEffect(() => {
    if (enclaveRefreshKey > 0) {
      void fetchEnclaveStatus();
    }
  }, [enclaveRefreshKey, fetchEnclaveStatus]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_BADGE_CONFIRM_KEY, JSON.stringify(badgeClarification));
    } catch {
      // Ignore storage write errors
    }
  }, [badgeClarification]);

  useEffect(() => {
    try {
      if (stressTestReport) {
        localStorage.setItem(STORAGE_STRESS_TEST_KEY, JSON.stringify(stressTestReport));
      }
    } catch {
      // Ignore storage write errors
    }
  }, [stressTestReport]);

  useEffect(() => {
    fetch('/api/enclave/stress-test')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data?.report && typeof data.report.stressTestId === 'string') {
          setStressTestReport(data.report as CryptographicStressTestReport);
        }
      })
      .catch(() => {
        // Non-fatal if stress report has not been generated yet
      });
  }, []);

  useEffect(() => {
    if (isStreamPaused || operationalMode === 'inactive') return;
    if (operationalMode === 'simulation') {
      runSimulationDiagnosticTick();
      const simTimer = window.setInterval(() => {
        runSimulationDiagnosticTick();
      }, 2500);
      return () => window.clearInterval(simTimer);
    }
    fetchEnclaveStatus();
    const timer = window.setInterval(() => {
      fetchEnclaveStatus();
    }, 3000);
    return () => window.clearInterval(timer);
  }, [fetchEnclaveStatus, isStreamPaused, operationalMode, runSimulationDiagnosticTick]);

  const handleToggleSimulationMode = () => {
    onOperationalModeChange(operationalMode === 'simulation' ? 'inactive' : 'simulation');
  };

  const handleToggleNonSimulationMode = () => {
    onOperationalModeChange(operationalMode === 'non-simulation' ? 'inactive' : 'non-simulation');
  };

  const runOverrideCommand = async (rawCommand: string) => {
    const trimmed = rawCommand.trim();
    if (!trimmed || isExecutingOverride) return;
    setIsExecutingOverride(true);
    setOverrideError(null);
    try {
      const result = await onExecuteCommOverride(trimmed);
      setOverrideFeedback({
        status: result.status,
        summary: result.summary,
        pendingCommand: result.status === 'AUTH_REQUIRED' ? trimmed : undefined,
        isHelp: result.action === 'help',
      });
      if (result.status !== 'INFO') {
        setOverrideInput('');
      }
    } catch (err) {
      setOverrideError(err instanceof Error ? err.message : 'Unable to execute override command.');
    } finally {
      setIsExecutingOverride(false);
    }
  };

  const handleVerifyOfficerAndRetryOverride = async () => {
    if (!overrideFeedback?.pendingCommand || isExecutingOverride) return;
    const pendingCmd = overrideFeedback.pendingCommand;
    setIsExecutingOverride(true);
    setOverrideError(null);
    try {
      const resp = await fetch('/api/enclave/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: 'entity-officer',
          einInput: einInput.trim(),
          nameControlInput: nameControlInput.trim().toUpperCase(),
        }),
      });
      const data = await resp.json();
      if (!resp.ok) {
        throw new Error(data.error || 'Entity Officer verification failed.');
      }
      const nextVerification = data.verification as NeuralAccessVerification;
      onVerifyAccess(nextVerification);
      if (data.enclaveStatus) {
        setEnclaveStatus(data.enclaveStatus as EnclaveStatusSummary);
      }
      const retryResult = await onExecuteCommOverride(
        pendingCmd,
        nextVerification.sessionToken,
        nextVerification.verifiedLabel
      );
      setOverrideFeedback({
        status: retryResult.status,
        summary: retryResult.summary,
        isHelp: retryResult.action === 'help',
      });
      setOverrideInput('');
    } catch (err) {
      setOverrideError(
        err instanceof Error ? err.message : 'Unable to verify Entity Officer credentials.'
      );
    } finally {
      setIsExecutingOverride(false);
    }
  };

  const handleConfirmBadgeClarification = () => {
    if (!badgeAckChecked) return;
    setBadgeClarification({
      confirmed: true,
      confirmedAt: new Date().toLocaleString([], {
        month: 'short',
        day: '2-digit',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      }),
      confirmedBy: verification
        ? verification.verifiedLabel
        : 'Operator Review (EIN 43-3387304 / JONB)',
    });
  };

  const handleResetBadgeClarification = () => {
    setBadgeAckChecked(false);
    setBadgeClarification({
      confirmed: false,
      confirmedAt: null,
      confirmedBy: null,
    });
  };

  useEffect(() => {
    setOutputLanguage(activeLanguage);
  }, [activeLanguage]);

  useEffect(() => {
    setSelectedCertIds((prev) => {
      const existing = new Set(prev);
      const added = certItems.filter((c) => !existing.has(c.id)).map((c) => c.id);
      return added.length > 0 ? [...prev, ...added] : prev;
    });
  }, [certItems]);

  useEffect(() => {
    return () => {
      if (audioUrl) {
        URL.revokeObjectURL(audioUrl);
      }
    };
  }, [audioUrl]);

  const activeDispatch =
    dispatches.find((d) => d.id === activeDispatchId) ?? dispatches[0] ?? null;

  const boundCerts = useMemo(
    () => certItems.filter((c) => selectedCertIds.includes(c.id)),
    [certItems, selectedCertIds]
  );

  const boundHours = useMemo(
    () => boundCerts.reduce((sum, c) => sum + c.clockHours, 0),
    [boundCerts]
  );
  const boundCeus = useMemo(
    () => boundCerts.reduce((sum, c) => sum + c.ceus, 0),
    [boundCerts]
  );

  const handleVerifySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setGateError(null);
    setIsVerifyingGate(true);

    try {
      const payload =
        gateMode === 'entity-officer'
          ? {
              mode: 'entity-officer',
              einInput: einInput.trim(),
              nameControlInput: nameControlInput.trim().toUpperCase(),
            }
          : {
              mode: 'agency-email',
              agencyEmail: agencyEmail.trim().toLowerCase(),
            };

      const resp = await fetch('/api/enclave/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await resp.json();
      if (!resp.ok) {
        throw new Error(data.error || 'Government-only access verification failed.');
      }

      onVerifyAccess(data.verification as NeuralAccessVerification);
      if (data.enclaveStatus) {
        setEnclaveStatus(data.enclaveStatus as EnclaveStatusSummary);
      }
    } catch (err) {
      setGateError(
        err instanceof Error ? err.message : 'Unable to verify government enclave access.'
      );
    } finally {
      setIsVerifyingGate(false);
    }
  };

  const handleRotateKeys = async () => {
    if (!verification || isRotatingKeys) return;
    setIsRotatingKeys(true);
    setEnclaveError(null);

    const t0 = performance.now();
    try {
      const resp = await fetch('/api/enclave/rotate', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${verification.sessionToken}`,
        },
        body: JSON.stringify({
          reason: rotationReason.trim() || 'Operator-initiated post-quantum key rotation',
        }),
      });
      const clientRttMs = performance.now() - t0;
      const data = await resp.json();
      if (resp.status === 401) {
        onVerifyAccess(null);
        throw new Error(data.error || 'Session expired. Re-verify Government-Only Access.');
      }
      if (!resp.ok) {
        throw new Error(data.error || 'Key rotation failed.');
      }
      if (data.status) {
        setEnclaveStatus(data.status as EnclaveStatusSummary);
      }
      appendTelemetrySample(data.telemetry as EnclaveTelemetryMetadata | undefined, clientRttMs);
      setRotationReason('');
      setShowRotationLedger(true);
    } catch (err) {
      setEnclaveError(err instanceof Error ? err.message : 'Key rotation failed.');
    } finally {
      setIsRotatingKeys(false);
    }
  };

  const downloadSignedReportFile = (report: SignedRotationReport) => {
    const jsonText = JSON.stringify(report, null, 2);
    const blob = new Blob([jsonText], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${report.reportId.toLowerCase()}-signed-rotation-report.json`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const handleExportRotationReport = async () => {
    if (!verification || isExportingReport) return;
    setIsExportingReport(true);
    setEnclaveError(null);

    const t0 = performance.now();
    try {
      const resp = await fetch('/api/enclave/rotation-report', {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${verification.sessionToken}`,
        },
      });
      const clientRttMs = performance.now() - t0;
      const data = await resp.json();
      if (resp.status === 401) {
        onVerifyAccess(null);
        throw new Error(data.error || 'Session expired. Re-verify Government-Only Access.');
      }
      if (!resp.ok) {
        throw new Error(data.error || 'Failed to export signed rotation report.');
      }

      const report = data.report as SignedRotationReport;
      const result = data.verification as RotationReportVerificationResult;
      setLastExportedReport(report);
      setReportVerification(result);
      appendTelemetrySample(data.telemetry as EnclaveTelemetryMetadata | undefined, clientRttMs);
      downloadSignedReportFile(report);
    } catch (err) {
      setEnclaveError(
        err instanceof Error ? err.message : 'Unable to export signed rotation report.'
      );
    } finally {
      setIsExportingReport(false);
    }
  };

  const handleVerifyReportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !verification) return;

    if (file.size > 2 * 1024 * 1024) {
      setEnclaveError('Signed report JSON exceeds the 2 MB verification limit.');
      return;
    }

    setIsVerifyingReport(true);
    setEnclaveError(null);

    const t0 = performance.now();
    try {
      const rawText = await file.text();
      const parsed = JSON.parse(rawText) as SignedRotationReport;
      const resp = await fetch('/api/enclave/rotation-report/verify', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${verification.sessionToken}`,
        },
        body: JSON.stringify({ report: parsed }),
      });
      const clientRttMs = performance.now() - t0;
      const data = await resp.json();
      if (resp.status === 401) {
        onVerifyAccess(null);
        throw new Error(data.error || 'Session expired. Re-verify Government-Only Access.');
      }
      if (!resp.ok) {
        throw new Error(data.error || 'Failed to verify rotation report JSON.');
      }
      setLastExportedReport(parsed);
      setReportVerification(data.verification as RotationReportVerificationResult);
      appendTelemetrySample(data.telemetry as EnclaveTelemetryMetadata | undefined, clientRttMs);
    } catch (err) {
      setEnclaveError(
        err instanceof Error
          ? err.message
          : 'Uploaded file is not a valid signed key rotation JSON report.'
      );
    } finally {
      setIsVerifyingReport(false);
    }
  };

  const downloadSignedBadgeReportFile = (report: SignedBadgeConfirmationReport) => {
    const jsonText = JSON.stringify(report, null, 2);
    const blob = new Blob([jsonText], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${report.reportId.toLowerCase()}-signed-badge-status.json`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const handleExportBadgeReport = async () => {
    if (!verification || isExportingBadgeReport) return;
    setIsExportingBadgeReport(true);
    setBadgeReportError(null);

    const t0 = performance.now();
    try {
      const resp = await fetch('/api/enclave/badge-report', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${verification.sessionToken}`,
        },
        body: JSON.stringify({
          confirmation: badgeClarification,
          operationalMode,
          boundCredentialCount: selectedCertIds.length,
          totalSystemCredentials: certItems.length,
        }),
      });
      const clientRttMs = performance.now() - t0;
      const data = await resp.json();
      if (resp.status === 401) {
        onVerifyAccess(null);
        throw new Error(data.error || 'Session expired. Re-verify Government-Only Access.');
      }
      if (!resp.ok) {
        throw new Error(data.error || 'Failed to export signed badge status package.');
      }

      const report = data.report as SignedBadgeConfirmationReport;
      const result = data.verification as BadgeReportVerificationResult;
      setLastExportedBadgeReport(report);
      setBadgeReportVerification(result);
      appendTelemetrySample(data.telemetry as EnclaveTelemetryMetadata | undefined, clientRttMs);
      downloadSignedBadgeReportFile(report);
    } catch (err) {
      setBadgeReportError(
        err instanceof Error ? err.message : 'Unable to export signed badge status package.'
      );
    } finally {
      setIsExportingBadgeReport(false);
    }
  };

  const handleVerifyBadgeReportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !verification) return;

    if (file.size > 2 * 1024 * 1024) {
      setBadgeReportError('Signed badge status JSON exceeds the 2 MB verification limit.');
      return;
    }

    setIsVerifyingBadgeReport(true);
    setBadgeReportError(null);

    const t0 = performance.now();
    try {
      const rawText = await file.text();
      const parsed = JSON.parse(rawText) as SignedBadgeConfirmationReport;
      const resp = await fetch('/api/enclave/badge-report/verify', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${verification.sessionToken}`,
        },
        body: JSON.stringify({ report: parsed }),
      });
      const clientRttMs = performance.now() - t0;
      const data = await resp.json();
      if (resp.status === 401) {
        onVerifyAccess(null);
        throw new Error(data.error || 'Session expired. Re-verify Government-Only Access.');
      }
      if (!resp.ok) {
        throw new Error(data.error || 'Failed to verify badge status JSON package.');
      }
      setLastExportedBadgeReport(parsed);
      setBadgeReportVerification(data.verification as BadgeReportVerificationResult);
      appendTelemetrySample(data.telemetry as EnclaveTelemetryMetadata | undefined, clientRttMs);
    } catch (err) {
      setBadgeReportError(
        err instanceof Error
          ? err.message
          : 'Uploaded file is not a valid signed badge & confirmation JSON package.'
      );
    } finally {
      setIsVerifyingBadgeReport(false);
    }
  };

  const downloadStressTestReportFile = (report: CryptographicStressTestReport) => {
    const jsonText = JSON.stringify(report, null, 2);
    const blob = new Blob([jsonText], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${report.stressTestId.toLowerCase()}-stress-test.json`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const handleRunStressTest = async () => {
    if (!verification || isRunningStressTest) return;
    setIsRunningStressTest(true);
    setStressTestError(null);

    const t0 = performance.now();
    try {
      const resp = await fetch('/api/enclave/stress-test', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${verification.sessionToken}`,
        },
        body: JSON.stringify({
          roundsPerNode: stressRounds,
          save: true,
          active: true,
        }),
      });
      const clientRttMs = performance.now() - t0;
      const data = await resp.json();
      if (resp.status === 401) {
        onVerifyAccess(null);
        throw new Error(data.error || 'Session expired. Re-verify Government-Only Access.');
      }
      if (!resp.ok) {
        throw new Error(data.error || 'Cryptographic stress simulation failed.');
      }
      const report = data.report as CryptographicStressTestReport;
      setStressTestReport(report);
      if (data.enclaveStatus) {
        setEnclaveStatus(data.enclaveStatus as EnclaveStatusSummary);
      }
      onOperationalModeChange('simulation');
      setIsStreamPaused(false);
      appendTelemetrySample(
        data.telemetry as EnclaveTelemetryMetadata | undefined,
        clientRttMs,
        `5-node PQC stress simulation (${report.totalOperationsExecuted} cycles · ${report.overallStatus})`,
        'simulation'
      );
    } catch (err) {
      setStressTestError(
        err instanceof Error ? err.message : 'Unable to execute cryptographic stress simulation.'
      );
    } finally {
      setIsRunningStressTest(false);
    }
  };

  const handleToggleStressActive = async () => {
    if (!verification || !stressTestReport || isTogglingStressActive) return;
    setIsTogglingStressActive(true);
    setStressTestError(null);

    const nextActive = !stressTestReport.active;
    try {
      const resp = await fetch('/api/enclave/stress-test', {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${verification.sessionToken}`,
        },
        body: JSON.stringify({ active: nextActive }),
      });
      const data = await resp.json();
      if (resp.status === 401) {
        onVerifyAccess(null);
        throw new Error(data.error || 'Session expired. Re-verify Government-Only Access.');
      }
      if (!resp.ok) {
        throw new Error(data.error || 'Failed to update saved stress test state.');
      }
      setStressTestReport(data.report as CryptographicStressTestReport);
      if (nextActive) {
        onOperationalModeChange('simulation');
        setIsStreamPaused(false);
      }
    } catch (err) {
      setStressTestError(
        err instanceof Error ? err.message : 'Unable to toggle stress simulation active status.'
      );
    } finally {
      setIsTogglingStressActive(false);
    }
  };

  const handleValidateDispatch = async () => {
    if (!verification || !activeDispatch?.pqcEnvelope || isValidatingDispatch) return;
    setIsValidatingDispatch(true);
    setValidationError(null);

    const t0 = performance.now();
    try {
      const resp = await fetch('/api/enclave/validate', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${verification.sessionToken}`,
        },
        body: JSON.stringify({
          dispatchId: activeDispatch.dispatchId,
          classificationBanner: activeDispatch.classificationBanner,
          targetAgency: activeDispatch.targetAgency,
          subject: activeDispatch.subject,
          envelope: activeDispatch.pqcEnvelope,
        }),
      });
      const clientRttMs = performance.now() - t0;
      const data = await resp.json();
      if (resp.status === 401) {
        onVerifyAccess(null);
        throw new Error(data.error || 'Session expired. Re-verify Government-Only Access.');
      }
      if (!resp.ok) {
        throw new Error(data.error || 'Enclave validation failed.');
      }
      appendTelemetrySample(data.telemetry as EnclaveTelemetryMetadata | undefined, clientRttMs);
      onDispatchUpdated({
        ...activeDispatch,
        lastValidation: data.receipt,
      });
    } catch (err) {
      setValidationError(err instanceof Error ? err.message : 'Unable to validate inside enclave.');
    } finally {
      setIsValidatingDispatch(false);
    }
  };

  const handleResealDispatch = async () => {
    if (!verification || !activeDispatch?.pqcEnvelope || isResealingDispatch) return;
    setIsResealingDispatch(true);
    setValidationError(null);

    const t0 = performance.now();
    try {
      const resp = await fetch('/api/enclave/reseal', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${verification.sessionToken}`,
        },
        body: JSON.stringify({
          dispatchId: activeDispatch.dispatchId,
          classificationBanner: activeDispatch.classificationBanner,
          targetAgency: activeDispatch.targetAgency,
          subject: activeDispatch.subject,
          envelope: activeDispatch.pqcEnvelope,
        }),
      });
      const clientRttMs = performance.now() - t0;
      const data = await resp.json();
      if (resp.status === 401) {
        onVerifyAccess(null);
        throw new Error(data.error || 'Session expired. Re-verify Government-Only Access.');
      }
      if (!resp.ok) {
        if (data.receipt) {
          onDispatchUpdated({
            ...activeDispatch,
            lastValidation: data.receipt,
          });
        }
        throw new Error(data.error || 'Re-sealing dispatch failed.');
      }
      if (data.enclaveStatus) {
        setEnclaveStatus(data.enclaveStatus as EnclaveStatusSummary);
      }
      appendTelemetrySample(data.telemetry as EnclaveTelemetryMetadata | undefined, clientRttMs);
      onDispatchUpdated({
        ...activeDispatch,
        pqcEnvelope: data.pqcEnvelope,
        lastValidation: data.receipt,
      });
    } catch (err) {
      setValidationError(err instanceof Error ? err.message : 'Unable to re-seal dispatch.');
    } finally {
      setIsResealingDispatch(false);
    }
  };

  const toggleCertSelection = (id: string) => {
    setSelectedCertIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleTransmit = async () => {
    if (!verification) {
      setSendError('Verify Government-Only Access first before transmitting.');
      return;
    }
    if (boundCerts.length === 0) {
      setSendError('Bind at least one certification before transmitting.');
      return;
    }

    const targetAgency =
      agencyPreset === 'Custom Federal / State / Municipal Agency'
        ? customAgency.trim() || 'Authorized Government Agency'
        : agencyPreset;

    setIsSending(true);
    setSendError(null);
    setAudioError(null);
    setValidationError(null);

    const t0 = performance.now();
    try {
      const resp = await fetch('/api/neural-comm', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${verification.sessionToken}`,
        },
        body: JSON.stringify({
          channel: selectedChannel,
          targetAgency,
          directivePrompt: directivePrompt.trim(),
          boundCredentialIds: selectedCertIds,
          fccTechniqueId,
          extraCorpusDocs,
          extraPdfsBase64,
          outputLanguage,
        }),
      });
      const clientRttMs = performance.now() - t0;
      const data = await resp.json();
      if (resp.status === 401) {
        onVerifyAccess(null);
        throw new Error(data.error || 'Session expired. Re-verify Government-Only Access.');
      }
      if (!resp.ok) {
        throw new Error(data.error || 'Failed to generate government-only neural communication.');
      }

      if (data.enclaveStatus) {
        setEnclaveStatus(data.enclaveStatus as EnclaveStatusSummary);
      }
      appendTelemetrySample(data.telemetry as EnclaveTelemetryMetadata | undefined, clientRttMs);
      const dispatch = data.dispatch as NeuralCommunicationDispatch;
      onDispatchCreated(dispatch);
      setActiveDispatchId(dispatch.id);
      markDispatchAsRecent(dispatch.id);
      requestAnimationFrame(() => {
        activeDispatchSectionRef.current?.scrollIntoView({
          behavior: 'smooth',
          block: 'nearest',
        });
      });
      if (audioUrl) {
        URL.revokeObjectURL(audioUrl);
        setAudioUrl(null);
      }
    } catch (err) {
      setSendError(
        err instanceof Error ? err.message : 'Unable to generate neural communication.'
      );
    } finally {
      setIsSending(false);
    }
  };

  const handleSynthesizeAudio = async () => {
    if (!verification || !activeDispatch || isSynthesizingAudio) return;
    setIsSynthesizingAudio(true);
    setAudioError(null);

    try {
      const scriptText =
        activeDispatch.executiveBrief.trim() ||
        `${activeDispatch.classificationBanner}. ${activeDispatch.subject}. ${activeDispatch.fullMarkdown.slice(0, 1400)}`;

      const resp = await fetch('/api/neural-comm/audio', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${verification.sessionToken}`,
        },
        body: JSON.stringify({
          scriptText,
          voiceName,
        }),
      });
      const data = await resp.json();
      if (resp.status === 401) {
        onVerifyAccess(null);
        throw new Error(data.error || 'Session expired. Re-verify Government-Only Access.');
      }
      if (!resp.ok) {
        throw new Error(data.error || 'Neural audio synthesis failed.');
      }

      const binary = atob(data.audioBase64);
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i++) {
        bytes[i] = binary.charCodeAt(i);
      }
      const blob = new Blob([bytes], { type: 'audio/wav' });
      const nextUrl = URL.createObjectURL(blob);
      if (audioUrl) {
        URL.revokeObjectURL(audioUrl);
      }
      setAudioUrl(nextUrl);
    } catch (err) {
      setAudioError(err instanceof Error ? err.message : 'Unable to synthesize neural voice audio.');
    } finally {
      setIsSynthesizingAudio(false);
    }
  };

  const handleCopyDispatch = async () => {
    if (!activeDispatch) return;
    try {
      await navigator.clipboard.writeText(activeDispatch.fullMarkdown);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      // Clipboard write may be restricted by iframe permissions
    }
  };

  const handleDownloadDispatch = () => {
    if (!activeDispatch) return;
    const blob = new Blob([activeDispatch.fullMarkdown], {
      type: 'text/markdown;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${activeDispatch.dispatchId.toLowerCase()}-gov-only.md`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const anchorBusinessComm = certItems.find((c) => c.code === 'JDHDD0K');
  const anchorTrainTrainer = certItems.find((c) => c.code === 'MDP68HK');
  const dispatchLangMeta = getUnLanguageMeta(activeDispatch?.language ?? outputLanguage);
  const activeDispatchStatus = activeDispatch
    ? deriveDispatchStatus(activeDispatch, {
        activeEpoch: enclaveStatus?.activeEpoch ?? null,
        isNewlyCreated: recentDispatchIds.includes(activeDispatch.id),
        isValidating: isValidatingDispatch,
        isResealing: isResealingDispatch,
      })
    : null;
  const storedDispatchSummary = useMemo(
    () => summarizeStoredDispatches(dispatches, enclaveStatus?.activeEpoch ?? null),
    [dispatches, enclaveStatus?.activeEpoch]
  );

  return (
    <MotionConfig reducedMotion="user">
    <div className="mx-auto max-w-5xl px-4 py-6 space-y-6 sm:px-6">
      {/* Header */}
      <div className="border-b border-slate-200 pb-5">
        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
          <span>{ui.subNeuralComm}</span>
          <span aria-hidden="true">·</span>
          <span className="font-mono tabular-nums">EIN 43-3387304</span>
          <span aria-hidden="true">·</span>
          <span className="font-mono tabular-nums">
            {boundCerts.length}/{certItems.length} Certifications Bound
          </span>
        </div>
        <h2 className="mt-1 font-display text-2xl font-semibold tracking-tight text-slate-900">
          Government-Only Neural Communications Hub
        </h2>
        <p className="mt-1 text-sm text-slate-600">
          Synthesize restricted-distribution institutional communications and neural audio briefings anchored across all {certItems.length} verified Edovo and CypherWorx certifications.
        </p>
      </div>

      {/* Communications & Neural GovComm Override Command Console */}
      <section
        data-testid="comm-override-console"
        className="rounded-xl border border-slate-200 bg-white p-5 space-y-4"
      >
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between sm:gap-4">
          <div className="min-w-0 flex-1 space-y-1">
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-900">
              <Terminal className="h-4 w-4 text-blue-700 shrink-0" aria-hidden="true" />
              <span>Communications &amp; Neural GovComm Override Command</span>
            </div>
            <p className="text-xs leading-relaxed text-slate-600">
              Issue direct operator commands to override communication channels, telemetry posture, immediate priority broadcasts, or enclave key epochs across Neural GovComm and Command Core.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 sm:shrink-0 sm:justify-end">
            <div
              data-testid="comm-override-status-text"
              className={`flex items-center gap-1.5 text-xs font-medium whitespace-nowrap ${
                activeCommOverride?.active ? 'text-amber-800' : 'text-slate-600'
              }`}
            >
              {activeCommOverride?.active ? (
                <ShieldAlert className="h-4 w-4 text-amber-700 shrink-0" aria-hidden="true" />
              ) : (
                <ShieldCheck className="h-4 w-4 text-emerald-700 shrink-0" aria-hidden="true" />
              )}
              <span>
                {activeCommOverride?.active
                  ? `Override Active · ${activeCommOverride.target}`
                  : 'Nominal Posture'}
              </span>
            </div>

            {activeCommOverride?.active && (
              <button
                type="button"
                data-testid="return-nominal-override-btn"
                onClick={() => void runOverrideCommand('/override nominal')}
                disabled={isExecutingOverride}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 disabled:opacity-50 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
              >
                <span>Return to Nominal</span>
              </button>
            )}
          </div>
        </div>

        {activeCommOverride?.active && (
          <div
            data-testid="active-comm-override-banner"
            className="rounded-lg border border-amber-200 bg-amber-50/70 px-3.5 py-2.5 text-xs text-amber-950 space-y-1"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-semibold">{activeCommOverride.reason}</span>
              <span className="font-mono text-[11px] tabular-nums text-amber-900">
                {new Date(activeCommOverride.activatedAtIso).toLocaleTimeString([], {
                  hour: '2-digit',
                  minute: '2-digit',
                  second: '2-digit',
                })}
              </span>
            </div>
            <div className="flex flex-col gap-0.5 font-mono text-[11px] text-amber-900 sm:flex-row sm:flex-wrap sm:items-center sm:gap-2">
              <span className="break-words">Cmd: {activeCommOverride.commandText}</span>
              <span aria-hidden="true" className="hidden sm:inline">·</span>
              <span>Channel: {selectedChannel}</span>
              <span aria-hidden="true" className="hidden sm:inline">·</span>
              <span>Telemetry: {operationalMode}</span>
            </div>
          </div>
        )}

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void runOverrideCommand(overrideInput);
          }}
          className="flex flex-col gap-2.5 border-t border-slate-100 pt-4 sm:flex-row sm:items-end"
        >
          <div className="flex-1 min-w-0">
            <label htmlFor="comm-override-input" className="block text-xs font-medium text-slate-700">
              Override Directive
            </label>
            <input
              id="comm-override-input"
              data-testid="comm-override-input"
              type="text"
              value={overrideInput}
              onChange={(e) => setOverrideInput(e.target.value)}
              placeholder="/override channel signal-traffic · or · /override flash All Region 6 units confirm readiness"
              className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2 font-mono text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:bg-white focus:outline-none"
            />
          </div>
          <button
            type="submit"
            data-testid="execute-comm-override-btn"
            disabled={!overrideInput.trim() || isExecutingOverride}
            className="inline-flex items-center justify-center gap-2 rounded-lg bg-slate-900 px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
          >
            {isExecutingOverride ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <Terminal className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            <span>{isExecutingOverride ? 'Executing Override...' : 'Execute Override'}</span>
          </button>
        </form>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            data-testid="preset-override-signal-btn"
            disabled={isExecutingOverride}
            onClick={() =>
              void runOverrideCommand('/override neuralcommgov channel signal-traffic live')
            }
            className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
          >
            Reroute: Signal Traffic
          </button>
          <button
            type="button"
            data-testid="preset-override-telemetry-btn"
            disabled={isExecutingOverride}
            onClick={() => void runOverrideCommand('/override communications telemetry live')}
            className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
          >
            Force Live Telemetry
          </button>
          <button
            type="button"
            data-testid="preset-override-flash-btn"
            disabled={isExecutingOverride}
            onClick={() =>
              void runOverrideCommand(
                `/override flash ${directivePrompt.trim() || 'Immediate institutional readiness verification across EIN 43-3387304 channels.'}`
              )
            }
            className="rounded-lg border border-blue-700 bg-blue-50 px-3 py-1.5 text-xs font-medium text-blue-800 transition-colors hover:bg-blue-100 disabled:opacity-50 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
          >
            Flash Immediate Broadcast
          </button>
          <button
            type="button"
            data-testid="preset-override-rotate-btn"
            disabled={isExecutingOverride}
            onClick={() =>
              void runOverrideCommand('/override rotate Emergency operator key rollover')
            }
            className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
          >
            Emergency Key Rotate
          </button>
        </div>

        {overrideError && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700"
          >
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>{overrideError}</span>
          </div>
        )}

        {overrideFeedback && (
          <div
            data-testid="comm-override-feedback"
            role={overrideFeedback.status === 'AUTH_REQUIRED' ? 'alert' : 'status'}
            className={`rounded-lg border px-3.5 py-2.5 text-xs space-y-2 ${
              overrideFeedback.status === 'AUTH_REQUIRED'
                ? 'border-amber-200 bg-amber-50 text-amber-950'
                : 'border-slate-200 bg-slate-50 text-slate-800'
            }`}
          >
            <div className="flex items-start justify-between gap-3">
              <span className="min-w-0 flex-1 font-medium leading-relaxed">{overrideFeedback.summary}</span>
              <button
                type="button"
                onClick={() => setOverrideFeedback(null)}
                aria-label="Dismiss override status"
                className="shrink-0 rounded p-0.5 text-slate-500 hover:bg-white hover:text-slate-700"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>

            {overrideFeedback.isHelp && (
              <ul className="space-y-1 font-mono text-[11px] text-slate-600">
                <li>/override channel signal-traffic | fema | doj | corrections | executive</li>
                <li>/override telemetry live | simulation | standby</li>
                <li>/override flash &lt;bulletin message&gt;</li>
                <li>/override rotate &lt;audit reason&gt; · /override nominal</li>
              </ul>
            )}

            {overrideFeedback.status === 'AUTH_REQUIRED' && overrideFeedback.pendingCommand && (
              <div className="flex flex-wrap items-center gap-2 pt-1">
                <button
                  type="button"
                  data-testid="verify-and-retry-override-btn"
                  disabled={isExecutingOverride}
                  onClick={() => void handleVerifyOfficerAndRetryOverride()}
                  className="inline-flex items-center gap-1.5 rounded-md bg-blue-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-800 disabled:opacity-50 whitespace-nowrap shrink-0"
                >
                  <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Verify Entity Officer (43-3387304) &amp; Retry</span>
                </button>
              </div>
            )}
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3">
          <span className="font-mono text-[11px] text-slate-500">
            Active Channel: {selectedChannel} · Telemetry: {operationalMode}
          </span>
          <div className="flex items-center gap-3">
            <button
              type="button"
              data-testid="toggle-override-audit-btn"
              onClick={() => setShowOverrideLogs((prev) => !prev)}
              className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 hover:underline whitespace-nowrap shrink-0"
            >
              <span>Override Audit Log ({commOverrideLogs.length})</span>
              {showOverrideLogs ? (
                <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
              ) : (
                <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
              )}
            </button>
            {commOverrideLogs.length > 0 && (
              <button
                type="button"
                onClick={onClearCommOverrideLogs}
                className="text-xs font-medium text-slate-500 hover:text-slate-800 whitespace-nowrap shrink-0"
              >
                Clear Log
              </button>
            )}
          </div>
        </div>

        {showOverrideLogs && (
          <div
            data-testid="comm-override-audit-list"
            className="max-h-52 overflow-y-auto divide-y divide-slate-200 rounded-lg border border-slate-200"
          >
            {commOverrideLogs.length === 0 ? (
              <div className="px-3.5 py-3 text-xs text-slate-500">
                No override commands executed yet.
              </div>
            ) : (
              commOverrideLogs.map((entry) => (
                <div key={entry.id} className="bg-white px-3.5 py-2.5 text-xs space-y-0.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2 font-mono text-[11px]">
                      <span
                        className={`font-semibold ${
                          entry.status === 'EXECUTED'
                            ? 'text-emerald-700'
                            : entry.status === 'AUTH_REQUIRED'
                            ? 'text-amber-700'
                            : 'text-slate-700'
                        }`}
                      >
                        {entry.status}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="text-slate-700">{entry.target}</span>
                      <span aria-hidden="true">·</span>
                      <span className="text-slate-900 font-medium">{entry.commandText}</span>
                    </div>
                    <span className="font-mono text-[10px] tabular-nums text-slate-500">
                      {new Date(entry.timestampIso).toLocaleTimeString([], {
                        hour: '2-digit',
                        minute: '2-digit',
                        second: '2-digit',
                      })}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-600">{entry.summary}</p>
                </div>
              ))
            )}
          </div>
        )}
      </section>

      {/* Badge Clarification, Confirmation & Simulation / Non-Simulation Control */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1 max-w-2xl">
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-900">
              <BadgeCheck className="h-4 w-4 text-blue-700 shrink-0" aria-hidden="true" />
              <span>Badge Clarification, Confirmation &amp; Mode Control</span>
            </div>
            <p className="text-xs leading-relaxed text-slate-600">
              Clarifies the scope of organizational credentials and cryptographic seals in this workspace, records explicit operator confirmation, and switches Simulation or Non-Simulation telemetry active or inactive.
            </p>
          </div>

          {/* Simulation vs. Non-Simulation Active/Inactive Controls */}
          <div
            role="group"
            aria-label="Operational telemetry mode controls"
            className="flex flex-wrap items-center gap-2"
          >
            <button
              type="button"
              onClick={handleToggleNonSimulationMode}
              aria-pressed={operationalMode === 'non-simulation'}
              className={`inline-flex items-center gap-2 rounded-lg border px-3.5 py-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                operationalMode === 'non-simulation'
                  ? 'border-emerald-700 bg-emerald-700 text-white hover:bg-emerald-800'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              <Power className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>
                Non-Simulation:{' '}
                {operationalMode === 'non-simulation' ? 'Active' : 'Inactive'}
              </span>
            </button>

            <button
              type="button"
              onClick={handleToggleSimulationMode}
              aria-pressed={operationalMode === 'simulation'}
              className={`inline-flex items-center gap-2 rounded-lg border px-3.5 py-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                operationalMode === 'simulation'
                  ? 'border-amber-700 bg-amber-600 text-white hover:bg-amber-700'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              <FlaskConical className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>
                Simulation:{' '}
                {operationalMode === 'simulation' ? 'Active' : 'Inactive'}
              </span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-6 border-t border-slate-100 pt-4 md:grid-cols-2">
          <div className="space-y-1.5">
            <div className="text-xs font-semibold text-slate-900">
              Credential &amp; Badge Scope Clarification
            </div>
            <p className="text-xs leading-relaxed text-slate-600">
              Verified records cover IRS Notice CP575E (EIN <span className="font-mono tabular-nums">43-3387304</span> / <span className="font-mono">JONB</span>) and {certItems.length} Edovo and CypherWorx training certificates. Application seals and status confirmations are software attestations only—not physical law-enforcement badges, federal security clearances, or live CJIS agency accreditation.
            </p>
          </div>

          <div className="space-y-1.5">
            <div className="text-xs font-semibold text-slate-900">
              Simulation vs. Non-Simulation Operational Behavior
            </div>
            <p className="text-xs leading-relaxed text-slate-600">
              When <span className="font-medium text-slate-900">Non-Simulation</span> is active, telemetry polls the live Node.js post-quantum enclave every 3 seconds. When <span className="font-medium text-slate-900">Simulation</span> is active, an isolated browser WebCrypto diagnostic runs every 2.5 seconds and labels samples as Simulation without altering server key epochs. Clicking an active button switches both modes inactive (standby).
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-4 border-t border-slate-100 pt-4">
          <label className="flex items-start gap-2.5 text-xs text-slate-700 cursor-pointer max-w-2xl">
            <input
              type="checkbox"
              checked={badgeClarification.confirmed ? true : badgeAckChecked}
              disabled={badgeClarification.confirmed}
              onChange={(e) => setBadgeAckChecked(e.target.checked)}
              className="mt-0.5 h-4 w-4 rounded border-slate-300 text-blue-700 focus:ring-blue-600 disabled:opacity-60"
            />
            <span className="leading-relaxed">
              I confirm this badge clarification and acknowledge that workspace seals and diagnostic simulation outputs are distinct from physical badges or official agency clearances.
            </span>
          </label>

          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <div className="flex items-center gap-1.5 text-xs">
              {badgeClarification.confirmed ? (
                <>
                  <CheckCircle2 className="h-4 w-4 text-emerald-700 shrink-0" aria-hidden="true" />
                  <span className="font-medium text-emerald-800">
                    Confirmed
                    {badgeClarification.confirmedAt
                      ? ` · ${badgeClarification.confirmedAt}`
                      : ''}
                  </span>
                </>
              ) : (
                <>
                  <ShieldAlert className="h-4 w-4 text-amber-700 shrink-0" aria-hidden="true" />
                  <span className="font-medium text-amber-800">Pending Confirmation</span>
                </>
              )}
            </div>

            {badgeClarification.confirmed ? (
              <button
                type="button"
                onClick={handleResetBadgeClarification}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
              >
                <span>Reset Confirmation</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={handleConfirmBadgeClarification}
                disabled={!badgeAckChecked}
                className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
              >
                <Check className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Confirm Badge Clarification</span>
              </button>
            )}
          </div>
        </div>

        {/* Signed Cryptographic Badge & Confirmation JSON Export / Verify Row */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3">
          <div className="flex flex-wrap items-center gap-2">
            <input
              ref={badgeReportFileInputRef}
              type="file"
              accept="application/json,.json"
              onChange={handleVerifyBadgeReportFile}
              className="hidden"
            />
            <button
              type="button"
              onClick={handleExportBadgeReport}
              disabled={!verification || isExportingBadgeReport}
              className="inline-flex items-center gap-1.5 rounded-lg border border-blue-700 bg-blue-50 px-3 py-1.5 text-xs font-medium text-blue-800 transition-colors hover:bg-blue-100 disabled:cursor-not-allowed disabled:opacity-50 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
            >
              {isExportingBadgeReport ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              <span>Export Signed Badge Status (.json)</span>
            </button>
            <button
              type="button"
              onClick={() => badgeReportFileInputRef.current?.click()}
              disabled={!verification || isVerifyingBadgeReport}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
            >
              {isVerifyingBadgeReport ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <Upload className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              <span>Verify Badge Package (.json)</span>
            </button>
          </div>

          <span className="font-mono text-[10px] text-slate-500">
            {verification
              ? 'Dual-signed: ML-DSA-65 (FIPS 204) + Ed25519'
              : 'Verify Government-Only Access below to sign & export JSON package'}
          </span>
        </div>

        {badgeReportError && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700"
          >
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>{badgeReportError}</span>
          </div>
        )}

        {badgeReportVerification && (
          <div
            className={`rounded-lg border p-3.5 text-xs space-y-2 ${
              badgeReportVerification.valid
                ? 'border-emerald-200 bg-emerald-50/70 text-emerald-950'
                : 'border-red-200 bg-red-50 text-red-950'
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 font-semibold">
                <FileCheck2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>
                  Signed Badge Status Package {badgeReportVerification.reportId} ·{' '}
                  {badgeReportVerification.valid ? 'VERIFIED' : 'INVALID'}
                </span>
              </div>
              {lastExportedBadgeReport && (
                <button
                  type="button"
                  onClick={() => downloadSignedBadgeReportFile(lastExportedBadgeReport)}
                  className="inline-flex items-center gap-1 rounded border border-current/20 bg-white/80 px-2 py-1 text-[11px] font-medium hover:bg-white whitespace-nowrap shrink-0"
                >
                  <Download className="h-3 w-3" aria-hidden="true" />
                  <span>Re-download JSON</span>
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2 lg:grid-cols-4 text-[11px]">
              {[
                { label: 'SHA-512 Payload Digest', ok: badgeReportVerification.checks.canonicalHashMatch },
                { label: 'ML-DSA-65 (FIPS 204)', ok: badgeReportVerification.checks.mlDsa65SignatureValid },
                { label: 'Ed25519 Signature', ok: badgeReportVerification.checks.ed25519SignatureValid },
                { label: 'Enclave Measurement', ok: badgeReportVerification.checks.enclaveMeasurementMatch },
              ].map((chk) => (
                <div key={chk.label} className="flex items-center gap-1.5">
                  {chk.ok ? (
                    <CheckCircle2 className="h-3.5 w-3.5 text-emerald-700 shrink-0" aria-hidden="true" />
                  ) : (
                    <AlertTriangle className="h-3.5 w-3.5 text-red-700 shrink-0" aria-hidden="true" />
                  )}
                  <span>{chk.label}</span>
                </div>
              ))}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[10px] opacity-85 tabular-nums">
              <span>
                Signed by {badgeReportVerification.signingKeyId} (Epoch #{badgeReportVerification.signingEpoch})
                {badgeReportVerification.checks.knownEnclaveEpoch
                  ? ' · Enclave Key Recognized'
                  : ' · External Public Key Verification'}
              </span>
              {lastExportedBadgeReport && (
                <span>
                  Confirmation: {lastExportedBadgeReport.confirmationStatus.confirmed ? 'Confirmed' : 'Pending'} · Mode: {lastExportedBadgeReport.operationalModeStatus.activeMode} · SHA-512: {lastExportedBadgeReport.canonicalPayloadSha512.slice(0, 16)}...
                </span>
              )}
            </div>
            <p className="text-[11px] opacity-90">{badgeReportVerification.summary}</p>
          </div>
        )}
      </section>

      {/* Government-Only Access Gate */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-900">
              {verification ? (
                <Unlock className="h-4 w-4 text-emerald-700" aria-hidden="true" />
              ) : (
                <Lock className="h-4 w-4 text-amber-700" aria-hidden="true" />
              )}
              <span>
                {verification
                  ? 'Government-Only Access Gate Verified'
                  : 'Government-Only Access Verification Required'}
              </span>
            </div>
            <p className="text-xs text-slate-600">
              Enforces organizational public-sector access policy (accepts EIN 43-3387304 / JONB officer credentials or official <span className="font-mono">.gov</span> / <span className="font-mono">.mil</span> / <span className="font-mono">.us</span> agency email). Does not connect to classified federal networks.
            </p>
          </div>

          {verification && (
            <button
              type="button"
              onClick={() => onVerifyAccess(null)}
              className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 whitespace-nowrap shrink-0"
            >
              Lock Session
            </button>
          )}
        </div>

        {verification ? (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-emerald-200 bg-emerald-50/70 px-4 py-2.5 text-xs text-emerald-900">
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-700" aria-hidden="true" />
              <span className="font-medium">{verification.verifiedLabel}</span>
            </div>
            <span className="font-mono text-[11px] tabular-nums text-emerald-800">
              Verified at {verification.verifiedAt} · Public Distribution Blocked
            </span>
          </div>
        ) : (
          <form onSubmit={handleVerifySubmit} className="space-y-3 border-t border-slate-100 pt-3">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setGateMode('entity-officer');
                  setGateError(null);
                }}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                  gateMode === 'entity-officer'
                    ? 'bg-slate-900 text-white'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                Entity Officer (EIN + JONB)
              </button>
              <button
                type="button"
                onClick={() => {
                  setGateMode('agency-email');
                  setGateError(null);
                }}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                  gateMode === 'agency-email'
                    ? 'bg-slate-900 text-white'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                Official Government Email (.gov / .mil)
              </button>
            </div>

            {gateMode === 'entity-officer' ? (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div>
                  <label htmlFor="gov-ein-input" className="block text-xs font-medium text-slate-700">
                    Federal EIN
                  </label>
                  <input
                    id="gov-ein-input"
                    type="text"
                    value={einInput}
                    onChange={(e) => setEinInput(e.target.value)}
                    placeholder="43-3387304"
                    className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-xs text-slate-900 focus:border-blue-600 focus:bg-white focus:outline-none"
                  />
                </div>
                <div>
                  <label htmlFor="gov-ctrl-input" className="block text-xs font-medium text-slate-700">
                    IRS Name Control
                  </label>
                  <input
                    id="gov-ctrl-input"
                    type="text"
                    value={nameControlInput}
                    onChange={(e) => setNameControlInput(e.target.value)}
                    placeholder="JONB"
                    className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-xs text-slate-900 focus:border-blue-600 focus:bg-white focus:outline-none"
                  />
                </div>
                <div className="flex items-end">
                  <button
                    type="submit"
                    disabled={isVerifyingGate}
                    className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-blue-700 px-4 py-2 text-xs font-medium text-white hover:bg-blue-800 disabled:opacity-60"
                  >
                    {isVerifyingGate && <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />}
                    <span>Verify Government Access</span>
                  </button>
                </div>
              </div>
            ) : (
              <div className="flex flex-col gap-3 sm:flex-row">
                <input
                  type="email"
                  value={agencyEmail}
                  onChange={(e) => setAgencyEmail(e.target.value)}
                  placeholder="officer@agency.gov or name@dps.texas.gov"
                  aria-label="Official government email address"
                  className="flex-1 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:bg-white focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={isVerifyingGate}
                  className="inline-flex items-center justify-center gap-2 rounded-lg bg-blue-700 px-4 py-2 text-xs font-medium text-white hover:bg-blue-800 disabled:opacity-60 whitespace-nowrap"
                >
                  {isVerifyingGate && <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />}
                  <span>Verify Agency Email</span>
                </button>
              </div>
            )}

            {gateError && (
              <div role="alert" className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>{gateError}</span>
              </div>
            )}
          </form>
        )}
      </section>

      {/* Post-Quantum Cryptographic Enclave & Key Rotation Console */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-900">
              <Cpu className="h-4 w-4 text-blue-700" aria-hidden="true" />
              <span>Post-Quantum Cryptographic Enclave &amp; Key Rotation</span>
            </div>
            <p className="text-xs text-slate-600">
              {enclaveStatus?.enclaveType ?? 'Isolated Software Cryptographic Enclave (Node.js Process Memory)'}. Private KEM and signing keys never leave server memory.
            </p>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={fetchEnclaveStatus}
              disabled={enclaveLoading}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <RefreshCw className={`h-3 w-3 ${enclaveLoading ? 'animate-spin' : ''}`} aria-hidden="true" />
              <span>Refresh</span>
            </button>
            <button
              type="button"
              onClick={() => setShowRotationLedger((prev) => !prev)}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100"
            >
              <span>Rotation Ledger ({enclaveStatus?.rotationAuditLog.length ?? 0})</span>
              {showRotationLedger ? (
                <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
              ) : (
                <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
              )}
            </button>
          </div>
        </div>

        {enclaveStatus && (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3 space-y-1">
              <div className="text-[11px] font-medium text-slate-500">Active Key Epoch</div>
              <div className="font-mono text-xs font-semibold text-slate-900">
                #{enclaveStatus.activeEpoch} · {enclaveStatus.activeKeyId}
              </div>
              <div className="font-mono text-[10px] text-slate-500 tabular-nums">
                Auto-rotate max: {enclaveStatus.autoRotationMaxAgeHours}h · Retired: {enclaveStatus.retiredEpochCount}
              </div>
            </div>

            <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3 space-y-1">
              <div className="text-[11px] font-medium text-slate-500">Hybrid PQC Key Encapsulation</div>
              <div className="text-xs font-semibold text-slate-900">ML-KEM-1024 + X25519</div>
              <div className="truncate font-mono text-[10px] text-slate-600" title={enclaveStatus.activeFingerprints.mlKem1024Sha256}>
                KEM: {enclaveStatus.activeFingerprints.mlKem1024Sha256}
              </div>
            </div>

            <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3 space-y-1">
              <div className="text-[11px] font-medium text-slate-500">Dual Hybrid Signatures</div>
              <div className="text-xs font-semibold text-slate-900">ML-DSA-65 + Ed25519</div>
              <div className="truncate font-mono text-[10px] text-slate-600" title={enclaveStatus.activeFingerprints.mlDsa65Sha256}>
                DSA: {enclaveStatus.activeFingerprints.mlDsa65Sha256}
              </div>
            </div>

            <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3 space-y-1">
              <div className="text-[11px] font-medium text-slate-500">AEAD &amp; Enclave Measurement</div>
              <div className="text-xs font-semibold text-slate-900">AES-256-GCM / HKDF-512</div>
              <div className="truncate font-mono text-[10px] text-slate-600" title={enclaveStatus.enclaveMeasurementSha512}>
                SHA512: {enclaveStatus.enclaveMeasurementSha512.slice(0, 18)}...
              </div>
            </div>
          </div>
        )}

        <div className="flex flex-col gap-2.5 border-t border-slate-100 pt-3 sm:flex-row">
          <input
            type="text"
            value={rotationReason}
            onChange={(e) => setRotationReason(e.target.value)}
            placeholder="Optional key rotation audit reason (e.g., Inter-agency briefing epoch rollover)..."
            aria-label="Key rotation audit reason"
            className="flex-1 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:bg-white focus:outline-none"
          />
          <button
            type="button"
            onClick={handleRotateKeys}
            disabled={!verification || isRotatingKeys}
            className="inline-flex items-center justify-center gap-2 rounded-lg bg-slate-900 px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            {isRotatingKeys ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            <span>{isRotatingKeys ? 'Rotating PQC Keys...' : 'Rotate Cryptographic Keys'}</span>
          </button>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2.5 border-t border-slate-100 pt-3">
          <div className="flex flex-wrap items-center gap-2">
            <input
              ref={reportFileInputRef}
              type="file"
              accept="application/json,.json"
              onChange={handleVerifyReportFile}
              className="hidden"
            />
            <button
              type="button"
              onClick={handleExportRotationReport}
              disabled={!verification || isExportingReport}
              className="inline-flex items-center gap-1.5 rounded-lg border border-blue-700 bg-blue-50 px-3 py-1.5 text-xs font-medium text-blue-800 transition-colors hover:bg-blue-100 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {isExportingReport ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              <span>Export Signed Rotation Report (.json)</span>
            </button>
            <button
              type="button"
              onClick={() => reportFileInputRef.current?.click()}
              disabled={!verification || isVerifyingReport}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {isVerifyingReport ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <Upload className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              <span>Verify Report (.json)</span>
            </button>
          </div>
          <span className="font-mono text-[10px] text-slate-500">
            Dual-signed: ML-DSA-65 (FIPS 204) + Ed25519
          </span>
        </div>

        {enclaveError && (
          <div role="alert" className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>{enclaveError}</span>
          </div>
        )}

        {reportVerification && (
          <div
            className={`rounded-lg border p-3.5 text-xs space-y-2 ${
              reportVerification.valid
                ? 'border-emerald-200 bg-emerald-50/70 text-emerald-950'
                : 'border-red-200 bg-red-50 text-red-950'
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 font-semibold">
                <FileCheck2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>
                  Signed Rotation Report {reportVerification.reportId} ·{' '}
                  {reportVerification.valid ? 'VERIFIED' : 'INVALID'}
                </span>
              </div>
              {lastExportedReport && (
                <button
                  type="button"
                  onClick={() => downloadSignedReportFile(lastExportedReport)}
                  className="inline-flex items-center gap-1 rounded border border-current/20 bg-white/80 px-2 py-1 text-[11px] font-medium hover:bg-white"
                >
                  <Download className="h-3 w-3" aria-hidden="true" />
                  <span>Re-download JSON</span>
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2 lg:grid-cols-4 text-[11px]">
              {[
                { label: 'SHA-512 Payload Digest', ok: reportVerification.checks.canonicalHashMatch },
                { label: 'ML-DSA-65 (FIPS 204)', ok: reportVerification.checks.mlDsa65SignatureValid },
                { label: 'Ed25519 Signature', ok: reportVerification.checks.ed25519SignatureValid },
                { label: 'SHA-512 Audit Chain', ok: reportVerification.checks.auditChainValid },
              ].map((chk) => (
                <div key={chk.label} className="flex items-center gap-1.5">
                  {chk.ok ? (
                    <CheckCircle2 className="h-3.5 w-3.5 text-emerald-700 shrink-0" aria-hidden="true" />
                  ) : (
                    <AlertTriangle className="h-3.5 w-3.5 text-red-700 shrink-0" aria-hidden="true" />
                  )}
                  <span>{chk.label}</span>
                </div>
              ))}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[10px] opacity-85">
              <span>
                Signed by {reportVerification.signingKeyId} (Epoch #{reportVerification.signingEpoch})
                {reportVerification.checks.knownEnclaveEpoch ? ' · Enclave Key Recognized' : ' · External Public Key Verification'}
              </span>
              {lastExportedReport && (
                <span>SHA-512: {lastExportedReport.canonicalPayloadSha512.slice(0, 20)}...</span>
              )}
            </div>
            <p className="text-[11px] opacity-90">{reportVerification.summary}</p>
          </div>
        )}

        {showRotationLedger && enclaveStatus && (
          <div className="divide-y divide-slate-200 overflow-hidden rounded-lg border border-slate-200">
            {enclaveStatus.rotationAuditLog.map((entry) => (
              <div key={entry.keyId} className="bg-slate-50/50 px-3.5 py-2.5 text-xs space-y-1">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 font-mono text-[11px] font-semibold text-slate-900">
                    <span>Epoch #{entry.epoch}</span>
                    <span aria-hidden="true">·</span>
                    <span>{entry.keyId}</span>
                    {entry.keyId === enclaveStatus.activeKeyId && (
                      <span className="text-emerald-700">(ACTIVE)</span>
                    )}
                  </div>
                  <span className="font-mono text-[10px] text-slate-500 tabular-nums">
                    {new Date(entry.rotatedAtIso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
                  </span>
                </div>
                <div className="text-[11px] text-slate-700">
                  {entry.reason} — <span className="font-medium">{entry.actor}</span>
                </div>
                <div className="font-mono text-[10px] text-slate-500 truncate">
                  KEM {entry.mlKemFingerprint} · DSA {entry.mlDsaFingerprint} · Chain SHA-512 {entry.chainHashSha512.slice(0, 20)}...
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Real-Time D3 Signal Traffic & Enclave Telemetry Chart */}
      <SignalTelemetryChart
        samples={telemetrySamples}
        isPaused={isStreamPaused}
        isPolling={enclaveLoading}
        operationalMode={operationalMode}
        error={telemetryError}
        onTogglePause={() => setIsStreamPaused((prev) => !prev)}
      />

      {/* Cryptographic Stress Test Simulation & Hash Integrity Console */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
              <span>All 5 Government Neural Nodes</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono">ML-KEM-1024 + AES-256-GCM + ML-DSA-65 + Ed25519 + SHA-512</span>
            </div>
            <h2 className="font-display text-sm font-semibold text-slate-900">
              Cryptographic Stress Test Simulation &amp; Hash Integrity Verification
            </h2>
            <p className="text-xs leading-relaxed text-slate-600">
              Executes multi-round hybrid post-quantum seal, decapsulation, dual signature, ciphertext SHA-512, and decrypted plaintext SHA-512 round-trip checks across every active government neural communication node, then saves the signed report locally and keeps simulation telemetry active.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <select
              value={stressRounds}
              onChange={(e) => setStressRounds(Number(e.target.value))}
              aria-label="Stress rounds per neural node"
              className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-medium text-slate-800 focus:border-blue-600 focus:outline-none"
            >
              <option value={2}>2 Rounds / Node (10 cycles)</option>
              <option value={3}>3 Rounds / Node (15 cycles)</option>
              <option value={5}>5 Rounds / Node (25 cycles)</option>
            </select>

            <button
              type="button"
              onClick={handleRunStressTest}
              disabled={!verification || isRunningStressTest}
              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-3.5 py-1.5 text-xs font-medium text-white transition-colors hover:bg-blue-800 disabled:cursor-not-allowed disabled:opacity-50 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
            >
              {isRunningStressTest ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <FlaskConical className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              <span>{isRunningStressTest ? 'Running Stress Simulation...' : 'Run & Save Stress Simulation'}</span>
            </button>

            {stressTestReport && (
              <>
                <button
                  type="button"
                  onClick={handleToggleStressActive}
                  disabled={!verification || isTogglingStressActive}
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-50 whitespace-nowrap shrink-0 ${
                    stressTestReport.active
                      ? 'border-emerald-700 bg-emerald-50 text-emerald-900 hover:bg-emerald-100'
                      : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <Power className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{stressTestReport.active ? 'Saved & Active' : 'Activate Saved Test'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => downloadStressTestReportFile(stressTestReport)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap shrink-0"
                >
                  <Download className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Export Signed Report (.json)</span>
                </button>
              </>
            )}
          </div>
        </div>

        {!verification && (
          <div className="rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs text-slate-600">
            Verify Government-Only Access above to execute a fresh enclave stress simulation or toggle saved status. Saved baseline results remain visible below.
          </div>
        )}

        {stressTestError && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700"
          >
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>{stressTestError}</span>
          </div>
        )}

        {stressTestReport ? (
          <div className="space-y-4">
            <div className="grid grid-cols-1 divide-y divide-slate-200 overflow-hidden rounded-lg border border-slate-200 bg-slate-50/70 sm:grid-cols-2 sm:divide-y-0 sm:divide-x lg:grid-cols-4">
              <div className="p-3">
                <div className="text-[11px] text-slate-500">Stress Simulation Status</div>
                <div className="mt-0.5 flex items-center gap-1.5 text-xs font-semibold text-slate-900">
                  {stressTestReport.overallStatus === 'PASSED' ? (
                    <CheckCircle2 className="h-3.5 w-3.5 text-emerald-700 shrink-0" aria-hidden="true" />
                  ) : (
                    <ShieldAlert className="h-3.5 w-3.5 text-red-700 shrink-0" aria-hidden="true" />
                  )}
                  <span className="font-mono">
                    {stressTestReport.overallStatus} · {stressTestReport.active ? 'ACTIVE' : 'PAUSED'}
                  </span>
                </div>
                <div className="mt-0.5 font-mono text-[10px] text-slate-500 tabular-nums">
                  {stressTestReport.stressTestId}
                </div>
              </div>

              <div className="p-3">
                <div className="text-[11px] text-slate-500">Nodes &amp; Crypto Cycles</div>
                <div className="mt-0.5 font-mono text-xs font-semibold tabular-nums text-slate-900">
                  {stressTestReport.totalNodesTested} Nodes · {stressTestReport.totalOperationsExecuted} Cycles
                </div>
                <div className="mt-0.5 font-mono text-[10px] tabular-nums text-slate-500">
                  {(stressTestReport.totalBytesProcessed / 1024).toFixed(2)} KB · {stressTestReport.totalDurationMs.toFixed(2)} ms
                </div>
              </div>

              <div className="p-3">
                <div className="text-[11px] text-slate-500">SHA-512 &amp; PQC Signatures</div>
                <div className="mt-0.5 text-xs font-semibold text-emerald-800">
                  {stressTestReport.allHashesVerified && stressTestReport.allSignaturesVerified
                    ? '100% Hash & Signature Integrity'
                    : 'Integrity Check Warning'}
                </div>
                <div className="mt-0.5 font-mono text-[10px] text-slate-500">
                  Epoch #{stressTestReport.signingEpoch} · {stressTestReport.signingKeyId}
                </div>
              </div>

              <div className="p-3">
                <div className="text-[11px] text-slate-500">Master SHA-512 Chain</div>
                <div
                  className="mt-0.5 truncate font-mono text-xs font-semibold text-slate-900"
                  title={stressTestReport.masterHashChainSha512}
                >
                  {stressTestReport.masterHashChainSha512.slice(0, 22)}...
                </div>
                <div className="mt-0.5 text-[10px] text-slate-500">
                  {stressTestReport.savedToLocalizedStorage
                    ? 'Saved to localized enclave storage'
                    : 'In-memory session record'}
                </div>
              </div>
            </div>

            <div className="overflow-x-auto rounded-lg border border-slate-200">
              <table className="w-full border-collapse text-start text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-medium text-slate-500">
                    <th className="px-3 py-2">Government Neural Node</th>
                    <th className="px-3 py-2 text-end">Rounds</th>
                    <th className="px-3 py-2 text-end">SHA-512 Hash</th>
                    <th className="px-3 py-2 text-end">ML-DSA / Ed25519</th>
                    <th className="px-3 py-2 text-end">Avg Latency</th>
                    <th className="px-3 py-2 text-end">Aggregate SHA-512</th>
                    <th className="px-3 py-2 text-end">Integrity</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 bg-white">
                  {stressTestReport.nodeResults.map((node) => (
                    <tr key={node.nodeId} className="hover:bg-slate-50/60">
                      <td className="px-3 py-2.5">
                        <div className="font-medium text-slate-900">{node.nodeTitle}</div>
                        <div className="font-mono text-[10px] text-slate-500">{node.anchorCode}</div>
                      </td>
                      <td className="px-3 py-2.5 text-end font-mono tabular-nums text-slate-700">
                        {node.roundsPassed}/{node.roundsCompleted}
                      </td>
                      <td className="px-3 py-2.5 text-end font-mono tabular-nums text-slate-700">
                        {node.sha512CiphertextVerified}/{node.roundsCompleted} CT · {node.sha512PlaintextRoundTripVerified}/{node.roundsCompleted} PT
                      </td>
                      <td className="px-3 py-2.5 text-end font-mono tabular-nums text-slate-700">
                        {node.mlDsa65Verified}/{node.roundsCompleted} · {node.ed25519Verified}/{node.roundsCompleted}
                      </td>
                      <td className="px-3 py-2.5 text-end font-mono tabular-nums text-slate-700">
                        {node.avgLatencyMs.toFixed(2)} ms
                      </td>
                      <td
                        className="px-3 py-2.5 text-end font-mono text-[10px] text-slate-500"
                        title={node.nodeAggregateSha512}
                      >
                        {node.nodeAggregateSha512.slice(0, 14)}...
                      </td>
                      <td className="px-3 py-2.5 text-end">
                        <span
                          className={`inline-flex items-center gap-1 font-mono text-[11px] font-medium ${
                            node.status === 'VERIFIED' ? 'text-emerald-700' : 'text-red-700'
                          }`}
                        >
                          {node.status === 'VERIFIED' ? (
                            <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                          ) : (
                            <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                          )}
                          <span>{node.status}</span>
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        ) : (
          <p className="py-2 text-xs text-slate-500">
            No saved cryptographic stress test report found yet. Run the stress simulation above to test all 5 active government neural communication nodes and save a signed hash-integrity package.
          </p>
        )}
      </section>

      {/* Automated Daily Backup Snapshots (Localized Storage) & Neural Broadcast Board */}
      <NeuralBroadcastAndBackups
        verification={verification}
        enclaveStatus={enclaveStatus}
        activeDispatch={activeDispatch}
        selectedChannel={selectedChannel}
        targetAgency={
          agencyPreset === 'Custom Federal / State / Municipal Agency'
            ? customAgency.trim() || 'Authorized Government Agency'
            : agencyPreset
        }
        boundCredentialCount={boundCerts.length}
        voiceName={voiceName}
        broadcastSyncKey={broadcastSyncKey}
        onTelemetrySample={(meta, rtt) => appendTelemetrySample(meta, rtt)}
        onSessionExpired={() => onVerifyAccess(null)}
      />

      {/* RF Transmitter and Receiver (Quantum Transceiver & Spectrum Analyzer) */}
      <RfTransceiverView
        verification={verification}
        activeDispatch={activeDispatch}
        selectedChannel={selectedChannel}
        targetAgency={
          agencyPreset === 'Custom Federal / State / Municipal Agency'
            ? customAgency.trim() || 'Authorized Government Agency'
            : agencyPreset
        }
        onTelemetrySample={(meta, rtt) => appendTelemetrySample(meta, rtt)}
        onOpenPdf={onOpenPdf}
      />

      {/* Bound Anchor PDFs & All-39 Certifications Matrix */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="font-display text-sm font-semibold text-slate-900">
              All-Credentials Neural Authority Matrix
            </h3>
            <p className="mt-0.5 text-xs text-slate-600">
              <span className="font-mono font-semibold tabular-nums text-slate-900">
                {boundCerts.length}
              </span>{' '}
              of {certItems.length} certifications bound ·{' '}
              <span className="font-mono tabular-nums">{boundHours.toFixed(2)} hrs</span> ·{' '}
              <span className="font-mono tabular-nums">{boundCeus.toFixed(2)} IACET CEUs</span>
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setSelectedCertIds(certItems.map((c) => c.id))}
              className="rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              Bind All {certItems.length}
            </button>
            <button
              type="button"
              onClick={() =>
                setSelectedCertIds(
                  certItems
                    .filter((c) => c.status === 'Passed')
                    .map((c) => c.id)
                )
              }
              className="rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              Passed Only ({certItems.filter((c) => c.status === 'Passed').length})
            </button>
            <button
              type="button"
              onClick={() => setShowCertMatrix((prev) => !prev)}
              className="rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-800 hover:bg-slate-100"
            >
              {showCertMatrix ? 'Hide Credential List' : `Inspect All ${certItems.length} Credentials`}
            </button>
          </div>
        </div>

        {/* Highlighted Communication & Training Anchor Certificates */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {[anchorBusinessComm, anchorTrainTrainer].filter(Boolean).map((item) => {
            if (!item) return null;
            const bound = selectedCertIds.includes(item.id);
            return (
              <div
                key={item.id}
                className="flex items-start justify-between gap-3 rounded-lg border border-slate-200 bg-slate-50/70 p-3"
              >
                <div className="min-w-0 space-y-0.5">
                  <div className="flex items-center gap-1.5 text-[11px] font-medium text-blue-800">
                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>Primary Communication Anchor · {item.code}</span>
                  </div>
                  <div className="text-xs font-semibold text-slate-900">{item.title}</div>
                  <div className="font-mono text-[11px] tabular-nums text-slate-500">
                    {item.date} · {item.clockHours.toFixed(2)}h / {item.ceus.toFixed(2)} CEUs ·{' '}
                    {bound ? 'Bound' : 'Unbound'}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onOpenPdf(item.fileName, item.pageNumber)}
                  className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100 shrink-0"
                >
                  <FileText className="h-3 w-3" aria-hidden="true" />
                  <span>PDF</span>
                </button>
              </div>
            );
          })}
        </div>

        {showCertMatrix && (
          <div className="max-h-72 overflow-y-auto rounded-lg border border-slate-200 divide-y divide-slate-200">
            {DOMAIN_ORDER.map((domain) => {
              const group = certItems.filter((c) => c.domain === domain);
              if (group.length === 0) return null;
              return (
                <div key={domain} className="p-3 space-y-2">
                  <div className="text-xs font-semibold text-slate-800">
                    {domain} ({group.length})
                  </div>
                  <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                    {group.map((cert) => {
                      const checked = selectedCertIds.includes(cert.id);
                      return (
                        <button
                          key={cert.id}
                          type="button"
                          onClick={() => toggleCertSelection(cert.id)}
                          aria-pressed={checked}
                          className={`flex items-start gap-2 rounded-md border px-2.5 py-2 text-start text-xs transition-colors ${
                            checked
                              ? 'border-blue-600 bg-blue-50/40'
                              : 'border-slate-200 bg-white hover:bg-slate-50'
                          }`}
                        >
                          <span
                            className={`mt-0.5 flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded border ${
                              checked
                                ? 'border-blue-700 bg-blue-700 text-white'
                                : 'border-slate-300 bg-white'
                            }`}
                          >
                            {checked && <Check className="h-2.5 w-2.5" aria-hidden="true" />}
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className="block truncate font-medium text-slate-900">
                              {cert.title}
                            </span>
                            <span className="block font-mono text-[10px] text-slate-500">
                              {cert.issuer}
                              {cert.code ? ` · ${cert.code}` : ''} · {cert.status}
                            </span>
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Neural Communication Channel & Composer */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
        <div className="space-y-1">
          <h3 className="font-display text-sm font-semibold text-slate-900">
            Select Government Neural Channel &amp; Recipient
          </h3>
          <p className="text-xs text-slate-600">
            Author a verified public-sector dispatch synthesized from the {CORPUS_STATS.totalPages}-page Master PDF ({CORPUS_STATS.totalFiles} files) and all bound credentials.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {NEURAL_CHANNELS.map((ch, idx) => {
            const active = selectedChannel === ch.id;
            return (
              <button
                key={ch.id}
                type="button"
                onClick={() => onSelectedChannelChange(ch.id)}
                className={`rounded-xl border p-3.5 text-start transition-colors ${
                  idx === NEURAL_CHANNELS.length - 1 && NEURAL_CHANNELS.length % 2 === 1
                    ? 'sm:col-span-2'
                    : ''
                } ${
                  active
                    ? 'border-blue-700 bg-blue-50/40'
                    : 'border-slate-200 bg-white hover:border-slate-300'
                }`}
              >
                <div className="font-mono text-[11px] text-blue-800">{ch.anchorCode}</div>
                <div className="mt-0.5 font-display text-sm font-semibold text-slate-900">
                  {ch.title}
                </div>
                <p className="mt-1 text-xs leading-relaxed text-slate-600">{ch.description}</p>
              </button>
            );
          })}
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div className="sm:col-span-2 space-y-1">
            <label htmlFor="target-gov-agency" className="block text-xs font-medium text-slate-700">
              Government Recipient Agency
            </label>
            <select
              id="target-gov-agency"
              value={agencyPreset}
              onChange={(e) => onAgencyPresetChange(e.target.value)}
              className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 focus:border-blue-600 focus:bg-white focus:outline-none"
            >
              {TARGET_AGENCIES.map((ag) => (
                <option key={ag} value={ag}>
                  {ag}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1">
            <label htmlFor="neural-lang-select" className="block text-xs font-medium text-slate-700">
              Output Language
            </label>
            <select
              id="neural-lang-select"
              value={outputLanguage}
              onChange={(e) => setOutputLanguage(e.target.value as UnLanguageCode)}
              className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 focus:border-blue-600 focus:bg-white focus:outline-none"
            >
              {UN_LANGUAGES.map((l) => (
                <option key={l.code} value={l.code}>
                  {l.nativeName} ({l.englishName})
                </option>
              ))}
            </select>
          </div>
        </div>

        {agencyPreset === 'Custom Federal / State / Municipal Agency' && (
          <div>
            <label htmlFor="custom-gov-agency" className="block text-xs font-medium text-slate-700">
              Custom Government Agency Name
            </label>
            <input
              id="custom-gov-agency"
              type="text"
              value={customAgency}
              onChange={(e) => setCustomAgency(e.target.value)}
              placeholder="e.g., Travis County Sheriff's Office or U.S. DHS CISA Region 6"
              className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 focus:border-blue-600 focus:bg-white focus:outline-none"
            />
          </div>
        )}

        <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 space-y-1.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label htmlFor="fcc-technique-select" className="text-xs font-medium text-slate-800">
              FCC Communication Technique
            </label>
            <span className="font-mono text-[11px] text-slate-500">
              {getFccTechniqueById(fccTechniqueId)?.authority ?? 'Public FCC Standards'}
            </span>
          </div>
          <select
            id="fcc-technique-select"
            value={fccTechniqueId}
            onChange={(e) => setFccTechniqueId(e.target.value)}
            className="w-full rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
          >
            {PUBLIC_FCC_TECHNIQUES.map((tech) => (
              <option key={tech.id} value={tech.id}>
                {tech.name} ({tech.categoryLabel})
              </option>
            ))}
          </select>
          <p className="text-[11px] leading-relaxed text-slate-600">
            {getFccTechniqueById(fccTechniqueId)?.executionRule}
          </p>
        </div>

        <div className="flex flex-col gap-3 sm:flex-row">
          <input
            type="text"
            value={directivePrompt}
            onChange={(e) => setDirectivePrompt(e.target.value)}
            placeholder="Optional mission directive (e.g., Coordinate corrections training & CJIS-aligned AI governance under EIN 43-3387304)..."
            aria-label="Mission notes for neural government communication"
            className="flex-1 rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:bg-white focus:outline-none"
          />
          <button
            type="button"
            onClick={handleTransmit}
            disabled={isSending || !verification}
            className="inline-flex items-center justify-center gap-2 rounded-lg bg-blue-700 px-5 py-2 text-xs font-medium text-white transition-colors hover:bg-blue-800 disabled:cursor-not-allowed disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            {isSending ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <Radio className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            <span>{isSending ? 'Synthesizing Neural Dispatch...' : 'Generate Neural GovComm'}</span>
          </button>
        </div>

        {sendError && (
          <div role="alert" className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>{sendError}</span>
          </div>
        )}
      </section>

      {/* Active Neural Dispatch Output + Gemini Neural Audio Synthesis */}
      <AnimatePresence mode="wait" initial={false}>
        {activeDispatch && activeDispatchStatus && (
          <motion.section
            ref={activeDispatchSectionRef}
            key={activeDispatch.id}
            data-testid="active-neural-dispatch"
            data-dispatch-id={activeDispatch.id}
            initial={{ opacity: 0, y: 18, scale: 0.99 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -10, scale: 0.99 }}
            transition={SLIDE_TRANSITION}
            className={`overflow-hidden rounded-xl border bg-white transition-colors duration-300 ${
              recentDispatchIds.includes(activeDispatch.id)
                ? 'border-emerald-300 shadow-sm'
                : 'border-slate-200'
            }`}
          >
            <div className="border-b border-amber-200 bg-amber-50 px-5 py-2 text-center font-mono text-[11px] font-semibold tracking-wide text-amber-900">
              {activeDispatch.classificationBanner}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-slate-50 px-5 py-3.5">
              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-2 font-mono text-[11px] text-slate-500">
                  <span className="font-semibold text-slate-800">{activeDispatch.dispatchId}</span>
                  <span aria-hidden="true">·</span>
                  <span>{activeDispatch.boundCredentialCount} Credentials Bound</span>
                  <span aria-hidden="true">·</span>
                  <span className="tabular-nums">{activeDispatch.createdAt}</span>
                </div>
                <div className="flex flex-wrap items-center gap-2.5">
                  <h3 className="truncate font-display text-sm font-semibold text-slate-900">
                    {activeDispatch.subject}
                  </h3>
                  <DispatchStatusBadge
                    status={activeDispatchStatus}
                    testId="active-dispatch-status-badge"
                  />
                </div>
                <div className="text-xs text-slate-600">
                  To: {activeDispatch.targetAgency} · Verified: {activeDispatch.verifiedBy}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={handleCopyDispatch}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  {copied ? (
                    <Check className="h-3.5 w-3.5 text-emerald-600" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" />
                  )}
                  <span>{copied ? ui.copiedBtn : ui.copyBtn}</span>
                </button>
                {onOpenBurnNoticeForTarget && (
                  <button
                    type="button"
                    onClick={() =>
                      onOpenBurnNoticeForTarget({
                        targetType: 'dispatch',
                        targetRef: activeDispatch.dispatchId,
                        title: `Burn Notice: ${activeDispatch.subject}`,
                        summary:
                          activeDispatch.executiveBrief ||
                          `Formal revocation or advisory hold issued against dispatch ${activeDispatch.dispatchId} addressed to ${activeDispatch.targetAgency}.`,
                      })
                    }
                    className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-red-50 px-3 py-1.5 text-xs font-medium text-red-800 hover:bg-red-100"
                  >
                    <ShieldAlert className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Burn Notice</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleDownloadDispatch}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800"
                >
                  <Download className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{ui.downloadBtn}</span>
                </button>
              </div>
            </div>

          {/* Post-Quantum Cryptographic Seal & Enclave Validation Panel */}
          {activeDispatch.pqcEnvelope && (
            <div className="border-b border-slate-200 bg-slate-50/70 px-5 py-3.5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0 space-y-0.5">
                  <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-slate-900">
                    {activeDispatch.lastValidation?.valid ? (
                      <ShieldCheck className="h-4 w-4 text-emerald-700 shrink-0" aria-hidden="true" />
                    ) : (
                      <ShieldAlert className="h-4 w-4 text-amber-700 shrink-0" aria-hidden="true" />
                    )}
                    <span>
                      Quantum-Encrypted Seal · {activeDispatch.pqcEnvelope.keyId} (Epoch #{activeDispatch.pqcEnvelope.keyEpoch})
                    </span>
                    {enclaveStatus && activeDispatch.pqcEnvelope.keyId !== enclaveStatus.activeKeyId && (
                      <span className="font-mono text-[11px] font-medium text-amber-800">
                        · Sealed under retired epoch (Active: #{enclaveStatus.activeEpoch})
                      </span>
                    )}
                  </div>
                  <div className="font-mono text-[10px] text-slate-500 break-all">
                    {activeDispatch.pqcEnvelope.suite} · Ciphertext SHA-512 {activeDispatch.pqcEnvelope.ciphertextSha512.slice(0, 20)}...
                  </div>
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 pt-0.5 font-mono text-[10px] text-slate-600 tabular-nums">
                    <span>
                      Encrypted Payload: {b64ByteLength(activeDispatch.pqcEnvelope.ciphertextB64).toLocaleString()} B
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>
                      ML-KEM-1024 Capsule: {b64ByteLength(activeDispatch.pqcEnvelope.mlKemCiphertextB64).toLocaleString()} B
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>
                      ML-DSA-65 Sig: {b64ByteLength(activeDispatch.pqcEnvelope.mlDsaSignatureB64).toLocaleString()} B
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>
                      Ed25519 Sig: {b64ByteLength(activeDispatch.pqcEnvelope.ed25519SignatureB64)} B
                    </span>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={handleValidateDispatch}
                    disabled={!verification || isValidatingDispatch}
                    className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-100 disabled:opacity-50"
                  >
                    {isValidatingDispatch ? (
                      <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
                    ) : (
                      <ShieldCheck className="h-3.5 w-3.5 text-blue-700" aria-hidden="true" />
                    )}
                    <span>Validate in Enclave</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleResealDispatch}
                    disabled={!verification || isResealingDispatch}
                    className="inline-flex items-center gap-1.5 rounded-md border border-blue-700 bg-blue-50 px-3 py-1.5 text-xs font-medium text-blue-800 hover:bg-blue-100 disabled:opacity-50"
                  >
                    {isResealingDispatch ? (
                      <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
                    ) : (
                      <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                    <span>Re-Seal Under Active Key</span>
                  </button>
                </div>
              </div>

              {validationError && (
                <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                  {validationError}
                </div>
              )}

              <AnimatePresence mode="wait" initial={false}>
                {activeDispatch.lastValidation && (
                  <motion.div
                    key={`${activeDispatch.id}-${activeDispatch.lastValidation.validatedAtIso}-${activeDispatch.lastValidation.keyStatus}`}
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -6 }}
                    transition={BADGE_TRANSITION}
                    className={`rounded-lg border p-3 text-xs space-y-2 transition-colors duration-200 ${
                      activeDispatch.lastValidation.valid
                        ? 'border-emerald-200 bg-emerald-50/70 text-emerald-950'
                        : 'border-amber-200 bg-amber-50/80 text-amber-950'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 font-medium">
                      <span>
                        {activeDispatch.lastValidation.valid
                          ? 'Enclave Cryptographic Receipt: VERIFIED'
                          : 'Enclave Cryptographic Receipt: ACTION REQUIRED'}
                        {' · '}Key Status: {activeDispatch.lastValidation.keyStatus}
                      </span>
                      <span className="font-mono text-[10px] tabular-nums opacity-80">
                        Validated {new Date(activeDispatch.lastValidation.validatedAtIso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
                      </span>
                    </div>

                    <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2 lg:grid-cols-3 text-[11px]">
                      {[
                        {
                          label: 'Enclave Measurement (SHA-512)',
                          ok: activeDispatch.lastValidation.checks.enclaveMeasurementMatch,
                        },
                        {
                          label: 'ML-DSA-65 (FIPS 204) Signature',
                          ok: activeDispatch.lastValidation.checks.mlDsa65SignatureValid,
                        },
                        {
                          label: 'Ed25519 Classical Signature',
                          ok: activeDispatch.lastValidation.checks.ed25519SignatureValid,
                        },
                        {
                          label: 'ML-KEM-1024 + X25519 + AES-256-GCM',
                          ok: activeDispatch.lastValidation.checks.hybridKemAndAeadValid,
                        },
                        {
                          label: 'Active Key Epoch Currency',
                          ok: activeDispatch.lastValidation.checks.keyNotExpired,
                        },
                      ].map((chk) => (
                        <div key={chk.label} className="flex items-center gap-1.5">
                          {chk.ok ? (
                            <CheckCircle2 className="h-3.5 w-3.5 text-emerald-700 shrink-0" aria-hidden="true" />
                          ) : (
                            <AlertTriangle className="h-3.5 w-3.5 text-amber-700 shrink-0" aria-hidden="true" />
                          )}
                          <span>{chk.label}</span>
                        </div>
                      ))}
                    </div>

                    <p className="text-[11px] opacity-90">{activeDispatch.lastValidation.enclaveNote}</p>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          )}

          {/* Gemini Neural Audio Briefing Bar */}
          <div className="border-b border-slate-200 bg-white px-5 py-3.5 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-xs font-medium text-slate-800">
                <Volume2 className="h-4 w-4 text-blue-700" aria-hidden="true" />
                <span>Neural Executive Voice Broadcast (Gemini 3.8 TTS)</span>
              </div>
              <div className="flex items-center gap-2">
                <select
                  value={voiceName}
                  onChange={(e) => setVoiceName(e.target.value as (typeof TTS_VOICES)[number])}
                  aria-label="Select neural voice persona"
                  className="rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs text-slate-800 focus:border-blue-600 focus:outline-none"
                >
                  {TTS_VOICES.map((v) => (
                    <option key={v} value={v}>
                      Voice: {v}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={handleSynthesizeAudio}
                  disabled={isSynthesizingAudio || !verification}
                  className="inline-flex items-center gap-1.5 rounded-md border border-blue-700 bg-blue-50 px-3 py-1 text-xs font-medium text-blue-800 hover:bg-blue-100 disabled:opacity-50"
                >
                  {isSynthesizingAudio && <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />}
                  <span>{isSynthesizingAudio ? 'Synthesizing Audio...' : 'Generate Neural Audio'}</span>
                </button>
              </div>
            </div>

            {activeDispatch.executiveBrief && (
              <p className="rounded-lg bg-slate-50 px-3.5 py-2 text-xs leading-relaxed text-slate-700">
                <span className="font-semibold text-slate-900">Voice Brief Script:</span>{' '}
                {activeDispatch.executiveBrief}
              </p>
            )}

            {audioError && (
              <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                {audioError}
              </div>
            )}

            {audioUrl && (
              <div className="flex flex-wrap items-center gap-3 pt-1">
                <audio controls src={audioUrl} className="h-9 flex-1 min-w-[240px]" />
                <a
                  href={audioUrl}
                  download={`${activeDispatch.dispatchId.toLowerCase()}-neural-brief.wav`}
                  className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  <Download className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>WAV</span>
                </a>
              </div>
            )}
          </div>

          <div dir={dispatchLangMeta.isRtl ? 'rtl' : 'ltr'} className="p-6">
            <MarkdownRenderer content={activeDispatch.fullMarkdown} />
          </div>
        </motion.section>
        )}
      </AnimatePresence>

      {/* Government Dispatch Audit Log */}
      <AnimatePresence initial={false}>
        {dispatches.length > 0 && (
          <motion.section
            key="neural-dispatch-log-section"
            data-testid="neural-dispatch-log"
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={SLIDE_TRANSITION}
            className="space-y-2.5"
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h3 className="font-display text-sm font-semibold text-slate-900">
                Dispatched Government Neural Log ({dispatches.length})
              </h3>
              <button
                type="button"
                data-testid="clear-all-dispatches-btn"
                onClick={() => setShowClearDispatchesModal(true)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-white px-3 py-1.5 text-xs font-medium text-red-700 transition-colors hover:border-red-300 hover:bg-red-50 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-600"
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Clear All</span>
              </button>
            </div>
            <div className="divide-y divide-slate-200 overflow-hidden rounded-xl border border-slate-200 bg-white">
              <AnimatePresence initial={false}>
                {dispatches.map((item) => {
                  const selected = item.id === activeDispatch?.id;
                  const isNew = recentDispatchIds.includes(item.id);
                  const rowStatus = deriveDispatchStatus(item, {
                    activeEpoch: enclaveStatus?.activeEpoch ?? null,
                    isNewlyCreated: isNew,
                    isValidating: selected && isValidatingDispatch,
                    isResealing: selected && isResealingDispatch,
                  });
                  return (
                    <motion.button
                      key={item.id}
                      type="button"
                      data-testid={`dispatch-log-item-${item.id}`}
                      initial={{ opacity: 0, x: -18 }}
                      animate={{ opacity: 1, x: 0 }}
                      exit={{ opacity: 0, x: 18 }}
                      transition={SLIDE_TRANSITION}
                      onClick={() => {
                        setActiveDispatchId(item.id);
                        if (audioUrl) {
                          URL.revokeObjectURL(audioUrl);
                          setAudioUrl(null);
                        }
                      }}
                      className={`flex w-full flex-wrap items-center justify-between gap-3 px-4 py-3 text-start transition-colors duration-200 ${
                        selected
                          ? 'bg-blue-50/50'
                          : isNew
                          ? 'bg-emerald-50/40 hover:bg-emerald-50/70'
                          : 'hover:bg-slate-50'
                      }`}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2 font-mono text-[11px] text-slate-500">
                          <span className="font-semibold text-slate-800">{item.dispatchId}</span>
                          <span aria-hidden="true">·</span>
                          <span>{item.boundCredentialCount} certs</span>
                          <span aria-hidden="true">·</span>
                          <span className="tabular-nums">{item.createdAt}</span>
                        </div>
                        <div className="truncate text-xs font-semibold text-slate-900">
                          {item.subject}
                        </div>
                        <div className="truncate text-[11px] text-slate-600">
                          {item.targetAgency}
                        </div>
                      </div>
                      <div className="flex items-center gap-2.5 shrink-0">
                        <DispatchStatusBadge
                          status={rowStatus}
                          compact
                          testId={`dispatch-log-badge-${item.id}`}
                        />
                        <span className="text-xs font-medium text-blue-700 whitespace-nowrap">
                          {selected ? 'Active' : 'Inspect'}
                        </span>
                      </div>
                    </motion.button>
                  );
                })}
              </AnimatePresence>
            </div>
          </motion.section>
        )}
      </AnimatePresence>

      {/* Clear Stored Neural Dispatches Confirmation Modal */}
      <AnimatePresence>
        {showClearDispatchesModal && (
          <motion.div
            key="clear-dispatches-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            onClick={() => setShowClearDispatchesModal(false)}
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 px-4 backdrop-blur-[1px]"
          >
            <motion.div
              role="dialog"
              aria-modal="true"
              aria-labelledby="clear-dispatches-modal-title"
              aria-describedby="clear-dispatches-modal-desc"
              data-testid="clear-dispatches-modal"
              initial={{ opacity: 0, y: 12, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 8, scale: 0.98 }}
              transition={BADGE_TRANSITION}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-md overflow-hidden rounded-xl border border-slate-200 bg-white shadow-lg"
            >
              <div className="flex items-start justify-between gap-3 border-b border-slate-200 px-5 py-4">
                <div className="flex items-start gap-3">
                  <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-red-200 bg-red-50 text-red-700">
                    <AlertTriangle className="h-4 w-4" aria-hidden="true" />
                  </div>
                  <div>
                    <h4
                      id="clear-dispatches-modal-title"
                      className="font-display text-sm font-semibold text-slate-900"
                    >
                      Clear Stored Neural Dispatches?
                    </h4>
                    <p className="mt-0.5 font-mono text-[11px] tabular-nums text-slate-500">
                      {storedDispatchSummary.totalCount}{' '}
                      {storedDispatchSummary.totalCount === 1 ? 'dispatch' : 'dispatches'} ·{' '}
                      {storedDispatchSummary.verifiedCount} verified ·{' '}
                      {storedDispatchSummary.retiredOrFlaggedCount} retired/flagged
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setShowClearDispatchesModal(false)}
                  aria-label="Close confirmation dialog"
                  className="rounded-md p-1 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>

              <div className="px-5 py-4 space-y-2.5">
                <p
                  id="clear-dispatches-modal-desc"
                  className="text-xs leading-relaxed text-slate-600"
                >
                  This will permanently remove all{' '}
                  <span className="font-mono font-semibold tabular-nums text-slate-900">
                    {storedDispatchSummary.totalCount}
                  </span>{' '}
                  stored Neural Government Communication{' '}
                  {storedDispatchSummary.totalCount === 1 ? 'dispatch' : 'dispatches'} and
                  cached validation receipts from local browser storage. Post-quantum enclave key
                  epochs and backup snapshots are not affected.
                </p>
              </div>

              <div className="flex flex-wrap items-center justify-end gap-2 border-t border-slate-200 bg-slate-50 px-5 py-3">
                <button
                  ref={cancelClearBtnRef}
                  type="button"
                  onClick={() => setShowClearDispatchesModal(false)}
                  className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  data-testid="confirm-clear-dispatches-btn"
                  onClick={handleConfirmClearAllDispatches}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-red-700 px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-red-800 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-600"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>
                    Clear {storedDispatchSummary.totalCount}{' '}
                    {storedDispatchSummary.totalCount === 1 ? 'Dispatch' : 'Dispatches'}
                  </span>
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
    </MotionConfig>
  );
};
