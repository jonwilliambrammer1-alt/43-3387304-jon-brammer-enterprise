import { AgencyBurnNoticeRecord, AgencyPartner, BurnNoticeIssuer } from '../types';
import {
  buildAgencyTrackingMatrix,
  formatAgencyBurnNoticeMarkdown,
  formatAllAgencyTrackerCsv,
} from './agencyBurnNotice';

export interface GitHubRepoSummary {
  id: number;
  name: string;
  fullName: string;
  owner: string;
  isPrivate: boolean;
  defaultBranch: string;
  htmlUrl: string;
  description: string | null;
  updatedAt: string;
  permissions?: { push?: boolean };
}

export interface GitHubCommitSummary {
  sha: string;
  shortSha: string;
  message: string;
  author: string;
  date: string;
  htmlUrl: string;
}

export interface GitHubWorkflowRunSummary {
  id: number;
  name: string;
  status: string;
  conclusion: string | null;
  branch: string;
  event: string;
  htmlUrl: string;
  createdAt: string;
}

export interface GitHubIssueSummary {
  number: number;
  title: string;
  state: string;
  labels: string[];
  htmlUrl: string;
  createdAt: string;
  author: string;
}

export function isTrustedOAuthOrigin(origin: string): boolean {
  if (typeof window === 'undefined') return false;
  return origin === window.location.origin;
}

export function validateRepoFullName(fullName: string): {
  owner: string;
  repo: string;
} | null {
  const parts = fullName.trim().split('/');
  if (parts.length !== 2) return null;
  const [owner, repo] = parts;
  const slugPattern = /^[A-Za-z0-9._-]{1,100}$/;
  if (!owner || !repo) return null;
  if (owner === '.' || owner === '..' || repo === '.' || repo === '..') return null;
  if (!slugPattern.test(owner) || !slugPattern.test(repo)) return null;
  return { owner, repo };
}

export function sanitizeGitHubFileSegment(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .replace(/\.{2,}/g, '-')
    .slice(0, 80);
}

export function buildNoticeRepoPath(noticeCode: string): string {
  const safe = sanitizeGitHubFileSegment(noticeCode) || 'abn-notice';
  return `notices/${safe}-agency-burn-notice.md`;
}

export function buildTrackerCsvRepoPath(todayIso = new Date().toISOString().slice(0, 10)): string {
  const safeDate = sanitizeGitHubFileSegment(todayIso) || 'snapshot';
  return `compliance/all-agency-tracker-${safeDate}.csv`;
}

export function buildAgencyNoticeGitHubPayload(
  notice: AgencyBurnNoticeRecord,
  issuer?: BurnNoticeIssuer
): { path: string; commitMessage: string; content: string } {
  const path = buildNoticeRepoPath(notice.noticeCode);
  const content = formatAgencyBurnNoticeMarkdown(notice, issuer);
  return {
    path,
    commitMessage: `docs(burn-notice): publish ${notice.noticeCode} (${notice.severity})`,
    content,
  };
}

export function buildTrackerSnapshotGitHubPayload(
  agencies: AgencyPartner[],
  notices: AgencyBurnNoticeRecord[],
  todayIso = new Date().toISOString().slice(0, 10)
): { path: string; commitMessage: string; content: string } {
  const rows = buildAgencyTrackingMatrix(agencies, notices, todayIso);
  const content = formatAllAgencyTrackerCsv(rows);
  return {
    path: buildTrackerCsvRepoPath(todayIso),
    commitMessage: `chore(compliance): update all-agency tracker snapshot (${agencies.length} agencies, ${todayIso})`,
    content,
  };
}

export function getWorkflowRunTone(status: string, conclusion: string | null): string {
  if (status !== 'completed') return 'border-blue-200 bg-blue-50 text-blue-800';
  if (conclusion === 'success') return 'border-emerald-200 bg-emerald-50 text-emerald-800';
  if (conclusion === 'failure' || conclusion === 'timed_out') {
    return 'border-red-200 bg-red-50 text-red-800';
  }
  return 'border-amber-200 bg-amber-50 text-amber-800';
}

export const GITHUB_CI_WORKFLOW_PREVIEW = `name: Burn Noticer Gov CI

on:
  push:
    branches: [main]
  pull_request:
    branches: [main]

jobs:
  verify:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 22
          cache: npm
      - run: npm ci
      - run: npm run lint
      - run: npx tsx --test src/utils/*.test.ts
      - run: npm run build`;
