import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Bot,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  FileCode2,
  GitBranch,
  GitCommitHorizontal,
  Github,
  Loader2,
  LogOut,
  RefreshCw,
  Send,
  ShieldCheck,
  Upload,
} from 'lucide-react';
import {
  AgencyBurnNoticeRecord,
  AgencyPartner,
  BurnNoticeIssuer,
  StrategicDirective,
} from '../types';
import {
  buildAgencyNoticeGitHubPayload,
  buildTrackerSnapshotGitHubPayload,
  getWorkflowRunTone,
  GITHUB_CI_WORKFLOW_PREVIEW,
  GitHubCommitSummary,
  GitHubIssueSummary,
  GitHubRepoSummary,
  GitHubWorkflowRunSummary,
  isTrustedOAuthOrigin,
  validateRepoFullName,
} from '../utils/githubIntegration';
import { GitHubAppPanel } from './GitHubAppPanel';

interface GitHubUser {
  login: string;
  name: string | null;
  avatarUrl: string;
  htmlUrl: string;
}

interface AuthStatusResponse {
  configured: boolean;
  hasClientId: boolean;
  hasClientSecret: boolean;
  redirectUri: string;
  connected: boolean;
  user: GitHubUser | null;
}

interface GitHubIntegrationViewProps {
  agencyNotices: AgencyBurnNoticeRecord[];
  agencies: AgencyPartner[];
  issuers: BurnNoticeIssuer[];
  directives: StrategicDirective[];
}

type GitHubSubTab = 'overview' | 'publish' | 'issues' | 'ci';

function copyText(text: string): Promise<boolean> {
  if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
    return navigator.clipboard
      .writeText(text)
      .then(() => true)
      .catch(() => false);
  }
  return Promise.resolve(false);
}

export const GitHubIntegrationView: React.FC<GitHubIntegrationViewProps> = ({
  agencyNotices,
  agencies,
  issuers,
  directives,
}) => {
  const [mode, setMode] = useState<'app' | 'oauth'>('app');
  const [subTab, setSubTab] = useState<GitHubSubTab>('overview');
  const [statusLoading, setStatusLoading] = useState(true);
  const [authStatus, setAuthStatus] = useState<AuthStatusResponse>({
    configured: false,
    hasClientId: false,
    hasClientSecret: false,
    redirectUri: '',
    connected: false,
    user: null,
  });
  const [connecting, setConnecting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<{ text: string; url?: string } | null>(null);

  const [repos, setRepos] = useState<GitHubRepoSummary[]>([]);
  const [reposLoading, setReposLoading] = useState(false);
  const [selectedRepoFullName, setSelectedRepoFullName] = useState('');

  const [commits, setCommits] = useState<GitHubCommitSummary[]>([]);
  const [workflowRuns, setWorkflowRuns] = useState<GitHubWorkflowRunSummary[]>([]);
  const [issues, setIssues] = useState<GitHubIssueSummary[]>([]);
  const [overviewLoading, setOverviewLoading] = useState(false);

  const [publishingId, setPublishingId] = useState<string | null>(null);
  const [issueTitle, setIssueTitle] = useState('');
  const [issueBody, setIssueBody] = useState('');
  const [creatingIssue, setCreatingIssue] = useState(false);

  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const popupRef = useRef<Window | null>(null);
  const pollTimerRef = useRef<number | null>(null);

  const stopPolling = useCallback(() => {
    if (pollTimerRef.current !== null) {
      window.clearInterval(pollTimerRef.current);
      pollTimerRef.current = null;
    }
  }, []);

  const issuerById = useMemo(() => {
    const map = new Map<string, BurnNoticeIssuer>();
    for (const iss of issuers) map.set(iss.id, iss);
    return map;
  }, [issuers]);

  const displayCallbackUrl = useMemo(() => {
    if (typeof window !== 'undefined' && window.location?.origin) {
      return `${window.location.origin}/auth/callback`;
    }
    return authStatus.redirectUri || '/auth/callback';
  }, [authStatus.redirectUri]);

  const loadRepos = useCallback(async () => {
    setReposLoading(true);
    try {
      const resp = await fetch('/api/github/repos', { credentials: 'include' });
      const data = (await resp.json()) as { repos?: GitHubRepoSummary[]; error?: string };
      if (!resp.ok) {
        throw new Error(data.error || 'Failed to load GitHub repositories.');
      }
      const nextRepos = Array.isArray(data.repos) ? data.repos : [];
      setRepos(nextRepos);
      setSelectedRepoFullName((prev) =>
        prev && nextRepos.some((r) => r.fullName === prev)
          ? prev
          : nextRepos[0]?.fullName || ''
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to fetch repositories.');
    } finally {
      setReposLoading(false);
    }
  }, []);

  const loadOverview = useCallback(async (fullName: string) => {
    const parsed = validateRepoFullName(fullName);
    if (!parsed) return;
    setOverviewLoading(true);
    try {
      const params = new URLSearchParams({ owner: parsed.owner, repo: parsed.repo });
      const resp = await fetch(`/api/github/overview?${params.toString()}`, {
        credentials: 'include',
      });
      const data = (await resp.json()) as {
        commits?: GitHubCommitSummary[];
        workflowRuns?: GitHubWorkflowRunSummary[];
        issues?: GitHubIssueSummary[];
        error?: string;
      };
      if (!resp.ok) {
        throw new Error(data.error || 'Failed to fetch repository activity.');
      }
      setCommits(Array.isArray(data.commits) ? data.commits : []);
      setWorkflowRuns(Array.isArray(data.workflowRuns) ? data.workflowRuns : []);
      setIssues(Array.isArray(data.issues) ? data.issues : []);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to load repository overview.');
    } finally {
      setOverviewLoading(false);
    }
  }, []);

  const refreshStatus = useCallback(async () => {
    setStatusLoading(true);
    try {
      const resp = await fetch('/api/auth/status', { credentials: 'include' });
      const data = (await resp.json()) as AuthStatusResponse;
      setAuthStatus(data);
      if (data.connected) {
        await loadRepos();
      } else {
        setRepos([]);
        setSelectedRepoFullName('');
        setCommits([]);
        setWorkflowRuns([]);
        setIssues([]);
      }
    } catch {
      setErrorMsg('Unable to reach server GitHub status endpoint.');
    } finally {
      setStatusLoading(false);
    }
  }, [loadRepos]);

  useEffect(() => {
    void refreshStatus();
  }, [refreshStatus]);

  useEffect(() => {
    if (authStatus.connected && selectedRepoFullName) {
      void loadOverview(selectedRepoFullName);
    }
  }, [authStatus.connected, selectedRepoFullName, loadOverview]);

  useEffect(() => {
    const handleMessage = (event: MessageEvent) => {
      if (!isTrustedOAuthOrigin(event.origin)) return;
      if (!popupRef.current || event.source !== popupRef.current) return;
      if (event.data?.type === 'OAUTH_AUTH_SUCCESS') {
        stopPolling();
        popupRef.current = null;
        setConnecting(false);
        setErrorMsg(null);
        setSuccessMsg({ text: 'GitHub account connected successfully.' });
        void refreshStatus();
      } else if (event.data?.type === 'OAUTH_AUTH_ERROR') {
        stopPolling();
        popupRef.current = null;
        setConnecting(false);
        setErrorMsg(event.data.error || 'GitHub authentication failed.');
      }
    };
    window.addEventListener('message', handleMessage);
    return () => {
      window.removeEventListener('message', handleMessage);
      stopPolling();
    };
  }, [refreshStatus, stopPolling]);

  const handleConnect = async () => {
    setErrorMsg(null);
    setSuccessMsg(null);
    setConnecting(true);
    try {
      const resp = await fetch('/api/auth/url', { credentials: 'include' });
      const data = (await resp.json()) as { url?: string; error?: string };
      if (!resp.ok || !data.url) {
        throw new Error(data.error || 'Unable to start GitHub OAuth flow.');
      }
      const popup = window.open(data.url, 'oauth_popup', 'width=620,height=720');
      if (!popup) {
        setConnecting(false);
        setErrorMsg('Please allow popups for this site to connect your GitHub account.');
        return;
      }
      popupRef.current = popup;
      stopPolling();
      pollTimerRef.current = window.setInterval(async () => {
        if (!popup.closed) return;
        stopPolling();
        popupRef.current = null;
        setConnecting(false);
        try {
          const statusRes = await fetch('/api/auth/status', { credentials: 'include' });
          if (statusRes.ok) {
            const nextStatus = (await statusRes.json()) as AuthStatusResponse;
            if (nextStatus.connected) {
              void refreshStatus();
            }
          }
        } catch {
          // Ignore transient status polling failures
        }
      }, 500);
    } catch (err) {
      setConnecting(false);
      setErrorMsg(err instanceof Error ? err.message : 'GitHub connection error.');
    }
  };

  const handleDisconnect = async () => {
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      const resp = await fetch('/api/auth/logout', {
        method: 'POST',
        credentials: 'include',
      });
      if (!resp.ok) {
        throw new Error('Failed to disconnect GitHub session.');
      }
      setSuccessMsg({ text: 'Disconnected GitHub session.' });
      await refreshStatus();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Disconnect error.');
    }
  };

  const handleCopy = async (key: string, text: string) => {
    const ok = await copyText(text);
    if (ok) {
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 2000);
    }
  };

  const publishFileToRepo = async (
    itemId: string,
    payload: { path: string; commitMessage: string; content: string }
  ) => {
    const parsed = validateRepoFullName(selectedRepoFullName);
    if (!parsed) {
      setErrorMsg('Select a target GitHub repository first.');
      return;
    }
    setPublishingId(itemId);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      const resp = await fetch('/api/github/publish', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          owner: parsed.owner,
          repo: parsed.repo,
          path: payload.path,
          message: payload.commitMessage,
          content: payload.content,
        }),
      });
      const data = (await resp.json()) as {
        filePath?: string;
        fileUrl?: string;
        commitSha?: string;
        updated?: boolean;
        error?: string;
      };
      if (!resp.ok) {
        throw new Error(data.error || 'Failed to commit file to GitHub.');
      }
      setSuccessMsg({
        text: `${data.updated ? 'Updated' : 'Committed'} ${data.filePath || payload.path} (${(data.commitSha || '').slice(0, 7)}).`,
        url: data.fileUrl,
      });
      void loadOverview(selectedRepoFullName);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'GitHub publish error.');
    } finally {
      setPublishingId(null);
    }
  };

  const handleCreateIssue = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = validateRepoFullName(selectedRepoFullName);
    if (!parsed) {
      setErrorMsg('Select a target GitHub repository first.');
      return;
    }
    if (!issueTitle.trim()) {
      setErrorMsg('Enter an issue title.');
      return;
    }
    setCreatingIssue(true);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      const resp = await fetch('/api/github/issues', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          owner: parsed.owner,
          repo: parsed.repo,
          title: issueTitle.trim(),
          body: issueBody.trim(),
          labels: ['burn-noticer-gov'],
        }),
      });
      const data = (await resp.json()) as {
        issue?: { number: number; title: string; htmlUrl: string };
        error?: string;
      };
      if (!resp.ok || !data.issue) {
        throw new Error(data.error || 'Failed to create GitHub issue.');
      }
      setSuccessMsg({
        text: `Created GitHub issue #${data.issue.number}: ${data.issue.title}`,
        url: data.issue.htmlUrl,
      });
      setIssueTitle('');
      setIssueBody('');
      void loadOverview(selectedRepoFullName);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to create issue.');
    } finally {
      setCreatingIssue(false);
    }
  };

  const prefillIssueFromNotice = (notice: AgencyBurnNoticeRecord) => {
    setIssueTitle(`[${notice.noticeCode}] ${notice.title}`);
    setIssueBody(
      [
        `**Severity:** ${notice.severity} · **Status:** ${notice.status}`,
        `**Target Reference:** \`${notice.targetRef}\``,
        `**Review Due:** ${notice.reviewDueDate}`,
        `**Recipients:** ${notice.receipts.map((r) => `${r.agencyAcronym} (${r.status})`).join(', ')}`,
        '',
        notice.summary,
        '',
        `**Required Action:** ${notice.requiredAction}`,
      ].join('\n')
    );
    setSubTab('issues');
  };

  const prefillIssueFromDirective = (dir: StrategicDirective) => {
    setIssueTitle(`[Directive · ${dir.priority.toUpperCase()}] ${dir.title}`);
    setIssueBody(
      [
        `**Category:** ${dir.category}`,
        `**Source:** ${dir.sourceCitations}`,
        '',
        dir.rationale,
      ].join('\n')
    );
    setSubTab('issues');
  };

  const selectedRepo = repos.find((r) => r.fullName === selectedRepoFullName);

  return (
    <div className="mx-auto max-w-5xl space-y-6 px-4 py-6 sm:px-6">
      {/* Connection Mode Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div
          role="tablist"
          aria-label="GitHub connection type"
          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white p-1"
        >
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'app'}
            onClick={() => setMode('app')}
            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
              mode === 'app'
                ? 'bg-slate-900 text-white'
                : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
            }`}
          >
            <Bot className="h-3.5 w-3.5" aria-hidden="true" />
            <span>GitHub App</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'oauth'}
            onClick={() => setMode('oauth')}
            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
              mode === 'oauth'
                ? 'bg-slate-900 text-white'
                : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
            }`}
          >
            <Github className="h-3.5 w-3.5" aria-hidden="true" />
            <span>OAuth App</span>
          </button>
        </div>
        <span className="text-[11px] text-slate-500">
          {mode === 'app'
            ? 'Recommended for bot commits, scoped installation access & webhooks'
            : 'Personal user sign-in via GitHub OAuth 2.0'}
        </span>
      </div>

      {mode === 'app' ? (
        <GitHubAppPanel
          agencyNotices={agencyNotices}
          agencies={agencies}
          issuers={issuers}
          directives={directives}
        />
      ) : (
        <>
      {/* Header & Connection Status */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-4 lg:flex-nowrap">
          <div className="min-w-0 flex-1 space-y-1.5">
            <div className="flex items-center gap-2 text-xs font-medium text-blue-700">
              <Github className="h-4 w-4" aria-hidden="true" />
              <span>Repository Sync, CI/CD &amp; Notice Archival</span>
            </div>
            <h2 className="font-display text-xl font-semibold text-slate-900">
              GitHub Integration Hub
            </h2>
            <p className="max-w-xl text-xs leading-relaxed text-slate-600">
              Connect your GitHub account to track commits and GitHub Actions CI checks, commit
              versioned Agency Burn Notice packets directly into your repository, and open tracked
              compliance issues.
            </p>
          </div>
          <div className="flex shrink-0 flex-wrap items-center gap-2">
            {statusLoading ? (
              <span className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs text-slate-600">
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                Checking...
              </span>
            ) : authStatus.connected ? (
              <>
                <button
                  type="button"
                  onClick={() => void refreshStatus()}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                  Refresh
                </button>
                <button
                  type="button"
                  onClick={() => void handleDisconnect()}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-red-50 px-3 py-1.5 text-xs font-medium text-red-700 hover:bg-red-100"
                >
                  <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                  Disconnect
                </button>
              </>
            ) : (
              <button
                type="button"
                disabled={connecting || !authStatus.configured}
                onClick={() => void handleConnect()}
                className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-4 py-2 text-xs font-medium text-white hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {connecting ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                ) : (
                  <Github className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                <span>{connecting ? 'Connecting...' : 'Connect GitHub'}</span>
              </button>
            )}
          </div>
        </div>

        {/* Connected account bar */}
        {authStatus.connected && authStatus.user && (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3">
            <div className="flex items-center gap-3">
              <img
                src={authStatus.user.avatarUrl}
                alt={authStatus.user.login}
                className="h-8 w-8 rounded-full border border-emerald-200"
              />
              <div className="text-xs">
                <div className="font-semibold text-emerald-950">
                  {authStatus.user.name || authStatus.user.login}{' '}
                  <span className="font-mono font-normal text-emerald-800">
                    @{authStatus.user.login}
                  </span>
                </div>
                <a
                  href={authStatus.user.htmlUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 text-[11px] text-emerald-800 hover:underline"
                >
                  Open GitHub profile
                  <ExternalLink className="h-3 w-3" aria-hidden="true" />
                </a>
              </div>
            </div>
            <div className="flex min-w-0 flex-1 items-center justify-end gap-2 sm:flex-initial">
              <label htmlFor="gh-repo-select" className="text-[11px] font-medium text-emerald-900">
                Repository
              </label>
              <select
                id="gh-repo-select"
                value={selectedRepoFullName}
                onChange={(e) => setSelectedRepoFullName(e.target.value)}
                disabled={reposLoading || repos.length === 0}
                className="max-w-xs rounded-lg border border-emerald-300 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
              >
                {repos.length === 0 ? (
                  <option value="">{reposLoading ? 'Loading repos...' : 'No repos found'}</option>
                ) : (
                  repos.map((r) => (
                    <option key={r.id} value={r.fullName}>
                      {r.fullName} {r.isPrivate ? '(private)' : '(public)'}
                    </option>
                  ))
                )}
              </select>
            </div>
          </div>
        )}

        {/* OAuth Setup Notice when env vars not configured yet */}
        {!statusLoading && !authStatus.configured && (
          <div className="mt-4 space-y-2.5 rounded-lg border border-amber-200 bg-amber-50 p-4 text-xs text-amber-950">
            <div className="flex items-start gap-2 font-semibold">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" aria-hidden="true" />
              <span>GitHub OAuth App credentials are not yet configured in Secrets.</span>
            </div>
            <p className="text-[11px] leading-relaxed text-amber-900">
              To enable live repository commits, CI status, and issue sync, register an OAuth App at{' '}
              <span className="font-mono">github.com/settings/developers</span> with this callback
              URL, then add <span className="font-mono font-semibold">GITHUB_CLIENT_ID</span> and{' '}
              <span className="font-mono font-semibold">GITHUB_CLIENT_SECRET</span> in{' '}
              <strong>Settings &gt; Secrets</strong>.
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <code className="rounded border border-amber-300 bg-white px-2.5 py-1 font-mono text-[11px] text-slate-900">
                {displayCallbackUrl}
              </code>
              <button
                type="button"
                onClick={() => void handleCopy('callback', displayCallbackUrl)}
                className="inline-flex items-center gap-1 rounded-md border border-amber-300 bg-white px-2.5 py-1 text-[11px] font-medium text-amber-900 hover:bg-amber-100"
              >
                {copiedKey === 'callback' ? (
                  <>
                    <Check className="h-3 w-3" aria-hidden="true" /> Copied
                  </>
                ) : (
                  <>
                    <Copy className="h-3 w-3" aria-hidden="true" /> Copy Callback URL
                  </>
                )}
              </button>
            </div>
          </div>
        )}

        {errorMsg && (
          <div
            role="alert"
            className="mt-4 flex items-center justify-between gap-2 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-800"
          >
            <span className="inline-flex items-center gap-2">
              <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              {errorMsg}
            </span>
            <button
              type="button"
              onClick={() => setErrorMsg(null)}
              className="text-[11px] font-medium underline"
            >
              Dismiss
            </button>
          </div>
        )}

        {successMsg && (
          <div
            role="status"
            className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs text-emerald-900"
          >
            <span className="inline-flex items-center gap-2">
              <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>{successMsg.text}</span>
              {successMsg.url && (
                <a
                  href={successMsg.url}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 font-medium underline"
                >
                  View on GitHub <ExternalLink className="h-3 w-3" aria-hidden="true" />
                </a>
              )}
            </span>
            <button
              type="button"
              onClick={() => setSuccessMsg(null)}
              className="text-[11px] font-medium underline"
            >
              Dismiss
            </button>
          </div>
        )}
      </section>

      {/* Sub-Tabs */}
      <div
        role="tablist"
        aria-label="GitHub integration sections"
        className="flex flex-wrap items-center gap-1 rounded-xl border border-slate-200 bg-white p-1.5"
      >
        {(
          [
            { id: 'overview', label: 'Repo & CI Status', icon: GitBranch },
            { id: 'publish', label: `Publish Notices (${agencyNotices.length})`, icon: Upload },
            { id: 'issues', label: `Issues (${issues.length})`, icon: Send },
            { id: 'ci', label: 'CI/CD Workflow', icon: FileCode2 },
          ] as const
        ).map((tab) => {
          const Icon = tab.icon;
          const active = subTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setSubTab(tab.id)}
              className={`inline-flex shrink-0 items-center gap-2 whitespace-nowrap rounded-lg px-3.5 py-2 text-xs font-medium transition-colors ${
                active
                  ? 'bg-blue-700 text-white'
                  : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
              }`}
            >
              <Icon className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* OVERVIEW */}
      {subTab === 'overview' && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <section className="rounded-xl border border-slate-200 bg-white p-5">
            <div className="mb-3 flex items-center justify-between gap-2">
              <h3 className="flex items-center gap-2 font-display text-sm font-semibold text-slate-900">
                <GitCommitHorizontal className="h-4 w-4 text-blue-700" aria-hidden="true" />
                Recent Commits
              </h3>
              {selectedRepo && (
                <a
                  href={selectedRepo.htmlUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 text-[11px] font-medium text-blue-700 hover:underline"
                >
                  Open repo <ExternalLink className="h-3 w-3" aria-hidden="true" />
                </a>
              )}
            </div>
            {!authStatus.connected ? (
              <p className="text-xs text-slate-500">
                Connect your GitHub account to view live commits for your repository.
              </p>
            ) : overviewLoading ? (
              <p className="text-xs text-slate-500">Loading commits...</p>
            ) : commits.length === 0 ? (
              <p className="text-xs text-slate-500">No commits found in this repository.</p>
            ) : (
              <ul className="divide-y divide-slate-100">
                {commits.map((c) => (
                  <li key={c.sha} className="flex items-start justify-between gap-3 py-2.5 text-xs">
                    <div className="min-w-0">
                      <a
                        href={c.htmlUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="block truncate font-medium text-slate-900 hover:text-blue-700 hover:underline"
                      >
                        {c.message}
                      </a>
                      <div className="mt-0.5 text-[11px] text-slate-500">
                        {c.author} · {c.date ? c.date.slice(0, 10) : ''}
                      </div>
                    </div>
                    <span className="shrink-0 rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 font-mono text-[10px] text-slate-700">
                      {c.shortSha}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="rounded-xl border border-slate-200 bg-white p-5">
            <div className="mb-3 flex items-center justify-between gap-2">
              <h3 className="flex items-center gap-2 font-display text-sm font-semibold text-slate-900">
                <ShieldCheck className="h-4 w-4 text-emerald-700" aria-hidden="true" />
                GitHub Actions CI Runs
              </h3>
            </div>
            {!authStatus.connected ? (
              <p className="text-xs text-slate-500">
                Connect your GitHub account to inspect automated CI verification runs (type-check,
                unit tests, and production build).
              </p>
            ) : overviewLoading ? (
              <p className="text-xs text-slate-500">Loading workflow runs...</p>
            ) : workflowRuns.length === 0 ? (
              <p className="text-xs text-slate-500">
                No workflow runs yet. Push the bundled <code className="font-mono">.github/workflows/ci.yml</code> to start automated checks.
              </p>
            ) : (
              <ul className="divide-y divide-slate-100">
                {workflowRuns.map((run) => (
                  <li key={run.id} className="flex items-center justify-between gap-3 py-2.5 text-xs">
                    <div className="min-w-0">
                      <a
                        href={run.htmlUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="block truncate font-medium text-slate-900 hover:text-blue-700 hover:underline"
                      >
                        {run.name}
                      </a>
                      <div className="mt-0.5 font-mono text-[10px] text-slate-500">
                        {run.branch} · {run.event} · {run.createdAt.slice(0, 10)}
                      </div>
                    </div>
                    <span
                      className={`shrink-0 rounded border px-2 py-0.5 font-mono text-[10px] font-semibold uppercase ${getWorkflowRunTone(
                        run.status,
                        run.conclusion
                      )}`}
                    >
                      {run.status === 'completed' ? run.conclusion || 'done' : run.status}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      )}

      {/* PUBLISH NOTICES */}
      {subTab === 'publish' && (
        <section className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4">
            <div className="space-y-0.5">
              <h3 className="font-display text-sm font-semibold text-slate-900">
                All-Agency Tracker CSV Snapshot ({agencies.length} agencies)
              </h3>
              <p className="text-[11px] text-slate-500">
                Commits a timestamped matrix snapshot into{' '}
                <code className="font-mono">compliance/</code> in the selected repository.
              </p>
            </div>
            <button
              type="button"
              disabled={!authStatus.connected || !selectedRepoFullName || publishingId === 'tracker'}
              onClick={() =>
                void publishFileToRepo(
                  'tracker',
                  buildTrackerSnapshotGitHubPayload(agencies, agencyNotices)
                )
              }
              className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-medium text-white hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-40"
            >
              {publishingId === 'tracker' ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <Upload className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              <span>Commit CSV Snapshot</span>
            </button>
          </div>

          <div className="space-y-2.5">
            {agencyNotices.map((notice) => {
              const payload = buildAgencyNoticeGitHubPayload(notice, issuerById.get(notice.issuerId));
              return (
                <article
                  key={notice.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4"
                >
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-xs font-semibold text-slate-900">
                        {notice.noticeCode}
                      </span>
                      <span className="rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase text-slate-700">
                        {notice.severity}
                      </span>
                      <span className="font-mono text-[10px] text-slate-500">{payload.path}</span>
                    </div>
                    <h4 className="text-xs font-medium text-slate-800">{notice.title}</h4>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <button
                      type="button"
                      onClick={() => prefillIssueFromNotice(notice)}
                      className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                    >
                      Draft Issue
                    </button>
                    <button
                      type="button"
                      disabled={
                        !authStatus.connected || !selectedRepoFullName || publishingId === notice.id
                      }
                      onClick={() => void publishFileToRepo(notice.id, payload)}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-800 disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      {publishingId === notice.id ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                      ) : (
                        <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                      )}
                      <span>Commit MD</span>
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        </section>
      )}

      {/* ISSUES */}
      {subTab === 'issues' && (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-5">
          <form
            onSubmit={(e) => void handleCreateIssue(e)}
            className="space-y-3 rounded-xl border border-slate-200 bg-white p-5 lg:col-span-3"
          >
            <h3 className="font-display text-sm font-semibold text-slate-900">
              Create GitHub Compliance Issue
            </h3>
            <div className="space-y-1">
              <label htmlFor="gh-issue-title" className="block text-xs font-medium text-slate-700">
                Title
              </label>
              <input
                id="gh-issue-title"
                type="text"
                value={issueTitle}
                onChange={(e) => setIssueTitle(e.target.value)}
                placeholder="e.g., [ABN-2026-002] Follow up IRS TE/GE & FEMA receipts"
                className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 focus:border-blue-600 focus:bg-white focus:outline-none"
              />
            </div>
            <div className="space-y-1">
              <label htmlFor="gh-issue-body" className="block text-xs font-medium text-slate-700">
                Details (Markdown)
              </label>
              <textarea
                id="gh-issue-body"
                rows={6}
                value={issueBody}
                onChange={(e) => setIssueBody(e.target.value)}
                placeholder="Summarize required actions, deadlines, or linked notice codes..."
                className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-xs text-slate-900 focus:border-blue-600 focus:bg-white focus:outline-none"
              />
            </div>
            {directives.length > 0 && (
              <div className="space-y-1.5">
                <div className="text-[11px] font-medium text-slate-500">
                  Quick-fill from active directives:
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {directives.slice(0, 3).map((d) => (
                    <button
                      key={d.id}
                      type="button"
                      onClick={() => prefillIssueFromDirective(d)}
                      className="rounded-md border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] text-slate-700 hover:bg-slate-100"
                    >
                      {d.title.slice(0, 34)}...
                    </button>
                  ))}
                </div>
              </div>
            )}
            <div className="flex justify-end">
              <button
                type="submit"
                disabled={!authStatus.connected || !selectedRepoFullName || creatingIssue}
                className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2 text-xs font-medium text-white hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-40"
              >
                {creatingIssue ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                ) : (
                  <Send className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                <span>Open Issue on GitHub</span>
              </button>
            </div>
          </form>

          <section className="rounded-xl border border-slate-200 bg-white p-5 lg:col-span-2">
            <h3 className="mb-3 font-display text-sm font-semibold text-slate-900">
              Open Repository Issues ({issues.length})
            </h3>
            {!authStatus.connected ? (
              <p className="text-xs text-slate-500">Connect GitHub to list open issues.</p>
            ) : issues.length === 0 ? (
              <p className="text-xs text-slate-500">No open issues found.</p>
            ) : (
              <ul className="divide-y divide-slate-100">
                {issues.map((iss) => (
                  <li key={iss.number} className="py-2.5 text-xs">
                    <a
                      href={iss.htmlUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="font-medium text-slate-900 hover:text-blue-700 hover:underline"
                    >
                      #{iss.number} {iss.title}
                    </a>
                    <div className="mt-0.5 text-[11px] text-slate-500">
                      Opened by @{iss.author} · {iss.createdAt.slice(0, 10)}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      )}

      {/* CI/CD WORKFLOW */}
      {subTab === 'ci' && (
        <section className="space-y-3 rounded-xl border border-slate-200 bg-white p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="font-display text-sm font-semibold text-slate-900">
                Included Workflow: <code className="font-mono">.github/workflows/ci.yml</code>
              </h3>
              <p className="mt-0.5 text-xs text-slate-600">
                Automatically runs <code className="font-mono">npm ci</code>,{' '}
                <code className="font-mono">npm run lint</code>, all unit tests, and{' '}
                <code className="font-mono">npm run build</code> on every push and pull request to{' '}
                <code className="font-mono">main</code>.
              </p>
            </div>
            <button
              type="button"
              onClick={() => void handleCopy('ci', GITHUB_CI_WORKFLOW_PREVIEW)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              {copiedKey === 'ci' ? (
                <>
                  <Check className="h-3.5 w-3.5" aria-hidden="true" /> Copied YAML
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" aria-hidden="true" /> Copy YAML
                </>
              )}
            </button>
          </div>
          <pre className="overflow-x-auto rounded-lg border border-slate-200 bg-slate-950 p-4 font-mono text-[11px] leading-relaxed text-slate-100">
            <code>{GITHUB_CI_WORKFLOW_PREVIEW}</code>
          </pre>
        </section>
      )}
        </>
      )}
    </div>
  );
};
