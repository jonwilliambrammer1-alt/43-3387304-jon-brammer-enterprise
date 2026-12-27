import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Bot,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  GitBranch,
  GitCommitHorizontal,
  Loader2,
  RefreshCw,
  Send,
  ShieldCheck,
  Upload,
  Webhook,
} from 'lucide-react';
import type {
  AgencyBurnNoticeRecord,
  AgencyPartner,
  BurnNoticeIssuer,
  StrategicDirective,
} from '../types';
import {
  buildAgencyNoticeGitHubPayload,
  buildTrackerSnapshotGitHubPayload,
  getWorkflowRunTone,
  type GitHubCommitSummary,
  type GitHubIssueSummary,
  type GitHubRepoSummary,
  type GitHubWorkflowRunSummary,
  isTrustedOAuthOrigin,
  validateRepoFullName,
} from '../utils/githubIntegration';

interface GitHubAppInfo {
  id: number;
  slug: string;
  name: string;
  ownerLogin: string;
  htmlUrl: string;
  description: string | null;
  installationsCount: number;
}

interface GitHubInstallation {
  id: number;
  accountLogin: string;
  accountType: string;
  avatarUrl: string;
  htmlUrl: string;
  repositorySelection: string;
  targetType: string;
  suspendedAt: string | null;
}

interface GitHubAppStatusResponse {
  configured: boolean;
  hasAppId: boolean;
  hasPrivateKey: boolean;
  hasWebhookSecret: boolean;
  hasSlug: boolean;
  appSlug: string;
  installUrl: string | null;
  webhookUrl: string;
  setupUrl: string;
  callbackUrl: string;
  manifest: Record<string, unknown> | null;
  appInfo: GitHubAppInfo | null;
  installations: GitHubInstallation[];
  error: string | null;
}

interface GitHubWebhookEventSummary {
  deliveryId: string;
  event: string;
  action: string | null;
  repository: string | null;
  sender: string | null;
  summary: string;
  receivedAtIso: string;
}

interface GitHubAppPanelProps {
  agencyNotices: AgencyBurnNoticeRecord[];
  agencies: AgencyPartner[];
  issuers: BurnNoticeIssuer[];
  directives: StrategicDirective[];
}

type AppSubTab = 'overview' | 'publish' | 'issues' | 'webhooks';

function copyText(text: string): Promise<boolean> {
  if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
    return navigator.clipboard
      .writeText(text)
      .then(() => true)
      .catch(() => false);
  }
  return Promise.resolve(false);
}

export const GitHubAppPanel: React.FC<GitHubAppPanelProps> = ({
  agencyNotices,
  agencies,
  issuers,
  directives,
}) => {
  const [subTab, setSubTab] = useState<AppSubTab>('overview');
  const [statusLoading, setStatusLoading] = useState(true);
  const [status, setStatus] = useState<GitHubAppStatusResponse | null>(null);
  const [selectedInstallationId, setSelectedInstallationId] = useState<string>('');
  const [repos, setRepos] = useState<GitHubRepoSummary[]>([]);
  const [reposLoading, setReposLoading] = useState(false);
  const [selectedRepoFullName, setSelectedRepoFullName] = useState('');

  const [commits, setCommits] = useState<GitHubCommitSummary[]>([]);
  const [workflowRuns, setWorkflowRuns] = useState<GitHubWorkflowRunSummary[]>([]);
  const [issues, setIssues] = useState<GitHubIssueSummary[]>([]);
  const [overviewLoading, setOverviewLoading] = useState(false);

  const [webhookEvents, setWebhookEvents] = useState<GitHubWebhookEventSummary[]>([]);
  const [eventsLoading, setEventsLoading] = useState(false);

  const [publishingId, setPublishingId] = useState<string | null>(null);
  const [issueTitle, setIssueTitle] = useState('');
  const [issueBody, setIssueBody] = useState('');
  const [creatingIssue, setCreatingIssue] = useState(false);

  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<{ text: string; url?: string } | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const issuerById = useMemo(() => {
    const map = new Map<string, BurnNoticeIssuer>();
    for (const iss of issuers) map.set(iss.id, iss);
    return map;
  }, [issuers]);

  const currentOrigin =
    typeof window !== 'undefined' && window.location?.origin ? window.location.origin : '';

  const effectiveWebhookUrl = currentOrigin
    ? `${currentOrigin}/api/github/app/webhook`
    : status?.webhookUrl || '/api/github/app/webhook';
  const effectiveSetupUrl = currentOrigin
    ? `${currentOrigin}/github/app/setup`
    : status?.setupUrl || '/github/app/setup';
  const effectiveCallbackUrl = currentOrigin
    ? `${currentOrigin}/auth/callback`
    : status?.callbackUrl || '/auth/callback';

  const manifestJson = useMemo(() => {
    const cleanUrl = (currentOrigin || 'http://localhost:3000').replace(/\/+$/, '');
    const isHttps = cleanUrl.startsWith('https://');
    const manifestObj = {
      name: 'Burn Noticer Gov',
      url: cleanUrl,
      hook_attributes: {
        url: `${cleanUrl}/api/github/app/webhook`,
        active: isHttps,
      },
      redirect_url: `${cleanUrl}/github/app/setup`,
      setup_url: `${cleanUrl}/github/app/setup`,
      setup_on_update: true,
      callback_urls: [`${cleanUrl}/auth/callback`],
      public: false,
      default_permissions: {
        contents: 'write',
        issues: 'write',
        actions: 'read',
        metadata: 'read',
      },
      default_events: ['push', 'issues', 'workflow_run'],
    };
    return JSON.stringify(manifestObj);
  }, [currentOrigin]);

  const loadWebhookEvents = useCallback(async () => {
    setEventsLoading(true);
    try {
      const resp = await fetch('/api/github/app/events');
      const data = (await resp.json()) as { events?: GitHubWebhookEventSummary[] };
      if (resp.ok && Array.isArray(data.events)) {
        setWebhookEvents(data.events);
      }
    } catch {
      // Ignore transient poll errors
    } finally {
      setEventsLoading(false);
    }
  }, []);

  const loadInstallationRepos = useCallback(async (installationId: string) => {
    if (!installationId) {
      setRepos([]);
      setSelectedRepoFullName('');
      return;
    }
    setReposLoading(true);
    try {
      const resp = await fetch(`/api/github/app/installations/${encodeURIComponent(installationId)}/repos`);
      const data = (await resp.json()) as { repos?: GitHubRepoSummary[]; error?: string };
      if (!resp.ok) {
        throw new Error(data.error || 'Failed to load installation repositories.');
      }
      const nextRepos = Array.isArray(data.repos) ? data.repos : [];
      setRepos(nextRepos);
      setSelectedRepoFullName((prev) =>
        prev && nextRepos.some((r) => r.fullName === prev)
          ? prev
          : nextRepos[0]?.fullName || ''
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to fetch app repositories.');
    } finally {
      setReposLoading(false);
    }
  }, []);

  const loadOverview = useCallback(async (installationId: string, fullName: string) => {
    const parsed = validateRepoFullName(fullName);
    if (!installationId || !parsed) return;
    setOverviewLoading(true);
    try {
      const params = new URLSearchParams({ owner: parsed.owner, repo: parsed.repo });
      const resp = await fetch(
        `/api/github/app/installations/${encodeURIComponent(installationId)}/overview?${params.toString()}`
      );
      const data = (await resp.json()) as {
        commits?: GitHubCommitSummary[];
        workflowRuns?: GitHubWorkflowRunSummary[];
        issues?: GitHubIssueSummary[];
        error?: string;
      };
      if (!resp.ok) {
        throw new Error(data.error || 'Failed to load repository overview.');
      }
      setCommits(Array.isArray(data.commits) ? data.commits : []);
      setWorkflowRuns(Array.isArray(data.workflowRuns) ? data.workflowRuns : []);
      setIssues(Array.isArray(data.issues) ? data.issues : []);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to fetch repository overview.');
    } finally {
      setOverviewLoading(false);
    }
  }, []);

  const refreshStatus = useCallback(async () => {
    setStatusLoading(true);
    setErrorMsg(null);
    try {
      const resp = await fetch('/api/github/app/status');
      const data = (await resp.json()) as GitHubAppStatusResponse;
      setStatus(data);
      if (data.error) {
        setErrorMsg(data.error);
      }
      const nextInst = data.installations || [];
      if (nextInst.length > 0) {
        setSelectedInstallationId((prev) =>
          prev && nextInst.some((i) => String(i.id) === prev)
            ? prev
            : String(nextInst[0].id)
        );
      } else {
        setSelectedInstallationId('');
        setRepos([]);
        setSelectedRepoFullName('');
      }
    } catch {
      setErrorMsg('Unable to reach server GitHub App status endpoint.');
    } finally {
      setStatusLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshStatus();
    void loadWebhookEvents();
  }, [refreshStatus, loadWebhookEvents]);

  useEffect(() => {
    if (status?.configured && selectedInstallationId) {
      void loadInstallationRepos(selectedInstallationId);
    }
  }, [status?.configured, selectedInstallationId, loadInstallationRepos]);

  useEffect(() => {
    if (status?.configured && selectedInstallationId && selectedRepoFullName) {
      void loadOverview(selectedInstallationId, selectedRepoFullName);
    }
  }, [status?.configured, selectedInstallationId, selectedRepoFullName, loadOverview]);

  useEffect(() => {
    const handleMessage = (event: MessageEvent) => {
      if (!isTrustedOAuthOrigin(event.origin)) return;
      if (event.data?.type === 'GITHUB_APP_INSTALLED') {
        setSuccessMsg({ text: 'GitHub App installation updated.' });
        void refreshStatus();
      }
    };
    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, [refreshStatus]);

  const handleCopy = async (key: string, text: string) => {
    const ok = await copyText(text);
    if (ok) {
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 2000);
    }
  };

  const publishFileViaApp = async (
    itemId: string,
    payload: { path: string; commitMessage: string; content: string }
  ) => {
    const parsed = validateRepoFullName(selectedRepoFullName);
    if (!selectedInstallationId || !parsed) {
      setErrorMsg('Select a GitHub App installation and target repository first.');
      return;
    }
    setPublishingId(itemId);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      const resp = await fetch(
        `/api/github/app/installations/${encodeURIComponent(selectedInstallationId)}/publish`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            owner: parsed.owner,
            repo: parsed.repo,
            path: payload.path,
            message: payload.commitMessage,
            content: payload.content,
          }),
        }
      );
      const data = (await resp.json()) as {
        filePath?: string;
        fileUrl?: string;
        commitSha?: string;
        updated?: boolean;
        error?: string;
      };
      if (!resp.ok) {
        throw new Error(data.error || 'Failed to commit file via GitHub App.');
      }
      setSuccessMsg({
        text: `${data.updated ? 'Updated' : 'Committed'} ${data.filePath || payload.path} as app bot (${(data.commitSha || '').slice(0, 7)}).`,
        url: data.fileUrl,
      });
      void loadOverview(selectedInstallationId, selectedRepoFullName);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'GitHub App publish error.');
    } finally {
      setPublishingId(null);
    }
  };

  const handleCreateIssueViaApp = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = validateRepoFullName(selectedRepoFullName);
    if (!selectedInstallationId || !parsed) {
      setErrorMsg('Select a GitHub App installation and target repository first.');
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
      const resp = await fetch(
        `/api/github/app/installations/${encodeURIComponent(selectedInstallationId)}/issues`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            owner: parsed.owner,
            repo: parsed.repo,
            title: issueTitle.trim(),
            body: issueBody.trim(),
            labels: ['burn-noticer-gov'],
          }),
        }
      );
      const data = (await resp.json()) as {
        issue?: { number: number; title: string; htmlUrl: string };
        error?: string;
      };
      if (!resp.ok || !data.issue) {
        throw new Error(data.error || 'Failed to create issue via GitHub App.');
      }
      setSuccessMsg({
        text: `Opened issue #${data.issue.number} via GitHub App: ${data.issue.title}`,
        url: data.issue.htmlUrl,
      });
      setIssueTitle('');
      setIssueBody('');
      void loadOverview(selectedInstallationId, selectedRepoFullName);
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
  const canOperate = Boolean(status?.configured && selectedInstallationId && selectedRepoFullName);

  return (
    <div className="space-y-6">
      {/* Header & Status Card */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-4 lg:flex-nowrap">
          <div className="min-w-0 flex-1 space-y-1.5">
            <div className="flex items-center gap-2 text-xs font-medium text-blue-700">
              <Bot className="h-4 w-4" aria-hidden="true" />
              <span>GitHub App · Short-Lived Installation Tokens &amp; Webhooks</span>
            </div>
            <h2 className="font-display text-xl font-semibold text-slate-900">
              {status?.appInfo?.name || 'Burn Noticer Gov GitHub App'}
            </h2>
            <p className="max-w-xl text-xs leading-relaxed text-slate-600">
              Authenticate with an RS256 GitHub App private key to act as a dedicated bot across
              installed organizations and repositories, commit notices and CSV snapshots without a
              personal user token, and receive HMAC-verified webhook events.
            </p>
          </div>
          <div className="flex shrink-0 flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                void refreshStatus();
                void loadWebhookEvents();
              }}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              Refresh
            </button>
            {status?.installUrl && (
              <a
                href={status.installUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-medium text-white hover:bg-slate-800"
              >
                <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                Install App
              </a>
            )}
          </div>
        </div>

        {/* Active App Bar */}
        {status?.configured && status.appInfo && (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3">
            <div className="flex items-center gap-3">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-emerald-700 text-white">
                <Bot className="h-5 w-5" aria-hidden="true" />
              </div>
              <div className="text-xs">
                <div className="font-semibold text-emerald-950">
                  {status.appInfo.name}{' '}
                  <span className="font-mono font-normal text-emerald-800">
                    @{status.appInfo.slug}[bot] · App #{status.appInfo.id}
                  </span>
                </div>
                <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[11px] text-emerald-800">
                  <span>{status.installations.length} installation{status.installations.length === 1 ? '' : 's'}</span>
                  <span aria-hidden="true">·</span>
                  <span>
                    Webhooks: {status.hasWebhookSecret ? 'HMAC-SHA256 active' : 'Secret missing'}
                  </span>
                  <a
                    href={status.appInfo.htmlUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 font-medium hover:underline"
                  >
                    App page <ExternalLink className="h-3 w-3" aria-hidden="true" />
                  </a>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <select
                aria-label="GitHub App installation"
                value={selectedInstallationId}
                onChange={(e) => setSelectedInstallationId(e.target.value)}
                disabled={status.installations.length === 0}
                className="rounded-lg border border-emerald-300 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
              >
                {status.installations.length === 0 ? (
                  <option value="">No installations yet</option>
                ) : (
                  status.installations.map((inst) => (
                    <option key={inst.id} value={String(inst.id)}>
                      {inst.accountLogin} ({inst.accountType})
                    </option>
                  ))
                )}
              </select>

              <select
                aria-label="Target repository"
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

        {/* Setup & Manifest Registration Card */}
        {!statusLoading && (!status?.configured || !status.hasWebhookSecret) && (
          <div className="mt-4 space-y-3 rounded-lg border border-amber-200 bg-amber-50 p-4 text-xs text-amber-950">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-start gap-2 font-semibold">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" aria-hidden="true" />
                <span>
                  {status?.configured
                    ? 'Add GITHUB_APP_WEBHOOK_SECRET in Settings > Secrets to verify incoming webhooks.'
                    : 'Configure your GitHub App credentials in Settings > Secrets.'}
                </span>
              </div>
              {!status?.configured && (
                <form
                  method="post"
                  action="https://github.com/settings/apps/new"
                  target="_blank"
                  rel="noreferrer"
                >
                  <input type="hidden" name="manifest" value={manifestJson} />
                  <button
                    type="submit"
                    className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-[11px] font-medium text-white hover:bg-slate-800"
                  >
                    <Bot className="h-3.5 w-3.5" aria-hidden="true" />
                    Register App via Manifest
                  </button>
                </form>
              )}
            </div>

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {[
                { key: 'GITHUB_APP_ID', ok: Boolean(status?.hasAppId), label: 'Numeric App ID' },
                {
                  key: 'GITHUB_APP_PRIVATE_KEY',
                  ok: Boolean(status?.hasPrivateKey),
                  label: 'PEM Private Key',
                },
                {
                  key: 'GITHUB_APP_WEBHOOK_SECRET',
                  ok: Boolean(status?.hasWebhookSecret),
                  label: 'Webhook HMAC Secret',
                },
                {
                  key: 'GITHUB_APP_SLUG',
                  ok: Boolean(status?.hasSlug),
                  label: 'App URL Slug (optional)',
                },
              ].map((item) => (
                <div
                  key={item.key}
                  className="flex items-center justify-between rounded-md border border-amber-200 bg-white px-3 py-1.5 text-[11px]"
                >
                  <div>
                    <span className="font-mono font-semibold text-slate-900">{item.key}</span>
                    <span className="ml-2 text-slate-500">{item.label}</span>
                  </div>
                  <span
                    className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-semibold ${
                      item.ok
                        ? 'bg-emerald-100 text-emerald-800'
                        : 'bg-slate-100 text-slate-600'
                    }`}
                  >
                    {item.ok ? 'SET' : 'MISSING'}
                  </span>
                </div>
              ))}
            </div>

            <div className="space-y-1.5 pt-1">
              {[
                { id: 'app-webhook', label: 'Webhook URL', value: effectiveWebhookUrl },
                { id: 'app-setup', label: 'Setup URL', value: effectiveSetupUrl },
                { id: 'app-callback', label: 'Callback URL', value: effectiveCallbackUrl },
              ].map((entry) => (
                <div key={entry.id} className="flex flex-wrap items-center gap-2 text-[11px]">
                  <span className="w-24 font-medium text-amber-900">{entry.label}</span>
                  <code className="max-w-full flex-1 truncate rounded border border-amber-300 bg-white px-2 py-1 font-mono text-slate-900">
                    {entry.value}
                  </code>
                  <button
                    type="button"
                    onClick={() => void handleCopy(entry.id, entry.value)}
                    className="inline-flex items-center gap-1 rounded border border-amber-300 bg-white px-2 py-1 font-medium text-amber-900 hover:bg-amber-100"
                  >
                    {copiedKey === entry.id ? (
                      <>
                        <Check className="h-3 w-3" aria-hidden="true" /> Copied
                      </>
                    ) : (
                      <>
                        <Copy className="h-3 w-3" aria-hidden="true" /> Copy
                      </>
                    )}
                  </button>
                </div>
              ))}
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
        aria-label="GitHub App sections"
        className="flex flex-wrap items-center gap-1 rounded-xl border border-slate-200 bg-white p-1.5"
      >
        {(
          [
            { id: 'overview', label: 'Repo & CI Status', icon: GitBranch },
            { id: 'publish', label: `Publish Notices (${agencyNotices.length})`, icon: Upload },
            { id: 'issues', label: `Issues (${issues.length})`, icon: Send },
            { id: 'webhooks', label: `Webhook Events (${webhookEvents.length})`, icon: Webhook },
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
            {!canOperate ? (
              <p className="text-xs text-slate-500">
                Configure and install your GitHub App on a repository to view live commits.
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
            <h3 className="mb-3 flex items-center gap-2 font-display text-sm font-semibold text-slate-900">
              <ShieldCheck className="h-4 w-4 text-emerald-700" aria-hidden="true" />
              GitHub Actions CI Runs
            </h3>
            {!canOperate ? (
              <p className="text-xs text-slate-500">
                Install the GitHub App with <code className="font-mono">actions: read</code> to
                monitor CI workflows.
              </p>
            ) : overviewLoading ? (
              <p className="text-xs text-slate-500">Loading workflow runs...</p>
            ) : workflowRuns.length === 0 ? (
              <p className="text-xs text-slate-500">No workflow runs found for this repository.</p>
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

      {/* PUBLISH */}
      {subTab === 'publish' && (
        <section className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4">
            <div className="space-y-0.5">
              <h3 className="font-display text-sm font-semibold text-slate-900">
                All-Agency Tracker CSV Snapshot ({agencies.length} agencies)
              </h3>
              <p className="text-[11px] text-slate-500">
                Commits directly as the GitHub App bot into{' '}
                <code className="font-mono">compliance/</code>.
              </p>
            </div>
            <button
              type="button"
              disabled={!canOperate || publishingId === 'tracker'}
              onClick={() =>
                void publishFileViaApp(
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
              <span>Commit CSV as App Bot</span>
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
                      disabled={!canOperate || publishingId === notice.id}
                      onClick={() => void publishFileViaApp(notice.id, payload)}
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
            onSubmit={(e) => void handleCreateIssueViaApp(e)}
            className="space-y-3 rounded-xl border border-slate-200 bg-white p-5 lg:col-span-3"
          >
            <h3 className="font-display text-sm font-semibold text-slate-900">
              Open Issue as GitHub App Bot
            </h3>
            <div className="space-y-1">
              <label htmlFor="gh-app-issue-title" className="block text-xs font-medium text-slate-700">
                Title
              </label>
              <input
                id="gh-app-issue-title"
                type="text"
                value={issueTitle}
                onChange={(e) => setIssueTitle(e.target.value)}
                placeholder="e.g., [ABN-2026-002] Follow up agency receipts"
                className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 focus:border-blue-600 focus:bg-white focus:outline-none"
              />
            </div>
            <div className="space-y-1">
              <label htmlFor="gh-app-issue-body" className="block text-xs font-medium text-slate-700">
                Details (Markdown)
              </label>
              <textarea
                id="gh-app-issue-body"
                rows={6}
                value={issueBody}
                onChange={(e) => setIssueBody(e.target.value)}
                placeholder="Describe required compliance actions or deadlines..."
                className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-xs text-slate-900 focus:border-blue-600 focus:bg-white focus:outline-none"
              />
            </div>
            {directives.length > 0 && (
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
            )}
            <div className="flex justify-end">
              <button
                type="submit"
                disabled={!canOperate || creatingIssue}
                className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2 text-xs font-medium text-white hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-40"
              >
                {creatingIssue ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                ) : (
                  <Send className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                <span>Open Issue as Bot</span>
              </button>
            </div>
          </form>

          <section className="rounded-xl border border-slate-200 bg-white p-5 lg:col-span-2">
            <h3 className="mb-3 font-display text-sm font-semibold text-slate-900">
              Open Repository Issues ({issues.length})
            </h3>
            {!canOperate ? (
              <p className="text-xs text-slate-500">
                Install the GitHub App on a repository to list open issues.
              </p>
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

      {/* WEBHOOKS */}
      {subTab === 'webhooks' && (
        <section className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="font-display text-sm font-semibold text-slate-900">
                Verified Webhook Deliveries
              </h3>
              <p className="mt-0.5 text-[11px] text-slate-500">
                Every incoming POST to <code className="font-mono">/api/github/app/webhook</code> is
                checked with HMAC-SHA256 using <code className="font-mono">GITHUB_APP_WEBHOOK_SECRET</code>.
              </p>
            </div>
            <button
              type="button"
              onClick={() => void loadWebhookEvents()}
              disabled={eventsLoading}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${eventsLoading ? 'animate-spin' : ''}`} aria-hidden="true" />
              Refresh Events
            </button>
          </div>
          {webhookEvents.length === 0 ? (
            <p className="text-xs text-slate-500">
              No verified webhook events received yet. Once your GitHub App sends a{' '}
              <code className="font-mono">ping</code>, <code className="font-mono">push</code>,{' '}
              <code className="font-mono">issues</code>, or{' '}
              <code className="font-mono">workflow_run</code> event, it will appear here.
            </p>
          ) : (
            <ul className="divide-y divide-slate-100">
              {webhookEvents.map((evt) => (
                <li
                  key={evt.deliveryId}
                  className="flex flex-wrap items-start justify-between gap-3 py-2.5 text-xs"
                >
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded border border-blue-200 bg-blue-50 px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase text-blue-800">
                        {evt.event}
                      </span>
                      {evt.repository && (
                        <span className="font-mono text-[11px] text-slate-700">
                          {evt.repository}
                        </span>
                      )}
                      {evt.sender && (
                        <span className="text-[11px] text-slate-500">by @{evt.sender}</span>
                      )}
                    </div>
                    <p className="text-slate-800">{evt.summary}</p>
                  </div>
                  <span className="shrink-0 font-mono text-[10px] text-slate-400">
                    {evt.receivedAtIso.slice(11, 19)} UTC
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
    </div>
  );
};
