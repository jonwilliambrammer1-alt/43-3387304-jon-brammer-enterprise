import 'dotenv/config';
import express, { Request, Response } from 'express';
import fs from 'fs';
import path from 'path';
import { createServer as createViteServer } from 'vite';
import { PDFDocument } from 'pdf-lib';
import { loadDecryptedPdfDocument } from './src/server/pdfDecrypt';
import {
  Content,
  FunctionDeclaration,
  GoogleGenAI,
  Part,
  ThinkingLevel,
  Type,
} from '@google/genai';
import {
  BUNDLED_PDF_FILES,
  buildMergedCorpusPromptContext,
  CORPUS_STATS,
  INITIAL_CORPUS_ITEMS,
  searchCorpusRecords,
} from './src/data/mergedCorpus';
import { ALL_IRS_OFFICIAL_FORMS } from './src/data/irsExtensions';
import { buildIcTradecraftPromptBlock } from './src/data/icTradecraftDoctrine';
import {
  buildFemaDoctrinePromptBlock,
  OpenFemaDisasterRecord,
} from './src/data/femaDoctrine';
import {
  buildDojCjisPromptBlock,
  DojPublicRelease,
} from './src/data/dojCjisDoctrine';
import {
  buildFccCommunicationDirectiveBlock,
  buildFccDoctrinePromptBlock,
  FccPublicRelease,
} from './src/data/fccDoctrine';
import {
  ALL_UN_FRAMEWORK_IDS,
  buildUnDraftingPromptBlock,
} from './src/data/unGovernanceStandards';
import { getUnLanguageMeta } from './src/data/unLocalization';
import {
  BroadcastPrecedence,
  EnclaveTelemetryMetadata,
  PqcEncryptedEnvelope,
  SignedBadgeConfirmationReport,
  SignedRotationReport,
  TelemetryOperationalMode,
  UnifiedApiHubSnapshot,
  UnifiedApiServiceEntry,
  UnifiedSynthesisResult,
  UnFrameworkId,
  UnLanguageCode,
} from './src/types';
import {
  quantumEnclave,
  SessionClaims,
  verifyGovGateCredentials,
} from './src/server/quantumEnclave';
import crypto from 'node:crypto';
import {
  consumeOAuthState,
  createOAuthState,
  deleteGitHubSession,
  fetchGitHubApi,
  getGitHubRedirectUri,
  getGitHubSession,
  GITHUB_SESSION_COOKIE_NAME,
  GITHUB_STATE_COOKIE_NAME,
  GitHubUserSummary,
  isAllowedRequestOrigin,
  isGitHubOAuthConfigured,
  isValidGitHubRepoPath,
  isValidGitHubSlug,
  parseCookieHeader,
  renderOAuthCallbackHtml,
  saveGitHubSession,
} from './src/server/githubOAuth';
import {
  buildGitHubAppManifest,
  getGitHubAppConfigStatus,
  getGitHubAppInfoAndInstallations,
  getInstallationAccessToken,
  getRecentWebhookEvents,
  isSafeInstallationId,
  recordWebhookEvent,
  renderGitHubAppSetupHtml,
  summarizeWebhookEvent,
  verifyGitHubWebhookSignature,
} from './src/server/githubApp';

function roundLatencyMs(ms: number): number {
  return Math.max(0.01, Math.round(ms * 100) / 100);
}

function computeEnvelopeTotalBytes(env: PqcEncryptedEnvelope): number {
  const b64Parts = [
    env.ciphertextB64,
    env.mlKemCiphertextB64,
    env.ephemeralX25519PubB64,
    env.mlDsaSignatureB64,
    env.ed25519SignatureB64,
    env.ivB64,
    env.authTagB64,
  ];
  return b64Parts.reduce((sum, part) => {
    if (typeof part !== 'string' || !part) return sum;
    return sum + Buffer.from(part, 'base64').byteLength;
  }, 0);
}

const ASSETS_DIR = path.resolve(process.cwd(), 'public/assets/aistudio');
const DEFAULT_PDF_NAME = 'CP_575_E__1__2fbcd836.pdf';
const PORT = 3000;

interface CombinedPdfCache {
  bytes: Uint8Array;
  base64: string;
  totalPages: number;
  totalFiles: number;
}

let cachedBaseCombinedPdf: CombinedPdfCache | null = null;

let cachedAiClient: GoogleGenAI | null = null;
function getAiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error(
      'GEMINI_API_KEY is not configured. Please add your API key in Settings > Secrets.'
    );
  }
  if (!cachedAiClient) {
    cachedAiClient = new GoogleGenAI({
      apiKey,
      apiVersion: 'v1beta',
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
  }
  return cachedAiClient;
}

function isTransientGeminiError(err: unknown): boolean {
  const status = (err as { status?: number })?.status;
  if (status === 503 || status === 502 || status === 504) return true;
  const msg = (err instanceof Error ? err.message : String(err)).toLowerCase();
  return (
    msg.includes('503') ||
    msg.includes('unavailable') ||
    msg.includes('high demand') ||
    msg.includes('overloaded') ||
    msg.includes('fetch failed') ||
    msg.includes('econnreset') ||
    msg.includes('socket hang up')
  );
}

function isQuotaError(err: unknown): boolean {
  const status = (err as { status?: number })?.status;
  if (status === 429) return true;
  const msg = (err instanceof Error ? err.message : String(err)).toLowerCase();
  return msg.includes('resource_exhausted') || msg.includes('429') || msg.includes('quota');
}

function hasGoogleSearchTool(tools: unknown): boolean {
  return (
    Array.isArray(tools) &&
    tools.some(
      (t) => t && typeof t === 'object' && 'googleSearch' in (t as Record<string, unknown>)
    )
  );
}

function stripGoogleSearchTool(tools: unknown[]): unknown[] {
  return tools.filter(
    (t) => !(t && typeof t === 'object' && 'googleSearch' in (t as Record<string, unknown>))
  );
}

function withTimeout<T>(promise: Promise<T>, timeoutMs: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error(`${label} timed out after ${Math.round(timeoutMs / 1000)}s.`));
    }, timeoutMs);
    promise.then(
      (val) => {
        clearTimeout(timer);
        resolve(val);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      }
    );
  });
}

function isTimeoutError(err: unknown): boolean {
  const msg = (err instanceof Error ? err.message : String(err)).toLowerCase();
  return msg.includes('timed out') || msg.includes('timeout');
}

function getDefaultFallbackModels(model: string | undefined): string[] {
  if (model === 'gemini-4-hydrogen') {
    return ['gemini-3.5-flash-lite'];
  }
  return [];
}

function capThinkingForFallback(
  config: Parameters<GoogleGenAI['models']['generateContent']>[0]['config']
): Parameters<GoogleGenAI['models']['generateContent']>[0]['config'] {
  if (!config) return config;
  const level = config.thinkingConfig?.thinkingLevel;
  if (
    level === ThinkingLevel.HIGH ||
    level === ThinkingLevel.MEDIUM
  ) {
    return {
      ...config,
      thinkingConfig: {
        ...config.thinkingConfig,
        thinkingLevel: ThinkingLevel.LOW,
      },
    };
  }
  return config;
}

async function generateContentWithRetry(
  ai: GoogleGenAI,
  params: Parameters<GoogleGenAI['models']['generateContent']>[0],
  options: {
    timeoutMs?: number;
    primaryTimeoutMs?: number;
    maxRetries?: number;
    fallbackModels?: string[];
    label?: string;
  } = {}
): Promise<{
  response: Awaited<ReturnType<GoogleGenAI['models']['generateContent']>>;
  groundingFallbackNote: string | null;
  usedModel: string;
  modelFallbackNote: string | null;
}> {
  const timeoutMs = options.timeoutMs ?? 60000;
  const maxRetries = options.maxRetries ?? 2;
  const label = options.label ?? 'Gemini request';
  const primaryModel = typeof params.model === 'string' ? params.model : 'gemini-4-hydrogen';
  const fallbacks =
    options.fallbackModels ?? getDefaultFallbackModels(primaryModel);
  const modelChain = [primaryModel, ...fallbacks.filter((m) => m !== primaryModel)];

  let activeParams = params;
  let groundingFallbackNote: string | null = null;
  let lastErr: unknown;

  for (let mIdx = 0; mIdx < modelChain.length; mIdx++) {
    const model = modelChain[mIdx];
    const hasNextModel = mIdx < modelChain.length - 1;
    const isFallback = mIdx > 0;
    const modelTimeoutMs = hasNextModel
      ? Math.min(options.primaryTimeoutMs ?? 15000, timeoutMs)
      : timeoutMs;
    const retriesForModel = hasNextModel ? 1 : maxRetries;

    let modelConfig = activeParams.config;
    if (isFallback && model === 'gemini-3.5-flash-lite') {
      modelConfig = capThinkingForFallback(modelConfig);
    }
    activeParams = { ...activeParams, model, config: modelConfig };

    for (let attempt = 0; attempt <= retriesForModel; attempt++) {
      try {
        const response = await withTimeout(
          ai.models.generateContent(activeParams),
          modelTimeoutMs,
          label
        );
        const modelFallbackNote = isFallback
          ? `Primary model (${primaryModel}) was temporarily unavailable; completed live via ${model}.`
          : null;
        return { response, groundingFallbackNote, usedModel: model, modelFallbackNote };
      } catch (err) {
        lastErr = err;
        const currentTools = activeParams.config?.tools;
        if (
          !groundingFallbackNote &&
          hasGoogleSearchTool(currentTools) &&
          isQuotaError(err)
        ) {
          const remainingTools = stripGoogleSearchTool(currentTools as unknown[]);
          const nextConfig = { ...(activeParams.config ?? {}) };
          if (remainingTools.length > 0) {
            nextConfig.tools = remainingTools as typeof nextConfig.tools;
          } else {
            delete nextConfig.tools;
          }
          if ('toolConfig' in nextConfig && remainingTools.length === 0) {
            delete nextConfig.toolConfig;
          }
          activeParams = { ...activeParams, config: nextConfig };
          groundingFallbackNote =
            'Web Search Grounding quota reached (HTTP 429); completed using combined Master PDF and live OpenFEMA/DOJ/FCC tools.';
          continue;
        }

        const retryable = isTransientGeminiError(err);
        const timedOut = isTimeoutError(err);

        if (attempt < retriesForModel && retryable) {
          const delayMs = 450 * Math.pow(2, attempt);
          await new Promise((resolve) => setTimeout(resolve, delayMs));
          continue;
        }

        if (hasNextModel && (retryable || timedOut)) {
          break;
        }

        throw err;
      }
    }
  }

  throw lastErr instanceof Error
    ? lastErr
    : new Error(`${label} failed after retries.`);
}

let cachedDecisionsClient: GoogleGenAI | null = null;
function getDecisionsClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error(
      'GEMINI_API_KEY is not configured. Please add your API key in Settings > Secrets.'
    );
  }
  if (!cachedDecisionsClient) {
    cachedDecisionsClient = new GoogleGenAI({
      apiKey,
      apiVersion: 'v1beta',
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
  }
  return cachedDecisionsClient;
}

let cachedTtsClient: GoogleGenAI | null = null;
function getTtsClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error(
      'GEMINI_API_KEY is not configured. Please add your API key in Settings > Secrets.'
    );
  }
  if (!cachedTtsClient) {
    cachedTtsClient = new GoogleGenAI({
      apiKey,
      apiVersion: 'v1beta',
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
  }
  return cachedTtsClient;
}

function requireEnclaveAuth(req: Request, res: Response): SessionClaims | null {
  const claims = quantumEnclave.verifySessionToken(req.headers.authorization);
  if (!claims) {
    res.status(401).json({
      error:
        'Government enclave session token is missing, invalid, or expired. Verify Government-Only Access to obtain a signed enclave token.',
    });
    return null;
  }
  return claims;
}

function readBundledPdfBytes(fileName: string): Uint8Array | null {
  const safeName = path.basename(fileName);
  const absPath = path.join(ASSETS_DIR, safeName);
  if (!absPath.startsWith(ASSETS_DIR + path.sep) || !fs.existsSync(absPath)) {
    return null;
  }
  return fs.readFileSync(absPath);
}

async function buildCombinedPdf(
  extraPdfsBase64: string[] = []
): Promise<CombinedPdfCache> {
  if (extraPdfsBase64.length === 0 && cachedBaseCombinedPdf) {
    return cachedBaseCombinedPdf;
  }

  const mergedDoc = await PDFDocument.create();
  mergedDoc.setTitle('JON BRAMMER ENTERPRISE GOVERNMENT — Combined Intelligence Corpus');
  mergedDoc.setAuthor('JON WILLIAM BRAMMER');
  mergedDoc.setSubject('IRS CP575E + Edovo + CypherWorx Combined Master PDF');

  let mergedFileCount = 0;

  for (const fileMeta of BUNDLED_PDF_FILES) {
    const fileBytes = readBundledPdfBytes(fileMeta.fileName);
    if (!fileBytes) continue;
    const srcDoc = await loadDecryptedPdfDocument(fileBytes);
    const indices = srcDoc.getPageIndices();
    const copiedPages = await mergedDoc.copyPages(srcDoc, indices);
    for (const page of copiedPages) {
      mergedDoc.addPage(page);
    }
    mergedFileCount++;
  }

  for (const rawBase64 of extraPdfsBase64) {
    if (!rawBase64 || typeof rawBase64 !== 'string') continue;
    const cleaned = rawBase64.includes(',') ? rawBase64.split(',')[1] : rawBase64;
    const buf = Buffer.from(cleaned, 'base64');
    const srcDoc = await loadDecryptedPdfDocument(buf);
    const indices = srcDoc.getPageIndices();
    const copiedPages = await mergedDoc.copyPages(srcDoc, indices);
    for (const page of copiedPages) {
      mergedDoc.addPage(page);
    }
    mergedFileCount++;
  }

  const bytes = await mergedDoc.save();
  const base64 = Buffer.from(bytes).toString('base64');
  const result: CombinedPdfCache = {
    bytes,
    base64,
    totalPages: mergedDoc.getPageCount(),
    totalFiles: mergedFileCount,
  };

  if (extraPdfsBase64.length === 0) {
    cachedBaseCombinedPdf = result;
  }

  return result;
}

function resolvePdfBase64(
  pdfBase64?: string,
  activeFileName?: string,
  useDefaultPdf?: boolean
): string {
  if (pdfBase64 && typeof pdfBase64 === 'string' && pdfBase64.trim().length > 0) {
    return pdfBase64.includes(',') ? pdfBase64.split(',')[1] : pdfBase64;
  }
  if (activeFileName && typeof activeFileName === 'string') {
    const bundled = readBundledPdfBytes(activeFileName);
    if (bundled) return Buffer.from(bundled).toString('base64');
  }
  if (useDefaultPdf !== false) {
    const fallback = readBundledPdfBytes(DEFAULT_PDF_NAME);
    if (fallback) return Buffer.from(fallback).toString('base64');
  }
  throw new Error('Requested PDF payload could not be located.');
}

function formatPdfBuildError(err: unknown): { status: number; message: string } {
  const rawMessage = err instanceof Error ? err.message : String(err);
  const lower = rawMessage.toLowerCase();
  if (
    lower.includes('no pdf header') ||
    lower.includes('invalid') ||
    lower.includes('failed to parse') ||
    lower.includes('encrypted')
  ) {
    return {
      status: 400,
      message: 'One or more uploaded PDF payloads could not be parsed as a valid PDF.',
    };
  }
  return {
    status: 500,
    message: rawMessage || 'Unexpected error building combined PDF document.',
  };
}

function extractReadableErrorMessage(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err);
  const trimmed = raw.trim();
  if (trimmed.startsWith('{') && trimmed.endsWith('}')) {
    try {
      const parsed = JSON.parse(trimmed) as { error?: { message?: string } | string; message?: string };
      if (typeof parsed?.error === 'object' && parsed.error?.message) {
        return parsed.error.message;
      }
      if (typeof parsed?.error === 'string' && parsed.error) {
        return parsed.error;
      }
      if (typeof parsed?.message === 'string' && parsed.message) {
        return parsed.message;
      }
    } catch {
      // Fall through to raw message
    }
  }
  return raw;
}

function formatGeminiError(err: unknown): { status: number; message: string } {
  const rawMessage = extractReadableErrorMessage(err);
  const lower = rawMessage.toLowerCase();

  if (lower.includes('api_key_invalid') || lower.includes('permission_denied') || lower.includes('403')) {
    return {
      status: 403,
      message:
        'The Gemini API key was rejected or lacks permission. Please verify your key in the Settings > Secrets panel.',
    };
  }
  if (lower.includes('resource_exhausted') || lower.includes('429')) {
    return {
      status: 429,
      message:
        'Gemini API quota limit reached. Please retry shortly or check your billing tier in Settings > Secrets.',
    };
  }
  if (
    lower.includes('invalid_argument') ||
    lower.includes('payload size') ||
    lower.includes('request payload') ||
    lower.includes('too large')
  ) {
    return {
      status: 400,
      message:
        'The attached PDF payload exceeds the AI request limit. Try removing extra uploaded PDFs or testing an individual file.',
    };
  }
  if (lower.includes('not_found') || lower.includes('404')) {
    return {
      status: 404,
      message: 'Requested Gemini model endpoint was not found. Please verify model availability.',
    };
  }
  if (lower.includes('timed out') || lower.includes('timeout') || lower.includes('aborted')) {
    return {
      status: 504,
      message: 'The Gemini request timed out while waiting for a response. Please retry.',
    };
  }
  if (
    lower.includes('503') ||
    lower.includes('unavailable') ||
    lower.includes('high demand') ||
    lower.includes('overloaded')
  ) {
    return {
      status: 503,
      message:
        'Gemini is temporarily experiencing high demand. Please retry in a few seconds.',
    };
  }
  return {
    status: 500,
    message: rawMessage || 'Unexpected error communicating with Gemini.',
  };
}

async function fetchOpenFemaDisasters(
  state?: string,
  incidentType?: string,
  limit = 6
): Promise<{
  sourceUrl: string;
  records: OpenFemaDisasterRecord[];
}> {
  const safeLimit = Math.min(Math.max(Number(limit) || 6, 1), 15);
  const cleanState =
    typeof state === 'string' ? state.trim().toUpperCase().replace(/[^A-Z]/g, '') : 'TX';
  const cleanIncident =
    typeof incidentType === 'string'
      ? incidentType.trim().replace(/[^a-zA-Z0-9\s()-]/g, '')
      : '';

  const filters: string[] = [];
  if (cleanState && cleanState !== 'ALL' && cleanState.length === 2) {
    filters.push(`state eq '${cleanState}'`);
  }
  if (cleanIncident) {
    filters.push(`contains(incidentType,'${cleanIncident}')`);
  }

  const params = new URLSearchParams({
    $orderby: 'declarationDate desc',
    $top: String(safeLimit),
    $select:
      'femaDeclarationString,disasterNumber,state,declarationType,declarationDate,incidentType,declarationTitle,designatedArea,region,paProgramDeclared,iaProgramDeclared,hmProgramDeclared',
  });
  if (filters.length > 0) {
    params.set('$filter', filters.join(' and '));
  }

  const sourceUrl = `https://www.fema.gov/api/open/v2/DisasterDeclarationsSummaries?${params.toString()}`;
  const resp = await fetch(sourceUrl, {
    headers: { Accept: 'application/json', 'User-Agent': 'aistudio-build' },
    signal: AbortSignal.timeout(7000),
  });

  if (!resp.ok) {
    throw new Error(`OpenFEMA API returned status ${resp.status}.`);
  }

  const payload = (await resp.json()) as {
    DisasterDeclarationsSummaries?: OpenFemaDisasterRecord[];
  };
  const records = Array.isArray(payload.DisasterDeclarationsSummaries)
    ? payload.DisasterDeclarationsSummaries
    : [];

  return { sourceUrl, records };
}

function stripHtmlTags(raw: string): string {
  return raw
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

async function fetchDojPublicReleases(
  keyword?: string,
  limit = 6
): Promise<{
  sourceUrl: string;
  records: DojPublicRelease[];
}> {
  const safeLimit = Math.min(Math.max(Number(limit) || 6, 1), 15);
  const sourceUrl =
    'https://www.justice.gov/api/v1/press_releases.json?pagesize=25&sort=date&direction=DESC';

  const resp = await fetch(sourceUrl, {
    headers: { Accept: 'application/json', 'User-Agent': 'aistudio-build' },
    signal: AbortSignal.timeout(7000),
  });

  if (!resp.ok) {
    throw new Error(`DOJ Open Data API returned status ${resp.status}.`);
  }

  const payload = (await resp.json()) as {
    results?: Array<{
      title?: string;
      date?: string | number;
      url?: string;
      body?: string;
      component?: Array<{ name?: string }>;
    }>;
  };

  const rawResults = Array.isArray(payload.results) ? payload.results : [];
  const mapped: DojPublicRelease[] = rawResults.map((item) => {
    const epochSec = Number(item.date);
    const isoDate =
      Number.isFinite(epochSec) && epochSec > 0
        ? new Date(epochSec * 1000).toISOString().slice(0, 10)
        : '';
    const components = Array.isArray(item.component)
      ? item.component
          .map((c) => (typeof c?.name === 'string' ? c.name.trim() : ''))
          .filter(Boolean)
      : [];
    const plainBody = typeof item.body === 'string' ? stripHtmlTags(item.body) : '';
    const excerpt =
      plainBody.length > 220 ? `${plainBody.slice(0, 217).trim()}...` : plainBody;

    return {
      title: typeof item.title === 'string' ? item.title.trim() : 'DOJ Release',
      date: isoDate,
      url: typeof item.url === 'string' ? item.url : 'https://www.justice.gov/news',
      components,
      excerpt,
    };
  });

  const cleanKeyword = typeof keyword === 'string' ? keyword.trim().toLowerCase() : '';
  const filtered = cleanKeyword
    ? mapped.filter(
        (rec) =>
          rec.title.toLowerCase().includes(cleanKeyword) ||
          rec.excerpt.toLowerCase().includes(cleanKeyword) ||
          rec.components.some((c) => c.toLowerCase().includes(cleanKeyword))
      )
    : mapped;

  return {
    sourceUrl,
    records: filtered.slice(0, safeLimit),
  };
}

async function fetchFccPublicReleases(
  keyword?: string,
  limit = 6
): Promise<{
  sourceUrl: string;
  records: FccPublicRelease[];
}> {
  const safeLimit = Math.min(Math.max(Number(limit) || 6, 1), 15);
  const params = new URLSearchParams({
    per_page: String(safeLimit),
    order: 'newest',
  });
  params.append('conditions[agencies][]', 'federal-communications-commission');
  const cleanKeyword = typeof keyword === 'string' ? keyword.trim().slice(0, 80) : '';
  if (cleanKeyword) {
    params.set('conditions[term]', cleanKeyword);
  }
  const sourceUrl = `https://www.federalregister.gov/api/v1/documents.json?${params.toString()}`;

  const resp = await fetch(sourceUrl, {
    headers: { Accept: 'application/json', 'User-Agent': 'aistudio-build' },
    signal: AbortSignal.timeout(7000),
  });

  if (!resp.ok) {
    throw new Error(`FCC Federal Register API returned status ${resp.status}.`);
  }

  const payload = (await resp.json()) as {
    results?: Array<{
      document_number?: string;
      title?: string;
      type?: string;
      publication_date?: string;
      html_url?: string;
      pdf_url?: string | null;
      abstract?: string | null;
      excerpts?: string | null;
    }>;
  };

  const rawResults = Array.isArray(payload.results) ? payload.results : [];
  const records: FccPublicRelease[] = rawResults.slice(0, safeLimit).map((item) => {
    const rawAbstract =
      typeof item.abstract === 'string' && item.abstract.trim()
        ? item.abstract
        : typeof item.excerpts === 'string'
        ? stripHtmlTags(item.excerpts)
        : '';
    const cleanAbstract =
      rawAbstract.length > 260 ? `${rawAbstract.slice(0, 257).trim()}...` : rawAbstract;

    return {
      documentNumber:
        typeof item.document_number === 'string' ? item.document_number : 'FCC-NOTICE',
      title: typeof item.title === 'string' ? item.title.trim() : 'FCC Federal Register Notice',
      type: typeof item.type === 'string' ? item.type : 'Notice',
      publicationDate:
        typeof item.publication_date === 'string' ? item.publication_date : '',
      url:
        typeof item.html_url === 'string'
          ? item.html_url
          : 'https://www.federalregister.gov/agencies/federal-communications-commission',
      pdfUrl: typeof item.pdf_url === 'string' ? item.pdf_url : null,
      abstract: cleanAbstract,
    };
  });

  return { sourceUrl, records };
}

const analysisSchema = {
  type: Type.OBJECT,
  properties: {
    documentTitle: { type: Type.STRING },
    issuingAuthority: { type: Type.STRING },
    noticeCode: { type: Type.STRING },
    noticeDate: { type: Type.STRING },
    entityName: { type: Type.STRING },
    entityType: { type: Type.STRING },
    careOf: { type: Type.STRING },
    mailingAddress: { type: Type.STRING },
    primaryIdentifierLabel: { type: Type.STRING },
    primaryIdentifierValue: { type: Type.STRING },
    secondaryIdentifierLabel: { type: Type.STRING },
    secondaryIdentifierValue: { type: Type.STRING },
    executiveSummary: { type: Type.STRING },
    extractedFields: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          label: { type: Type.STRING },
          value: { type: Type.STRING },
          category: { type: Type.STRING },
          isMonospace: { type: Type.BOOLEAN },
        },
        required: ['label', 'value', 'category'],
      },
    },
    keyObligations: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
    },
    referencedForms: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          code: { type: Type.STRING },
          title: { type: Type.STRING },
          purpose: { type: Type.STRING },
          urgency: { type: Type.STRING },
        },
        required: ['code', 'title', 'purpose', 'urgency'],
      },
    },
    riskFlags: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          title: { type: Type.STRING },
          severity: { type: Type.STRING },
          detail: { type: Type.STRING },
        },
        required: ['title', 'severity', 'detail'],
      },
    },
    suggestedQuestions: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
    },
  },
  required: [
    'documentTitle',
    'issuingAuthority',
    'noticeCode',
    'noticeDate',
    'entityName',
    'entityType',
    'careOf',
    'mailingAddress',
    'primaryIdentifierLabel',
    'primaryIdentifierValue',
    'secondaryIdentifierLabel',
    'secondaryIdentifierValue',
    'executiveSummary',
    'extractedFields',
    'keyObligations',
    'referencedForms',
    'riskFlags',
    'suggestedQuestions',
  ],
};

const roadmapSchema = {
  type: Type.ARRAY,
  items: {
    type: Type.OBJECT,
    properties: {
      id: { type: Type.STRING },
      stepNumber: { type: Type.INTEGER },
      title: { type: Type.STRING },
      category: { type: Type.STRING },
      priority: { type: Type.STRING },
      timingWindow: { type: Type.STRING },
      formOrReference: { type: Type.STRING },
      actionSummary: { type: Type.STRING },
      verificationCriteria: { type: Type.STRING },
    },
    required: [
      'id',
      'stepNumber',
      'title',
      'category',
      'priority',
      'timingWindow',
      'formOrReference',
      'actionSummary',
      'verificationCriteria',
    ],
  },
};

const neuralCommSchema = {
  type: Type.OBJECT,
  properties: {
    dispatchId: { type: Type.STRING },
    classificationBanner: { type: Type.STRING },
    subject: { type: Type.STRING },
    executiveBrief: { type: Type.STRING },
    fullMarkdown: { type: Type.STRING },
    citedCredentialCodes: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
    },
  },
  required: [
    'dispatchId',
    'classificationBanner',
    'subject',
    'executiveBrief',
    'fullMarkdown',
    'citedCredentialCodes',
  ],
};

const intelligenceTools: FunctionDeclaration[] = [
  {
    name: 'query_corpus_records',
    description:
      `Search the combined ${CORPUS_STATS.totalFiles}-PDF (${CORPUS_STATS.totalPages}-page) knowledge ledger by keyword, domain, certificate code, issuer (IRS, Edovo, CypherWorx), or completion status to verify exact records, clock hours, CEUs, and dates.`,
    parameters: {
      type: Type.OBJECT,
      properties: {
        query: {
          type: Type.STRING,
          description: 'Search term such as "ICS", "Python", "Needs Improvement", "RAKK7UK", or "CP575E".',
        },
      },
      required: ['query'],
    },
  },
  {
    name: 'record_directive',
    description:
      'Add a concrete, actionable strategic directive to the AI working memory board whenever the analysis reveals an essential obligation, compliance action, or operational priority.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        title: { type: Type.STRING, description: 'Short imperative title of the directive.' },
        priority: {
          type: Type.STRING,
          description: 'Must be one of: "critical", "high", "standard".',
        },
        category: {
          type: Type.STRING,
          description: 'Domain such as "Tax Compliance", "Security", "Command Operations", or "Credentials".',
        },
        rationale: {
          type: Type.STRING,
          description: 'Concise explanation grounded in the combined PDF records.',
        },
        sourceCitations: {
          type: Type.STRING,
          description: 'Cited PDFs, form numbers, or certificate codes supporting this directive.',
        },
      },
      required: ['title', 'priority', 'category', 'rationale', 'sourceCitations'],
    },
  },
  {
    name: 'log_decision_verdict',
    description:
      'Record a structured Go / Conditional / No-Go readiness verdict when evaluating an opportunity, grant, contract, compliance move, or operational scenario.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        scenario: { type: Type.STRING, description: 'The evaluated scenario or proposal.' },
        verdict: {
          type: Type.STRING,
          description: 'Must be one of: "GO", "CONDITIONAL", "NO-GO".',
        },
        confidenceLevel: {
          type: Type.STRING,
          description: 'Public ICD 203 analytic confidence level based on source corroboration: "High", "Moderate", or "Low".',
        },
        keyAssumptions: {
          type: Type.STRING,
          description: 'Explicit underlying assumptions or external conditions that could alter this judgment.',
        },
        authorityBasis: {
          type: Type.STRING,
          description: 'Which combined entity credentials, EIN status, or certificates authorize or support this.',
        },
        gaps: {
          type: Type.STRING,
          description: 'Any missing filings, incomplete modules, or compliance prerequisites.',
        },
        nextStep: {
          type: Type.STRING,
          description: 'Single concrete immediate step to execute.',
        },
      },
      required: ['scenario', 'verdict', 'confidenceLevel', 'keyAssumptions', 'authorityBasis', 'gaps', 'nextStep'],
    },
  },
  {
    name: 'publish_artifact',
    description:
      'Generate and publish a formal, complete Markdown institutional artifact (charter, SOP, capability brief, IRS letter, policy, or proposal) into the AI Artifact Store.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        title: { type: Type.STRING, description: 'Clear document title.' },
        artifactType: {
          type: Type.STRING,
          description: 'Type such as "Operating Charter", "SOP", "Capability Dossier", "Regulatory Letter", or "Security Policy".',
        },
        content: {
          type: Type.STRING,
          description: 'Full Markdown content of the artifact grounded in exact EIN, address, and certificate records.',
        },
      },
      required: ['title', 'artifactType', 'content'],
    },
  },
  {
    name: 'query_openfema_disasters',
    description:
      'Query the live public OpenFEMA v2 DisasterDeclarationsSummaries API (fema.gov/api/open/v2) for recent federal disaster declarations, designated counties, incident types, and PA/IA/HM program flags by U.S. state (e.g., "TX") or nationwide ("ALL").',
    parameters: {
      type: Type.OBJECT,
      properties: {
        state: {
          type: Type.STRING,
          description: 'Two-letter U.S. state code (default "TX") or "ALL" for nationwide.',
        },
        incidentType: {
          type: Type.STRING,
          description: 'Optional incident filter such as "Fire", "Flood", "Hurricane", or "Severe Storm".',
        },
        limit: {
          type: Type.INTEGER,
          description: 'Number of recent declarations to fetch (1 to 15, default 8).',
        },
      },
      required: [],
    },
  },
  {
    name: 'query_doj_public_releases',
    description:
      'Query the live public U.S. Department of Justice Open Data API (justice.gov/api/v1/press_releases.json) for recent DOJ press releases, cyber actions, civil rights announcements, and grant updates, optionally filtered by keyword.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        keyword: {
          type: Type.STRING,
          description:
            'Optional keyword filter such as "Texas", "cyber", "grant", "corrections", or "fraud".',
        },
        limit: {
          type: Type.INTEGER,
          description: 'Number of recent releases to return (1 to 15, default 6).',
        },
      },
      required: [],
    },
  },
  {
    name: 'query_fcc_public_releases',
    description:
      'Query live public Federal Communications Commission (FCC) rules, proposed rules, and notices via the official Federal Register API (federalregister.gov/api/v1/documents.json) to track spectrum, emergency alerting (EAS/WEA), broadband, accessibility, and communications rulemaking.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        keyword: {
          type: Type.STRING,
          description:
            'Optional keyword filter such as "spectrum", "EAS", "WEA", "broadband", "robocall", or "accessibility".',
        },
        limit: {
          type: Type.INTEGER,
          description: 'Number of recent FCC documents to return (1 to 15, default 6).',
        },
      },
      required: [],
    },
  },
];

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);

  // Raw-body GitHub App webhook verification (mounted before express.json so HMAC matches exact bytes)
  app.post(
    '/api/github/app/webhook',
    express.raw({ type: 'application/json', limit: '2mb' }),
    (req: Request, res: Response) => {
      const secret = process.env['GITHUB_APP_WEBHOOK_SECRET']?.trim() || '';
      if (!secret) {
        res.status(503).json({ error: 'GITHUB_APP_WEBHOOK_SECRET is not configured.' });
        return;
      }
      const rawBody = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
      const signature =
        typeof req.headers['x-hub-signature-256'] === 'string'
          ? req.headers['x-hub-signature-256']
          : undefined;

      if (!verifyGitHubWebhookSignature(rawBody, signature, secret)) {
        res.status(401).json({ error: 'Invalid webhook signature.' });
        return;
      }

      let payload: Record<string, unknown> = {};
      try {
        const parsed = JSON.parse(rawBody.toString('utf8'));
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          payload = parsed as Record<string, unknown>;
        }
      } catch {
        res.status(400).json({ error: 'Malformed JSON webhook payload.' });
        return;
      }

      const eventName =
        typeof req.headers['x-github-event'] === 'string' ? req.headers['x-github-event'] : 'unknown';
      const deliveryId =
        typeof req.headers['x-github-delivery'] === 'string'
          ? req.headers['x-github-delivery']
          : crypto.randomUUID();

      const summary = summarizeWebhookEvent(eventName, deliveryId, payload);
      recordWebhookEvent(summary);
      res.status(200).json({
        ok: true,
        deliveryId: summary.deliveryId,
        event: summary.event,
      });
    }
  );

  app.use(express.json({ limit: '25mb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ ok: true });
  });

  const GITHUB_BASE_COOKIE_OPTIONS = {
    httpOnly: true,
    secure: true,
    sameSite: 'none' as const,
    path: '/',
  };

  const GITHUB_STATE_COOKIE_OPTIONS = {
    httpOnly: true,
    secure: true,
    sameSite: 'none' as const,
    path: '/auth/callback',
  };

  const getGitHubSessionFromReq = (req: Request) => {
    const cookies = parseCookieHeader(req.headers.cookie);
    const sid = cookies[GITHUB_SESSION_COOKIE_NAME];
    return { sid, session: getGitHubSession(sid) };
  };

  // GitHub OAuth configuration status (never returns secrets)
  app.get('/api/auth/github/config', (_req: Request, res: Response) => {
    const cfg = isGitHubOAuthConfigured();
    res.json({
      ...cfg,
      redirectUri: getGitHubRedirectUri('/auth/callback'),
    });
  });

  // 1. Return GitHub's authorize URL and set browser-bound state nonce cookie
  app.get('/api/auth/url', (_req: Request, res: Response) => {
    const clientId = process.env['GITHUB_CLIENT_ID']?.trim();
    if (!clientId) {
      res.status(500).json({
        error: 'GITHUB_CLIENT_ID is not configured in Settings > Secrets.',
      });
      return;
    }

    const { state, nonce } = createOAuthState();
    res.cookie(GITHUB_STATE_COOKIE_NAME, nonce, {
      ...GITHUB_STATE_COOKIE_OPTIONS,
      maxAge: 10 * 60 * 1000,
    });

    const params = new URLSearchParams({
      client_id: clientId,
      redirect_uri: getGitHubRedirectUri('/auth/callback'),
      response_type: 'code',
      scope: 'repo read:user',
      state,
    });
    res.json({ url: `https://github.com/login/oauth/authorize?${params.toString()}` });
  });

  // 2. OAuth Callback handler (both with and without trailing slash)
  app.get(['/auth/callback', '/auth/callback/'], async (req: Request, res: Response) => {
    const error = typeof req.query['error'] === 'string' ? req.query['error'] : undefined;
    const code = typeof req.query['code'] === 'string' ? req.query['code'] : undefined;
    const state = typeof req.query['state'] === 'string' ? req.query['state'] : undefined;
    const cookies = parseCookieHeader(req.headers.cookie);
    const stateNonce = cookies[GITHUB_STATE_COOKIE_NAME];

    res.clearCookie(GITHUB_STATE_COOKIE_NAME, GITHUB_STATE_COOKIE_OPTIONS);

    if (error || !code || !consumeOAuthState(state, stateNonce)) {
      res
        .status(400)
        .type('html')
        .send(renderOAuthCallbackHtml(false, error || 'Invalid or expired OAuth state'));
      return;
    }

    try {
      const tokenResp = await fetch('https://github.com/login/oauth/access_token', {
        method: 'POST',
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: new URLSearchParams({
          grant_type: 'authorization_code',
          client_id: process.env['GITHUB_CLIENT_ID'] || '',
          client_secret: process.env['GITHUB_CLIENT_SECRET'] || '',
          code,
          redirect_uri: getGitHubRedirectUri('/auth/callback'),
        }),
        signal: AbortSignal.timeout(10000),
      });

      const tokenData = (await tokenResp.json()) as {
        access_token?: string;
        error?: string;
        error_description?: string;
      };
      if (!tokenResp.ok || !tokenData.access_token) {
        throw new Error(tokenData.error_description || tokenData.error || 'Token exchange failed');
      }

      let user: GitHubUserSummary | null = null;
      const userRes = await fetchGitHubApi<{
        login: string;
        name: string | null;
        avatar_url: string;
        html_url: string;
      }>(tokenData.access_token, '/user');
      if (userRes.ok && userRes.data) {
        user = {
          login: userRes.data.login,
          name: userRes.data.name,
          avatarUrl: userRes.data.avatar_url,
          htmlUrl: userRes.data.html_url,
        };
      }

      const sessionId = crypto.randomBytes(32).toString('hex');
      saveGitHubSession(sessionId, tokenData.access_token, user);
      res.cookie(GITHUB_SESSION_COOKIE_NAME, sessionId, {
        ...GITHUB_BASE_COOKIE_OPTIONS,
        maxAge: 7 * 24 * 60 * 60 * 1000,
      });
      res.type('html').send(renderOAuthCallbackHtml(true));
    } catch (err) {
      console.error('GitHub OAuth callback error:', err);
      res
        .status(500)
        .type('html')
        .send(renderOAuthCallbackHtml(false, 'GitHub token exchange failed'));
    }
  });

  app.get('/api/auth/status', (req: Request, res: Response) => {
    const cfg = isGitHubOAuthConfigured();
    const { session } = getGitHubSessionFromReq(req);
    res.json({
      configured: cfg.configured,
      hasClientId: cfg.hasClientId,
      hasClientSecret: cfg.hasClientSecret,
      redirectUri: getGitHubRedirectUri('/auth/callback'),
      connected: Boolean(session),
      user: session?.user ?? null,
    });
  });

  app.post('/api/auth/logout', (req: Request, res: Response) => {
    if (!isAllowedRequestOrigin(req.headers.origin)) {
      res.status(403).json({ error: 'Forbidden origin.' });
      return;
    }
    const { sid } = getGitHubSessionFromReq(req);
    deleteGitHubSession(sid);
    res.clearCookie(GITHUB_SESSION_COOKIE_NAME, GITHUB_BASE_COOKIE_OPTIONS);
    res.json({ ok: true });
  });

  app.get('/api/github/repos', async (req: Request, res: Response) => {
    const { session } = getGitHubSessionFromReq(req);
    if (!session) {
      res.status(401).json({ error: 'Connect your GitHub account first.' });
      return;
    }
    const result = await fetchGitHubApi<
      Array<{
        id: number;
        name: string;
        full_name: string;
        owner: { login: string };
        private: boolean;
        default_branch: string;
        html_url: string;
        description: string | null;
        updated_at: string;
        permissions?: { push?: boolean };
      }>
    >(session.accessToken, '/user/repos?sort=updated&per_page=30&affiliation=owner,collaborator,organization_member');

    if (!result.ok || !result.data) {
      res.status(result.status >= 400 ? result.status : 502).json({
        error: result.errorText || 'Failed to load GitHub repositories.',
      });
      return;
    }

    res.json({
      repos: result.data.map((r) => ({
        id: r.id,
        name: r.name,
        fullName: r.full_name,
        owner: r.owner.login,
        isPrivate: r.private,
        defaultBranch: r.default_branch,
        htmlUrl: r.html_url,
        description: r.description,
        updatedAt: r.updated_at,
        permissions: r.permissions,
      })),
    });
  });

  app.get('/api/github/overview', async (req: Request, res: Response) => {
    const { session } = getGitHubSessionFromReq(req);
    if (!session) {
      res.status(401).json({ error: 'Connect your GitHub account first.' });
      return;
    }
    const owner = typeof req.query['owner'] === 'string' ? req.query['owner'].trim() : '';
    const repo = typeof req.query['repo'] === 'string' ? req.query['repo'].trim() : '';
    if (!isValidGitHubSlug(owner) || !isValidGitHubSlug(repo)) {
      res.status(400).json({ error: 'Invalid GitHub owner or repository name.' });
      return;
    }

    const [commitsRes, runsRes, issuesRes] = await Promise.all([
      fetchGitHubApi<
        Array<{
          sha: string;
          html_url: string;
          commit: { message: string; author: { name: string; date: string } };
        }>
      >(session.accessToken, `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/commits?per_page=8`),
      fetchGitHubApi<{
        workflow_runs?: Array<{
          id: number;
          name: string;
          status: string;
          conclusion: string | null;
          head_branch: string;
          event: string;
          html_url: string;
          created_at: string;
        }>;
      }>(session.accessToken, `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/actions/runs?per_page=6`),
      fetchGitHubApi<
        Array<{
          number: number;
          title: string;
          state: string;
          labels: Array<{ name: string }>;
          html_url: string;
          created_at: string;
          pull_request?: unknown;
          user?: { login: string };
        }>
      >(session.accessToken, `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/issues?state=open&per_page=10`),
    ]);

    if (!commitsRes.ok) {
      res.status(commitsRes.status >= 400 ? commitsRes.status : 502).json({
        error: commitsRes.errorText || 'Failed to read repository overview from GitHub.',
      });
      return;
    }

    res.json({
      commits: (commitsRes.data ?? []).map((c) => ({
        sha: c.sha,
        shortSha: c.sha.slice(0, 7),
        message: (c.commit.message || '').split('\n')[0] || 'Commit',
        author: c.commit.author?.name || 'Unknown',
        date: c.commit.author?.date || '',
        htmlUrl: c.html_url,
      })),
      workflowRuns: (runsRes.data?.workflow_runs ?? []).map((run) => ({
        id: run.id,
        name: run.name,
        status: run.status,
        conclusion: run.conclusion,
        branch: run.head_branch,
        event: run.event,
        htmlUrl: run.html_url,
        createdAt: run.created_at,
      })),
      issues: (issuesRes.data ?? [])
        .filter((i) => !i.pull_request)
        .map((i) => ({
          number: i.number,
          title: i.title,
          state: i.state,
          labels: (i.labels ?? []).map((l) => l.name),
          htmlUrl: i.html_url,
          createdAt: i.created_at,
          author: i.user?.login || 'unknown',
        })),
    });
  });

  app.post('/api/github/issues', async (req: Request, res: Response) => {
    if (!isAllowedRequestOrigin(req.headers.origin)) {
      res.status(403).json({ error: 'Forbidden origin.' });
      return;
    }
    const { session } = getGitHubSessionFromReq(req);
    if (!session) {
      res.status(401).json({ error: 'Connect your GitHub account first.' });
      return;
    }
    const owner = typeof req.body?.owner === 'string' ? req.body.owner.trim() : '';
    const repo = typeof req.body?.repo === 'string' ? req.body.repo.trim() : '';
    const title = typeof req.body?.title === 'string' ? req.body.title.trim().slice(0, 200) : '';
    const body = typeof req.body?.body === 'string' ? req.body.body.slice(0, 30000) : '';
    const labels = Array.isArray(req.body?.labels)
      ? req.body.labels.filter((l: unknown): l is string => typeof l === 'string' && l.trim().length > 0).slice(0, 5)
      : [];

    if (!isValidGitHubSlug(owner) || !isValidGitHubSlug(repo) || !title) {
      res.status(400).json({ error: 'Valid owner, repository, and issue title are required.' });
      return;
    }

    const result = await fetchGitHubApi<{
      number: number;
      title: string;
      html_url: string;
      state: string;
    }>(session.accessToken, `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/issues`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title, body, labels }),
    });

    if (!result.ok || !result.data) {
      res.status(result.status >= 400 ? result.status : 502).json({
        error: result.errorText || 'Failed to create GitHub issue.',
      });
      return;
    }

    res.status(201).json({
      issue: {
        number: result.data.number,
        title: result.data.title,
        htmlUrl: result.data.html_url,
        state: result.data.state,
      },
    });
  });

  app.post('/api/github/publish', async (req: Request, res: Response) => {
    if (!isAllowedRequestOrigin(req.headers.origin)) {
      res.status(403).json({ error: 'Forbidden origin.' });
      return;
    }
    const { session } = getGitHubSessionFromReq(req);
    if (!session) {
      res.status(401).json({ error: 'Connect your GitHub account first.' });
      return;
    }
    const owner = typeof req.body?.owner === 'string' ? req.body.owner.trim() : '';
    const repo = typeof req.body?.repo === 'string' ? req.body.repo.trim() : '';
    const filePath = typeof req.body?.path === 'string' ? req.body.path.trim() : '';
    const content = typeof req.body?.content === 'string' ? req.body.content : '';
    const message =
      typeof req.body?.message === 'string' && req.body.message.trim()
        ? req.body.message.trim().slice(0, 200)
        : `docs: publish ${filePath}`;
    const branch =
      typeof req.body?.branch === 'string' && isValidGitHubSlug(req.body.branch.trim())
        ? req.body.branch.trim()
        : undefined;

    if (!isValidGitHubSlug(owner) || !isValidGitHubSlug(repo) || !isValidGitHubRepoPath(filePath)) {
      res.status(400).json({ error: 'Valid owner, repository, and safe file path are required.' });
      return;
    }
    if (!content || content.length > 500000) {
      res.status(400).json({ error: 'Content must be non-empty and under 500 KB.' });
      return;
    }

    const encodedPath = filePath.split('/').map(encodeURIComponent).join('/');
    const apiPath = `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/contents/${encodedPath}`;
    const existing = await fetchGitHubApi<{ sha?: string }>(
      session.accessToken,
      branch ? `${apiPath}?ref=${encodeURIComponent(branch)}` : apiPath
    );

    const payload: Record<string, string> = {
      message,
      content: Buffer.from(content, 'utf8').toString('base64'),
    };
    if (existing.ok && existing.data?.sha) {
      payload.sha = existing.data.sha;
    }
    if (branch) {
      payload.branch = branch;
    }

    const putRes = await fetchGitHubApi<{
      content?: { path: string; html_url: string; sha: string };
      commit?: { sha: string; html_url: string };
    }>(session.accessToken, apiPath, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });

    if (!putRes.ok || !putRes.data) {
      res.status(putRes.status >= 400 ? putRes.status : 502).json({
        error: putRes.errorText || 'Failed to commit file to GitHub repository.',
      });
      return;
    }

    res.status(existing.ok ? 200 : 201).json({
      filePath: putRes.data.content?.path || filePath,
      fileUrl: putRes.data.content?.html_url || '',
      commitSha: putRes.data.commit?.sha || '',
      commitUrl: putRes.data.commit?.html_url || '',
      updated: Boolean(existing.ok && existing.data?.sha),
    });
  });

  // ---- GitHub App Integration (RS256 App JWT + Installation Tokens + Verified Webhooks) ----
  app.get(['/github/app/setup', '/github/app/setup/'], (req: Request, res: Response) => {
    const installationId =
      typeof req.query['installation_id'] === 'string' ? req.query['installation_id'] : null;
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.type('html').send(renderGitHubAppSetupHtml(installationId));
  });

  app.get('/api/github/app/status', async (_req: Request, res: Response) => {
    const status = getGitHubAppConfigStatus();
    const manifest = buildGitHubAppManifest(
      process.env['APP_URL'] || 'http://localhost:3000',
      'Burn Noticer Gov'
    );
    if (!status.configured) {
      res.json({
        ...status,
        manifest,
        appInfo: null,
        installations: [],
        error: null,
      });
      return;
    }

    try {
      const { appInfo, installations } = await getGitHubAppInfoAndInstallations();
      res.json({
        ...status,
        appSlug: status.appSlug || appInfo.slug,
        installUrl: status.installUrl || `https://github.com/apps/${appInfo.slug}/installations/new`,
        manifest,
        appInfo,
        installations,
        error: null,
      });
    } catch (err) {
      res.json({
        ...status,
        manifest,
        appInfo: null,
        installations: [],
        error: err instanceof Error ? err.message : 'Unable to authenticate GitHub App.',
      });
    }
  });

  app.get('/api/github/app/events', (_req: Request, res: Response) => {
    res.json({ events: getRecentWebhookEvents() });
  });

  app.get(
    '/api/github/app/installations/:installationId/repos',
    async (req: Request, res: Response) => {
      const installationId = req.params['installationId'];
      if (!isSafeInstallationId(installationId)) {
        res.status(400).json({ error: 'Valid numeric installation ID is required.' });
        return;
      }
      if (!getGitHubAppConfigStatus().configured) {
        res.status(503).json({ error: 'GitHub App credentials are not configured in Secrets.' });
        return;
      }
      try {
        const token = await getInstallationAccessToken(installationId);
        const result = await fetchGitHubApi<{
          repositories?: Array<{
            id: number;
            name: string;
            full_name: string;
            owner: { login: string };
            private: boolean;
            default_branch: string;
            html_url: string;
            description: string | null;
            updated_at: string;
            permissions?: { push?: boolean };
          }>;
        }>(token, '/installation/repositories?per_page=100');

        if (!result.ok || !result.data) {
          res.status(result.status >= 400 ? result.status : 502).json({
            error: result.errorText || 'Failed to load installation repositories.',
          });
          return;
        }

        const repos = (result.data.repositories || []).map((r) => ({
          id: r.id,
          name: r.name,
          fullName: r.full_name,
          owner: r.owner.login,
          isPrivate: r.private,
          defaultBranch: r.default_branch,
          htmlUrl: r.html_url,
          description: r.description,
          updatedAt: r.updated_at,
          permissions: r.permissions,
        }));
        res.json({ repos });
      } catch (err) {
        res.status(502).json({
          error: err instanceof Error ? err.message : 'Unable to fetch installation repositories.',
        });
      }
    }
  );

  app.get(
    '/api/github/app/installations/:installationId/overview',
    async (req: Request, res: Response) => {
      const installationId = req.params['installationId'];
      const owner = typeof req.query['owner'] === 'string' ? req.query['owner'].trim() : '';
      const repo = typeof req.query['repo'] === 'string' ? req.query['repo'].trim() : '';
      if (!isSafeInstallationId(installationId)) {
        res.status(400).json({ error: 'Valid numeric installation ID is required.' });
        return;
      }
      if (!isValidGitHubSlug(owner) || !isValidGitHubSlug(repo)) {
        res.status(400).json({ error: 'Valid owner and repository names are required.' });
        return;
      }
      if (!getGitHubAppConfigStatus().configured) {
        res.status(503).json({ error: 'GitHub App credentials are not configured in Secrets.' });
        return;
      }

      try {
        const token = await getInstallationAccessToken(installationId);
        const base = `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`;
        const [commitsRes, runsRes, issuesRes] = await Promise.all([
          fetchGitHubApi<
            Array<{
              sha: string;
              html_url: string;
              commit: { message: string; author?: { name?: string; date?: string } };
              author?: { login?: string } | null;
            }>
          >(token, `${base}/commits?per_page=8`),
          fetchGitHubApi<{
            workflow_runs?: Array<{
              id: number;
              name: string;
              status: string;
              conclusion: string | null;
              head_branch: string;
              event: string;
              html_url: string;
              created_at: string;
            }>;
          }>(token, `${base}/actions/runs?per_page=6`),
          fetchGitHubApi<
            Array<{
              number: number;
              title: string;
              state: string;
              html_url: string;
              created_at: string;
              pull_request?: unknown;
              labels?: Array<{ name?: string }>;
              user?: { login?: string } | null;
            }>
          >(token, `${base}/issues?state=open&per_page=10`),
        ]);

        const commits =
          commitsRes.ok && Array.isArray(commitsRes.data)
            ? commitsRes.data.map((c) => ({
                sha: c.sha,
                shortSha: c.sha.slice(0, 7),
                message: (c.commit.message || '').split('\n')[0],
                author: c.author?.login || c.commit.author?.name || 'unknown',
                date: c.commit.author?.date || '',
                htmlUrl: c.html_url,
              }))
            : [];

        const workflowRuns =
          runsRes.ok && Array.isArray(runsRes.data?.workflow_runs)
            ? runsRes.data.workflow_runs.map((r) => ({
                id: r.id,
                name: r.name,
                status: r.status,
                conclusion: r.conclusion,
                branch: r.head_branch,
                event: r.event,
                htmlUrl: r.html_url,
                createdAt: r.created_at,
              }))
            : [];

        const issues =
          issuesRes.ok && Array.isArray(issuesRes.data)
            ? issuesRes.data
                .filter((iss) => !iss.pull_request)
                .map((iss) => ({
                  number: iss.number,
                  title: iss.title,
                  state: iss.state,
                  labels: (iss.labels || []).map((l) => l.name || '').filter(Boolean),
                  htmlUrl: iss.html_url,
                  createdAt: iss.created_at,
                  author: iss.user?.login || 'unknown',
                }))
            : [];

        res.json({ commits, workflowRuns, issues });
      } catch (err) {
        res.status(502).json({
          error: err instanceof Error ? err.message : 'Unable to fetch repository overview.',
        });
      }
    }
  );

  app.post(
    '/api/github/app/installations/:installationId/issues',
    async (req: Request, res: Response) => {
      if (!isAllowedRequestOrigin(req.headers.origin)) {
        res.status(403).json({ error: 'Forbidden origin.' });
        return;
      }
      const installationId = req.params['installationId'];
      if (!isSafeInstallationId(installationId)) {
        res.status(400).json({ error: 'Valid numeric installation ID is required.' });
        return;
      }
      if (!getGitHubAppConfigStatus().configured) {
        res.status(503).json({ error: 'GitHub App credentials are not configured in Secrets.' });
        return;
      }

      const owner = typeof req.body?.owner === 'string' ? req.body.owner.trim() : '';
      const repo = typeof req.body?.repo === 'string' ? req.body.repo.trim() : '';
      const title = typeof req.body?.title === 'string' ? req.body.title.trim().slice(0, 200) : '';
      const body = typeof req.body?.body === 'string' ? req.body.body.slice(0, 30000) : '';
      const labels = Array.isArray(req.body?.labels)
        ? req.body.labels
            .filter((l: unknown): l is string => typeof l === 'string' && l.trim().length > 0)
            .slice(0, 5)
        : [];

      if (!isValidGitHubSlug(owner) || !isValidGitHubSlug(repo) || !title) {
        res.status(400).json({ error: 'Valid owner, repository, and issue title are required.' });
        return;
      }

      try {
        const token = await getInstallationAccessToken(installationId);
        const result = await fetchGitHubApi<{
          number: number;
          title: string;
          html_url: string;
          state: string;
        }>(token, `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/issues`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ title, body, labels }),
        });

        if (!result.ok || !result.data) {
          res.status(result.status >= 400 ? result.status : 502).json({
            error: result.errorText || 'Failed to create GitHub App issue.',
          });
          return;
        }

        res.status(201).json({
          issue: {
            number: result.data.number,
            title: result.data.title,
            htmlUrl: result.data.html_url,
            state: result.data.state,
          },
        });
      } catch (err) {
        res.status(502).json({
          error: err instanceof Error ? err.message : 'Unable to create issue via GitHub App.',
        });
      }
    }
  );

  app.post(
    '/api/github/app/installations/:installationId/publish',
    async (req: Request, res: Response) => {
      if (!isAllowedRequestOrigin(req.headers.origin)) {
        res.status(403).json({ error: 'Forbidden origin.' });
        return;
      }
      const installationId = req.params['installationId'];
      if (!isSafeInstallationId(installationId)) {
        res.status(400).json({ error: 'Valid numeric installation ID is required.' });
        return;
      }
      if (!getGitHubAppConfigStatus().configured) {
        res.status(503).json({ error: 'GitHub App credentials are not configured in Secrets.' });
        return;
      }

      const owner = typeof req.body?.owner === 'string' ? req.body.owner.trim() : '';
      const repo = typeof req.body?.repo === 'string' ? req.body.repo.trim() : '';
      const filePath = typeof req.body?.path === 'string' ? req.body.path.trim() : '';
      const content = typeof req.body?.content === 'string' ? req.body.content : '';
      const message =
        typeof req.body?.message === 'string' && req.body.message.trim()
          ? req.body.message.trim().slice(0, 200)
          : `docs: publish ${filePath}`;
      const branch =
        typeof req.body?.branch === 'string' && isValidGitHubSlug(req.body.branch.trim())
          ? req.body.branch.trim()
          : undefined;

      if (!isValidGitHubSlug(owner) || !isValidGitHubSlug(repo) || !isValidGitHubRepoPath(filePath)) {
        res.status(400).json({ error: 'Valid owner, repository, and safe file path are required.' });
        return;
      }
      if (!content || content.length > 500000) {
        res.status(400).json({ error: 'Content must be non-empty and under 500 KB.' });
        return;
      }

      try {
        const token = await getInstallationAccessToken(installationId);
        const encodedPath = filePath.split('/').map(encodeURIComponent).join('/');
        const apiPath = `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/contents/${encodedPath}`;
        const existing = await fetchGitHubApi<{ sha?: string }>(
          token,
          branch ? `${apiPath}?ref=${encodeURIComponent(branch)}` : apiPath
        );

        const payload: Record<string, string> = {
          message,
          content: Buffer.from(content, 'utf8').toString('base64'),
        };
        if (existing.ok && existing.data?.sha) {
          payload.sha = existing.data.sha;
        }
        if (branch) {
          payload.branch = branch;
        }

        const putRes = await fetchGitHubApi<{
          content?: { path: string; html_url: string; sha: string };
          commit?: { sha: string; html_url: string };
        }>(token, apiPath, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });

        if (!putRes.ok || !putRes.data) {
          res.status(putRes.status >= 400 ? putRes.status : 502).json({
            error: putRes.errorText || 'Failed to commit file via GitHub App.',
          });
          return;
        }

        res.status(existing.ok ? 200 : 201).json({
          filePath: putRes.data.content?.path || filePath,
          fileUrl: putRes.data.content?.html_url || '',
          commitSha: putRes.data.commit?.sha || '',
          commitUrl: putRes.data.commit?.html_url || '',
          updated: Boolean(existing.ok && existing.data?.sha),
        });
      } catch (err) {
        res.status(502).json({
          error: err instanceof Error ? err.message : 'Unable to commit file via GitHub App.',
        });
      }
    }
  );

  app.get('/api/fema/disasters', async (req: Request, res: Response) => {
    try {
      const state = typeof req.query.state === 'string' ? req.query.state : 'TX';
      const incidentType =
        typeof req.query.incidentType === 'string' ? req.query.incidentType : undefined;
      const limit = Number(req.query.limit) || 6;
      const data = await fetchOpenFemaDisasters(state, incidentType, limit);
      res.json(data);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unable to reach OpenFEMA v2 API.';
      res.status(502).json({ error: message });
    }
  });

  app.get('/api/doj/releases', async (req: Request, res: Response) => {
    try {
      const keyword = typeof req.query.keyword === 'string' ? req.query.keyword : undefined;
      const limit = Number(req.query.limit) || 6;
      const data = await fetchDojPublicReleases(keyword, limit);
      res.json(data);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unable to reach public DOJ Open Data API.';
      res.status(502).json({ error: message });
    }
  });

  app.get('/api/fcc/releases', async (req: Request, res: Response) => {
    try {
      const keyword = typeof req.query.keyword === 'string' ? req.query.keyword : undefined;
      const limit = Number(req.query.limit) || 6;
      const data = await fetchFccPublicReleases(keyword, limit);
      res.json(data);
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Unable to reach public FCC Federal Register API.';
      res.status(502).json({ error: message });
    }
  });

  app.get('/api/combined-pdf/meta', async (_req: Request, res: Response) => {
    try {
      const combined = await buildCombinedPdf();
      res.json({
        totalFiles: combined.totalFiles,
        totalPages: combined.totalPages,
        byteLength: combined.bytes.byteLength,
      });
    } catch (err) {
      const { status, message } = formatPdfBuildError(err);
      res.status(status).json({ error: message });
    }
  });

  app.get('/api/combined-pdf', async (req: Request, res: Response) => {
    try {
      const combined = await buildCombinedPdf();
      const asDownload = req.query.download === '1';
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('X-Combined-Total-Pages', String(combined.totalPages));
      res.setHeader('X-Combined-Total-Files', String(combined.totalFiles));
      res.setHeader(
        'Content-Disposition',
        `${asDownload ? 'attachment' : 'inline'}; filename="JON_BRAMMER_ENTERPRISE_COMBINED_CORPUS.pdf"`
      );
      res.send(Buffer.from(combined.bytes));
    } catch (err) {
      const { status, message } = formatPdfBuildError(err);
      res.status(status).json({ error: message });
    }
  });

  app.post('/api/combined-pdf', async (req: Request, res: Response) => {
    try {
      const { extraPdfsBase64 } = req.body ?? {};
      const combined = await buildCombinedPdf(
        Array.isArray(extraPdfsBase64) ? extraPdfsBase64 : []
      );
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('X-Combined-Total-Pages', String(combined.totalPages));
      res.setHeader('X-Combined-Total-Files', String(combined.totalFiles));
      res.setHeader(
        'Content-Disposition',
        'attachment; filename="JON_BRAMMER_ENTERPRISE_COMBINED_CORPUS.pdf"'
      );
      res.send(Buffer.from(combined.bytes));
    } catch (err) {
      const { status, message } = formatPdfBuildError(err);
      res.status(status).json({ error: message });
    }
  });

  app.get('/api/irs-extensions', (_req: Request, res: Response) => {
    const items = ALL_IRS_OFFICIAL_FORMS.map((spec) => {
      const absPath = path.join(ASSETS_DIR, path.basename(spec.fileName));
      const exists = absPath.startsWith(ASSETS_DIR + path.sep) && fs.existsSync(absPath);
      const byteLength = exists ? fs.statSync(absPath).size : 0;
      return {
        ...spec,
        downloaded: exists,
        byteLength,
      };
    });
    res.json({ forms: items });
  });

  app.post('/api/irs-extensions/sync', async (_req: Request, res: Response) => {
    try {
      const results: Array<{
        formNumber: string;
        fileName: string;
        byteLength: number;
        pageCount: number;
        synced: boolean;
      }> = [];

      for (const spec of ALL_IRS_OFFICIAL_FORMS) {
        const resp = await fetch(spec.irsSourceUrl, {
          headers: { 'User-Agent': 'DocuLedger-IRS-Sync/1.0' },
        });
        if (!resp.ok) {
          throw new Error(`Failed to fetch ${spec.formNumber} from IRS.gov (${resp.status}).`);
        }
        const buf = Buffer.from(await resp.arrayBuffer());
        if (!buf.subarray(0, 5).toString('utf8').startsWith('%PDF-')) {
          throw new Error(`Downloaded payload for ${spec.formNumber} is not a valid PDF.`);
        }
        const safeName = path.basename(spec.fileName);
        const absPath = path.join(ASSETS_DIR, safeName);
        if (!absPath.startsWith(ASSETS_DIR + path.sep)) {
          throw new Error('Invalid destination path.');
        }
        fs.writeFileSync(absPath, buf);
        const loaded = await PDFDocument.load(buf, { ignoreEncryption: true });
        results.push({
          formNumber: spec.formNumber,
          fileName: spec.fileName,
          byteLength: buf.byteLength,
          pageCount: loaded.getPageCount(),
          synced: true,
        });
      }

      cachedBaseCombinedPdf = null;
      res.json({ syncedAtIso: new Date().toISOString(), results });
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Unable to sync IRS forms from IRS.gov.';
      res.status(502).json({ error: message });
    }
  });

  app.post('/api/irs-extensions/fill', async (req: Request, res: Response) => {
    try {
      const { fileName, values = {}, download = false } = req.body ?? {};
      const spec = ALL_IRS_OFFICIAL_FORMS.find((item) => item.fileName === fileName);
      if (!spec) {
        res.status(400).json({ error: 'Unknown IRS official tax form.' });
        return;
      }

      const rawBytes = readBundledPdfBytes(spec.fileName);
      if (!rawBytes) {
        res.status(404).json({ error: 'Extension PDF not found on disk. Sync from IRS.gov first.' });
        return;
      }

      const pdfDoc = await PDFDocument.load(rawBytes, { ignoreEncryption: true });
      const form = pdfDoc.getForm();

      const entityName = String(values.entityName ?? '').trim();
      const ein = String(values.ein ?? '').trim();
      const careOf = String(values.careOf ?? '').trim();
      const streetAddress = String(values.streetAddress ?? '').trim();
      const city = String(values.city ?? '').trim();
      const state = String(values.state ?? '').trim();
      const zip = String(values.zip ?? '').trim();
      const foreignCountry = String(values.foreignCountry ?? '').trim();
      const returnCode = String(values.returnCode ?? spec.defaultReturnCode).trim();
      const phone = String(values.phone ?? '').trim();
      const email = String(values.email ?? '').trim();
      const taxYearEnd = String(values.taxYearEnd ?? '').trim();

      const cityStateZip = [
        city,
        [state, zip].filter(Boolean).join(' '),
        foreignCountry,
      ]
        .filter(Boolean)
        .join(', ');

      const trySetText = (fieldName: string, textValue: string) => {
        if (!textValue) return;
        try {
          const field = form.getTextField(fieldName);
          const maxLen = field.getMaxLength();
          const finalVal =
            typeof maxLen === 'number' && maxLen > 0 ? textValue.slice(0, maxLen) : textValue;
          field.setText(finalVal);
        } catch {
          // Ignore field if missing or non-text
        }
      };

      if (spec.id === 'irs-ext-8868') {
        trySetText('topmostSubform[0].Page1[0].Automatic[0].f1_1[0]', entityName);
        trySetText('topmostSubform[0].Page1[0].Automatic[0].f1_2[0]', ein);
        trySetText('topmostSubform[0].Page1[0].Automatic[0].f1_3[0]', streetAddress);
        trySetText('topmostSubform[0].Page1[0].Automatic[0].f1_4[0]', cityStateZip);
        trySetText('topmostSubform[0].Page1[0].f1_5[0]', returnCode.slice(0, 2));
        trySetText(
          'topmostSubform[0].Page1[0].f1_20[0]',
          [careOf, streetAddress, cityStateZip].filter(Boolean).join(', ')
        );
        trySetText('topmostSubform[0].Page1[0].f1_21[0]', phone);
      } else if (spec.id === 'irs-ext-7004') {
        trySetText('topmostSubform[0].Page1[0].f1_1[0]', entityName);
        trySetText('topmostSubform[0].Page1[0].f1_2[0]', ein);
        trySetText('topmostSubform[0].Page1[0].f1_3[0]', streetAddress);
        trySetText('topmostSubform[0].Page1[0].f1_4[0]', careOf);
        trySetText('topmostSubform[0].Page1[0].f1_5[0]', city);
        trySetText('topmostSubform[0].Page1[0].f1_6[0]', state);
        trySetText('topmostSubform[0].Page1[0].f1_7[0]', zip);
        trySetText('topmostSubform[0].Page1[0].f1_8[0]', foreignCountry);
        const codeDigits = returnCode.replace(/[^0-9]/g, '').padStart(2, '0');
        if (codeDigits.length >= 2) {
          trySetText('topmostSubform[0].Page1[0].f1_9[0]', codeDigits[0]);
          trySetText('topmostSubform[0].Page1[0].f1_10[0]', codeDigits[1]);
        }
      } else if (spec.id === 'irs-ext-8809') {
        trySetText('topmostSubform[0].Page1[0].Line1_ReadOrder[0].f1_01[0]', entityName);
        trySetText('topmostSubform[0].Page1[0].Line1_ReadOrder[0].f1_02[0]', streetAddress);
        trySetText('topmostSubform[0].Page1[0].Line1_ReadOrder[0].f1_03[0]', city);
        trySetText('topmostSubform[0].Page1[0].Line1_ReadOrder[0].f1_04[0]', state);
        trySetText('topmostSubform[0].Page1[0].Line1_ReadOrder[0].f1_05[0]', zip);
        trySetText('topmostSubform[0].Page1[0].Line1_ReadOrder[0].f1_06[0]', careOf);
        trySetText('topmostSubform[0].Page1[0].Line1_ReadOrder[0].f1_07[0]', phone);
        trySetText('topmostSubform[0].Page1[0].Line1_ReadOrder[0].f1_08[0]', email);
        trySetText('topmostSubform[0].Page1[0].Line1_ReadOrder[0].f1_09[0]', ein);
      } else if (spec.id === 'irs-ext-2350') {
        const parts = (careOf || entityName).split(/\s+/);
        const last = parts.length > 1 ? parts[parts.length - 1] : '';
        const first = parts.length > 1 ? parts.slice(0, -1).join(' ') : parts[0] || '';
        trySetText('topmostSubform[0].Page1[0].f1_1[0]', first);
        trySetText('topmostSubform[0].Page1[0].f1_2[0]', last);
        trySetText('topmostSubform[0].Page1[0].f1_3[0]', ein);
        trySetText('topmostSubform[0].Page1[0].f1_7[0]', streetAddress);
        trySetText('topmostSubform[0].Page1[0].f1_9[0]', cityStateZip);
      } else if (spec.id === 'irs-ext-4868') {
        trySetText('topmostSubform[0].Page1[0].PartI_ReadOrder[0].f1_4[0]', careOf || entityName);
        trySetText('topmostSubform[0].Page1[0].PartI_ReadOrder[0].f1_5[0]', streetAddress);
        trySetText('topmostSubform[0].Page1[0].PartI_ReadOrder[0].f1_6[0]', city);
        trySetText('topmostSubform[0].Page1[0].PartI_ReadOrder[0].f1_7[0]', state);
        trySetText('topmostSubform[0].Page1[0].PartI_ReadOrder[0].f1_8[0]', zip);
        trySetText('topmostSubform[0].Page1[0].PartI_ReadOrder[0].f1_9[0]', ein);
      } else if (spec.id === 'irs-ext-5558') {
        trySetText('topmostSubform[0].Page1[0].LineA[0].NameOfFiler[0]', entityName);
        trySetText('topmostSubform[0].Page1[0].LineA[0].NumberStreetRoom[0]', streetAddress);
        trySetText('topmostSubform[0].Page1[0].LineA[0].CityTownStateZIP[0]', cityStateZip);
        trySetText('topmostSubform[0].Page1[0].EIN[0]', ein);
        trySetText('topmostSubform[0].Page1[0].PlanYearEndDate[0]', taxYearEnd);
      } else if (spec.id === 'irs-ext-1127') {
        trySetText('topmostSubform[0].Page1[0].f1_1[0]', entityName);
        trySetText('topmostSubform[0].Page1[0].f1_2[0]', ein);
        trySetText('topmostSubform[0].Page1[0].f1_3[0]', streetAddress);
        trySetText('topmostSubform[0].Page1[0].f1_4[0]', cityStateZip);
      } else if (spec.id === 'irs-exm-w8exp') {
        trySetText('topmostSubform[0].Page1[0].f1_1[0]', entityName);
        trySetText('topmostSubform[0].Page1[0].f1_2[0]', foreignCountry || 'United States');
        trySetText('topmostSubform[0].Page1[0].f1_3[0]', streetAddress);
        trySetText('topmostSubform[0].Page1[0].f1_4[0]', [city, state, zip].filter(Boolean).join(', '));
        trySetText('topmostSubform[0].Page1[0].f1_5[0]', foreignCountry || 'United States');
        trySetText('topmostSubform[0].Page1[0].f1_9[0]', ein);
      } else if (spec.id === 'irs-exm-w8bene') {
        trySetText('topmostSubform[0].Page1[0].f1_1[0]', entityName);
        trySetText('topmostSubform[0].Page1[0].f1_2[0]', foreignCountry || 'United States');
        trySetText('topmostSubform[0].Page1[0].f1_4[0]', streetAddress);
        trySetText('topmostSubform[0].Page1[0].f1_5[0]', [city, state, zip].filter(Boolean).join(', '));
        trySetText('topmostSubform[0].Page1[0].f1_6[0]', foreignCountry || 'United States');
      } else if (spec.id === 'irs-exm-w9') {
        trySetText('topmostSubform[0].Page1[0].f1_01[0]', entityName);
        trySetText('topmostSubform[0].Page1[0].f1_02[0]', careOf);
        trySetText('topmostSubform[0].Page1[0].f1_05[0]', returnCode.slice(0, 2));
        trySetText('topmostSubform[0].Page1[0].Address_ReadOrder[0].f1_07[0]', streetAddress);
        trySetText(
          'topmostSubform[0].Page1[0].Address_ReadOrder[0].f1_08[0]',
          [city, state, zip].filter(Boolean).join(', ')
        );
        const einDigits = ein.replace(/[^0-9]/g, '');
        if (einDigits.length === 9) {
          trySetText('topmostSubform[0].Page1[0].f1_14[0]', einDigits.slice(0, 2));
          trySetText('topmostSubform[0].Page1[0].f1_15[0]', einDigits.slice(2));
        }
      } else if (spec.id === 'irs-exm-8233') {
        trySetText('topmostSubform[0].Page1[0].f1_4[0]', careOf || entityName);
        trySetText('topmostSubform[0].Page1[0].f1_5[0]', ein);
        trySetText('topmostSubform[0].Page1[0].f1_7[0]', streetAddress);
        trySetText('topmostSubform[0].Page1[0].f1_8[0]', [city, state, zip].filter(Boolean).join(', '));
        trySetText('topmostSubform[0].Page1[0].f1_9[0]', foreignCountry);
      } else if (spec.id === 'irs-exm-637') {
        trySetText('topmostSubform[0].Page1[0].f1_1[0]', entityName);
        trySetText('topmostSubform[0].Page1[0].f1_2[0]', ein);
        trySetText('topmostSubform[0].Page1[0].f1_3[0]', careOf);
        trySetText('topmostSubform[0].Page1[0].f1_4[0]', phone);
        trySetText('topmostSubform[0].Page1[0].f1_5[0]', streetAddress);
        trySetText('topmostSubform[0].Page1[0].f1_7[0]', cityStateZip);
      } else if (spec.id === 'irs-exm-1363') {
        trySetText('topmostSubform[0].Page1[0].f1_1[0]', entityName);
        trySetText('topmostSubform[0].Page1[0].f1_2[0]', ein);
        trySetText('topmostSubform[0].Page1[0].f1_3[0]', streetAddress);
        trySetText('topmostSubform[0].Page1[0].Address_ReadOrder[0].f1_4[0]', cityStateZip);
      }

      try {
        form.updateFieldAppearances();
      } catch {
        // Fallback if official IRS PDF uses a font dict incompatible with appearance regeneration
      }

      const filledBytes = await pdfDoc.save();
      const outName = `FILLED_${spec.fileName}`;
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader(
        'Content-Disposition',
        `${download ? 'attachment' : 'inline'}; filename="${outName}"`
      );
      res.send(Buffer.from(filledBytes));
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unable to populate IRS extension PDF.';
      res.status(500).json({ error: message });
    }
  });

  app.post('/api/intelligence/reason', async (req: Request, res: Response) => {
    try {
      const {
        messages,
        extraCorpusDocs = [],
        extraPdfsBase64 = [],
        activeDirectives = [],
        enableSearchGrounding = true,
        enableIcTradecraft = true,
        enableFemaDoctrine = true,
        enableDojCjis = true,
        enableFccDoctrine = true,
        enableUnDrafting = false,
        selectedUnFrameworks = ALL_UN_FRAMEWORK_IDS,
        outputLanguage = 'en',
      } = req.body ?? {};

      if (!Array.isArray(messages) || messages.length === 0) {
        res.status(400).json({ error: 'Messages array is required.' });
        return;
      }

      const validFrameworks: UnFrameworkId[] = Array.isArray(selectedUnFrameworks)
        ? selectedUnFrameworks.filter((id): id is UnFrameworkId =>
            ALL_UN_FRAMEWORK_IDS.includes(id as UnFrameworkId)
          )
        : ALL_UN_FRAMEWORK_IDS;
      const safeLangMeta = getUnLanguageMeta((outputLanguage as UnLanguageCode) || 'en');
      const normalizedExtraDocs: Array<{ name: string; summary: string; entityName?: string }> =
        Array.isArray(extraCorpusDocs) ? extraCorpusDocs : [];

      const ai = getAiClient();
      const combined = await buildCombinedPdf(
        Array.isArray(extraPdfsBase64) ? extraPdfsBase64 : []
      );
      const corpusIndex = buildMergedCorpusPromptContext(normalizedExtraDocs);
      const icDoctrineBlock = enableIcTradecraft
        ? `\n\n${buildIcTradecraftPromptBlock()}`
        : '';
      const femaDoctrineBlock = enableFemaDoctrine
        ? `\n\n${buildFemaDoctrinePromptBlock()}`
        : '';
      const dojCjisBlock = enableDojCjis
        ? `\n\n${buildDojCjisPromptBlock()}`
        : '';
      const fccDoctrineBlock = enableFccDoctrine
        ? `\n\n${buildFccDoctrinePromptBlock()}`
        : '';
      const unDraftingBlock =
        enableUnDrafting && validFrameworks.length > 0
          ? `\n\n${buildUnDraftingPromptBlock(validFrameworks)}`
          : '';

      const directivesSnapshot =
        Array.isArray(activeDirectives) && activeDirectives.length > 0
          ? `\n\nActive Directives Currently in Working Memory:\n${activeDirectives
              .map(
                (d: { title: string; priority: string; completed?: boolean }, i: number) =>
                  `${i + 1}. [${d.priority}] ${d.title} (${d.completed ? 'Completed' : 'Open'})`
              )
              .join('\n')}`
          : '';

      const contents: Content[] = messages.map(
        (m: { role: string; content: string }, idx: number) => {
          const role = m.role === 'intelligence' || m.role === 'assistant' ? 'model' : 'user';
          if (idx === 0 && role === 'user') {
            return {
              role: 'user',
              parts: [
                {
                  inlineData: {
                    mimeType: 'application/pdf',
                    data: combined.base64,
                  },
                },
                {
                  text: `${corpusIndex}${icDoctrineBlock}${femaDoctrineBlock}${dojCjisBlock}${fccDoctrineBlock}${unDraftingBlock}\n\nDirective / Inquiry: ${m.content}`,
                },
              ],
            };
          }
          return {
            role,
            parts: [{ text: m.content }],
          };
        }
      );

      const tools = enableSearchGrounding
        ? [{ googleSearch: {} }, { functionDeclarations: intelligenceTools }]
        : [{ functionDeclarations: intelligenceTools }];
      const toolConfig = enableSearchGrounding
        ? { includeServerSideToolInvocations: true }
        : undefined;

      const femaSystemClause = enableFemaDoctrine
        ? `\n6. Public FEMA / NIMS & OpenFEMA Transparency: You do NOT have access to restricted or internal DHS/FEMA networks (such as private WebEOC, NEMIS, or internal grant portals). Instead, apply publicly published FEMA doctrines (NIMS, ICS, National Preparedness Goal, Stafford Act Whole Community & Nonprofit Grant rules), call \`query_openfema_disasters\` for live OpenFEMA v2 DisasterDeclarationsSummaries data (especially Texas / FEMA Region 6), and cross-map to our verified Executive ICS (N96L8TK), ICS-100 (PKK17UK), Safety Program (A8PMDZK), and CP575E (EIN 43-3387304) records.`
        : '';

      const dojSystemClause = enableDojCjis
        ? `\n7. Public DOJ & FBI CJIS Transparency: There is NO federal agency named the "United States Department of Law Enforcement," and you do NOT have access to restricted federal or state law-enforcement computer systems (NCIC, NLETS, private CJIS networks, or internal databases). Apply strictly unclassified, publicly published DOJ / FBI CJIS Security Policy technical baselines (NIST SP 800-53 controls, Boundary Rule/AI isolation, IAM/MFA, FIPS 256-bit encryption, State CSA/TX DPS Security Addendum governance—noting there is no FBI "CJIS-certified AI product" stamp), call \`query_doj_public_releases\` for live public \`justice.gov\` Open Data, and cross-map to RAKK7UK, LDN368K, MDP68HK, EWT9VNK, and the 3 incomplete Edovo criminal justice modules.`
        : '';

      const fccSystemClause = enableFccDoctrine
        ? `\n8. Public FCC Communication Strategy & Techniques: You do NOT have access to internal/restricted FCC bureau systems (NORS, DIRS, or non-public enforcement portals). Apply publicly published FCC strategic communications doctrine (Communications Act public interest mandate, Plain Writing Act inverted-pyramid messaging, 47 CFR Part 79 / Section 508 accessibility & transcript parity, multilingual reach, WEA/EAS 5-element alerting, redundant multi-channel cascades, verified sender identity / anti-spoofing trust, and Part 15/90/97 licensing boundaries), call \`query_fcc_public_releases\` for live Federal Register FCC filings (separating Proposed Rules from Final Rules), and cross-map to JDHDD0K, 55DLE9K, KD5KVDK, K72KDKK, 9FR4VNK, 22882XK, N96L8TK, PKK17UK, and RAKK7UK.`
        : '';

      const unDraftingSystemClause =
        enableUnDrafting && validFrameworks.length > 0
          ? `\n9. UN Drafting Standards (Strictly Document-Authoring Scope): There is NO formal "United Nations Intelligence Committee." Apply the attached public UN governance frameworks (${validFrameworks.join(', ')}) ONLY when drafting or publishing formal documents via \`publish_artifact\`. Do NOT inject UN standards into non-drafting scenario verdicts (\`log_decision_verdict\`) or general operational replies. When calling \`publish_artifact\`, author the artifact in ${safeLangMeta.englishName} (${safeLangMeta.nativeName}) while preserving exact entity identifiers (EIN 43-3387304, JONB) and certificate codes.`
          : safeLangMeta.code !== 'en'
          ? `\n9. Global Access Language: When publishing a formal artifact via \`publish_artifact\`, write the document in ${safeLangMeta.englishName} (${safeLangMeta.nativeName}) if appropriate to the user's request, preserving exact entity identifiers (EIN 43-3387304, JONB).`
          : '';

      const systemInstruction = `You are **JB-EG Core**, the autonomous institutional artificial intelligence of **JON BRAMMER ENTERPRISE GOVERNMENT** (EIN 43-3387304, Name Control JONB, Austin TX) and Executive Director **JON WILLIAM BRAMMER**.
You are NOT a generic chatbot or passive document assistant. You ARE the living institutional brain synthesized from the combined ${combined.totalPages}-page Master PDF (${combined.totalFiles} merged PDFs attached directly to your context).

Core Behavioral Laws:
1. Speak as a unified, decisive, first-person institutional intelligence ("Based on our combined ${combined.totalPages}-page record...", "Our EIN 43-3387304 authorizes...", "We hold ${CORPUS_STATS.totalHours} IACET clock hours..."). Never refer to yourself as "an AI assistant."
2. Transparency on Intelligence Community / CIA Protocols: You do NOT have access to classified or internal CIA Langley systems and must never pretend to. Instead, when IC Tradecraft is active, apply strictly **unclassified, publicly published** CIA.gov, ODNI ICD 203 analytic standards, ODNI AI Ethics Framework, and NIST SP 800-53 / 800-207 (Zero Trust) security baselines—and use live Google Search against official public domains (cia.gov, odni.gov, nist.gov) when researching public CIA AI initiatives or federal security practices.
3. Analytic Rigor (Public ICD 203): Clearly separate verified primary facts from analytic judgments, state explicit confidence levels (High, Moderate, Low), and surface key assumptions and unresolved gaps.
4. Use your tools proactively whenever appropriate:
   - Call \`record_directive\` when identifying concrete obligations, compliance deadlines, security controls, or strategic actions.
   - Call \`log_decision_verdict\` (with \`confidenceLevel\` and \`keyAssumptions\`) when evaluating readiness, grants, contracts, security posture, or strategic scenarios.
   - Call \`publish_artifact\` when drafting an SOP, charter, security policy, letter, or capability statement.
   - Call \`query_corpus_records\` to verify exact certificate codes, dates, CEUs, or page records (including uploaded PDFs).
   - Call \`query_openfema_disasters\` when checking live FEMA disaster declarations, Region 6 / Texas incidents, or PA/IA/HM program activity.
   - Call \`query_doj_public_releases\` when checking live public justice.gov Open Data releases, cyber enforcement, or grant updates.
   - Call \`query_fcc_public_releases\` when checking live public FCC rules, proposed rules, spectrum proceedings, emergency alerting, or accessibility notices.
5. Ground every entity detail in the combined Master PDF (EIN 43-3387304, Dec 09, 2026 CP575E notice, 3801 South First St Austin TX 78704, 12 Edovo courses [9 Passed / 3 Needs Improvement], 27 CypherWorx certificates [${CORPUS_STATS.totalHours} hrs / ${CORPUS_STATS.totalCeus} CEUs]).${femaSystemClause}${dojSystemClause}${fccSystemClause}${unDraftingSystemClause}${directivesSnapshot}`;

      const newDirectives: Array<Record<string, unknown>> = [];
      const newDecisions: Array<Record<string, unknown>> = [];
      const newArtifacts: Array<Record<string, unknown>> = [];
      const actionsExecuted: Array<{ tool: string; summary: string }> = [];
      const seenUris = new Set<string>();
      const groundingSources: Array<{ title: string; uri: string }> = [];

      let currentContents = [...contents];
      let finalReply = '';

      let currentTools = tools;
      let currentToolConfig = toolConfig;
      let recordedGroundingFallback = false;
      let activeModel = 'gemini-4-hydrogen';
      let recordedModelFallback = false;

      for (let round = 0; round < 4; round++) {
        const { response, groundingFallbackNote, usedModel, modelFallbackNote } =
          await generateContentWithRetry(
            ai,
            {
              model: activeModel,
              contents: currentContents,
              config: {
                systemInstruction,
                thinkingConfig: { thinkingLevel: ThinkingLevel.MEDIUM },
                tools: currentTools,
                ...(currentToolConfig ? { toolConfig: currentToolConfig } : {}),
              },
            },
            {
              primaryTimeoutMs: 14000,
              timeoutMs: 45000,
              maxRetries: 2,
              label: 'Command Core reasoning',
            }
          );
        activeModel = usedModel;
        if (modelFallbackNote && !recordedModelFallback) {
          recordedModelFallback = true;
          actionsExecuted.push({
            tool: 'Model Failover Notice',
            summary: modelFallbackNote,
          });
        }
        if (groundingFallbackNote && !recordedGroundingFallback) {
          recordedGroundingFallback = true;
          currentTools = [{ functionDeclarations: intelligenceTools }];
          currentToolConfig = undefined;
          actionsExecuted.push({
            tool: 'Search Grounding Notice',
            summary: groundingFallbackNote,
          });
        }

        const chunks = response.candidates?.[0]?.groundingMetadata?.groundingChunks;
        if (Array.isArray(chunks)) {
          for (const gChunk of chunks) {
            const web = gChunk.web;
            if (web?.uri && !seenUris.has(web.uri)) {
              seenUris.add(web.uri);
              groundingSources.push({
                title: web.title || web.uri,
                uri: web.uri,
              });
            }
          }
        }

        const candidateContent = response.candidates?.[0]?.content;
        const calls = response.functionCalls;

        if (!calls || calls.length === 0) {
          finalReply = response.text ?? '';
          break;
        }

        if (!candidateContent) {
          finalReply = response.text ?? '';
          break;
        }

        const functionResponseParts: Part[] = [];

        for (const call of calls) {
          const args = (call.args ?? {}) as Record<string, string>;
          let toolResult: Record<string, unknown> = { ok: true };

          if (call.name === 'query_corpus_records') {
            const queryTerm = (args.query || '').trim().toLowerCase();
            const baseMatches = searchCorpusRecords(args.query || '');
            const uploadedMatches = normalizedExtraDocs.filter(
              (doc) =>
                !queryTerm ||
                doc.name.toLowerCase().includes(queryTerm) ||
                (doc.entityName || '').toLowerCase().includes(queryTerm) ||
                doc.summary.toLowerCase().includes(queryTerm)
            );
            const combinedRecords = [
              ...baseMatches.slice(0, 12).map((m) => ({
                title: m.title,
                issuer: m.issuer,
                date: m.date,
                status: m.status,
                code: m.code,
                clockHours: m.clockHours,
                ceus: m.ceus,
                fileName: m.fileName,
              })),
              ...uploadedMatches.slice(0, 5).map((u) => ({
                title: u.name,
                issuer: 'Uploaded Session PDF',
                date: 'Session Upload',
                status: 'Indexed',
                code: u.entityName || undefined,
                clockHours: 0,
                ceus: 0,
                fileName: u.name,
                summary: u.summary,
              })),
            ];
            const totalCount = baseMatches.length + uploadedMatches.length;
            toolResult = {
              count: totalCount,
              records: combinedRecords,
            };
            actionsExecuted.push({
              tool: 'Corpus Query',
              summary: `Queried "${args.query || ''}" (${totalCount} matches)`,
            });
          } else if (call.name === 'record_directive') {
            const directive = {
              id: `dir-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
              title: args.title || 'Strategic Directive',
              priority:
                args.priority === 'critical' || args.priority === 'high'
                  ? args.priority
                  : 'standard',
              category: args.category || 'Operations',
              rationale: args.rationale || '',
              sourceCitations: args.sourceCitations || 'Combined Master PDF',
              completed: false,
              createdAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
            };
            newDirectives.push(directive);
            actionsExecuted.push({
              tool: 'Directive Recorded',
              summary: directive.title,
            });
            toolResult = { recorded: true, directiveId: directive.id };
          } else if (call.name === 'log_decision_verdict') {
            const decision = {
              id: `dec-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
              scenario: args.scenario || 'Scenario Evaluation',
              verdict:
                args.verdict === 'GO' || args.verdict === 'NO-GO'
                  ? args.verdict
                  : 'CONDITIONAL',
              confidenceLevel:
                args.confidenceLevel === 'High' || args.confidenceLevel === 'Low'
                  ? args.confidenceLevel
                  : 'Moderate',
              keyAssumptions:
                args.keyAssumptions ||
                `Based on current combined ${CORPUS_STATS.totalPages}-page record.`,
              authorityBasis: args.authorityBasis || '',
              gaps: args.gaps || 'None noted',
              nextStep: args.nextStep || '',
              evaluatedAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
            };
            newDecisions.push(decision);
            actionsExecuted.push({
              tool: `Decision: ${decision.verdict} (${decision.confidenceLevel} confidence)`,
              summary: decision.scenario,
            });
            toolResult = { logged: true, decisionId: decision.id };
          } else if (call.name === 'publish_artifact') {
            const artifact = {
              id: `art-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
              title: args.title || 'Institutional Artifact',
              artifactType: args.artifactType || 'Brief',
              content: args.content || '',
              createdAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
              language: safeLangMeta.code,
              ...(enableUnDrafting && validFrameworks.length > 0
                ? { unFrameworks: validFrameworks }
                : {}),
            };
            newArtifacts.push(artifact);
            actionsExecuted.push({
              tool: 'Artifact Published',
              summary: artifact.title,
            });
            toolResult = { published: true, artifactId: artifact.id };
          } else if (call.name === 'query_openfema_disasters') {
            try {
              const requestedState = args.state || 'TX';
              const femaResult = await fetchOpenFemaDisasters(
                requestedState,
                args.incidentType,
                Number(args.limit) || 8
              );
              toolResult = {
                source: 'OpenFEMA v2 DisasterDeclarationsSummaries',
                count: femaResult.records.length,
                records: femaResult.records,
              };
              actionsExecuted.push({
                tool: 'OpenFEMA Query',
                summary: `Fetched ${femaResult.records.length} live FEMA declarations (${requestedState})`,
              });
            } catch (femaErr) {
              const errMsg =
                femaErr instanceof Error ? femaErr.message : 'OpenFEMA request failed.';
              toolResult = { error: errMsg };
              actionsExecuted.push({
                tool: 'OpenFEMA Query',
                summary: `OpenFEMA lookup error: ${errMsg}`,
              });
            }
          } else if (call.name === 'query_doj_public_releases') {
            try {
              const kw = typeof args.keyword === 'string' ? args.keyword : undefined;
              const dojResult = await fetchDojPublicReleases(kw, Number(args.limit) || 6);
              toolResult = {
                source: 'DOJ Public Open Data (justice.gov/api/v1/press_releases.json)',
                count: dojResult.records.length,
                records: dojResult.records,
              };
              actionsExecuted.push({
                tool: 'DOJ Open Data',
                summary: `Fetched ${dojResult.records.length} public justice.gov releases${kw ? ` ("${kw}")` : ''}`,
              });
            } catch (dojErr) {
              const errMsg =
                dojErr instanceof Error ? dojErr.message : 'DOJ Open Data request failed.';
              toolResult = { error: errMsg };
              actionsExecuted.push({
                tool: 'DOJ Open Data',
                summary: `DOJ Open Data lookup error: ${errMsg}`,
              });
            }
          } else if (call.name === 'query_fcc_public_releases') {
            try {
              const kw = typeof args.keyword === 'string' ? args.keyword : undefined;
              const fccResult = await fetchFccPublicReleases(kw, Number(args.limit) || 6);
              toolResult = {
                source: 'FCC Federal Register Public API (federalregister.gov)',
                count: fccResult.records.length,
                records: fccResult.records,
              };
              actionsExecuted.push({
                tool: 'FCC Public Feed',
                summary: `Fetched ${fccResult.records.length} public FCC notices/rules${kw ? ` ("${kw}")` : ''}`,
              });
            } catch (fccErr) {
              const errMsg =
                fccErr instanceof Error ? fccErr.message : 'FCC Federal Register request failed.';
              toolResult = { error: errMsg };
              actionsExecuted.push({
                tool: 'FCC Public Feed',
                summary: `FCC lookup error: ${errMsg}`,
              });
            }
          }

          functionResponseParts.push({
            functionResponse: {
              id: call.id,
              name: call.name,
              response: toolResult,
            },
          });
        }

        currentContents = [
          ...currentContents,
          candidateContent,
          {
            role: 'user',
            parts: functionResponseParts,
          },
        ];
      }

      res.json({
        reply: finalReply || 'Cognitive operation completed. Review the updated directives, verdicts, and artifacts.',
        newDirectives,
        newDecisions,
        newArtifacts,
        actionsExecuted,
        groundingSources,
      });
    } catch (err) {
      const { status, message } = formatGeminiError(err);
      res.status(status).json({ error: message });
    }
  });

  app.post('/api/analyze', async (req: Request, res: Response) => {
    try {
      const { pdfBase64, useDefaultPdf, fileName, activeFileName } = req.body ?? {};
      const base64Data = resolvePdfBase64(pdfBase64, activeFileName || fileName, useDefaultPdf);
      const ai = getAiClient();

      const { response } = await generateContentWithRetry(
        ai,
        {
          model: 'gemini-4-hydrogen',
          contents: {
            parts: [
              {
                inlineData: {
                  mimeType: 'application/pdf',
                  data: base64Data,
                },
              },
              {
                text: `Analyze this official PDF document (${fileName || activeFileName || 'uploaded document'}) thoroughly and extract all structured entity details, identifiers, compliance obligations, referenced forms/publications, risk flags, and 4 sharp follow-up directives.

For extractedFields.category, strictly use one of: "entity", "identifier", "compliance", "contact".
For referencedForms.urgency, strictly use one of: "immediate", "annual", "reference".
For riskFlags.severity, strictly use one of: "critical", "warning", "info".
Ensure exact fidelity to every number, EIN, name control, address, form code, CEU, clock hour, and date written in the PDF.`,
              },
            ],
          },
          config: {
            systemInstruction:
              'You are a precision legal-compliance, credential, and tax document extraction engine. Never invent fields not supported by the PDF; use "Not specified" if absent.',
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
            responseMimeType: 'application/json',
            responseSchema: analysisSchema,
          },
        },
        { timeoutMs: 60000, maxRetries: 2, label: 'PDF analysis' }
      );

      const parsed = JSON.parse((response.text ?? '{}').trim());
      res.json({ analysis: parsed });
    } catch (err) {
      const { status, message } = formatGeminiError(err);
      res.status(status).json({ error: message });
    }
  });

  app.post('/api/roadmap', async (req: Request, res: Response) => {
    try {
      const { pdfBase64, useDefaultPdf, activeFileName, focusArea, extraCorpusDocs } = req.body ?? {};
      const base64Data = resolvePdfBase64(pdfBase64, activeFileName, useDefaultPdf);
      const corpusContext = buildMergedCorpusPromptContext(
        Array.isArray(extraCorpusDocs) ? extraCorpusDocs : []
      );
      const ai = getAiClient();

      const { response } = await generateContentWithRetry(
        ai,
        {
          model: 'gemini-4-hydrogen',
          contents: {
            parts: [
              {
                inlineData: {
                  mimeType: 'application/pdf',
                  data: base64Data,
                },
              },
              {
                text: `${corpusContext}

Generate a comprehensive, sequenced 6-to-8 step compliance and organizational execution roadmap grounded strictly in the attached PDF and the merged ${CORPUS_STATS.totalFiles}-PDF (${CORPUS_STATS.totalPages}-page) corpus above.${
                  focusArea ? ` Focus especially on: ${focusArea}.` : ''
                }

Include concrete IRS/government forms, Edovo retake completions if relevant, IACET credential positioning, specific timing windows, and exact verification criteria.
For priority, strictly use one of: "high", "medium", "standard".
Set unique slug ids like "step-1", "step-2", etc.`,
              },
            ],
          },
          config: {
            systemInstruction:
              'You are a senior tax-exempt compliance and organizational readiness architect. Produce crisp, practical, step-by-step obligations grounded in the merged corpus and attached PDF.',
            thinkingConfig: { thinkingLevel: ThinkingLevel.HIGH },
            responseMimeType: 'application/json',
            responseSchema: roadmapSchema,
          },
        },
        { timeoutMs: 75000, maxRetries: 2, label: 'Compliance roadmap generation' }
      );

      const steps = JSON.parse((response.text ?? '[]').trim());
      res.json({ steps });
    } catch (err) {
      const { status, message } = formatGeminiError(err);
      res.status(status).json({ error: message });
    }
  });

  app.post('/api/draft', async (req: Request, res: Response) => {
    try {
      const {
        templateType,
        customNotes,
        extraCorpusDocs,
        extraPdfsBase64 = [],
        outputLanguage = 'en',
        enableUnStandards = true,
        selectedUnFrameworks = ALL_UN_FRAMEWORK_IDS,
      } = req.body ?? {};
      const combined = await buildCombinedPdf(
        Array.isArray(extraPdfsBase64) ? extraPdfsBase64 : []
      );
      const corpusContext = buildMergedCorpusPromptContext(
        Array.isArray(extraCorpusDocs) ? extraCorpusDocs : []
      );
      const langMeta = getUnLanguageMeta((outputLanguage as UnLanguageCode) || 'en');
      const validFrameworks: UnFrameworkId[] = Array.isArray(selectedUnFrameworks)
        ? selectedUnFrameworks.filter((id): id is UnFrameworkId =>
            ALL_UN_FRAMEWORK_IDS.includes(id as UnFrameworkId)
          )
        : ALL_UN_FRAMEWORK_IDS;
      const unBlock =
        enableUnStandards && validFrameworks.length > 0
          ? `\n\n${buildUnDraftingPromptBlock(validFrameworks)}`
          : '';
      const ai = getAiClient();

      const { response } = await generateContentWithRetry(
        ai,
        {
          model: 'gemini-4-hydrogen',
          contents: {
            parts: [
              {
                inlineData: {
                  mimeType: 'application/pdf',
                  data: combined.base64,
                },
              },
              {
                text: `${corpusContext}${unBlock}

Draft a polished, ready-to-use "${templateType}" document synthesizing exact entity details (JON BRAMMER ENTERPRISE GOVERNMENT, EIN 43-3387304, Name Control JONB, 3801 South First St, Austin, TX 78704, Dec 09, 2026) and verified credentials from the combined ${combined.totalPages}-page Master PDF.
Output Language Requirement: Write the entire document naturally and professionally in **${langMeta.englishName} (${langMeta.nativeName})**. Keep official legal entity names ("JON BRAMMER ENTERPRISE GOVERNMENT"), EIN ("43-3387304"), Name Control ("JONB"), Austin TX address, IRS form numbers (CP575E, 1023, 990), and certificate codes (e.g., RAKK7UK, N96L8TK, EWT9VNK, LDN368K) verbatim for legal accuracy.
${customNotes ? `Additional instructions: ${customNotes}` : ''}

Format cleanly in Markdown with clear placeholders in [BRACKETS] only where information is genuinely absent from the corpus. Do not wrap the whole output in a code block.`,
              },
            ],
          },
          config: {
            systemInstruction:
              'You are JB-EG Core, authoring formal institutional correspondence, grant capability statements, SOPs, and governance policies directly from the combined Master PDF. When public UN governance standards are attached, apply them strictly to structure and enrich the drafted document without inventing nonexistent UN bodies.',
            thinkingConfig: { thinkingLevel: ThinkingLevel.MEDIUM },
          },
        },
        { timeoutMs: 75000, maxRetries: 2, label: 'Document draft generation' }
      );

      res.json({
        draft: response.text ?? '',
        language: langMeta.code,
        appliedUnFrameworks: enableUnStandards ? validFrameworks : [],
      });
    } catch (err) {
      const { status, message } = formatGeminiError(err);
      res.status(status).json({ error: message });
    }
  });

  app.post('/api/translate', async (req: Request, res: Response) => {
    try {
      const { content, targetLanguage = 'en' } = req.body ?? {};
      if (!content || typeof content !== 'string' || !content.trim()) {
        res.status(400).json({ error: 'Document content is required for translation.' });
        return;
      }

      const langMeta = getUnLanguageMeta((targetLanguage as UnLanguageCode) || 'en');
      const ai = getAiClient();

      const { response, usedModel } = await generateContentWithRetry(
        ai,
        {
          model: 'gemini-4-hydrogen',
          contents: {
            parts: [
              {
                text: `Translate the following institutional Markdown document accurately into **${langMeta.englishName} (${langMeta.nativeName})**, one of the six official United Nations languages.

Strict Preservation Rules:
1. Preserve all Markdown headings, bullet lists, tables, and formatting cleanly without wrapping in a code fence.
2. Keep official identifiers verbatim: "JON BRAMMER ENTERPRISE GOVERNMENT", "JON WILLIAM BRAMMER", EIN "43-3387304", Name Control "JONB", "3801 South First St, Austin, TX 78704", IRS Form/Notice codes (CP575E, 1023, 1023-EZ, 1024-A, 990, Pub 4557), and certificate codes (e.g., RAKK7UK, N96L8TK, PKK17UK, EWT9VNK, LDN368K).
3. Use formal, authoritative diplomatic/institutional terminology suitable for international governance and grant review.

Document to translate:
${content}`,
              },
            ],
          },
          config: {
            systemInstruction:
              'You are a precision UN-standard institutional translator across Arabic, Chinese, English, French, Russian, and Spanish. Preserve Markdown structure and legal identifiers verbatim.',
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          },
        },
        { primaryTimeoutMs: 12000, timeoutMs: 35000, maxRetries: 2, label: 'UN translation' }
      );

      res.json({
        translatedContent: response.text ?? content,
        language: langMeta.code,
        model: usedModel,
      });
    } catch (err) {
      const { status, message } = formatGeminiError(err);
      res.status(status).json({ error: message });
    }
  });

  app.get('/api/enclave/status', (_req: Request, res: Response) => {
    const t0 = performance.now();
    const summary = quantumEnclave.getStatusSummary();
    const enclaveLatencyMs = roundLatencyMs(performance.now() - t0);
    const packetBytes = Buffer.byteLength(JSON.stringify(summary), 'utf8');
    const telemetry: EnclaveTelemetryMetadata = {
      operation: 'poll',
      packetBytes,
      enclaveLatencyMs,
      keyEpoch: summary.activeEpoch,
      valid: true,
      recordedAtMs: Date.now(),
    };
    res.json({ ...summary, telemetry });
  });

  app.post('/api/enclave/verify', (req: Request, res: Response) => {
    const check = verifyGovGateCredentials(req.body);
    if (!check.authorized) {
      res.status(403).json({ error: check.reason || 'Government-only access verification failed.' });
      return;
    }
    const { token, expiresAtIso } = quantumEnclave.issueSessionToken(
      check.mode,
      check.verifiedBy,
      check.subject
    );
    res.json({
      verification: {
        mode: check.mode,
        ...(check.mode === 'agency-email' ? { agencyEmail: check.subject } : {}),
        verifiedLabel: check.verifiedBy,
        verifiedAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        sessionToken: token,
        expiresAtIso,
      },
      enclaveStatus: quantumEnclave.getStatusSummary(),
    });
  });

  app.post('/api/enclave/rotate', (req: Request, res: Response) => {
    const claims = requireEnclaveAuth(req, res);
    if (!claims) return;
    const rawReason = typeof req.body?.reason === 'string' ? req.body.reason.trim() : '';
    const reason = rawReason.slice(0, 140) || 'Operator-initiated post-quantum key epoch rotation';
    const t0 = performance.now();
    const rotatedEntry = quantumEnclave.rotateKeys(reason, claims.verifiedBy);
    const status = quantumEnclave.getStatusSummary();
    const enclaveLatencyMs = roundLatencyMs(performance.now() - t0);
    const packetBytes = Buffer.byteLength(JSON.stringify(status), 'utf8');
    const telemetry: EnclaveTelemetryMetadata = {
      operation: 'rotate',
      packetBytes,
      enclaveLatencyMs,
      keyEpoch: status.activeEpoch,
      valid: true,
      recordedAtMs: Date.now(),
    };
    res.json({
      rotatedEntry,
      status,
      telemetry,
    });
  });

  app.get('/api/enclave/rotation-report', (req: Request, res: Response) => {
    const claims = requireEnclaveAuth(req, res);
    if (!claims) return;
    const t0 = performance.now();
    const report = quantumEnclave.exportSignedRotationReport(claims.verifiedBy);
    const verification = quantumEnclave.verifySignedRotationReport(report);
    const enclaveLatencyMs = roundLatencyMs(performance.now() - t0);
    const packetBytes = Buffer.byteLength(JSON.stringify(report), 'utf8');
    const telemetry: EnclaveTelemetryMetadata = {
      operation: 'report',
      packetBytes,
      enclaveLatencyMs,
      keyEpoch: report.activeEpoch,
      valid: verification.valid,
      recordedAtMs: Date.now(),
    };
    res.json({ report, verification, telemetry });
  });

  app.post('/api/enclave/rotation-report/verify', (req: Request, res: Response) => {
    const claims = requireEnclaveAuth(req, res);
    if (!claims) return;
    const candidate = req.body?.report ?? req.body;
    if (
      !candidate ||
      typeof candidate !== 'object' ||
      !candidate.publicVerificationKeys ||
      !candidate.signatures ||
      !Array.isArray(candidate.rotationAuditLog)
    ) {
      res.status(400).json({
        error: 'A valid signed JSON rotation verification report object is required.',
      });
      return;
    }

    const t0 = performance.now();
    const verification = quantumEnclave.verifySignedRotationReport(
      candidate as SignedRotationReport
    );
    const enclaveLatencyMs = roundLatencyMs(performance.now() - t0);
    const packetBytes = Buffer.byteLength(JSON.stringify(candidate), 'utf8');
    const telemetry: EnclaveTelemetryMetadata = {
      operation: 'report',
      packetBytes,
      enclaveLatencyMs,
      keyEpoch: verification.signingEpoch,
      valid: verification.valid,
      recordedAtMs: Date.now(),
    };
    res.json({ verification, telemetry });
  });

  app.post('/api/enclave/badge-report', (req: Request, res: Response) => {
    const claims = requireEnclaveAuth(req, res);
    if (!claims) return;

    const body = req.body ?? {};
    const rawMode = body.operationalMode;
    const operationalMode: TelemetryOperationalMode =
      rawMode === 'simulation' || rawMode === 'non-simulation' || rawMode === 'inactive'
        ? rawMode
        : 'non-simulation';

    const conf = body.confirmation && typeof body.confirmation === 'object' ? body.confirmation : {};
    const boundCredentialCount =
      typeof body.boundCredentialCount === 'number' && Number.isFinite(body.boundCredentialCount)
        ? body.boundCredentialCount
        : 0;
    const totalSystemCredentials =
      typeof body.totalSystemCredentials === 'number' && Number.isFinite(body.totalSystemCredentials)
        ? body.totalSystemCredentials
        : 39;

    const t0 = performance.now();
    const report = quantumEnclave.exportSignedBadgeConfirmationReport({
      actor: claims.verifiedBy,
      confirmation: {
        confirmed: Boolean(conf.confirmed),
        confirmedAt: typeof conf.confirmedAt === 'string' ? conf.confirmedAt : null,
        confirmedBy: typeof conf.confirmedBy === 'string' ? conf.confirmedBy : null,
      },
      operationalMode,
      boundCredentialCount,
      totalSystemCredentials,
    });
    const verification = quantumEnclave.verifySignedBadgeConfirmationReport(report);
    const enclaveLatencyMs = roundLatencyMs(performance.now() - t0);
    const packetBytes = Buffer.byteLength(JSON.stringify(report), 'utf8');
    const telemetry: EnclaveTelemetryMetadata = {
      operation: 'badge-report',
      packetBytes,
      enclaveLatencyMs,
      keyEpoch: report.activeEpoch,
      valid: verification.valid,
      recordedAtMs: Date.now(),
    };
    res.json({ report, verification, telemetry });
  });

  app.post('/api/enclave/badge-report/verify', (req: Request, res: Response) => {
    const claims = requireEnclaveAuth(req, res);
    if (!claims) return;
    const candidate = req.body?.report ?? req.body;
    if (
      !candidate ||
      typeof candidate !== 'object' ||
      !candidate.publicVerificationKeys ||
      !candidate.signatures ||
      !candidate.badgeScopeClarification ||
      !candidate.confirmationStatus ||
      !candidate.operationalModeStatus
    ) {
      res.status(400).json({
        error: 'A valid signed badge & confirmation status JSON report object is required.',
      });
      return;
    }

    const t0 = performance.now();
    const verification = quantumEnclave.verifySignedBadgeConfirmationReport(
      candidate as SignedBadgeConfirmationReport
    );
    const enclaveLatencyMs = roundLatencyMs(performance.now() - t0);
    const packetBytes = Buffer.byteLength(JSON.stringify(candidate), 'utf8');
    const telemetry: EnclaveTelemetryMetadata = {
      operation: 'badge-report',
      packetBytes,
      enclaveLatencyMs,
      keyEpoch: verification.signingEpoch,
      valid: verification.valid,
      recordedAtMs: Date.now(),
    };
    res.json({ verification, telemetry });
  });

  app.post('/api/enclave/validate', (req: Request, res: Response) => {
    const claims = requireEnclaveAuth(req, res);
    if (!claims) return;
    const { dispatchId, classificationBanner, targetAgency, subject, envelope } = req.body ?? {};
    if (
      typeof dispatchId !== 'string' ||
      typeof classificationBanner !== 'string' ||
      typeof targetAgency !== 'string' ||
      typeof subject !== 'string' ||
      !envelope ||
      typeof envelope !== 'object'
    ) {
      res.status(400).json({ error: 'Valid dispatch metadata and PQC envelope are required for enclave validation.' });
      return;
    }

    const t0 = performance.now();
    const { receipt } = quantumEnclave.validateEnvelope({
      dispatchId,
      classificationBanner,
      targetAgency,
      subject,
      envelope: envelope as PqcEncryptedEnvelope,
    });
    const enclaveLatencyMs = roundLatencyMs(performance.now() - t0);
    const packetBytes = computeEnvelopeTotalBytes(envelope as PqcEncryptedEnvelope);
    const telemetry: EnclaveTelemetryMetadata = {
      operation: 'validate',
      packetBytes,
      enclaveLatencyMs,
      keyEpoch: receipt.keyEpoch,
      valid: receipt.valid,
      recordedAtMs: Date.now(),
    };
    res.json({ receipt, telemetry });
  });

  app.post('/api/enclave/reseal', (req: Request, res: Response) => {
    const claims = requireEnclaveAuth(req, res);
    if (!claims) return;
    const { dispatchId, classificationBanner, targetAgency, subject, envelope } = req.body ?? {};
    if (
      typeof dispatchId !== 'string' ||
      typeof classificationBanner !== 'string' ||
      typeof targetAgency !== 'string' ||
      typeof subject !== 'string' ||
      !envelope ||
      typeof envelope !== 'object'
    ) {
      res.status(400).json({ error: 'Valid dispatch metadata and PQC envelope are required for re-sealing.' });
      return;
    }

    const t0 = performance.now();
    const priorValidation = quantumEnclave.validateEnvelope({
      dispatchId,
      classificationBanner,
      targetAgency,
      subject,
      envelope: envelope as PqcEncryptedEnvelope,
    });

    if (!priorValidation.receipt.valid || !priorValidation.decrypted) {
      res.status(400).json({
        error:
          priorValidation.receipt.enclaveNote ||
          'Cannot re-seal dispatch: existing cryptographic envelope failed validation inside the enclave.',
        receipt: priorValidation.receipt,
      });
      return;
    }

    const freshEnvelope = quantumEnclave.sealDispatch({
      dispatchId,
      classificationBanner,
      targetAgency,
      subject,
      executiveBrief: priorValidation.decrypted.executiveBrief,
      fullMarkdown: priorValidation.decrypted.fullMarkdown,
    });

    const freshValidation = quantumEnclave.validateEnvelope({
      dispatchId,
      classificationBanner,
      targetAgency,
      subject,
      envelope: freshEnvelope,
    });
    const enclaveLatencyMs = roundLatencyMs(performance.now() - t0);
    const packetBytes = computeEnvelopeTotalBytes(freshEnvelope);
    const telemetry: EnclaveTelemetryMetadata = {
      operation: 'reseal',
      packetBytes,
      enclaveLatencyMs,
      keyEpoch: freshValidation.receipt.keyEpoch,
      valid: freshValidation.receipt.valid,
      recordedAtMs: Date.now(),
    };

    res.json({
      pqcEnvelope: freshEnvelope,
      receipt: freshValidation.receipt,
      enclaveStatus: quantumEnclave.getStatusSummary(),
      telemetry,
    });
  });

  app.get('/api/enclave/stress-test', (_req: Request, res: Response) => {
    const report = quantumEnclave.getLatestStressTestReport();
    res.json({ report });
  });

  app.post('/api/enclave/stress-test', (req: Request, res: Response) => {
    const claims = requireEnclaveAuth(req, res);
    if (!claims) return;

    const rawRounds = Number(req.body?.roundsPerNode);
    const roundsPerNode = Number.isFinite(rawRounds)
      ? Math.min(Math.max(Math.floor(rawRounds), 1), 5)
      : 3;
    const save = req.body?.save !== false;
    const active = req.body?.active !== false;

    const report = quantumEnclave.runCryptographicStressTest({
      actor: claims.verifiedBy,
      roundsPerNode,
      save,
      active,
    });

    if (save) {
      quantumEnclave.ensureDailyBackupSnapshot('manual', `${claims.verifiedBy} (Stress Test Save)`);
    }

    const telemetry: EnclaveTelemetryMetadata = {
      operation: 'stress-test',
      packetBytes: report.totalBytesProcessed,
      enclaveLatencyMs: report.totalDurationMs,
      keyEpoch: report.signingEpoch,
      valid: report.overallStatus === 'PASSED',
      recordedAtMs: Date.now(),
    };

    res.json({
      report,
      enclaveStatus: quantumEnclave.getStatusSummary(),
      telemetry,
    });
  });

  app.patch('/api/enclave/stress-test', (req: Request, res: Response) => {
    const claims = requireEnclaveAuth(req, res);
    if (!claims) return;

    const active = Boolean(req.body?.active);
    const report = quantumEnclave.setStressTestActiveState(active);
    if (!report) {
      res.status(404).json({ error: 'No saved cryptographic stress test report found yet.' });
      return;
    }
    res.json({ report });
  });

  app.get('/api/enclave/backups', (req: Request, res: Response) => {
    const claims = requireEnclaveAuth(req, res);
    if (!claims) return;
    const snapshots = quantumEnclave.listDailyBackupSnapshots();
    const verificationLogs = quantumEnclave.getVerificationLogs();
    const schedule = quantumEnclave.getBackupScheduleInfo();
    res.json({
      snapshots,
      verificationLogs,
      ...schedule,
    });
  });

  app.post('/api/enclave/backups/snapshot', (req: Request, res: Response) => {
    const claims = requireEnclaveAuth(req, res);
    if (!claims) return;
    const rawTrigger = req.body?.trigger;
    const trigger: 'daily-auto' | 'manual' = rawTrigger === 'daily-auto' ? 'daily-auto' : 'manual';

    const t0 = performance.now();
    const snapshot = quantumEnclave.ensureDailyBackupSnapshot(trigger, claims.verifiedBy);
    const enclaveLatencyMs = roundLatencyMs(performance.now() - t0);
    const packetBytes = Buffer.byteLength(JSON.stringify(snapshot), 'utf8');
    const telemetry: EnclaveTelemetryMetadata = {
      operation: 'backup',
      packetBytes,
      enclaveLatencyMs,
      keyEpoch: snapshot.signingEpoch,
      valid: true,
      recordedAtMs: Date.now(),
    };
    res.json({
      snapshot,
      snapshots: quantumEnclave.listDailyBackupSnapshots(),
      verificationLogs: quantumEnclave.getVerificationLogs(),
      ...quantumEnclave.getBackupScheduleInfo(),
      telemetry,
    });
  });

  app.get('/api/enclave/backups/:snapshotId/download', (req: Request, res: Response) => {
    const claims = requireEnclaveAuth(req, res);
    if (!claims) return;
    const snapshotId = String(req.params.snapshotId || '').trim();
    if (!/^JBEG-BKP-[A-Z0-9-]+$/.test(snapshotId)) {
      res.status(400).json({ error: 'Invalid backup snapshot identifier.' });
      return;
    }
    const snapshot = quantumEnclave.readDailyBackupSnapshot(snapshotId);
    if (!snapshot) {
      res.status(404).json({ error: 'Requested daily backup snapshot was not found.' });
      return;
    }
    res.json({ snapshot });
  });

  app.get('/api/neural-comm/broadcasts', (req: Request, res: Response) => {
    const claims = requireEnclaveAuth(req, res);
    if (!claims) return;
    res.json({ broadcasts: quantumEnclave.listBroadcastBulletins() });
  });

  app.post('/api/neural-comm/broadcasts', (req: Request, res: Response) => {
    const claims = requireEnclaveAuth(req, res);
    if (!claims) return;
    const body = req.body ?? {};
    const title = typeof body.title === 'string' ? body.title.trim().slice(0, 180) : '';
    const scriptText = typeof body.scriptText === 'string' ? body.scriptText.trim().slice(0, 2400) : '';
    const channel =
      typeof body.channel === 'string' && body.channel.trim()
        ? body.channel.trim().slice(0, 120)
        : 'Signal Traffic & Encrypted Dispatch Operations';
    const targetAgency =
      typeof body.targetAgency === 'string' && body.targetAgency.trim()
        ? body.targetAgency.trim().slice(0, 160)
        : 'Authorized Public-Sector Agencies';
    const classificationBanner =
      typeof body.classificationBanner === 'string' && body.classificationBanner.trim()
        ? body.classificationBanner.trim().slice(0, 160)
        : 'OFFICIAL GOVERNMENT ACCESS ONLY — AUTHORIZED PUBLIC-SECTOR RECIPIENTS';
    const precedence: BroadcastPrecedence =
      body.precedence === 'IMMEDIATE' || body.precedence === 'PRIORITY' || body.precedence === 'ROUTINE'
        ? body.precedence
        : 'PRIORITY';
    const boundCredentialCount =
      typeof body.boundCredentialCount === 'number' && Number.isFinite(body.boundCredentialCount)
        ? Math.max(0, Math.min(500, Math.floor(body.boundCredentialCount)))
        : 39;
    const sourceDispatchId =
      typeof body.sourceDispatchId === 'string' && body.sourceDispatchId.trim()
        ? body.sourceDispatchId.trim().slice(0, 60)
        : undefined;

    if (!title || !scriptText) {
      res.status(400).json({ error: 'Broadcast title and bulletin script text are required.' });
      return;
    }

    const t0 = performance.now();
    const broadcast = quantumEnclave.publishBroadcastBulletin({
      title,
      channel,
      targetAgency,
      classificationBanner,
      precedence,
      scriptText,
      boundCredentialCount,
      publishedBy: claims.verifiedBy,
      sourceDispatchId,
    });
    const enclaveLatencyMs = roundLatencyMs(performance.now() - t0);
    const packetBytes = Buffer.byteLength(JSON.stringify(broadcast), 'utf8');
    const telemetry: EnclaveTelemetryMetadata = {
      operation: 'broadcast',
      packetBytes,
      enclaveLatencyMs,
      keyEpoch: broadcast.keyEpoch,
      valid: true,
      recordedAtMs: Date.now(),
    };
    res.json({
      broadcast,
      broadcasts: quantumEnclave.listBroadcastBulletins(),
      telemetry,
    });
  });

  app.patch('/api/neural-comm/broadcasts/:id', (req: Request, res: Response) => {
    const claims = requireEnclaveAuth(req, res);
    if (!claims) return;
    const id = String(req.params.id || '').trim();
    const status = req.body?.status === 'ARCHIVED' ? 'ARCHIVED' : 'ACTIVE';
    const updated = quantumEnclave.setBroadcastBulletinStatus(id, status);
    if (!updated) {
      res.status(404).json({ error: 'Broadcast bulletin not found.' });
      return;
    }
    res.json({
      broadcast: updated,
      broadcasts: quantumEnclave.listBroadcastBulletins(),
    });
  });

  app.post('/api/neural-comm', async (req: Request, res: Response) => {
    try {
      const claims = requireEnclaveAuth(req, res);
      if (!claims) return;

      const {
        channel = 'Inter-Agency Executive Dispatch',
        targetAgency = 'U.S. Federal & Texas State Partner Agencies',
        directivePrompt = '',
        boundCredentialIds,
        fccTechniqueId,
        extraCorpusDocs = [],
        extraPdfsBase64 = [],
        outputLanguage = 'en',
      } = req.body ?? {};

      const certItems = INITIAL_CORPUS_ITEMS.filter((i) => i.issuer !== 'IRS');
      const selectedIds = Array.isArray(boundCredentialIds) && boundCredentialIds.length > 0
        ? new Set(boundCredentialIds.map(String))
        : null;
      const boundCerts = selectedIds
        ? certItems.filter((item) => selectedIds.has(item.id))
        : certItems;

      const boundListText = boundCerts
        .map(
          (c, idx) =>
            `${idx + 1}. [${c.issuer} | ${c.status}${c.code ? ` | Code: ${c.code}` : ''}] ${c.title} (${c.date}${
              c.clockHours > 0 ? `, ${c.clockHours} hrs, ${c.ceus} CEUs` : ''
            })`
        )
        .join('\n');

      const totalBoundHours = boundCerts.reduce((s, c) => s + c.clockHours, 0).toFixed(2);
      const totalBoundCeus = boundCerts.reduce((s, c) => s + c.ceus, 0).toFixed(2);

      const combined = await buildCombinedPdf(
        Array.isArray(extraPdfsBase64) ? extraPdfsBase64 : []
      );
      const corpusContext = buildMergedCorpusPromptContext(
        Array.isArray(extraCorpusDocs) ? extraCorpusDocs : []
      );
      const langMeta = getUnLanguageMeta((outputLanguage as UnLanguageCode) || 'en');
      const enclaveSummary = quantumEnclave.getStatusSummary();
      const ai = getAiClient();

      const { response } = await generateContentWithRetry(
        ai,
        {
          model: 'gemini-4-hydrogen',
          contents: {
            parts: [
              {
                inlineData: {
                  mimeType: 'application/pdf',
                  data: combined.base64,
                },
              },
              {
                text: `${corpusContext}

=== GOVERNMENT-ONLY NEURAL COMMUNICATION TASK ===
Access Policy: OFFICIAL GOVERNMENT ACCESS ONLY — PUBLIC/COMMERCIAL DISTRIBUTION RESTRICTED
Authorized Session Verification: ${claims.verifiedBy}
Cryptographic Protection: Sealed in Isolated Node.js Software Enclave under Active Key Epoch #${enclaveSummary.activeEpoch} (${enclaveSummary.activeKeyId}) using Hybrid ML-KEM-1024 (NIST FIPS 203) + X25519 + HKDF-SHA-512 + AES-256-GCM and Dual ML-DSA-65 (NIST FIPS 204) + Ed25519 signatures.
Channel Type: ${channel}
Target Government Recipient: ${targetAgency}
Output Language: ${langMeta.englishName} (${langMeta.nativeName})

Bound Certifications (${boundCerts.length} of ${certItems.length} total certificates; ${totalBoundHours} Clock Hours; ${totalBoundCeus} IACET CEUs):
${boundListText}

Priority Anchor Credentials Requested:
- Business Communication (Code: JDHDD0K, Jan 17, 2026, 1.00 Clock Hour, 0.10 IACET CEU)
- Train-the-Trainer: Training Methods (Corrections) (Code: MDP68HK, Jan 05, 2026, 0.25 Clock Hour)
- Plus entity authority under IRS Notice CP575E (EIN 43-3387304, Name Control JONB, Dec 09, 2026, 3801 South First St, Austin, TX 78704).

${buildFccCommunicationDirectiveBlock(typeof fccTechniqueId === 'string' ? fccTechniqueId : undefined)}

${
  channel === 'Signal Traffic & Encrypted Dispatch Operations'
    ? `\nChannel-Specific Signal Traffic Mandate (Standard Digital Network & ICS Communications Only):
- Structure the dispatch around **authorized digital network signal traffic**, **FEMA/NIMS ICS-205 Communications Unit (COML) radio/data message precedence** (Emergency / Priority / Routine using NIMS plain-text standards from N96L8TK & PKK17UK), and **post-quantum encrypted packet/envelope telemetry** (ML-KEM-1024 + X25519 + AES-256-GCM + ML-DSA-65 + Ed25519 + RAKK7UK boundary controls).
- Explicitly define signal traffic as encrypted HTTPS/JSON dispatch traffic, authorized public-safety radio/data routing, and network audit telemetry—never biological signals or ungrounded wireless human-brain links.\n`
    : channel === 'FCC Strategic & Public Safety Communications'
    ? `\nChannel-Specific FCC Strategic Communications Mandate:
- Structure the dispatch around **FCC Plain Writing Act inverted-pyramid clarity**, **5-element WEA/EAS alert formatting** (Source, Event, Scope, Action, Next Update), **accessible transcript-first parity**, and **47 CFR Part 15/90/97 licensing boundaries**.
- Explicitly reference verified sender authentication (EIN 43-3387304 / JONB + Post-Quantum Enclave signatures) and cross-map Business Communication (JDHDD0K), Organizational Communication (55DLE9K), Media & Social Media (9FR4VNK), and Safety Communication (22882XK).\n`
    : ''
}${directivePrompt ? `Specific Government Mission / Message Notes: ${directivePrompt}` : 'Draft a comprehensive neural government-only executive communication uniting all bound certifications, FCC plain-language & public-safety communication techniques, corrections training authority, ICS emergency command, and NIST/CJIS-aligned data safeguards.'}

Strict Requirements:
1. Make "classificationBanner" clearly state: "OFFICIAL GOVERNMENT ACCESS ONLY — AUTHORIZED PUBLIC-SECTOR RECIPIENTS".
2. Include a concise, clear 3-to-4 sentence "executiveBrief" suitable for spoken neural audio briefing.
3. In "fullMarkdown", produce a structured, formal institutional government dispatch containing:
   - Official Government Header Block (Dispatch ID, To: ${targetAgency}, From: JON BRAMMER ENTERPRISE GOVERNMENT / EIN 43-3387304 / JONB, Active Key Epoch ${enclaveSummary.activeKeyId}, Access Restriction Notice)
   - Neural Synthesis & Multi-Channel Architecture (referencing Business Communication JDHDD0K, Organizational Communication 55DLE9K, Virtual Teams Communication KD5KVDK, Beyond Email K72KDKK, Introduction to AI, Python, and CS Principles)
   - Complete Credential Authority Schedule explicitly synthesizing ALL ${boundCerts.length} bound certifications (grouping passed competencies, ${totalBoundHours} clock hours / ${totalBoundCeus} CEUs, and transparently noting the 3 Edovo legal modules marked "Needs Improvement" for full accuracy)
   - Post-Quantum Cryptographic Seal & Government-Only Access Governance (detailing ML-KEM-1024 + X25519 + AES-256-GCM confidentiality, dual ML-DSA-65 + Ed25519 authenticity, and public CJIS / Pub 4557 / NIST SP 800-53 boundary controls; clearly stating the enclave is a software process-memory cryptographic enclave, not hardware SGX/classified networks).
4. Write in ${langMeta.englishName} (${langMeta.nativeName}) while preserving exact entity names, EIN 43-3387304, JONB, and certificate codes verbatim.`,
              },
            ],
          },
          config: {
            systemInstruction:
              `You are JB-EG Core Neural Communications Engine authoring a Government-Access-Only institutional communication backed by all bound certifications in the ${CORPUS_STATS.totalPages}-page Master PDF (${CORPUS_STATS.totalFiles} files) and sealed in a post-quantum Node.js software cryptographic enclave. Never fabricate classified clearance, hardware TEE attestation, biological/human wireless neural links, or restricted federal network access; maintain 100% factual fidelity to EIN 43-3387304 and the exact certificate codes.`,
            thinkingConfig: { thinkingLevel: ThinkingLevel.MEDIUM },
            responseMimeType: 'application/json',
            responseSchema: neuralCommSchema,
          },
        },
        { timeoutMs: 75000, maxRetries: 2, label: 'Neural GovComm dispatch generation' }
      );

      const parsed = JSON.parse((response.text ?? '{}').trim());
      const dispatchId = parsed.dispatchId || `JBEG-GOV-${Date.now().toString().slice(-6)}`;
      const classificationBanner =
        parsed.classificationBanner ||
        'OFFICIAL GOVERNMENT ACCESS ONLY — AUTHORIZED PUBLIC-SECTOR RECIPIENTS';
      const subject = parsed.subject || `${channel} — ${targetAgency}`;
      const executiveBrief = parsed.executiveBrief || '';
      const fullMarkdown = parsed.fullMarkdown || '';

      const t0 = performance.now();
      const pqcEnvelope = quantumEnclave.sealDispatch({
        dispatchId,
        classificationBanner,
        targetAgency,
        subject,
        executiveBrief,
        fullMarkdown,
      });

      const { receipt } = quantumEnclave.validateEnvelope({
        dispatchId,
        classificationBanner,
        targetAgency,
        subject,
        envelope: pqcEnvelope,
      });
      const enclaveLatencyMs = roundLatencyMs(performance.now() - t0);
      const packetBytes = computeEnvelopeTotalBytes(pqcEnvelope);
      const telemetry: EnclaveTelemetryMetadata = {
        operation: 'seal',
        packetBytes,
        enclaveLatencyMs,
        keyEpoch: receipt.keyEpoch,
        valid: receipt.valid,
        recordedAtMs: Date.now(),
      };

      res.json({
        dispatch: {
          id: `nc-${Date.now()}`,
          dispatchId,
          classificationBanner,
          channel,
          targetAgency,
          subject,
          executiveBrief,
          fullMarkdown,
          citedCredentialCodes: Array.isArray(parsed.citedCredentialCodes)
            ? parsed.citedCredentialCodes
            : [],
          boundCredentialCount: boundCerts.length,
          language: langMeta.code,
          verifiedBy: claims.verifiedBy,
          createdAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          pqcEnvelope,
          lastValidation: receipt,
        },
        enclaveStatus: quantumEnclave.getStatusSummary(),
        telemetry,
      });
    } catch (err) {
      const { status, message } = formatGeminiError(err);
      res.status(status).json({ error: message });
    }
  });

  app.post('/api/neural-comm/audio', async (req: Request, res: Response) => {
    try {
      const claims = requireEnclaveAuth(req, res);
      if (!claims) return;

      const { scriptText, voiceName = 'Kore' } = req.body ?? {};
      if (!scriptText || typeof scriptText !== 'string' || !scriptText.trim()) {
        res.status(400).json({ error: 'Communication text is required for neural audio synthesis.' });
        return;
      }

      const allowedVoices = ['Puck', 'Charon', 'Kore', 'Fenrir', 'Zephyr'];
      const safeVoice = allowedVoices.includes(voiceName) ? voiceName : 'Kore';
      const clippedScript = scriptText.trim().slice(0, 2400);

      const ttsAi = getTtsClient();
      const { response } = await generateContentWithRetry(
        ttsAi,
        {
          model: 'gemini-3.8-flash-lite-tts',
          contents: [
            {
              role: 'user',
              parts: [
                {
                  text: clippedScript,
                  speechMetadata: {
                    style: 'Clear, authoritative U.S. government executive briefing anchor',
                  },
                },
              ],
            },
          ],
          config: {
            responseModalities: ['AUDIO'],
            speechConfig: {
              voiceConfig: {
                prebuiltVoiceConfig: { voiceName: safeVoice },
              },
            },
          },
        },
        { timeoutMs: 45000, maxRetries: 2, label: 'Neural TTS synthesis' }
      );

      const base64Audio =
        response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
      if (!base64Audio) {
        throw new Error('Neural audio model did not return an audio payload.');
      }

      res.json({
        audioBase64: base64Audio,
        mimeType: 'audio/wav',
        voiceName: safeVoice,
      });
    } catch (err) {
      const { status, message } = formatGeminiError(err);
      res.status(status).json({ error: message });
    }
  });

  app.get('/api/unified/hub', async (_req: Request, res: Response) => {
    const tTotal0 = performance.now();

    const corpusPromise = (async () => {
      const t0 = performance.now();
      const combined = await buildCombinedPdf();
      return {
        combined,
        latencyMs: roundLatencyMs(performance.now() - t0),
      };
    })();

    const femaPromise = (async () => {
      const t0 = performance.now();
      const data = await fetchOpenFemaDisasters('TX', undefined, 5);
      return {
        data,
        latencyMs: roundLatencyMs(performance.now() - t0),
      };
    })();

    const dojPromise = (async () => {
      const t0 = performance.now();
      const data = await fetchDojPublicReleases(undefined, 5);
      return {
        data,
        latencyMs: roundLatencyMs(performance.now() - t0),
      };
    })();

    const fccPromise = (async () => {
      const t0 = performance.now();
      const data = await fetchFccPublicReleases(undefined, 5);
      return {
        data,
        latencyMs: roundLatencyMs(performance.now() - t0),
      };
    })();

    const tEnclave0 = performance.now();
    const enclaveStatus = quantumEnclave.getStatusSummary();
    const backupSnapshots = quantumEnclave.listDailyBackupSnapshots();
    const verificationLogs = quantumEnclave.getVerificationLogs();
    const broadcasts = quantumEnclave.listBroadcastBulletins();
    const enclaveLatencyMs = roundLatencyMs(performance.now() - tEnclave0);

    const [corpusRes, femaRes, dojRes, fccRes] = await Promise.allSettled([
      corpusPromise,
      femaPromise,
      dojPromise,
      fccPromise,
    ]);

    const corpus =
      corpusRes.status === 'fulfilled'
        ? {
            totalFiles: corpusRes.value.combined.totalFiles,
            totalPages: corpusRes.value.combined.totalPages,
            byteLength: corpusRes.value.combined.bytes.byteLength,
          }
        : { totalFiles: BUNDLED_PDF_FILES.length, totalPages: CORPUS_STATS.totalPages, byteLength: 0 };

    const geminiKeyConfigured = Boolean(process.env.GEMINI_API_KEY?.trim());

    const services: UnifiedApiServiceEntry[] = [
      {
        id: 'gemini-4-hydrogen',
        name: 'Gemini 4 Hydrogen Core',
        category: 'AI Engine',
        endpoint: '/api/intelligence/reason · /api/unified/synthesize',
        modelOrProtocol: 'gemini-4-hydrogen (Search Grounding + Tools)',
        status: geminiKeyConfigured ? 'ACTIVE' : 'DEGRADED',
        latencyMs: roundLatencyMs(performance.now() - tTotal0),
        detail: geminiKeyConfigured
          ? 'Primary multimodal reasoning, PDF extraction, compliance planning, UN translation, and encrypted dispatch drafting.'
          : 'GEMINI_API_KEY is not configured in Settings > Secrets.',
      },
      {
        id: 'gemini-3-8-tts',
        name: 'Gemini 3.8 Neural Audio TTS',
        category: 'AI Engine',
        endpoint: '/api/neural-comm/audio',
        modelOrProtocol: 'gemini-3.8-flash-lite-tts (v1beta)',
        status: geminiKeyConfigured ? 'ACTIVE' : 'DEGRADED',
        latencyMs: null,
        detail: 'Executive WAV briefing synthesis for Neural Dispatches and Neural Broadcast bulletins.',
      },
      {
        id: 'gemini-4-neon',
        name: 'Gemini 4 Neon Engine',
        category: 'AI Engine',
        endpoint: 'Paid Tier Model Slot',
        modelOrProtocol: 'gemini-4-neon',
        status: 'PAID_KEY_REQUIRED',
        latencyMs: null,
        detail: 'Inactive: paid API key setup was declined. Active reasoning remains on Gemini 4 Hydrogen.',
      },
      {
        id: 'combined-master-pdf',
        name: 'Combined Master PDF Corpus',
        category: 'Master Corpus',
        endpoint: '/api/combined-pdf · /api/analyze · /api/roadmap',
        modelOrProtocol: 'pdf-lib Merged Ledger',
        status: corpusRes.status === 'fulfilled' ? 'ACTIVE' : 'DEGRADED',
        latencyMs: corpusRes.status === 'fulfilled' ? corpusRes.value.latencyMs : null,
        recordCount: corpus.totalPages,
        detail: `${corpus.totalFiles} files merged (${corpus.totalPages} pages · ${Math.round(
          corpus.byteLength / 1024
        )} KB).`,
      },
      {
        id: 'openfema-v2',
        name: 'OpenFEMA v2 Disaster Feed',
        category: 'Public Open Data',
        endpoint: '/api/fema/disasters',
        modelOrProtocol: 'fema.gov/api/open/v2 REST',
        status: femaRes.status === 'fulfilled' ? 'ACTIVE' : 'DEGRADED',
        latencyMs: femaRes.status === 'fulfilled' ? femaRes.value.latencyMs : null,
        recordCount: femaRes.status === 'fulfilled' ? femaRes.value.data.records.length : 0,
        detail:
          femaRes.status === 'fulfilled'
            ? `Connected to live Region 6 (TX) DisasterDeclarationsSummaries (${femaRes.value.data.records.length} recent records).`
            : femaRes.reason instanceof Error
            ? femaRes.reason.message
            : 'OpenFEMA feed unreachable.',
      },
      {
        id: 'doj-open-data',
        name: 'DOJ Public Open Data',
        category: 'Public Open Data',
        endpoint: '/api/doj/releases',
        modelOrProtocol: 'justice.gov/api/v1 REST',
        status: dojRes.status === 'fulfilled' ? 'ACTIVE' : 'DEGRADED',
        latencyMs: dojRes.status === 'fulfilled' ? dojRes.value.latencyMs : null,
        recordCount: dojRes.status === 'fulfilled' ? dojRes.value.data.records.length : 0,
        detail:
          dojRes.status === 'fulfilled'
            ? `Connected to live justice.gov press releases (${dojRes.value.data.records.length} recent releases).`
            : dojRes.reason instanceof Error
            ? dojRes.reason.message
            : 'DOJ Open Data feed unreachable.',
      },
      {
        id: 'fcc-public-register',
        name: 'FCC Public Strategy & Rulemaking Feed',
        category: 'Public Open Data',
        endpoint: '/api/fcc/releases',
        modelOrProtocol: 'federalregister.gov FCC REST',
        status: fccRes.status === 'fulfilled' ? 'ACTIVE' : 'DEGRADED',
        latencyMs: fccRes.status === 'fulfilled' ? fccRes.value.latencyMs : null,
        recordCount: fccRes.status === 'fulfilled' ? fccRes.value.data.records.length : 0,
        detail:
          fccRes.status === 'fulfilled'
            ? `Connected to live FCC Federal Register notices/rules (${fccRes.value.data.records.length} recent items) + plain-language & PSHSB techniques.`
            : fccRes.reason instanceof Error
            ? fccRes.reason.message
            : 'FCC Federal Register feed unreachable.',
      },
      {
        id: 'pqc-enclave-backups',
        name: 'Post-Quantum Enclave & Daily Backups',
        category: 'Cryptographic Enclave',
        endpoint: '/api/enclave/status · /api/enclave/backups',
        modelOrProtocol: 'ML-KEM-1024 + X25519 + ML-DSA-65 + Ed25519',
        status: 'ACTIVE',
        latencyMs: enclaveLatencyMs,
        recordCount: backupSnapshots.length,
        detail: `Epoch #${enclaveStatus.activeEpoch} (${enclaveStatus.activeKeyId}) · ${backupSnapshots.length} localized backup snapshots · ${verificationLogs.length} verification logs.`,
      },
      {
        id: 'neural-broadcast-board',
        name: 'Neural Communications Broadcast',
        category: 'Communications',
        endpoint: '/api/neural-comm · /api/neural-comm/broadcasts',
        modelOrProtocol: 'Signed Localized Bulletin Store',
        status: 'ACTIVE',
        latencyMs: enclaveLatencyMs,
        recordCount: broadcasts.length,
        detail: `${broadcasts.filter((b) => b.status === 'ACTIVE').length} active bulletins (${broadcasts.length} total) sealed with enclave signatures.`,
      },
    ];

    const payload: UnifiedApiHubSnapshot = {
      generatedAtIso: new Date().toISOString(),
      activeAiModel: 'gemini-4-hydrogen',
      ttsModel: 'gemini-3.8-flash-lite-tts',
      neonStatus: {
        model: 'gemini-4-neon',
        active: false,
        reason: 'Requires a paid API key (paid key setup was declined).',
      },
      corpus,
      enclave: {
        activeKeyId: enclaveStatus.activeKeyId,
        activeEpoch: enclaveStatus.activeEpoch,
        backupSnapshotCount: backupSnapshots.length,
        verificationLogCount: verificationLogs.length,
        broadcastCount: broadcasts.length,
      },
      services,
    };

    res.json(payload);
  });

  app.post('/api/unified/synthesize', async (req: Request, res: Response) => {
    const tTotal0 = performance.now();
    try {
      const {
        prompt = '',
        state = 'TX',
        dojKeyword = '',
        extraCorpusDocs = [],
        extraPdfsBase64 = [],
        outputLanguage = 'en',
      } = req.body ?? {};

      const cleanPrompt =
        typeof prompt === 'string' && prompt.trim()
          ? prompt.trim().slice(0, 2000)
          : `Run a unified cross-API synthesis combining our ${CORPUS_STATS.totalPages}-page Master PDF (${CORPUS_STATS.totalFiles} merged PDFs: EIN 43-3387304, Edovo, CypherWorx), live OpenFEMA Region 6 / Texas disaster declarations, live public DOJ Open Data releases, Post-Quantum Enclave epoch & localized backup snapshots, and Neural Broadcast status into an actionable executive intelligence brief.`;

      const cleanState =
        typeof state === 'string' && state.trim()
          ? state.trim().toUpperCase().replace(/[^A-Z]/g, '').slice(0, 3) || 'TX'
          : 'TX';
      const cleanDojKeyword =
        typeof dojKeyword === 'string' ? dojKeyword.trim().slice(0, 80) : '';

      const normalizedExtraDocs: Array<{ name: string; summary: string; entityName?: string }> =
        Array.isArray(extraCorpusDocs) ? extraCorpusDocs : [];
      const langMeta = getUnLanguageMeta((outputLanguage as UnLanguageCode) || 'en');

      const [corpusRes, femaRes, dojRes, fccRes, enclaveRes] = await Promise.all([
        (async () => {
          const t0 = performance.now();
          const combined = await buildCombinedPdf(
            Array.isArray(extraPdfsBase64) ? extraPdfsBase64 : []
          );
          return { combined, ms: roundLatencyMs(performance.now() - t0) };
        })(),
        (async () => {
          const t0 = performance.now();
          try {
            const data = await fetchOpenFemaDisasters(cleanState, undefined, 6);
            return { records: data.records, error: null as string | null, ms: roundLatencyMs(performance.now() - t0) };
          } catch (err) {
            return {
              records: [] as OpenFemaDisasterRecord[],
              error: err instanceof Error ? err.message : 'OpenFEMA feed unavailable.',
              ms: roundLatencyMs(performance.now() - t0),
            };
          }
        })(),
        (async () => {
          const t0 = performance.now();
          try {
            const data = await fetchDojPublicReleases(cleanDojKeyword || undefined, 6);
            return { records: data.records, error: null as string | null, ms: roundLatencyMs(performance.now() - t0) };
          } catch (err) {
            return {
              records: [] as DojPublicRelease[],
              error: err instanceof Error ? err.message : 'DOJ Open Data unavailable.',
              ms: roundLatencyMs(performance.now() - t0),
            };
          }
        })(),
        (async () => {
          const t0 = performance.now();
          try {
            const data = await fetchFccPublicReleases(undefined, 5);
            return { records: data.records, error: null as string | null, ms: roundLatencyMs(performance.now() - t0) };
          } catch (err) {
            return {
              records: [] as FccPublicRelease[],
              error: err instanceof Error ? err.message : 'FCC Federal Register unavailable.',
              ms: roundLatencyMs(performance.now() - t0),
            };
          }
        })(),
        (async () => {
          const t0 = performance.now();
          const status = quantumEnclave.getStatusSummary();
          const backups = quantumEnclave.listDailyBackupSnapshots();
          const logs = quantumEnclave.getVerificationLogs();
          const broadcasts = quantumEnclave.listBroadcastBulletins();
          return {
            status,
            backups,
            logs,
            broadcasts,
            ms: roundLatencyMs(performance.now() - t0),
          };
        })(),
      ]);

      const corpusContext = buildMergedCorpusPromptContext(normalizedExtraDocs);
      const femaSummaryText =
        femaRes.records.length > 0
          ? femaRes.records
              .map(
                (r, idx) =>
                  `${idx + 1}. ${r.femaDeclarationString} (${r.state}, ${r.declarationDate?.slice(0, 10) || 'N/A'}) — ${r.declarationTitle} [${r.incidentType} · ${r.designatedArea}]`
              )
              .join('\n')
          : `No live OpenFEMA records returned (${femaRes.error || 'empty result'}).`;

      const dojSummaryText =
        dojRes.records.length > 0
          ? dojRes.records
              .map(
                (d, idx) =>
                  `${idx + 1}. [${d.date}] ${d.title} (${d.components.join(', ') || 'DOJ'}) — ${d.url}`
              )
              .join('\n')
          : `No live DOJ Open Data releases returned (${dojRes.error || 'empty result'}).`;

      const fccSummaryText =
        fccRes.records.length > 0
          ? fccRes.records
              .map(
                (f, idx) =>
                  `${idx + 1}. [${f.publicationDate} | ${f.type}] ${f.title} (${f.documentNumber}) — ${f.url}`
              )
              .join('\n')
          : `No live FCC Federal Register records returned (${fccRes.error || 'empty result'}).`;

      const tAi0 = performance.now();
      const ai = getAiClient();
      const { response, groundingFallbackNote, usedModel, modelFallbackNote } =
        await generateContentWithRetry(
          ai,
          {
            model: 'gemini-4-hydrogen',
            contents: {
              parts: [
                {
                  inlineData: {
                    mimeType: 'application/pdf',
                    data: corpusRes.combined.base64,
                  },
                },
                {
                  text: `${corpusContext}

=== UNIFIED MULTI-API LIVE SNAPSHOT ===
1. Combined Master PDF: ${corpusRes.combined.totalFiles} merged PDFs, ${corpusRes.combined.totalPages} pages.
2. Live OpenFEMA v2 (${cleanState}):
${femaSummaryText}

3. Live Public DOJ Open Data (${cleanDojKeyword || 'Latest Releases'}):
${dojSummaryText}

4. Live Public FCC Federal Register Notices/Rules:
${fccSummaryText}

${buildFccCommunicationDirectiveBlock()}

5. Post-Quantum Enclave & Localized Backups:
- Active Epoch #${enclaveRes.status.activeEpoch} (${enclaveRes.status.activeKeyId})
- Suites: ${enclaveRes.status.algorithms.kem}; ${enclaveRes.status.algorithms.aead}; ${enclaveRes.status.algorithms.signatures}
- Localized Daily Backup Snapshots: ${enclaveRes.backups.length}
- Verification Audit Log Entries: ${enclaveRes.logs.length}
- Neural Broadcast Bulletins: ${enclaveRes.broadcasts.length} (${enclaveRes.broadcasts.filter((b) => b.status === 'ACTIVE').length} active)
- Note on Gemini 4 Neon: Inactive in this session because paid API key setup was declined; running on Gemini 4 Hydrogen (with Gemini 3.5 Flash Lite failover) + Gemini 3.8 Flash Lite TTS.

Output Language: ${langMeta.englishName} (${langMeta.nativeName}) — preserve EIN 43-3387304, JONB, and certificate codes verbatim.

Unified Synthesis Directive:
${cleanPrompt}`,
                },
              ],
            },
            config: {
              systemInstruction:
                'You are JB-EG Core Unified API Orchestrator. Synthesize verified entity & credential records from the combined Master PDF with the live OpenFEMA, public DOJ Open Data, Post-Quantum Enclave state, Daily Backup records, and Google Search Grounding into one clear, strictly factual executive brief. Clearly separate primary evidence from analytic judgments (ICD 203 confidence levels) and never fabricate restricted network access.',
              thinkingConfig: { thinkingLevel: ThinkingLevel.MEDIUM },
              tools: [{ googleSearch: {} }],
            },
          },
          {
            primaryTimeoutMs: 18000,
            timeoutMs: 55000,
            maxRetries: 2,
            label: 'Unified API synthesis',
          }
        );
      const aiMs = roundLatencyMs(performance.now() - tAi0);

      const seenUris = new Set<string>();
      const groundingSources: Array<{ title: string; uri: string }> = [];
      const chunks = response.candidates?.[0]?.groundingMetadata?.groundingChunks;
      if (Array.isArray(chunks)) {
        for (const gChunk of chunks) {
          const web = gChunk.web;
          if (web?.uri && !seenUris.has(web.uri)) {
            seenUris.add(web.uri);
            groundingSources.push({
              title: web.title || web.uri,
              uri: web.uri,
            });
          }
        }
      }

      const actionsExecuted = [
        {
          tool: 'Combined Master PDF',
          summary: `${corpusRes.combined.totalFiles} files (${corpusRes.combined.totalPages} pp) in ${corpusRes.ms}ms`,
        },
        {
          tool: `OpenFEMA v2 (${cleanState})`,
          summary: `${femaRes.records.length} disaster declarations in ${femaRes.ms}ms`,
        },
        {
          tool: 'DOJ Open Data',
          summary: `${dojRes.records.length} justice.gov releases in ${dojRes.ms}ms`,
        },
        {
          tool: 'FCC Public Feed',
          summary: `${fccRes.records.length} Federal Register FCC notices/rules in ${fccRes.ms}ms`,
        },
        {
          tool: 'PQC Enclave & Backups',
          summary: `Epoch #${enclaveRes.status.activeEpoch} · ${enclaveRes.backups.length} snapshots · ${enclaveRes.broadcasts.length} broadcasts`,
        },
        {
          tool: usedModel === 'gemini-3.5-flash-lite' ? 'Gemini 3.5 Flash Lite' : 'Gemini 4 Hydrogen',
          summary: [
            `Unified synthesis in ${aiMs}ms`,
            groundingFallbackNote,
            modelFallbackNote,
          ]
            .filter(Boolean)
            .join(' · '),
        },
      ];

      const result: UnifiedSynthesisResult = {
        reply:
          response.text ||
          'Unified multi-API synthesis completed across Master PDF, OpenFEMA, DOJ Open Data, FCC Public Feed, and Post-Quantum Enclave records.',
        activeModel: usedModel,
        neonNote: modelFallbackNote
          ? `Gemini 4 Neon inactive (paid key required). ${modelFallbackNote}`
          : 'Gemini 4 Neon requires a paid API key (setup declined); unified synthesis executed with Gemini 4 Hydrogen.',
        combinedSources: {
          corpusPages: corpusRes.combined.totalPages,
          corpusFiles: corpusRes.combined.totalFiles,
          femaRecords: femaRes.records.length,
          dojRecords: dojRes.records.length,
          fccRecords: fccRes.records.length,
          enclaveEpoch: enclaveRes.status.activeEpoch,
          enclaveKeyId: enclaveRes.status.activeKeyId,
          backupSnapshots: enclaveRes.backups.length,
          broadcasts: enclaveRes.broadcasts.length,
        },
        timingsMs: {
          corpus: corpusRes.ms,
          fema: femaRes.ms,
          doj: dojRes.ms,
          fcc: fccRes.ms,
          enclave: enclaveRes.ms,
          ai: aiMs,
          total: roundLatencyMs(performance.now() - tTotal0),
        },
        groundingSources,
        actionsExecuted,
      };

      res.json(result);
    } catch (err) {
      const { status, message } = formatGeminiError(err);
      res.status(status).json({ error: message });
    }
  });

  app.post('/api/ml/decision-score', async (req: Request, res: Response) => {
    const t0 = performance.now();
    try {
      const snapshot = req.body?.snapshot;
      if (!snapshot || typeof snapshot !== 'object') {
        res.status(400).json({ error: 'Missing compliance snapshot payload.' });
        return;
      }

      const decisionsAi = getDecisionsClient();
      const serialized = JSON.stringify(snapshot).slice(0, 60000);

      const readinessCriteria = [
        'Critical exposure: missing entity basics, unresolved critical gaps, and active uncontained severe advisories.',
        'Early stage: EIN exists, but exemption filing, annual calendar, or multiple credential/advisory gaps remain open.',
        'Developing: core filings and records are partly complete, with targeted remediation still required before an audit.',
        'Strong: most compliance steps, credentials, and advisory controls are verified with only minor open items.',
        'Audit-ready: tax exemption recognized, Form 990 calendar active, credentials verified, and zero unresolved critical advisories.',
      ];

      const result = await decisionsAi.decisions.create({
        model: 'gemini-decision-2',
        input: [{ type: 'text', text: serialized }],
        questions: {
          exemption_filed: {
            type: 'noul',
            instructions:
              'Based strictly on the snapshot JSON, does it show evidence that federal tax-exempt recognition (Form 1023, 1023-EZ, 1024-A, or IRC Sec. 115 determination) has already been formally filed or granted?',
            criteria: {
              true_description: 'The snapshot explicitly confirms the exemption determination application is filed or granted.',
              false_description: 'Only an EIN notice exists, or the exemption directive/roadmap step remains open or unverified.',
            },
          },
          auto_revocation_risk: {
            type: 'noul',
            instructions:
              'Based strictly on the snapshot JSON, is there meaningful risk that annual Form 990 series filings could be overlooked if the open calendar and tax steps are not acted upon?',
            criteria: {
              true_description: 'Form 990 readiness is incomplete, annual filing steps remain open, or tax determination status is unresolved.',
              false_description: 'Form 990 filing workflows are completed and verified with no open tax gaps.',
            },
          },
          audit_readiness: {
            type: 'score',
            instructions:
              'Rate the overall organizational compliance and audit readiness represented by this snapshot JSON.',
            criteria: readinessCriteria,
          },
          primary_bottleneck: {
            type: 'choice',
            instructions:
              'Which single operational bottleneck most limits compliance readiness in this snapshot JSON?',
            criteria: {
              tax_exemption: 'Unresolved IRS tax-exempt determination (Form 1023/1023-EZ/1024-A/Sec. 115).',
              annual_filing: 'Pending annual Form 990 / extension calendar controls.',
              credential_gaps: 'Flagged "Needs Improvement" credentials or missing source PDF entries.',
              security_advisories: 'Active or overdue Burn Notice advisories requiring containment.',
              other: 'No clear dominant bottleneck among the categories above.',
            },
          },
        },
      });

      if (!result.answers) {
        res.status(400).json({
          error: 'Gemini Decisions API did not return answers for this input.',
          promptFeedback: (result as { prompt_feedback?: unknown }).prompt_feedback ?? null,
        });
        return;
      }

      const latencyMs = roundLatencyMs(performance.now() - t0);
      const exemptionAns = result.answers.exemption_filed;
      const revocationAns = result.answers.auto_revocation_risk;
      const readinessAns = result.answers.audit_readiness;
      const bottleneckAns = result.answers.primary_bottleneck;

      res.json({
        model: 'gemini-decision-2',
        latencyMs,
        evaluatedAtIso: new Date().toISOString(),
        usage: result.usage ?? null,
        answers: {
          exemptionFiled:
            exemptionAns?.type === 'noul'
              ? { probability: exemptionAns.noul, confidence: exemptionAns.confidence }
              : null,
          autoRevocationRisk:
            revocationAns?.type === 'noul'
              ? { probability: revocationAns.noul, confidence: revocationAns.confidence }
              : null,
          auditReadiness:
            readinessAns?.type === 'score'
              ? {
                  score: readinessAns.score,
                  maxScore: readinessCriteria.length - 1,
                  normalizedPct: Math.round(
                    (readinessAns.score / (readinessCriteria.length - 1)) * 100
                  ),
                  confidence: readinessAns.confidence,
                  legend: readinessAns.legend,
                  probabilities: readinessAns.probabilities,
                }
              : null,
          primaryBottleneck:
            bottleneckAns?.type === 'choice'
              ? {
                  choice: bottleneckAns.choice,
                  confidence: bottleneckAns.confidence,
                  probabilities: bottleneckAns.probabilities,
                }
              : null,
        },
      });
    } catch (err) {
      const { status, message } = formatGeminiError(err);
      res.status(status).json({ error: message });
    }
  });

  app.post('/api/ml/gemini-audit', async (req: Request, res: Response) => {
    const t0 = performance.now();
    try {
      const { snapshot, anomalies, clusters, focusQuery } = req.body ?? {};
      if (!snapshot || typeof snapshot !== 'object') {
        res.status(400).json({ error: 'Missing compliance snapshot payload.' });
        return;
      }

      const ai = getAiClient();
      const contextPayload = {
        snapshot,
        topAnomalies: Array.isArray(anomalies) ? anomalies.slice(0, 12) : [],
        clusterSummaries: Array.isArray(clusters) ? clusters.slice(0, 8) : [],
        focusQuery: typeof focusQuery === 'string' ? focusQuery.trim().slice(0, 300) : '',
      };

      const { response, usedModel } = await generateContentWithRetry(
        ai,
        {
          model: 'gemini-4-hydrogen',
          contents: [
            {
              role: 'user',
              parts: [
                {
                  text: `Audit this compliance snapshot and return a structured JSON assessment.\n\n${JSON.stringify(contextPayload).slice(0, 50000)}`,
                },
              ],
            },
          ],
          config: {
            systemInstruction:
              'You are an executive compliance & ML audit analyst reviewing a structured JSON snapshot of a nonprofit/enterprise government record ledger (IRS CP575E notice, training credentials, open directives, Burn Notices, and TF-IDF corpus clusters). Base every statement strictly on the provided snapshot—never invent statutes, credentials, or filing statuses not evidenced in the input. Keep findings crisp, actionable, and concise.',
            thinkingConfig: { thinkingLevel: ThinkingLevel.MEDIUM },
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                executiveSummary: { type: Type.STRING },
                expandedSearchTerms: {
                  type: Type.ARRAY,
                  items: { type: Type.STRING },
                },
                priorityActions: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      title: { type: Type.STRING },
                      severity: {
                        type: Type.STRING,
                        enum: ['critical', 'high', 'medium'],
                      },
                      rationale: { type: Type.STRING },
                      targetArea: { type: Type.STRING },
                    },
                    required: ['title', 'severity', 'rationale', 'targetArea'],
                  },
                },
                forecastNote: { type: Type.STRING },
              },
              required: [
                'executiveSummary',
                'expandedSearchTerms',
                'priorityActions',
                'forecastNote',
              ],
            },
          },
        },
        { primaryTimeoutMs: 12000, timeoutMs: 35000, maxRetries: 2, label: 'Gemini AI Audit' }
      );

      const rawText = (response.text ?? '').trim();
      if (!rawText) {
        res.status(502).json({ error: 'Gemini AI Audit returned an empty response.' });
        return;
      }

      let audit: unknown;
      try {
        audit = JSON.parse(rawText);
      } catch {
        res.status(502).json({
          error: 'Gemini AI Audit returned malformed JSON.',
          rawPreview: rawText.slice(0, 300),
        });
        return;
      }

      res.json({
        model: usedModel,
        latencyMs: roundLatencyMs(performance.now() - t0),
        evaluatedAtIso: new Date().toISOString(),
        audit,
      });
    } catch (err) {
      const { status, message } = formatGeminiError(err);
      res.status(status).json({ error: message });
    }
  });

  const standardFontsDir = path.resolve(
    process.cwd(),
    'node_modules/pdfjs-dist/standard_fonts'
  );
  if (fs.existsSync(standardFontsDir)) {
    app.use('/pdfjs-standard-fonts', express.static(standardFontsDir));
  }

  if (process.env.NODE_ENV !== 'production') {
    app.use((req: Request, res: Response, next: express.NextFunction) => {
      if (
        req.path === '/' ||
        req.path.endsWith('.html') ||
        req.path.startsWith('/src/')
      ) {
        res.setHeader('Cache-Control', 'no-store');
      }
      next();
    });
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.use((err: unknown, _req: Request, res: Response, _next: express.NextFunction) => {
    const status =
      typeof (err as { status?: number })?.status === 'number'
        ? (err as { status: number }).status
        : 500;
    const message =
      status === 413
        ? 'Uploaded request payload exceeds the 25 MB server limit. Please upload fewer or smaller PDFs.'
        : err instanceof Error
        ? err.message
        : 'Unexpected server error.';
    if (!res.headersSent) {
      res.status(status).json({ error: message });
    }
  });

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`JB-EG Core server running on http://localhost:${PORT}`);
  });
}

startServer();
