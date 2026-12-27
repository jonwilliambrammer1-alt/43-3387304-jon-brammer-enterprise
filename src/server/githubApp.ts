import crypto from 'node:crypto';
import { fetchGitHubApi, getAppUrl } from './githubOAuth';

const TOKEN_REFRESH_BUFFER_MS = 2 * 60 * 1000; // Refresh 2 minutes before expiry
const MAX_CACHED_TOKENS = 200;
const MAX_WEBHOOK_EVENTS = 50;

export interface GitHubAppConfigStatus {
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
}

export interface GitHubAppInfo {
  id: number;
  slug: string;
  name: string;
  ownerLogin: string;
  htmlUrl: string;
  description: string | null;
  installationsCount: number;
}

export interface GitHubInstallationSummary {
  id: number;
  accountLogin: string;
  accountType: string;
  avatarUrl: string;
  htmlUrl: string;
  repositorySelection: string;
  targetType: string;
  suspendedAt: string | null;
}

export interface GitHubWebhookEventSummary {
  deliveryId: string;
  event: string;
  action: string | null;
  repository: string | null;
  sender: string | null;
  summary: string;
  receivedAtIso: string;
}

interface CachedInstallationToken {
  token: string;
  expiresAtMs: number;
}

const globalAppStore = globalThis as typeof globalThis & {
  __ghAppInstallationTokens?: Map<string, CachedInstallationToken>;
  __ghAppWebhookEvents?: GitHubWebhookEventSummary[];
};

const installationTokenCache = (globalAppStore.__ghAppInstallationTokens ??= new Map());
const webhookEvents = (globalAppStore.__ghAppWebhookEvents ??= []);

function base64UrlEncode(input: string | Buffer): string {
  return Buffer.from(input)
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
}

export function normalizePemKey(rawKey: string | undefined): string {
  if (!rawKey) return '';
  let normalized = rawKey.trim();
  if (
    (normalized.startsWith('"') && normalized.endsWith('"')) ||
    (normalized.startsWith("'") && normalized.endsWith("'"))
  ) {
    normalized = normalized.slice(1, -1);
  }
  normalized = normalized.replace(/\\n/g, '\n').replace(/\r\n/g, '\n').trim();
  return normalized;
}

export function isValidPemPrivateKey(pem: string): boolean {
  return (
    pem.includes('-----BEGIN RSA PRIVATE KEY-----') &&
    pem.includes('-----END RSA PRIVATE KEY-----')
  ) || (
    pem.includes('-----BEGIN PRIVATE KEY-----') &&
    pem.includes('-----END PRIVATE KEY-----')
  );
}

export function isSafeInstallationId(raw: string | undefined): raw is string {
  return typeof raw === 'string' && /^[0-9]{1,18}$/.test(raw);
}

export function sanitizeSlug(raw: string | undefined): string {
  if (!raw) return '';
  const trimmed = raw.trim().toLowerCase();
  return /^[a-z0-9-]{1,64}$/.test(trimmed) ? trimmed : '';
}

export function getGitHubAppConfigStatus(): GitHubAppConfigStatus {
  const appId = process.env['GITHUB_APP_ID']?.trim() || '';
  const privateKey = normalizePemKey(process.env['GITHUB_APP_PRIVATE_KEY']);
  const webhookSecret = process.env['GITHUB_APP_WEBHOOK_SECRET']?.trim() || '';
  const appSlug = sanitizeSlug(process.env['GITHUB_APP_SLUG']);
  const appUrl = getAppUrl();

  const hasAppId = /^[0-9]{1,18}$/.test(appId);
  const hasPrivateKey = isValidPemPrivateKey(privateKey);
  const hasWebhookSecret = webhookSecret.length > 0;
  const hasSlug = appSlug.length > 0;

  return {
    configured: hasAppId && hasPrivateKey,
    hasAppId,
    hasPrivateKey,
    hasWebhookSecret,
    hasSlug,
    appSlug,
    installUrl: hasSlug ? `https://github.com/apps/${appSlug}/installations/new` : null,
    webhookUrl: `${appUrl}/api/github/app/webhook`,
    setupUrl: `${appUrl}/github/app/setup`,
    callbackUrl: `${appUrl}/auth/callback`,
  };
}

export function createGitHubAppJwt(
  appId: string,
  privateKeyPem: string,
  nowSec = Math.floor(Date.now() / 1000)
): string {
  const safeAppId = appId.trim();
  if (!/^[0-9]{1,18}$/.test(safeAppId)) {
    throw new Error('GITHUB_APP_ID must be a numeric GitHub App ID.');
  }
  const pem = normalizePemKey(privateKeyPem);
  if (!isValidPemPrivateKey(pem)) {
    throw new Error('GITHUB_APP_PRIVATE_KEY must be a valid PEM private key.');
  }

  const header = base64UrlEncode(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  // GitHub requires iat slightly in the past (clock drift) and exp <= 10 min from iat.
  const payload = base64UrlEncode(
    JSON.stringify({
      iat: nowSec - 60,
      exp: nowSec + 540,
      iss: safeAppId,
    })
  );
  const signingInput = `${header}.${payload}`;
  const signature = crypto.sign('RSA-SHA256', Buffer.from(signingInput, 'utf8'), pem);
  return `${signingInput}.${base64UrlEncode(signature)}`;
}

export function buildGitHubAppManifest(appUrl: string, appName = 'Burn Noticer Gov'): Record<string, unknown> {
  const cleanUrl = appUrl.replace(/\/+$/, '');
  const isHttps = cleanUrl.startsWith('https://');
  return {
    name: appName.slice(0, 34),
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
}

export function verifyGitHubWebhookSignature(
  rawBody: Buffer,
  signatureHeader: string | undefined,
  secret: string
): boolean {
  if (!secret || !signatureHeader || !Buffer.isBuffer(rawBody)) {
    return false;
  }
  if (!signatureHeader.startsWith('sha256=')) {
    return false;
  }
  const providedHex = signatureHeader.slice('sha256='.length).trim().toLowerCase();
  if (!/^[a-f0-9]{64}$/.test(providedHex)) {
    return false;
  }
  const expectedHex = crypto
    .createHmac('sha256', secret)
    .update(rawBody)
    .digest('hex');

  const expectedBuf = Buffer.from(expectedHex, 'hex');
  const providedBuf = Buffer.from(providedHex, 'hex');
  return (
    expectedBuf.length === providedBuf.length &&
    crypto.timingSafeEqual(expectedBuf, providedBuf)
  );
}

function truncateText(value: unknown, maxLen: number): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  return trimmed.slice(0, maxLen);
}

export function summarizeWebhookEvent(
  eventName: string,
  deliveryId: string,
  payload: Record<string, unknown>
): GitHubWebhookEventSummary {
  const safeEvent = (eventName || 'unknown').replace(/[^a-zA-Z0-9_.-]/g, '').slice(0, 64) || 'unknown';
  const safeDelivery =
    (deliveryId || crypto.randomUUID()).replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 80) ||
    crypto.randomUUID();
  const action = truncateText(payload['action'], 40);
  const repoObj =
    payload['repository'] && typeof payload['repository'] === 'object'
      ? (payload['repository'] as Record<string, unknown>)
      : null;
  const senderObj =
    payload['sender'] && typeof payload['sender'] === 'object'
      ? (payload['sender'] as Record<string, unknown>)
      : null;

  const repository = repoObj ? truncateText(repoObj['full_name'], 140) : null;
  const sender = senderObj ? truncateText(senderObj['login'], 80) : null;

  let summary = `Received ${safeEvent}${action ? ` (${action})` : ''}`;
  if (safeEvent === 'ping') {
    const zen = truncateText(payload['zen'], 120);
    summary = zen ? `Webhook ping verified: "${zen}"` : 'Webhook ping verified.';
  } else if (safeEvent === 'push') {
    const ref = truncateText(payload['ref'], 100) || 'ref';
    const commits = Array.isArray(payload['commits']) ? payload['commits'].length : 0;
    summary = `Pushed ${commits} commit${commits === 1 ? '' : 's'} to ${ref}`;
  } else if (safeEvent === 'issues') {
    const issueObj =
      payload['issue'] && typeof payload['issue'] === 'object'
        ? (payload['issue'] as Record<string, unknown>)
        : null;
    const num = typeof issueObj?.['number'] === 'number' ? `#${issueObj['number']}` : 'issue';
    const title = truncateText(issueObj?.['title'], 100) || '';
    summary = `Issue ${num} ${action || 'updated'}${title ? `: ${title}` : ''}`;
  } else if (safeEvent === 'workflow_run') {
    const runObj =
      payload['workflow_run'] && typeof payload['workflow_run'] === 'object'
        ? (payload['workflow_run'] as Record<string, unknown>)
        : null;
    const name = truncateText(runObj?.['name'], 80) || 'Workflow';
    const conclusion = truncateText(runObj?.['conclusion'], 40);
    const status = truncateText(runObj?.['status'], 40) || 'updated';
    summary = `${name} — ${conclusion || status}`;
  } else if (safeEvent === 'installation' || safeEvent === 'installation_repositories') {
    const instObj =
      payload['installation'] && typeof payload['installation'] === 'object'
        ? (payload['installation'] as Record<string, unknown>)
        : null;
    const acct =
      instObj?.['account'] && typeof instObj['account'] === 'object'
        ? truncateText((instObj['account'] as Record<string, unknown>)['login'], 80)
        : null;
    summary = `Installation ${action || 'updated'}${acct ? ` for ${acct}` : ''}`;
  }

  return {
    deliveryId: safeDelivery,
    event: safeEvent,
    action,
    repository,
    sender,
    summary: summary.slice(0, 220),
    receivedAtIso: new Date().toISOString(),
  };
}

export function recordWebhookEvent(
  event: GitHubWebhookEventSummary,
  targetList: GitHubWebhookEventSummary[] = webhookEvents
): void {
  targetList.unshift(event);
  if (targetList.length > MAX_WEBHOOK_EVENTS) {
    targetList.length = MAX_WEBHOOK_EVENTS;
  }
}

export function getRecentWebhookEvents(): GitHubWebhookEventSummary[] {
  return webhookEvents.slice(0, MAX_WEBHOOK_EVENTS);
}

export function createConfiguredAppJwt(): string {
  const appId = process.env['GITHUB_APP_ID']?.trim() || '';
  const privateKey = process.env['GITHUB_APP_PRIVATE_KEY'] || '';
  return createGitHubAppJwt(appId, privateKey);
}

export async function getGitHubAppInfoAndInstallations(): Promise<{
  appInfo: GitHubAppInfo;
  installations: GitHubInstallationSummary[];
}> {
  const jwt = createConfiguredAppJwt();

  const [appRes, instRes] = await Promise.all([
    fetchGitHubApi<{
      id: number;
      slug: string;
      name: string;
      html_url: string;
      description: string | null;
      installations_count?: number;
      owner?: { login?: string };
    }>(jwt, '/app'),
    fetchGitHubApi<
      Array<{
        id: number;
        repository_selection: string;
        target_type: string;
        html_url: string;
        suspended_at: string | null;
        account?: { login?: string; type?: string; avatar_url?: string };
      }>
    >(jwt, '/app/installations?per_page=50'),
  ]);

  if (!appRes.ok || !appRes.data) {
    throw new Error(appRes.errorText || 'Failed to authenticate GitHub App JWT with GitHub API.');
  }

  const installations: GitHubInstallationSummary[] =
    instRes.ok && Array.isArray(instRes.data)
      ? instRes.data.map((inst) => ({
          id: inst.id,
          accountLogin: inst.account?.login || 'unknown',
          accountType: inst.account?.type || 'User',
          avatarUrl: inst.account?.avatar_url || '',
          htmlUrl: inst.html_url || '',
          repositorySelection: inst.repository_selection || 'selected',
          targetType: inst.target_type || 'User',
          suspendedAt: inst.suspended_at || null,
        }))
      : [];

  return {
    appInfo: {
      id: appRes.data.id,
      slug: appRes.data.slug,
      name: appRes.data.name,
      ownerLogin: appRes.data.owner?.login || '',
      htmlUrl: appRes.data.html_url,
      description: appRes.data.description,
      installationsCount: appRes.data.installations_count ?? installations.length,
    },
    installations,
  };
}

export async function getInstallationAccessToken(installationId: string): Promise<string> {
  if (!isSafeInstallationId(installationId)) {
    throw new Error('Invalid GitHub App installation ID.');
  }

  const now = Date.now();
  const cached = installationTokenCache.get(installationId);
  if (cached && cached.expiresAtMs - TOKEN_REFRESH_BUFFER_MS > now) {
    return cached.token;
  }

  const jwt = createConfiguredAppJwt();
  const res = await fetchGitHubApi<{ token?: string; expires_at?: string }>(
    jwt,
    `/app/installations/${installationId}/access_tokens`,
    { method: 'POST' }
  );

  if (!res.ok || !res.data?.token) {
    throw new Error(res.errorText || 'Failed to mint GitHub App installation access token.');
  }

  const parsedExpiry = res.data.expires_at ? Date.parse(res.data.expires_at) : NaN;
  const expiresAtMs = Number.isFinite(parsedExpiry) ? parsedExpiry : now + 55 * 60 * 1000;

  // Prune stale tokens and keep bounded map
  for (const [k, v] of installationTokenCache.entries()) {
    if (v.expiresAtMs <= now) installationTokenCache.delete(k);
  }
  while (installationTokenCache.size >= MAX_CACHED_TOKENS) {
    const oldest = installationTokenCache.keys().next().value;
    if (!oldest) break;
    installationTokenCache.delete(oldest);
  }

  installationTokenCache.set(installationId, {
    token: res.data.token,
    expiresAtMs,
  });

  return res.data.token;
}

export function renderGitHubAppSetupHtml(installationId: string | null): string {
  const safeId = installationId && isSafeInstallationId(installationId) ? installationId : '';
  const payload = JSON.stringify({
    type: 'GITHUB_APP_INSTALLED',
    installationId: safeId,
  }).replace(/</g, '\\u003c');

  return `<!doctype html>
<html>
  <head><meta charset="utf-8" /><title>GitHub App Setup Complete</title></head>
  <body style="font-family: system-ui, -apple-system, sans-serif; padding: 24px; color: #0f172a;">
    <script>
      (function () {
        var msg = ${payload};
        if (window.opener) {
          window.opener.postMessage(msg, window.location.origin);
          window.close();
        } else {
          window.location.href = '/';
        }
      })();
    </script>
    <p>GitHub App setup complete. Returning to Burn Noticer Gov...</p>
  </body>
</html>`;
}
