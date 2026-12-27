import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildAgencyNoticeGitHubPayload,
  buildNoticeRepoPath,
  buildTrackerCsvRepoPath,
  buildTrackerSnapshotGitHubPayload,
  getWorkflowRunTone,
  sanitizeGitHubFileSegment,
  validateRepoFullName,
} from './githubIntegration';
import {
  INITIAL_AGENCY_BURN_NOTICES,
  INITIAL_AGENCY_PARTNERS,
} from './agencyBurnNotice';
import { isValidGitHubRepoPath, isValidGitHubSlug } from '../server/githubOAuth';

test('validateRepoFullName accepts valid owner/repo slugs and blocks traversal', () => {
  assert.deepEqual(validateRepoFullName('jonbrammer/burn-noticer-gov'), {
    owner: 'jonbrammer',
    repo: 'burn-noticer-gov',
  });
  assert.equal(validateRepoFullName(''), null);
  assert.equal(validateRepoFullName('only-owner'), null);
  assert.equal(validateRepoFullName('owner/repo/extra'), null);
  assert.equal(validateRepoFullName('../evil'), null);
  assert.equal(validateRepoFullName('owner/..'), null);
});

test('sanitizeGitHubFileSegment and path builders block traversal and unsafe characters', () => {
  assert.equal(sanitizeGitHubFileSegment('ABN-2026-001 / TEST!!'), 'abn-2026-001-test');
  assert.equal(buildNoticeRepoPath('ABN-2026-002'), 'notices/abn-2026-002-agency-burn-notice.md');
  assert.equal(buildTrackerCsvRepoPath('2026-12-27'), 'compliance/all-agency-tracker-2026-12-27.csv');

  assert.equal(isValidGitHubSlug('burn-noticer_gov.v1'), true);
  assert.equal(isValidGitHubSlug('..'), false);
  assert.equal(isValidGitHubSlug('bad/slug'), false);

  assert.equal(isValidGitHubRepoPath('notices/abn-2026-001.md'), true);
  assert.equal(isValidGitHubRepoPath('/leading/slash.md'), false);
  assert.equal(isValidGitHubRepoPath('notices/../secret.env'), false);
  assert.equal(isValidGitHubRepoPath('notices\\windows.md'), false);
});

test('buildAgencyNoticeGitHubPayload and buildTrackerSnapshotGitHubPayload format valid commits', () => {
  const notice = INITIAL_AGENCY_BURN_NOTICES[0];
  assert.ok(notice);
  const payload = buildAgencyNoticeGitHubPayload(notice);
  assert.equal(payload.path, buildNoticeRepoPath(notice.noticeCode));
  assert.match(payload.commitMessage, new RegExp(notice.noticeCode));
  assert.match(payload.content, /PARTNER AGENCY BURN NOTICE/);

  const csvPayload = buildTrackerSnapshotGitHubPayload(
    INITIAL_AGENCY_PARTNERS,
    INITIAL_AGENCY_BURN_NOTICES,
    '2026-12-27'
  );
  assert.equal(csvPayload.path, 'compliance/all-agency-tracker-2026-12-27.csv');
  assert.match(csvPayload.commitMessage, /18 agencies/);
  assert.match(csvPayload.content, /^Acronym,Agency Name,/);
});

test('getWorkflowRunTone maps CI states consistently', () => {
  assert.match(getWorkflowRunTone('in_progress', null), /blue/);
  assert.match(getWorkflowRunTone('completed', 'success'), /emerald/);
  assert.match(getWorkflowRunTone('completed', 'failure'), /red/);
  assert.match(getWorkflowRunTone('completed', 'cancelled'), /amber/);
});
