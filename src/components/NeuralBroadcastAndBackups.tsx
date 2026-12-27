import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  CheckCircle2,
  Database,
  Download,
  HardDrive,
  Loader2,
  Megaphone,
  Pause,
  Play,
  Radio,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Volume2,
} from 'lucide-react';
import {
  BroadcastPrecedence,
  CryptographicVerificationLogEntry,
  DailyBackupSummary,
  DailyEnclaveBackupSnapshot,
  EnclaveStatusSummary,
  EnclaveTelemetryMetadata,
  NeuralAccessVerification,
  NeuralBroadcastItem,
  NeuralCommunicationDispatch,
} from '../types';

const STORAGE_DAILY_BACKUPS_KEY = 'doculedger_daily_enclave_backups_v1';
const STORAGE_AUTO_BACKUP_ENABLED_KEY = 'doculedger_auto_daily_backup_enabled_v1';
const STORAGE_BROADCASTS_KEY = 'doculedger_neural_broadcasts_v1';
const MAX_LOCAL_SNAPSHOTS = 30;

interface NeuralBroadcastAndBackupsProps {
  verification: NeuralAccessVerification | null;
  enclaveStatus: EnclaveStatusSummary | null;
  activeDispatch: NeuralCommunicationDispatch | null;
  selectedChannel: string;
  targetAgency: string;
  boundCredentialCount: number;
  voiceName: string;
  broadcastSyncKey?: number;
  onTelemetrySample: (meta: EnclaveTelemetryMetadata | undefined, clientRttMs?: number) => void;
  onSessionExpired: () => void;
}

function formatBytesCompact(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${Math.round(bytes).toLocaleString()} B`;
  return `${(bytes / 1024).toFixed(2)} KB`;
}

export const NeuralBroadcastAndBackups: React.FC<NeuralBroadcastAndBackupsProps> = ({
  verification,
  enclaveStatus,
  activeDispatch,
  selectedChannel,
  targetAgency,
  boundCredentialCount,
  voiceName,
  broadcastSyncKey = 0,
  onTelemetrySample,
  onSessionExpired,
}) => {
  // Localized Daily Backup Snapshots State
  const [autoDailyEnabled, setAutoDailyEnabled] = useState<boolean>(() => {
    try {
      const raw = localStorage.getItem(STORAGE_AUTO_BACKUP_ENABLED_KEY);
      return raw === null ? true : raw === 'true';
    } catch {
      return true;
    }
  });
  const [localSnapshots, setLocalSnapshots] = useState<DailyEnclaveBackupSnapshot[]>(() => {
    try {
      const raw = localStorage.getItem(STORAGE_DAILY_BACKUPS_KEY);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? (parsed as DailyEnclaveBackupSnapshot[]) : [];
    } catch {
      return [];
    }
  });
  const [serverSummaries, setServerSummaries] = useState<DailyBackupSummary[]>([]);
  const [verificationLogs, setVerificationLogs] = useState<CryptographicVerificationLogEntry[]>([]);
  const [storageLocationLabel, setStorageLocationLabel] = useState<string>(
    'Localized Enclave Snapshots + Browser localStorage'
  );
  const [isSnapshotting, setIsSnapshotting] = useState(false);
  const [isLoadingBackups, setIsLoadingBackups] = useState(false);
  const [backupError, setBackupError] = useState<string | null>(null);
  const [showVerificationLogs, setShowVerificationLogs] = useState(false);

  // Neural Communications Broadcast Board State
  const [broadcasts, setBroadcasts] = useState<NeuralBroadcastItem[]>(() => {
    try {
      const raw = localStorage.getItem(STORAGE_BROADCASTS_KEY);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? (parsed as NeuralBroadcastItem[]) : [];
    } catch {
      return [];
    }
  });
  const [broadcastFilter, setBroadcastFilter] = useState<'ACTIVE' | 'ARCHIVED' | 'ALL'>('ACTIVE');
  const [bcTitle, setBcTitle] = useState('');
  const [bcPrecedence, setBcPrecedence] = useState<BroadcastPrecedence>('PRIORITY');
  const [bcScript, setBcScript] = useState('');
  const [bcSourceDispatchId, setBcSourceDispatchId] = useState<string | undefined>(undefined);
  const [isPublishingBc, setIsPublishingBc] = useState(false);
  const [bcError, setBcError] = useState<string | null>(null);
  const [playingBcId, setPlayingBcId] = useState<string | null>(null);
  const [bcAudioUrlMap, setBcAudioUrlMap] = useState<Record<string, string>>({});
  const bcAudioUrlMapRef = useRef<Record<string, string>>({});

  useEffect(() => {
    bcAudioUrlMapRef.current = bcAudioUrlMap;
  }, [bcAudioUrlMap]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_AUTO_BACKUP_ENABLED_KEY, String(autoDailyEnabled));
    } catch {
      // Ignore storage quota errors
    }
  }, [autoDailyEnabled]);

  useEffect(() => {
    try {
      localStorage.setItem(
        STORAGE_DAILY_BACKUPS_KEY,
        JSON.stringify(localSnapshots.slice(0, MAX_LOCAL_SNAPSHOTS))
      );
    } catch {
      // Ignore storage quota errors
    }
  }, [localSnapshots]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_BROADCASTS_KEY, JSON.stringify(broadcasts.slice(0, 50)));
    } catch {
      // Ignore storage quota errors
    }
  }, [broadcasts]);

  useEffect(() => {
    return () => {
      Object.values(bcAudioUrlMapRef.current).forEach((url) => URL.revokeObjectURL(url));
    };
  }, []);

  const storeLocalSnapshot = useCallback((snapshot: DailyEnclaveBackupSnapshot) => {
    setLocalSnapshots((prev) => {
      const deduped = prev.filter((s) => s.snapshotId !== snapshot.snapshotId);
      return [snapshot, ...deduped].slice(0, MAX_LOCAL_SNAPSHOTS);
    });
  }, []);

  const fetchBackupsAndLogs = useCallback(async () => {
    if (!verification) return;
    setIsLoadingBackups(true);
    setBackupError(null);
    try {
      const resp = await fetch('/api/enclave/backups', {
        headers: { Authorization: `Bearer ${verification.sessionToken}` },
      });
      const data = await resp.json();
      if (resp.status === 401) {
        onSessionExpired();
        return;
      }
      if (!resp.ok) {
        throw new Error(data.error || 'Failed to load enclave backup status.');
      }
      if (Array.isArray(data.snapshots)) setServerSummaries(data.snapshots);
      if (Array.isArray(data.verificationLogs)) setVerificationLogs(data.verificationLogs);
      if (typeof data.storageLocationLabel === 'string') {
        setStorageLocationLabel(data.storageLocationLabel);
      }
    } catch (err) {
      setBackupError(err instanceof Error ? err.message : 'Unable to fetch enclave backups.');
    } finally {
      setIsLoadingBackups(false);
    }
  }, [onSessionExpired, verification]);

  const runBackupSnapshot = useCallback(
    async (trigger: 'daily-auto' | 'manual') => {
      if (!verification) return;
      setIsSnapshotting(true);
      setBackupError(null);
      const t0 = performance.now();
      try {
        const resp = await fetch('/api/enclave/backups/snapshot', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${verification.sessionToken}`,
          },
          body: JSON.stringify({ trigger }),
        });
        const clientRttMs = performance.now() - t0;
        const data = await resp.json();
        if (resp.status === 401) {
          onSessionExpired();
          throw new Error(data.error || 'Session expired. Re-verify Government-Only Access.');
        }
        if (!resp.ok) {
          throw new Error(data.error || 'Failed to create daily backup snapshot.');
        }

        if (data.snapshot) {
          storeLocalSnapshot(data.snapshot as DailyEnclaveBackupSnapshot);
        }
        if (Array.isArray(data.snapshots)) setServerSummaries(data.snapshots);
        if (Array.isArray(data.verificationLogs)) setVerificationLogs(data.verificationLogs);
        onTelemetrySample(data.telemetry as EnclaveTelemetryMetadata | undefined, clientRttMs);
      } catch (err) {
        setBackupError(
          err instanceof Error ? err.message : 'Unable to save daily enclave backup snapshot.'
        );
      } finally {
        setIsSnapshotting(false);
      }
    },
    [onSessionExpired, onTelemetrySample, storeLocalSnapshot, verification]
  );

  const attemptedDailyUtcRef = useRef<string | null>(null);

  // Sync backups & run automated daily snapshot if today's UTC snapshot is missing in localized storage
  useEffect(() => {
    if (!verification) return;
    fetchBackupsAndLogs();
  }, [fetchBackupsAndLogs, verification]);

  useEffect(() => {
    if (!verification || !autoDailyEnabled) return;

    const checkAndRunDaily = () => {
      const todayUtc = new Date().toISOString().slice(0, 10);
      const hasTodayLocal = localSnapshots.some((s) => s.snapshotDateUtc === todayUtc);
      if (!hasTodayLocal && attemptedDailyUtcRef.current !== todayUtc) {
        attemptedDailyUtcRef.current = todayUtc;
        void runBackupSnapshot('daily-auto');
      }
    };

    checkAndRunDaily();
    // Re-check every hour for UTC daily rollover while tab remains open
    const timer = window.setInterval(checkAndRunDaily, 60 * 60 * 1000);
    return () => window.clearInterval(timer);
  }, [autoDailyEnabled, localSnapshots, runBackupSnapshot, verification]);

  // Sync broadcasts when verified
  const fetchBroadcasts = useCallback(async () => {
    if (!verification) return;
    try {
      const resp = await fetch('/api/neural-comm/broadcasts', {
        headers: { Authorization: `Bearer ${verification.sessionToken}` },
      });
      if (resp.status === 401) {
        onSessionExpired();
        return;
      }
      if (resp.ok) {
        const data = await resp.json();
        if (Array.isArray(data.broadcasts)) {
          setBroadcasts(data.broadcasts as NeuralBroadcastItem[]);
        }
      }
    } catch {
      // Keep local mirror if server unreachable
    }
  }, [onSessionExpired, verification]);

  useEffect(() => {
    if (!verification) return;
    fetchBroadcasts();
  }, [broadcastSyncKey, fetchBroadcasts, verification]);

  const downloadSnapshotJson = (snapshot: DailyEnclaveBackupSnapshot) => {
    const blob = new Blob([JSON.stringify(snapshot, null, 2)], {
      type: 'application/json;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${snapshot.snapshotId.toLowerCase()}.json`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const handleDownloadSnapshotById = async (snapshotId: string) => {
    const localMatch = localSnapshots.find((s) => s.snapshotId === snapshotId);
    if (localMatch) {
      downloadSnapshotJson(localMatch);
      return;
    }
    if (!verification) return;
    try {
      const resp = await fetch(
        `/api/enclave/backups/${encodeURIComponent(snapshotId)}/download`,
        {
          headers: { Authorization: `Bearer ${verification.sessionToken}` },
        }
      );
      const data = await resp.json();
      if (!resp.ok || !data.snapshot) {
        throw new Error(data.error || 'Snapshot could not be downloaded.');
      }
      const snap = data.snapshot as DailyEnclaveBackupSnapshot;
      storeLocalSnapshot(snap);
      downloadSnapshotJson(snap);
    } catch (err) {
      setBackupError(err instanceof Error ? err.message : 'Unable to download snapshot.');
    }
  };

  const handleLoadActiveDispatchIntoBroadcast = () => {
    if (!activeDispatch) return;
    setBcTitle(activeDispatch.subject);
    setBcScript(
      activeDispatch.executiveBrief.trim() || activeDispatch.fullMarkdown.slice(0, 1200)
    );
    setBcSourceDispatchId(activeDispatch.dispatchId);
    setBcError(null);
  };

  const handlePublishBroadcast = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!verification || isPublishingBc) return;

    const cleanTitle = bcTitle.trim();
    const cleanScript = bcScript.trim();
    if (!cleanTitle || !cleanScript) {
      setBcError('Provide a broadcast headline and bulletin script before putting up a broadcast.');
      return;
    }

    setIsPublishingBc(true);
    setBcError(null);
    const t0 = performance.now();
    try {
      const resp = await fetch('/api/neural-comm/broadcasts', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${verification.sessionToken}`,
        },
        body: JSON.stringify({
          title: cleanTitle,
          channel: activeDispatch?.channel ?? selectedChannel,
          targetAgency: activeDispatch?.targetAgency ?? targetAgency,
          classificationBanner:
            activeDispatch?.classificationBanner ??
            'OFFICIAL GOVERNMENT ACCESS ONLY — AUTHORIZED PUBLIC-SECTOR RECIPIENTS',
          precedence: bcPrecedence,
          scriptText: cleanScript,
          boundCredentialCount: activeDispatch?.boundCredentialCount ?? boundCredentialCount,
          sourceDispatchId: bcSourceDispatchId,
        }),
      });
      const clientRttMs = performance.now() - t0;
      const data = await resp.json();
      if (resp.status === 401) {
        onSessionExpired();
        throw new Error(data.error || 'Session expired. Re-verify Government-Only Access.');
      }
      if (!resp.ok) {
        throw new Error(data.error || 'Failed to publish neural broadcast.');
      }
      if (Array.isArray(data.broadcasts)) {
        setBroadcasts(data.broadcasts as NeuralBroadcastItem[]);
      }
      onTelemetrySample(data.telemetry as EnclaveTelemetryMetadata | undefined, clientRttMs);
      setBcTitle('');
      setBcScript('');
      setBcSourceDispatchId(undefined);
      setBroadcastFilter('ACTIVE');
    } catch (err) {
      setBcError(err instanceof Error ? err.message : 'Unable to publish neural broadcast.');
    } finally {
      setIsPublishingBc(false);
    }
  };

  const handleToggleBroadcastStatus = async (item: NeuralBroadcastItem) => {
    if (!verification) return;
    const nextStatus = item.status === 'ACTIVE' ? 'ARCHIVED' : 'ACTIVE';
    try {
      const resp = await fetch(
        `/api/neural-comm/broadcasts/${encodeURIComponent(item.broadcastId)}`,
        {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${verification.sessionToken}`,
          },
          body: JSON.stringify({ status: nextStatus }),
        }
      );
      if (resp.status === 401) {
        onSessionExpired();
        return;
      }
      if (resp.ok) {
        const data = await resp.json();
        if (Array.isArray(data.broadcasts)) {
          setBroadcasts(data.broadcasts as NeuralBroadcastItem[]);
        }
      }
    } catch {
      // Fallback local toggle if offline
      setBroadcasts((prev) =>
        prev.map((b) => (b.id === item.id ? { ...b, status: nextStatus } : b))
      );
    }
  };

  const handlePlayBroadcastVoice = async (item: NeuralBroadcastItem) => {
    if (!verification || playingBcId) return;
    setPlayingBcId(item.id);
    setBcError(null);
    try {
      const resp = await fetch('/api/neural-comm/audio', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${verification.sessionToken}`,
        },
        body: JSON.stringify({
          scriptText: `${item.precedence} broadcast. ${item.title}. ${item.scriptText}`,
          voiceName,
        }),
      });
      const data = await resp.json();
      if (resp.status === 401) {
        onSessionExpired();
        throw new Error(data.error || 'Session expired. Re-verify Government-Only Access.');
      }
      if (!resp.ok) {
        throw new Error(data.error || 'Failed to synthesize broadcast voice audio.');
      }
      const binary = atob(data.audioBase64);
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i++) {
        bytes[i] = binary.charCodeAt(i);
      }
      const blob = new Blob([bytes], { type: 'audio/wav' });
      const url = URL.createObjectURL(blob);
      setBcAudioUrlMap((prev) => {
        if (prev[item.id]) URL.revokeObjectURL(prev[item.id]);
        return { ...prev, [item.id]: url };
      });
    } catch (err) {
      setBcError(
        err instanceof Error ? err.message : 'Unable to synthesize voice broadcast audio.'
      );
    } finally {
      setPlayingBcId(null);
    }
  };

  const visibleSnapshots = useMemo(() => {
    const byId = new Map<string, DailyBackupSummary>();
    for (const s of serverSummaries) {
      byId.set(s.snapshotId, s);
    }
    for (const loc of localSnapshots) {
      if (!byId.has(loc.snapshotId)) {
        byId.set(loc.snapshotId, {
          snapshotId: loc.snapshotId,
          snapshotDateUtc: loc.snapshotDateUtc,
          createdAtIso: loc.createdAtIso,
          trigger: loc.trigger,
          triggeredBy: loc.triggeredBy,
          activeEpoch: loc.enclaveStateSummary?.activeEpoch ?? loc.signingEpoch,
          verificationLogCount: loc.verificationLogCount,
          byteLength: new Blob([JSON.stringify(loc)]).size,
        });
      }
    }
    return Array.from(byId.values()).sort((a, b) =>
      b.createdAtIso.localeCompare(a.createdAtIso)
    );
  }, [localSnapshots, serverSummaries]);

  const filteredBroadcasts = useMemo(() => {
    if (broadcastFilter === 'ALL') return broadcasts;
    return broadcasts.filter((b) => b.status === broadcastFilter);
  }, [broadcastFilter, broadcasts]);

  const activeBroadcastCount = useMemo(
    () => broadcasts.filter((b) => b.status === 'ACTIVE').length,
    [broadcasts]
  );

  return (
    <div className="space-y-6">
      {/* 1. Automated Daily Backup Snapshots (Localized Storage) */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1 max-w-2xl">
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-900">
              <HardDrive className="h-4 w-4 text-blue-700 shrink-0" aria-hidden="true" />
              <span>Automated Daily Enclave Backup Snapshots (Localized Storage)</span>
            </div>
            <p className="text-xs leading-relaxed text-slate-600">
              Captures daily dual-signed snapshots of all cryptographic verification logs, key rotation audit chains, and public enclave state into localized disk storage and browser storage (private keys are never written).
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setAutoDailyEnabled((prev) => !prev)}
              aria-pressed={autoDailyEnabled}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                autoDailyEnabled
                  ? 'border-emerald-700 bg-emerald-700 text-white hover:bg-emerald-800'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              {autoDailyEnabled ? (
                <Play className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              ) : (
                <Pause className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              )}
              <span>Auto-Daily: {autoDailyEnabled ? 'Active' : 'Paused'}</span>
            </button>

            <button
              type="button"
              onClick={() => runBackupSnapshot('manual')}
              disabled={!verification || isSnapshotting}
              className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-1.5 text-xs font-medium text-white transition-colors hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
            >
              {isSnapshotting ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <Database className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              <span>{isSnapshotting ? 'Saving Snapshot...' : 'Snapshot Now'}</span>
            </button>

            <button
              type="button"
              onClick={fetchBackupsAndLogs}
              disabled={!verification || isLoadingBackups}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${isLoadingBackups ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
              <span>Sync</span>
            </button>
          </div>
        </div>

        {/* 4-Column Tabular Backup Metrics */}
        <div className="grid grid-cols-2 gap-3 border-t border-slate-100 pt-4 lg:grid-cols-4">
          <div className="space-y-0.5">
            <div className="text-[11px] font-medium text-slate-500">Localized Snapshots</div>
            <div className="font-mono text-sm font-semibold tabular-nums text-slate-900">
              {visibleSnapshots.length} / {MAX_LOCAL_SNAPSHOTS}
            </div>
            <div className="font-mono text-[10px] text-slate-500">
              Browser localStorage: {localSnapshots.length}
            </div>
          </div>

          <div className="space-y-0.5">
            <div className="text-[11px] font-medium text-slate-500">Latest Snapshot Date (UTC)</div>
            <div className="font-mono text-sm font-semibold tabular-nums text-slate-900">
              {visibleSnapshots[0]?.snapshotDateUtc ?? '—'}
            </div>
            <div className="truncate font-mono text-[10px] text-slate-500">
              {visibleSnapshots[0]?.snapshotId ?? 'Awaiting first verified sync'}
            </div>
          </div>

          <div className="space-y-0.5">
            <div className="text-[11px] font-medium text-slate-500">Verification Logs Captured</div>
            <div className="font-mono text-sm font-semibold tabular-nums text-blue-700">
              {verificationLogs.length}
            </div>
            <div className="font-mono text-[10px] text-slate-500">
              Epoch #{enclaveStatus?.activeEpoch ?? 1} active
            </div>
          </div>

          <div className="space-y-0.5">
            <div className="text-[11px] font-medium text-slate-500">Storage Target</div>
            <div className="truncate text-xs font-semibold text-slate-900" title={storageLocationLabel}>
              Local Disk + localStorage
            </div>
            <div className="font-mono text-[10px] text-slate-500">
              Signed ML-DSA-65 + Ed25519
            </div>
          </div>
        </div>

        {backupError && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700"
          >
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>{backupError}</span>
          </div>
        )}

        {/* Stored Daily Snapshots Table */}
        <div className="border-t border-slate-100 pt-3 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-semibold text-slate-900">
              Saved Daily Backup Snapshots ({visibleSnapshots.length})
            </span>
            <button
              type="button"
              onClick={() => setShowVerificationLogs((prev) => !prev)}
              className="text-xs font-medium text-blue-700 hover:underline whitespace-nowrap shrink-0"
            >
              {showVerificationLogs
                ? 'Hide Verification Logs'
                : `Inspect Verification Logs (${verificationLogs.length})`}
            </button>
          </div>

          {visibleSnapshots.length === 0 ? (
            <p className="text-xs text-slate-500 py-2">
              {verification
                ? 'Click "Snapshot Now" to write an immediate signed backup snapshot into localized storage.'
                : 'Verify Government-Only Access above to sync server verification logs and store localized daily backup snapshots.'}
            </p>
          ) : (
            <div className="divide-y divide-slate-200 overflow-hidden rounded-lg border border-slate-200">
              {visibleSnapshots.slice(0, 6).map((snap) => (
                <div
                  key={snap.snapshotId}
                  className="flex flex-wrap items-center justify-between gap-3 bg-slate-50/40 px-3.5 py-2.5 text-xs"
                >
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex flex-wrap items-center gap-2 font-mono text-[11px] font-semibold text-slate-900">
                      <span>{snap.snapshotId}</span>
                      <span aria-hidden="true">·</span>
                      <span className="tabular-nums">{snap.snapshotDateUtc}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-normal text-slate-600">
                        {snap.trigger === 'daily-auto' ? 'Auto Daily' : 'Manual'}
                      </span>
                    </div>
                    <div className="font-mono text-[10px] text-slate-500 tabular-nums">
                      Epoch #{snap.activeEpoch} · {snap.verificationLogCount} verification logs ·{' '}
                      {formatBytesCompact(snap.byteLength)} ·{' '}
                      {new Date(snap.createdAtIso).toLocaleTimeString([], {
                        hour: '2-digit',
                        minute: '2-digit',
                        second: '2-digit',
                      })}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleDownloadSnapshotById(snap.snapshotId)}
                    className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
                  >
                    <Download className="h-3 w-3" aria-hidden="true" />
                    <span>JSON</span>
                  </button>
                </div>
              ))}
            </div>
          )}

          {showVerificationLogs && (
            <div className="max-h-56 overflow-y-auto divide-y divide-slate-200 rounded-lg border border-slate-200">
              {verificationLogs.length === 0 ? (
                <div className="px-3.5 py-3 text-xs text-slate-500">
                  No verification logs synced yet.
                </div>
              ) : (
                verificationLogs.map((log) => (
                  <div key={log.id} className="px-3.5 py-2 text-xs space-y-0.5 bg-white">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 font-mono text-[11px] font-semibold text-slate-900">
                        {log.valid ? (
                          <CheckCircle2 className="h-3.5 w-3.5 text-emerald-700 shrink-0" aria-hidden="true" />
                        ) : (
                          <AlertTriangle className="h-3.5 w-3.5 text-red-700 shrink-0" aria-hidden="true" />
                        )}
                        <span>{log.eventType}</span>
                        <span aria-hidden="true">·</span>
                        <span>{log.targetId}</span>
                      </div>
                      <span className="font-mono text-[10px] tabular-nums text-slate-500">
                        Epoch #{log.keyEpoch} ·{' '}
                        {new Date(log.timestampIso).toLocaleTimeString([], {
                          hour: '2-digit',
                          minute: '2-digit',
                          second: '2-digit',
                        })}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-600">{log.summary}</p>
                  </div>
                ))
              )}
            </div>
          )}
        </div>
      </section>

      {/* 2. Neural Communications Broadcast Board */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1 max-w-2xl">
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-900">
              <Megaphone className="h-4 w-4 text-blue-700 shrink-0" aria-hidden="true" />
              <span>Neural Communications Broadcast Board</span>
            </div>
            <p className="text-xs leading-relaxed text-slate-600">
              Publish signed government bulletins and audio-ready institutional briefings from verified neural dispatches or direct mission announcements.
            </p>
          </div>

          <div className="flex items-center gap-2 text-xs text-slate-600 whitespace-nowrap shrink-0">
            <Radio className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
            <span className="font-mono tabular-nums font-medium text-slate-900">
              {activeBroadcastCount} Active Broadcast{activeBroadcastCount === 1 ? '' : 's'}
            </span>
          </div>
        </div>

        <form onSubmit={handlePublishBroadcast} className="space-y-3 border-t border-slate-100 pt-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-semibold text-slate-900">
              Post New Broadcast Bulletin
            </span>
            {activeDispatch && (
              <button
                type="button"
                onClick={handleLoadActiveDispatchIntoBroadcast}
                className="inline-flex items-center gap-1.5 rounded-md border border-blue-700 bg-blue-50 px-2.5 py-1 text-[11px] font-medium text-blue-800 hover:bg-blue-100 whitespace-nowrap shrink-0"
              >
                <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Load Active Dispatch ({activeDispatch.dispatchId})</span>
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="sm:col-span-2">
              <label htmlFor="bc-title-input" className="block text-xs font-medium text-slate-700">
                Broadcast Headline
              </label>
              <input
                id="bc-title-input"
                type="text"
                value={bcTitle}
                onChange={(e) => setBcTitle(e.target.value)}
                placeholder="e.g., ICS-205 Signal Traffic Readiness & Credential Verification Notice"
                className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:bg-white focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="bc-precedence-select" className="block text-xs font-medium text-slate-700">
                Precedence
              </label>
              <select
                id="bc-precedence-select"
                value={bcPrecedence}
                onChange={(e) => setBcPrecedence(e.target.value as BroadcastPrecedence)}
                className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 focus:border-blue-600 focus:bg-white focus:outline-none"
              >
                <option value="ROUTINE">ROUTINE</option>
                <option value="PRIORITY">PRIORITY</option>
                <option value="IMMEDIATE">IMMEDIATE</option>
              </select>
            </div>
          </div>

          <div>
            <label htmlFor="bc-script-input" className="block text-xs font-medium text-slate-700">
              Broadcast Bulletin &amp; Voice Briefing Script
            </label>
            <textarea
              id="bc-script-input"
              rows={3}
              value={bcScript}
              onChange={(e) => setBcScript(e.target.value)}
              placeholder="Enter official institutional broadcast message bound to EIN 43-3387304 and active enclave epoch..."
              className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:bg-white focus:outline-none"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <span className="font-mono text-[10px] text-slate-500">
              Channel: {activeDispatch?.channel ?? selectedChannel} · Recipient:{' '}
              {activeDispatch?.targetAgency ?? targetAgency}
            </span>
            <button
              type="submit"
              disabled={!verification || isPublishingBc}
              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-blue-800 disabled:cursor-not-allowed disabled:opacity-50 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
            >
              {isPublishingBc ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <Megaphone className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              <span>{isPublishingBc ? 'Sealing Broadcast...' : 'Put Up Broadcast'}</span>
            </button>
          </div>
        </form>

        {bcError && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700"
          >
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>{bcError}</span>
          </div>
        )}

        {/* Broadcast Feed & Filter Tabs */}
        <div className="border-t border-slate-100 pt-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div
              role="group"
              aria-label="Filter neural broadcasts"
              className="inline-flex items-center gap-1 rounded-lg bg-slate-100 p-1"
            >
              {(['ACTIVE', 'ARCHIVED', 'ALL'] as const).map((tab) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setBroadcastFilter(tab)}
                  className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    broadcastFilter === tab
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tab === 'ACTIVE'
                    ? `Active (${activeBroadcastCount})`
                    : tab === 'ARCHIVED'
                    ? `Archived (${broadcasts.length - activeBroadcastCount})`
                    : `All (${broadcasts.length})`}
                </button>
              ))}
            </div>

            <span className="font-mono text-[10px] text-slate-500">
              Dual-signed ML-DSA-65 + Ed25519
            </span>
          </div>

          {filteredBroadcasts.length === 0 ? (
            <p className="text-xs text-slate-500 py-2">
              No {broadcastFilter === 'ALL' ? '' : broadcastFilter.toLowerCase()} neural broadcasts posted yet. Load an active dispatch or write a bulletin above to put up a broadcast.
            </p>
          ) : (
            <div className="divide-y divide-slate-200 overflow-hidden rounded-lg border border-slate-200">
              {filteredBroadcasts.map((item) => {
                const audioUrl = bcAudioUrlMap[item.id];
                const isSynthesizing = playingBcId === item.id;
                return (
                  <div key={item.id} className="p-4 space-y-2.5 bg-white">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex flex-wrap items-center gap-2 font-mono text-[11px] text-slate-500">
                          <span className="font-semibold text-slate-900">{item.broadcastId}</span>
                          <span aria-hidden="true">·</span>
                          <span
                            className={`font-semibold ${
                              item.precedence === 'IMMEDIATE'
                                ? 'text-red-700'
                                : item.precedence === 'PRIORITY'
                                ? 'text-amber-700'
                                : 'text-blue-700'
                            }`}
                          >
                            {item.precedence}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>{item.status}</span>
                          <span aria-hidden="true">·</span>
                          <span className="tabular-nums">
                            {new Date(item.publishedAtIso).toLocaleTimeString([], {
                              hour: '2-digit',
                              minute: '2-digit',
                              second: '2-digit',
                            })}
                          </span>
                        </div>
                        <h4 className="font-display text-sm font-semibold text-slate-900">
                          {item.title}
                        </h4>
                        <div className="text-[11px] text-slate-600">
                          {item.channel} · {item.targetAgency} · {item.boundCredentialCount} certs
                          {item.sourceDispatchId ? ` · Source ${item.sourceDispatchId}` : ''}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => handlePlayBroadcastVoice(item)}
                          disabled={!verification || Boolean(playingBcId)}
                          className="inline-flex items-center gap-1.5 rounded-md border border-blue-700 bg-blue-50 px-2.5 py-1 text-xs font-medium text-blue-800 hover:bg-blue-100 disabled:opacity-50 whitespace-nowrap shrink-0"
                        >
                          {isSynthesizing ? (
                            <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
                          ) : (
                            <Volume2 className="h-3 w-3" aria-hidden="true" />
                          )}
                          <span>{isSynthesizing ? 'Synthesizing...' : 'Voice Audio'}</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => handleToggleBroadcastStatus(item)}
                          disabled={!verification}
                          className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-50 whitespace-nowrap shrink-0"
                        >
                          {item.status === 'ACTIVE' ? (
                            <>
                              <Archive className="h-3 w-3" aria-hidden="true" />
                              <span>Archive</span>
                            </>
                          ) : (
                            <>
                              <RotateCcw className="h-3 w-3" aria-hidden="true" />
                              <span>Re-Activate</span>
                            </>
                          )}
                        </button>
                      </div>
                    </div>

                    <p className="text-xs leading-relaxed text-slate-700 whitespace-pre-line">
                      {item.scriptText}
                    </p>

                    <div className="font-mono text-[10px] text-slate-500 truncate">
                      Seal: {item.keyId} (Epoch #{item.keyEpoch}) · SHA-512 {item.payloadSha512.slice(0, 20)}... · Signed by {item.publishedBy}
                    </div>

                    {audioUrl && (
                      <div className="pt-1">
                        <audio controls src={audioUrl} className="h-9 w-full" />
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </section>
    </div>
  );
};
