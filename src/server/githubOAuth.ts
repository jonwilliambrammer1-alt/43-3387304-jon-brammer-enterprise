import crypto from 'node:crypto';

const STATE_TTL_MS = 10 * 60 * 1000; // 10 minutes
const MAX_PENDING_STATES = 1000;
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days
const MAX_SESSIONS = 5000;

export const GITHUB_STATE_COOKIE_NAME = 'oauth_state_nonce';
export const GITHUB_SESSION_COOKIE_NAME = 'oauth_session';

export interface GitHubUserSummary {
  login: string;
  name: string | null;
  avatarUrl: string;
  htmlUrl: string;
}

interface PendingStateEntry {
  nonceHash: string;
  expiresAt: number;
}

interface SessionEntry {
  accessToken: string;
  user: GitHubUserSummary | null;
  expiresAt: number;
}

const globalStore = globalThis as typeof globalThis & {
  __ghOAuthPendingStates?: Map<string, PendingStateEntry>;
  __ghOAuthSessions?: Map<string, SessionEntry>;
};

const pendingStates = (globalStore.__ghOAuthPendingStates ??= new Map());
const sessions = (globalStore.__ghOAuthSessions ??= new Map());

export function getAppUrl(): string {
  const raw = process.env['APP_URL'] || 'http://localhost:3000';
  return raw.replace(/\/+$/, '');
}

export function getExpectedOrigin(): string {
  return new URL(getAppUrl()).origin;
}

export function isAllowedRequestOrigin(originHeader: string | undefined): boolean {
  if (!originHeader) return false;
  try {
    return originHeader === getExpectedOrigin();
  } catch {
    return false;
  }
}

export function getGitHubRedirectUri(callbackPath = '/auth/callback'): string {
  return `${getAppUrl()}${callbackPath}`;
}

export function isGitHubOAuthConfigured(): {
  configured: boolean;
  hasClientId: boolean;
  hasClientSecret: boolean;
} {
  const hasClientId = Boolean(process.env['GITHUB_CLIENT_ID']?.trim());
  const hasClientSecret = Boolean(process.env['GITHUB_CLIENT_SECRET']?.trim());
  return {
    configured: hasClientId && hasClientSecret,
    hasClientId,
    hasClientSecret,
  };
}

export function parseCookieHeader(cookieHeader: string | undefined): Record<string, string> {
  const result: Record<string, string> = {};
  if (!cookieHeader) return result;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const rawValue = part.slice(idx + 1).trim();
    if (!key) continue;
    try {
      result[key] = decodeURIComponent(rawValue);
    } catch {
      result[key] = rawValue;
    }
  }
  return result;
}

function sha256Hex(value: string): string {
  return crypto.createHash('sha256').update(value, 'utf8').digest('hex');
}

export function createOAuthState(): { state: string; nonce: string } {
  const now = Date.now();
  for (const [key, entry] of pendingStates.entries()) {
    if (entry.expiresAt <= now) pendingStates.delete(key);
  }
  while (pendingStates.size >= MAX_PENDING_STATES) {
    const oldestKey = pendingStates.keys().next().value;
    if (!oldestKey) break;
    pendingStates.delete(oldestKey);
  }
  const state = crypto.randomBytes(32).toString('hex');
  const nonce = crypto.randomBytes(32).toString('hex');
  pendingStates.set(state, {
    nonceHash: sha256Hex(nonce),
    expiresAt: now + STATE_TTL_MS,
  });
  return { state, nonce };
}

export function consumeOAuthState(
  incomingState: string | undefined,
  cookieNonce: string | undefined
): boolean {
  if (!incomingState || !cookieNonce) return false;
  const entry = pendingStates.get(incomingState);
  if (!entry) return false;
  pendingStates.delete(incomingState); // Single-use
  if (entry.expiresAt <= Date.now()) return false;

  const expectedBuf = Buffer.from(entry.nonceHash, 'utf8');
  const actualBuf = Buffer.from(sha256Hex(cookieNonce), 'utf8');
  return (
    expectedBuf.length === actualBuf.length &&
    crypto.timingSafeEqual(expectedBuf, actualBuf)
  );
}

export function saveGitHubSession(
  sessionId: string,
  accessToken: string,
  user: GitHubUserSummary | null
): void {
  const now = Date.now();
  for (const [key, entry] of sessions.entries()) {
    if (entry.expiresAt <= now) sessions.delete(key);
  }
  while (sessions.size >= MAX_SESSIONS) {
    const oldestKey = sessions.keys().next().value;
    if (!oldestKey) break;
    sessions.delete(oldestKey);
  }
  sessions.set(sessionId, {
    accessToken,
    user,
    expiresAt: now + SESSION_TTL_MS,
  });
}

export function getGitHubSession(sessionId: string | undefined): SessionEntry | null {
  if (!sessionId) return null;
  const entry = sessions.get(sessionId);
  if (!entry) return null;
  if (entry.expiresAt <= Date.now()) {
    sessions.delete(sessionId);
    return null;
  }
  return entry;
}

export function deleteGitHubSession(sessionId: string | undefined): void {
  if (sessionId) sessions.delete(sessionId);
}

export function renderOAuthCallbackHtml(success: boolean, errorMessage?: string): string {
  const payload = success
    ? { type: 'OAUTH_AUTH_SUCCESS' }
    : { type: 'OAUTH_AUTH_ERROR', error: errorMessage || 'Authentication failed' };
  const safeJson = JSON.stringify(payload).replace(/</g, '\\u003c');
  const statusText = success
    ? 'GitHub connected successfully. This window will close automatically.'
    : 'GitHub authentication failed. You can close this window and try again.';

  return `<!doctype html>
<html>
  <head><meta charset="utf-8" /><title>GitHub OAuth Callback</title></head>
  <body style="font-family: system-ui, -apple-system, sans-serif; padding: 24px; color: #0f172a;">
    <script>
      (function () {
        var msg = ${safeJson};
        if (window.opener) {
          window.opener.postMessage(msg, window.location.origin);
          window.close();
        } else {
          window.location.href = '/';
        }
      })();
    </script>
    <p>${statusText}</p>
  </body>
</html>`;
}

export function isValidGitHubSlug(value: string): boolean {
  return /^[A-Za-z0-9._-]{1,100}$/.test(value) && value !== '.' && value !== '..';
}

export function isValidGitHubRepoPath(filePath: string): boolean {
  if (!filePath || filePath.length > 240) return false;
  if (filePath.startsWith('/') || filePath.endsWith('/') || filePath.includes('\\')) return false;
  if (/[\x00-\x1f\x7f]/.test(filePath)) return false;
  const segments = filePath.split('/');
  return segments.every(
    (seg) =>
      seg.length > 0 &&
      seg !== '.' &&
      seg !== '..' &&
      /^[A-Za-z0-9._-]+$/.test(seg)
  );
}

export async function fetchGitHubApi<T>(
  accessToken: string,
  apiPath: string,
  init: RequestInit = {}
): Promise<{ ok: boolean; status: number; data: T | null; errorText?: string }> {
  const url = `https://api.github.com${apiPath.startsWith('/') ? apiPath : `/${apiPath}`}`;
  const resp = await fetch(url, {
    ...init,
    headers: {
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      Authorization: `Bearer ${accessToken}`,
      'User-Agent': 'BurnNoticerGov-JonBrammerEnterprise/1.0',
      ...(init.headers || {}),
    },
    signal: AbortSignal.timeout(10000),
  });

  if (resp.status === 204) {
    return { ok: true, status: 204, data: null };
  }

  let json: unknown = null;
  const rawText = await resp.text();
  try {
    json = rawText ? JSON.parse(rawText) : null;
  } catch {
    json = null;
  }

  if (!resp.ok) {
    const apiMessage =
      json && typeof json === 'object' && 'message' in json && typeof json.message === 'string'
        ? json.message
        : `GitHub API returned status ${resp.status}.`;
    return { ok: false, status: resp.status, data: null, errorText: apiMessage };
  }

  return { ok: true, status: resp.status, data: json as T };
}
