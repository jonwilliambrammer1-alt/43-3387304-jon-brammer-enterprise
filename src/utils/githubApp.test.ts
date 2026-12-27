import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {
  buildGitHubAppManifest,
  createGitHubAppJwt,
  isSafeInstallationId,
  normalizePemKey,
  recordWebhookEvent,
  summarizeWebhookEvent,
  verifyGitHubWebhookSignature,
  type GitHubWebhookEventSummary,
} from '../server/githubApp';

test('normalizePemKey restores escaped newlines and strips surrounding quotes', () => {
  const escaped = '"-----BEGIN PRIVATE KEY-----\\nABC\\nDEF\\n-----END PRIVATE KEY-----"';
  assert.equal(
    normalizePemKey(escaped),
    '-----BEGIN PRIVATE KEY-----\nABC\nDEF\n-----END PRIVATE KEY-----'
  );
});

test('createGitHubAppJwt signs valid RS256 JWT verified with matching RSA public key', () => {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('rsa', {
    modulusLength: 2048,
    publicKeyEncoding: { type: 'spki', format: 'pem' },
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  });

  const nowSec = 1766832000;
  const token = createGitHubAppJwt('123456', privateKey.replace(/\n/g, '\\n'), nowSec);
  const parts = token.split('.');
  assert.equal(parts.length, 3);

  const header = JSON.parse(Buffer.from(parts[0], 'base64url').toString('utf8'));
  const payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'));
  assert.equal(header.alg, 'RS256');
  assert.equal(header.typ, 'JWT');
  assert.equal(payload.iss, '123456');
  assert.equal(payload.iat, nowSec - 60);
  assert.equal(payload.exp, nowSec + 540);

  const verified = crypto.verify(
    'RSA-SHA256',
    Buffer.from(`${parts[0]}.${parts[1]}`, 'utf8'),
    publicKey,
    Buffer.from(parts[2], 'base64url')
  );
  assert.equal(verified, true);
});

test('createGitHubAppJwt rejects non-numeric app id and invalid PEM key', () => {
  assert.throws(() => createGitHubAppJwt('abc', 'not-a-key'));
  assert.throws(() => createGitHubAppJwt('12345', 'not-a-key'));
});

test('verifyGitHubWebhookSignature accepts valid HMAC-SHA256 and rejects tampering', () => {
  const secret = 'test-webhook-secret-value';
  const rawBody = Buffer.from(JSON.stringify({ action: 'opened', zen: 'Keep it simple' }), 'utf8');
  const sig =
    'sha256=' + crypto.createHmac('sha256', secret).update(rawBody).digest('hex');

  assert.equal(verifyGitHubWebhookSignature(rawBody, sig, secret), true);
  assert.equal(
    verifyGitHubWebhookSignature(Buffer.from('{"tampered":true}', 'utf8'), sig, secret),
    false
  );
  assert.equal(verifyGitHubWebhookSignature(rawBody, sig, 'wrong-secret'), false);
  assert.equal(verifyGitHubWebhookSignature(rawBody, 'sha1=deadbeef', secret), false);
  assert.equal(verifyGitHubWebhookSignature(rawBody, undefined, secret), false);
  assert.equal(verifyGitHubWebhookSignature(rawBody, sig, ''), false);
});

test('isSafeInstallationId permits positive digits only', () => {
  assert.equal(isSafeInstallationId('987654321'), true);
  assert.equal(isSafeInstallationId('123/../../etc'), false);
  assert.equal(isSafeInstallationId(''), false);
  assert.equal(isSafeInstallationId(undefined), false);
});

test('summarizeWebhookEvent and recordWebhookEvent keep bounded safe summaries', () => {
  const evt = summarizeWebhookEvent('issues', 'deliv-001', {
    action: 'opened',
    repository: { full_name: 'jonbrammer/burn-noticer-gov' },
    sender: { login: 'jonbrammer' },
    issue: { number: 42, title: 'Follow up IRS TE/GE receipt' },
  });
  assert.equal(evt.event, 'issues');
  assert.equal(evt.repository, 'jonbrammer/burn-noticer-gov');
  assert.match(evt.summary, /#42 opened/);

  const list: GitHubWebhookEventSummary[] = [];
  for (let i = 0; i < 60; i += 1) {
    recordWebhookEvent({ ...evt, deliveryId: `d-${i}` }, list);
  }
  assert.equal(list.length, 50);
  assert.equal(list[0].deliveryId, 'd-59');
});

test('buildGitHubAppManifest builds official GitHub manifest with exact endpoints and permissions', () => {
  const manifest = buildGitHubAppManifest('https://example.run.app/', 'Burn Noticer Gov') as {
    name: string;
    hook_attributes: { url: string; active: boolean };
    redirect_url: string;
    setup_url: string;
    callback_urls: string[];
    default_permissions: Record<string, string>;
    default_events: string[];
  };
  assert.equal(manifest.name, 'Burn Noticer Gov');
  assert.equal(manifest.hook_attributes.url, 'https://example.run.app/api/github/app/webhook');
  assert.equal(manifest.hook_attributes.active, true);
  assert.equal(manifest.redirect_url, 'https://example.run.app/github/app/setup');
  assert.equal(manifest.setup_url, 'https://example.run.app/github/app/setup');
  assert.deepEqual(manifest.callback_urls, ['https://example.run.app/auth/callback']);
  assert.equal(manifest.default_permissions.contents, 'write');
  assert.equal(manifest.default_permissions.issues, 'write');
  assert.equal(manifest.default_permissions.actions, 'read');
  assert.deepEqual(manifest.default_events, ['push', 'issues', 'workflow_run']);
});
