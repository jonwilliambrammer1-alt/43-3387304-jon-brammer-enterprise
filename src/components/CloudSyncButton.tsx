import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Cloud,
  CloudDownload,
  CloudUpload,
  Loader2,
  LogIn,
  LogOut,
  X,
} from 'lucide-react';
import { useFirebaseAuth } from './FirebaseProvider';
import {
  pullWorkspaceFromCloud,
  pushWorkspaceToCloud,
  type PullSyncResult,
} from '../utils/firebaseSync';
import type {
  AgencyBurnNoticeRecord,
  AgencyPartner,
  StrategicDirective,
} from '../types';

interface CloudSyncButtonProps {
  agencies: AgencyPartner[];
  agencyNotices: AgencyBurnNoticeRecord[];
  directives: StrategicDirective[];
  onApplyPulledWorkspace: (result: PullSyncResult) => void;
}

const LAST_SYNC_STORAGE_KEY = 'jonb_firebase_last_sync_iso';

function friendlySyncError(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err);
  try {
    const parsed = JSON.parse(raw) as { error?: string };
    if (parsed?.error) {
      if (parsed.error.toLowerCase().includes('permission')) {
        return 'Permission denied. Ensure your Google account email is verified and retry.';
      }
      if (parsed.error.toLowerCase().includes('offline')) {
        return 'You appear to be offline. Reconnect and try syncing again.';
      }
      return parsed.error;
    }
  } catch {
    // Plain error string
  }
  return raw || 'Cloud sync failed.';
}

export const CloudSyncButton: React.FC<CloudSyncButtonProps> = ({
  agencies,
  agencyNotices,
  directives,
  onApplyPulledWorkspace,
}) => {
  const { authReady, user, authBusy, authError, clearAuthError, signInWithGoogle, signOutUser } =
    useFirebaseAuth();

  const [open, setOpen] = useState(false);
  const [syncBusy, setSyncBusy] = useState<'push' | 'pull' | null>(null);
  const [syncMessage, setSyncMessage] = useState<string | null>(null);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [lastSyncIso, setLastSyncIso] = useState<string | null>(() => {
    try {
      return localStorage.getItem(LAST_SYNC_STORAGE_KEY);
    } catch {
      return null;
    }
  });

  const panelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const handleOutside = (event: MouseEvent) => {
      if (panelRef.current && !panelRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEscape);
    };
  }, [open]);

  const recordLastSync = (iso: string) => {
    setLastSyncIso(iso);
    try {
      localStorage.setItem(LAST_SYNC_STORAGE_KEY, iso);
    } catch {
      // Ignore storage quota issues
    }
  };

  const handleSignIn = async () => {
    setSyncError(null);
    setSyncMessage(null);
    const signedInUser = await signInWithGoogle();
    if (signedInUser) {
      setOpen(true);
    }
  };

  const handlePush = async () => {
    if (!user) return;
    setSyncBusy('push');
    setSyncError(null);
    setSyncMessage(null);
    try {
      const res = await pushWorkspaceToCloud(user, {
        agencies,
        agencyNotices,
        directives,
      });
      recordLastSync(res.syncedAtIso);
      const retiredNote =
        res.skippedRetiredCount > 0 ? ` (${res.skippedRetiredCount} retired skipped)` : '';
      setSyncMessage(
        `Saved ${res.agenciesCount} agencies, ${res.noticesCount} notices, and ${res.directivesCount} directives${retiredNote}.`
      );
    } catch (err) {
      setSyncError(friendlySyncError(err));
    } finally {
      setSyncBusy(null);
    }
  };

  const handlePull = async () => {
    if (!user) return;
    setSyncBusy('pull');
    setSyncError(null);
    setSyncMessage(null);
    try {
      const res = await pullWorkspaceFromCloud(user);
      if (res.agencies.length === 0 && res.agencyNotices.length === 0 && res.directives.length === 0) {
        setSyncMessage('No cloud records found yet. Save your local workspace to cloud first.');
      } else {
        onApplyPulledWorkspace(res);
        recordLastSync(res.pulledAtIso);
        setSyncMessage(
          `Loaded ${res.agencies.length} agencies, ${res.agencyNotices.length} notices, and ${res.directives.length} directives.`
        );
      }
    } catch (err) {
      setSyncError(friendlySyncError(err));
    } finally {
      setSyncBusy(null);
    }
  };

  const initials = (user?.displayName || user?.email || 'U')
    .split(/\s+/)
    .map((p) => p[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  return (
    <div ref={panelRef} className="relative flex items-center">
      {!user ? (
        <button
          type="button"
          onClick={handleSignIn}
          disabled={!authReady || authBusy}
          className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 hover:text-slate-900 disabled:opacity-50 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
        >
          {authBusy ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin text-slate-500" aria-hidden="true" />
          ) : (
            <LogIn className="h-3.5 w-3.5 text-blue-700" aria-hidden="true" />
          )}
          <span>Cloud Sign In</span>
        </button>
      ) : (
        <button
          type="button"
          onClick={() => setOpen((prev) => !prev)}
          aria-expanded={open}
          aria-label="Cloud Sync Controls"
          className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2 py-1 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 hover:text-slate-900 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
        >
          {user.photoURL ? (
            <img
              src={user.photoURL}
              alt=""
              referrerPolicy="no-referrer"
              className="h-4 w-4 rounded-full object-cover"
            />
          ) : (
            <span className="flex h-4 w-4 items-center justify-center rounded-full bg-slate-900 text-[9px] font-semibold text-white">
              {initials}
            </span>
          )}
          <Cloud className="h-3.5 w-3.5 text-blue-700" aria-hidden="true" />
          <span className="hidden sm:inline">Cloud Sync</span>
        </button>
      )}

      {open && user && (
        <div
          role="dialog"
          aria-label="Firebase Cloud Sync"
          className="absolute right-0 top-full z-50 mt-2 w-80 max-w-[92vw] rounded-lg border border-slate-200 bg-white p-4 shadow-lg"
        >
          <div className="flex items-start justify-between gap-2 border-b border-slate-100 pb-3">
            <div className="min-w-0">
              <p className="truncate text-xs font-semibold text-slate-900">
                {user.displayName || 'Google Account'}
              </p>
              <p className="truncate text-[11px] text-slate-500">
                {user.email || 'Verified operator'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="Close cloud sync panel"
              className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="mt-3 space-y-2 text-[11px] text-slate-600">
            <div className="flex items-center justify-between">
              <span>Local records ready</span>
              <span className="font-mono tabular-nums text-slate-900">
                {agencies.length} agencies · {agencyNotices.length} notices · {directives.length} dirs
              </span>
            </div>
            {lastSyncIso && (
              <div className="flex items-center justify-between">
                <span>Last synced</span>
                <span className="font-mono tabular-nums text-slate-700">
                  {new Date(lastSyncIso).toLocaleTimeString([], {
                    hour: '2-digit',
                    minute: '2-digit',
                  })}
                </span>
              </div>
            )}
          </div>

          <div className="mt-3 grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={handlePush}
              disabled={syncBusy !== null || !user.emailVerified}
              className="inline-flex items-center justify-center gap-1.5 rounded-md bg-slate-900 px-2.5 py-1.5 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-50"
            >
              {syncBusy === 'push' ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <CloudUpload className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              <span>Save to Cloud</span>
            </button>
            <button
              type="button"
              onClick={handlePull}
              disabled={syncBusy !== null || !user.emailVerified}
              className="inline-flex items-center justify-center gap-1.5 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-50 disabled:opacity-50"
            >
              {syncBusy === 'pull' ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <CloudDownload className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              <span>Load Cloud</span>
            </button>
          </div>

          {syncMessage && (
            <div className="mt-3 flex items-start gap-2 rounded-md border border-emerald-200 bg-emerald-50 px-2.5 py-2 text-[11px] text-emerald-800">
              <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>{syncMessage}</span>
            </div>
          )}

          {(syncError || authError) && (
            <div
              role="alert"
              className="mt-3 flex items-start gap-2 rounded-md border border-red-200 bg-red-50 px-2.5 py-2 text-[11px] text-red-700"
            >
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span className="flex-1">{syncError || authError}</span>
              {authError && (
                <button
                  type="button"
                  onClick={clearAuthError}
                  aria-label="Dismiss auth error"
                  className="rounded p-0.5 hover:bg-red-100"
                >
                  <X className="h-3 w-3" />
                </button>
              )}
            </div>
          )}

          <div className="mt-3 flex items-center justify-between border-t border-slate-100 pt-2.5">
            <span className="font-mono text-[10px] text-slate-400">
              jon-brammer-enterprise
            </span>
            <button
              type="button"
              onClick={async () => {
                setOpen(false);
                await signOutUser();
              }}
              disabled={authBusy}
              className="inline-flex items-center gap-1 rounded px-2 py-1 text-[11px] font-medium text-slate-600 hover:bg-slate-100 hover:text-slate-900"
            >
              <LogOut className="h-3 w-3" aria-hidden="true" />
              <span>Sign out</span>
            </button>
          </div>
        </div>
      )}

      {!user && authError && (
        <div
          role="alert"
          className="absolute right-0 top-full z-50 mt-2 flex w-72 items-start gap-2 rounded-md border border-red-200 bg-red-50 px-2.5 py-2 text-[11px] text-red-700 shadow-sm"
        >
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span className="flex-1">{authError}</span>
          <button
            type="button"
            onClick={clearAuthError}
            aria-label="Dismiss sign-in error"
            className="rounded p-0.5 hover:bg-red-100"
          >
            <X className="h-3 w-3" />
          </button>
        </div>
      )}
    </div>
  );
};
